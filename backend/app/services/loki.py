"""Consultas LogQL contra el Loki asociado a una instancia."""

import time

import httpx


def error_summary(loki_url: str, label_value: str | None, minutes: int = 15) -> dict:
    """Conteo de errores recientes para la alerta del Overview:
    access 5xx, access 4xx y líneas de log con level=error|fatal|panic."""
    inst = f', instance_name="{label_value}"' if label_value else ""
    rng = f"{minutes}m"
    queries = {
        "http_5xx": f'sum(count_over_time({{job="traefik", logtype="access"{inst}}} | status=~"5.."[{rng}]))',
        "http_4xx": f'sum(count_over_time({{job="traefik", logtype="access"{inst}}} | status=~"4.."[{rng}]))',
        "log_errors": f'sum(count_over_time({{job="traefik", logtype="traefik"{inst}}} | level=~"error|fatal|panic"[{rng}]))',
    }
    end = time.time()
    out: dict[str, int] = {}
    with httpx.Client(base_url=loki_url.rstrip("/"), timeout=10) as client:
        for key, q in queries.items():
            try:
                r = client.get("/loki/api/v1/query", params={"query": q, "time": end})
                r.raise_for_status()
                result = r.json().get("data", {}).get("result", [])
                out[key] = int(float(result[0]["value"][1])) if result else 0
            except Exception:
                out[key] = 0
    out["minutes"] = minutes
    return out


def query_logs(
    loki_url: str,
    label_value: str | None,
    minutes: int = 15,
    limit: int = 200,
    source: str = "access",
    status: str | None = None,
    method: str | None = None,
    router: str | None = None,
    level: str | None = None,
    search: str | None = None,
) -> dict:
    selector = '{job="traefik"'
    selector += f', logtype="{"traefik" if source == "traefik" else "access"}"'
    if label_value:
        selector += f', instance_name="{label_value}"'
    selector += "}"

    query = selector
    if source == "access":
        if status:
            query += f' | status=~"{status}"'
        if method:
            query += f' | method="{method}"'
        if router:
            query += f' | router=~".*{router}.*"'
    else:
        if level:
            query += f' | level="{level}"'
    if search:
        escaped = search.replace("\\", "\\\\").replace('"', '\\"')
        query += f' |= "{escaped}"'

    end = time.time_ns()
    start = end - minutes * 60 * 1_000_000_000

    with httpx.Client(base_url=loki_url.rstrip("/"), timeout=10) as client:
        r = client.get(
            "/loki/api/v1/query_range",
            params={
                "query": query,
                "start": start,
                "end": end,
                "limit": min(limit, 1000),
                "direction": "backward",
            },
        )
        r.raise_for_status()
        return r.json()
