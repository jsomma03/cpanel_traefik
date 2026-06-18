"""Convierte el árbol de configuración dinámica de Traefik a pares clave/valor
con el formato que esperan los providers KV (redis/consul):

    traefik/http/routers/mi-router/rule = Host(`example.com`)
    traefik/http/routers/mi-router/entryPoints/0 = web
"""

from app.schemas.traefik import KINDS


def build_tree(config_objects) -> dict:
    """Arma el árbol dinámico a partir de los ConfigObject habilitados."""
    tree: dict = {}
    certificates = []
    for obj in config_objects:
        if not obj.enabled:
            continue
        path, _, is_list = KINDS[obj.kind]
        if is_list:
            certificates.append(obj.config)
            continue
        node = tree
        for part in path:
            node = node.setdefault(part, {})
        node[obj.name] = obj.config
    if certificates:
        tree.setdefault("tls", {})["certificates"] = certificates
    return tree


def flatten(tree: dict, prefix: str) -> dict[str, str]:
    """Aplana el árbol a claves KV. Listas con índices numéricos; los dicts
    vacíos (ej: compress: {}) se serializan como `clave = true`, que es como
    Traefik habilita middlewares sin opciones en KV."""
    out: dict[str, str] = {}

    def walk(node, key: str):
        if isinstance(node, dict):
            if not node:
                out[key] = "true"
                return
            for k, v in node.items():
                walk(v, f"{key}/{k}")
        elif isinstance(node, list):
            if not node:
                return
            for i, v in enumerate(node):
                walk(v, f"{key}/{i}")
        elif isinstance(node, bool):
            out[key] = "true" if node else "false"
        elif node is None:
            return
        else:
            out[key] = str(node)

    for k, v in tree.items():
        walk(v, f"{prefix}/{k}")
    return out


def diff_keys(current: dict[str, str], desired: dict[str, str]) -> dict:
    """Diff entre lo publicado (current) y lo deseado (desired)."""
    added = {k: desired[k] for k in desired.keys() - current.keys()}
    removed = {k: current[k] for k in current.keys() - desired.keys()}
    changed = {
        k: {"from": current[k], "to": desired[k]}
        for k in desired.keys() & current.keys()
        if current[k] != desired[k]
    }
    return {"added": added, "removed": removed, "changed": changed}
