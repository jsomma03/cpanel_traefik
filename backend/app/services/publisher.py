"""Orquesta la publicación: árbol → validación de referencias → flatten →
diff contra el KV → aplicación atómica → historial."""

from sqlalchemy.orm import Session

from app.models import ConfigObject, Instance, PublishHistory
from app.services.kv_serializer import build_tree, diff_keys, flatten
from app.services.kv_stores import get_kv_store
from app.services.validators import validate_object


def _enabled_configs(db: Session, instance_id: int) -> list[ConfigObject]:
    return (
        db.query(ConfigObject)
        .filter(ConfigObject.instance_id == instance_id, ConfigObject.enabled.is_(True))
        .all()
    )


def validate_references(configs: list[ConfigObject]) -> list[str]:
    """Valida el grafo de referencias entre objetos según la config dinámica
    de Traefik v3.7:

      router → service / middlewares / tls.options
      service(loadBalancer) → serversTransport
      service(weighted|highestRandomWeight) → services
      service(mirroring) → service + mirrors
      service(failover) → service + fallback
      middleware(chain) → middlewares
      middleware(errors) → service
      tls certificate → stores

    Las referencias cross-provider (con '@') no se validan."""
    errors: list[str] = []
    by_kind: dict[str, set[str]] = {}
    for c in configs:
        by_kind.setdefault(c.kind, set()).add(c.name)

    def missing(name: str | None, pool: set[str]) -> bool:
        return bool(name) and "@" not in name and name not in pool

    tls_options = by_kind.get("tls_option", set())
    tls_stores = by_kind.get("tls_store", set()) | {"default"}

    for proto in ("http", "tcp", "udp"):
        services = by_kind.get(f"{proto}_service", set())
        middlewares = by_kind.get(f"{proto}_middleware", set())
        transports = by_kind.get(f"{proto}_serversTransport", set())

        for c in configs:
            cfg = c.config

            # ---- Routers ----
            if c.kind == f"{proto}_router":
                if missing(cfg.get("service"), services):
                    errors.append(f"{proto} router '{c.name}': service '{cfg['service']}' no existe")
                for mw in cfg.get("middlewares") or []:
                    if missing(mw, middlewares):
                        errors.append(f"{proto} router '{c.name}': middleware '{mw}' no existe")
                tls = cfg.get("tls") or {}
                if isinstance(tls, dict) and missing(tls.get("options"), tls_options):
                    errors.append(
                        f"{proto} router '{c.name}': TLS option '{tls['options']}' no existe"
                    )

            # ---- Services ----
            elif c.kind == f"{proto}_service":
                lb = cfg.get("loadBalancer") or {}
                if missing(lb.get("serversTransport"), transports):
                    errors.append(
                        f"{proto} service '{c.name}': serversTransport "
                        f"'{lb['serversTransport']}' no existe"
                    )
                for variant in ("weighted", "highestRandomWeight"):
                    for ref in (cfg.get(variant) or {}).get("services") or []:
                        if missing(ref.get("name"), services):
                            errors.append(
                                f"{proto} service '{c.name}' ({variant}): "
                                f"service '{ref['name']}' no existe"
                            )
                mirroring = cfg.get("mirroring") or {}
                if missing(mirroring.get("service"), services):
                    errors.append(
                        f"{proto} service '{c.name}' (mirroring): "
                        f"service '{mirroring['service']}' no existe"
                    )
                for ref in mirroring.get("mirrors") or []:
                    if missing(ref.get("name"), services):
                        errors.append(
                            f"{proto} service '{c.name}' (mirroring): "
                            f"mirror '{ref['name']}' no existe"
                        )
                failover = cfg.get("failover") or {}
                for field in ("service", "fallback"):
                    if missing(failover.get(field), services):
                        errors.append(
                            f"{proto} service '{c.name}' (failover): "
                            f"{field} '{failover[field]}' no existe"
                        )

            # ---- Middlewares con referencias ----
            elif c.kind == f"{proto}_middleware":
                chain = cfg.get("chain") or {}
                for mw in chain.get("middlewares") or []:
                    if missing(mw, middlewares):
                        errors.append(
                            f"{proto} middleware '{c.name}' (chain): middleware '{mw}' no existe"
                        )
                errors_mw = cfg.get("errors") or {}
                if missing(errors_mw.get("service"), services):
                    errors.append(
                        f"{proto} middleware '{c.name}' (errors): "
                        f"service '{errors_mw['service']}' no existe"
                    )

    # ---- TLS ----
    for c in configs:
        if c.kind == "tls_certificate":
            for store in c.config.get("stores") or []:
                if missing(store, tls_stores):
                    errors.append(f"certificado '{c.name}': store '{store}' no existe")

    return errors


def validate_all(configs: list[ConfigObject]) -> list[str]:
    """Referencias entre objetos + parámetros de cada objeto (CIDR, duraciones,
    URLs, rules, catálogos TLS). Nada inválido llega al KV."""
    errors = validate_references(configs)
    for c in configs:
        try:
            param_errors = validate_object(c.kind, c.config)
        except Exception as exc:
            param_errors = [f"error validando: {exc}"]
        errors.extend(f"{c.kind} '{c.name}': {err}" for err in param_errors)
    return errors


def compute_diff(db: Session, instance: Instance) -> dict:
    configs = _enabled_configs(db, instance.id)
    errors = validate_all(configs)
    tree = build_tree(configs)
    desired = flatten(tree, instance.kv_prefix)
    store = get_kv_store(instance)
    current = store.get_all(instance.kv_prefix)
    diff = diff_keys(current, desired)
    diff["validation_errors"] = errors
    return diff


def publish(db: Session, instance: Instance, username: str) -> dict:
    configs = _enabled_configs(db, instance.id)
    errors = validate_all(configs)
    if errors:
        raise ValueError("; ".join(errors))

    tree = build_tree(configs)
    desired = flatten(tree, instance.kv_prefix)
    store = get_kv_store(instance)
    current = store.get_all(instance.kv_prefix)
    diff = diff_keys(current, desired)

    to_delete = list(diff["removed"].keys())
    to_set = {**diff["added"], **{k: v["to"] for k, v in diff["changed"].items()}}

    history = PublishHistory(
        instance_id=instance.id, username=username, snapshot=tree, keys_count=len(desired)
    )
    try:
        store.apply(to_set, to_delete)
        history.status = "ok"
        history.message = (
            f"+{len(diff['added'])} ~{len(diff['changed'])} -{len(diff['removed'])}"
        )
    except Exception as exc:
        history.status = "error"
        history.message = str(exc)
        db.add(history)
        db.commit()
        raise

    db.add(history)
    db.commit()
    return {"keys": len(desired), "diff_summary": history.message}


def rollback(db: Session, instance: Instance, history_id: int, username: str) -> dict:
    """Publica directamente el snapshot de una publicación anterior al KV.
    No modifica los objetos guardados en la base: el estado del panel queda
    'adelantado' hasta la próxima publicación."""
    target = db.get(PublishHistory, history_id)
    if not target or target.instance_id != instance.id:
        raise ValueError("Publicación no encontrada para esta instancia")

    desired = flatten(target.snapshot, instance.kv_prefix)
    store = get_kv_store(instance)
    current = store.get_all(instance.kv_prefix)
    diff = diff_keys(current, desired)
    to_delete = list(diff["removed"].keys())
    to_set = {**diff["added"], **{k: v["to"] for k, v in diff["changed"].items()}}
    store.apply(to_set, to_delete)

    history = PublishHistory(
        instance_id=instance.id,
        username=username,
        snapshot=target.snapshot,
        keys_count=len(desired),
        status="rollback",
        message=f"Rollback a publicación #{history_id}",
    )
    db.add(history)
    db.commit()
    return {"keys": len(desired)}
