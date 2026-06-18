"""Writers KV para Redis y Consul con una interfaz común."""

import base64

import httpx
import redis as redis_lib


class RedisKV:
    def __init__(self, address: str, password: str | None = None):
        host, _, port = address.partition(":")
        self.client = redis_lib.Redis(
            host=host, port=int(port or 6379), password=password or None,
            decode_responses=True, socket_timeout=5,
        )

    def get_all(self, prefix: str) -> dict[str, str]:
        keys = list(self.client.scan_iter(match=f"{prefix}/*", count=500))
        if not keys:
            return {}
        values = self.client.mget(keys)
        return {k: v for k, v in zip(keys, values) if v is not None}

    def apply(self, to_set: dict[str, str], to_delete: list[str]) -> None:
        pipe = self.client.pipeline()
        if to_delete:
            pipe.delete(*to_delete)
        if to_set:
            pipe.mset(to_set)
        pipe.execute()

    def ping(self) -> None:
        self.client.ping()


class ConsulKV:
    def __init__(self, address: str, token: str | None = None):
        self.base = address if address.startswith("http") else f"http://{address}"
        headers = {"X-Consul-Token": token} if token else {}
        self.client = httpx.Client(base_url=self.base, headers=headers, timeout=5)

    def get_all(self, prefix: str) -> dict[str, str]:
        r = self.client.get(f"/v1/kv/{prefix}/", params={"recurse": "true"})
        if r.status_code == 404:
            return {}
        r.raise_for_status()
        out = {}
        for item in r.json():
            value = base64.b64decode(item["Value"]).decode() if item["Value"] else ""
            out[item["Key"]] = value
        return out

    def apply(self, to_set: dict[str, str], to_delete: list[str]) -> None:
        # Transacciones de Consul: máximo 64 operaciones por batch
        ops = [{"KV": {"Verb": "delete", "Key": k}} for k in to_delete]
        ops += [
            {"KV": {"Verb": "set", "Key": k, "Value": base64.b64encode(v.encode()).decode()}}
            for k, v in to_set.items()
        ]
        for i in range(0, len(ops), 64):
            r = self.client.put("/v1/txn", json=ops[i : i + 64])
            r.raise_for_status()

    def ping(self) -> None:
        self.client.get("/v1/status/leader").raise_for_status()


def get_kv_store(instance):
    if instance.kv_type == "consul":
        return ConsulKV(instance.kv_address, instance.kv_password)
    return RedisKV(instance.kv_address, instance.kv_password)
