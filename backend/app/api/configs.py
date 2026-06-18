"""CRUD genérico de objetos de configuración por kind (http_router, tcp_service, ...)."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_instance
from app.db import get_db
from app.models import ConfigObject, Instance
from app.schemas.common import ConfigObjectIn, ConfigObjectOut
from app.schemas.traefik import HTTP_MIDDLEWARE_TYPES, KINDS, TCP_MIDDLEWARE_TYPES, validate_config

router = APIRouter(
    prefix="/instances/{instance_id}/configs", tags=["configs"], dependencies=[Depends(get_current_user)]
)


def _check_kind(kind: str) -> None:
    if kind not in KINDS:
        raise HTTPException(status_code=400, detail=f"Kind inválido: {kind}. Válidos: {sorted(KINDS)}")


@router.get("/meta/kinds")
def list_kinds():
    from app.services import validators as v

    return {
        "kinds": sorted(KINDS),
        "http_middleware_types": HTTP_MIDDLEWARE_TYPES,
        "tcp_middleware_types": TCP_MIDDLEWARE_TYPES,
        # Catálogos para selects del frontend (nada de texto libre)
        "catalogs": {
            "tls_versions": v.TLS_VERSIONS,
            "cipher_suites": v.CIPHER_SUITES,
            "curves": v.CURVES,
            "client_auth_types": v.CLIENT_AUTH_TYPES,
            "http_matchers": v.HTTP_MATCHERS,
            "tcp_matchers": v.TCP_MATCHERS,
            "lb_strategies": v.LB_STRATEGIES,
            "redirect_schemes": v.REDIRECT_SCHEMES,
            "samesite": v.SAMESITE,
        },
    }


@router.get("/meta/refs")
def list_refs(instance: Instance = Depends(get_instance), db: Session = Depends(get_db)):
    """Nombres existentes por kind, para poblar selects de referencias
    (router→service/middleware/tls option, service→serversTransport, etc.)."""
    rows = (
        db.query(ConfigObject.kind, ConfigObject.name, ConfigObject.enabled)
        .filter(ConfigObject.instance_id == instance.id)
        .order_by(ConfigObject.name)
        .all()
    )
    refs: dict[str, list[dict]] = {kind: [] for kind in KINDS}
    for kind, name, enabled in rows:
        refs[kind].append({"name": name, "enabled": enabled})
    return refs


@router.get("/{kind}", response_model=list[ConfigObjectOut])
def list_objects(kind: str, instance: Instance = Depends(get_instance), db: Session = Depends(get_db)):
    _check_kind(kind)
    return (
        db.query(ConfigObject)
        .filter(ConfigObject.instance_id == instance.id, ConfigObject.kind == kind)
        .order_by(ConfigObject.name)
        .all()
    )


@router.post("/{kind}", response_model=ConfigObjectOut, status_code=201)
def create_object(
    kind: str, body: ConfigObjectIn, instance: Instance = Depends(get_instance), db: Session = Depends(get_db)
):
    _check_kind(kind)
    try:
        config = validate_config(kind, body.config)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    obj = ConfigObject(instance_id=instance.id, kind=kind, name=body.name, config=config, enabled=body.enabled)
    db.add(obj)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"Ya existe {kind} '{body.name}' en esta instancia")
    db.refresh(obj)
    return obj


@router.put("/{kind}/{object_id}", response_model=ConfigObjectOut)
def update_object(
    kind: str,
    object_id: int,
    body: ConfigObjectIn,
    instance: Instance = Depends(get_instance),
    db: Session = Depends(get_db),
):
    _check_kind(kind)
    obj = db.get(ConfigObject, object_id)
    if not obj or obj.instance_id != instance.id or obj.kind != kind:
        raise HTTPException(status_code=404, detail="Objeto no encontrado")
    try:
        config = validate_config(kind, body.config)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    obj.name = body.name
    obj.config = config
    obj.enabled = body.enabled
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"Ya existe {kind} '{body.name}' en esta instancia")
    db.refresh(obj)
    return obj


@router.delete("/{kind}/{object_id}", status_code=204)
def delete_object(
    kind: str, object_id: int, instance: Instance = Depends(get_instance), db: Session = Depends(get_db)
):
    _check_kind(kind)
    obj = db.get(ConfigObject, object_id)
    if not obj or obj.instance_id != instance.id or obj.kind != kind:
        raise HTTPException(status_code=404, detail="Objeto no encontrado")
    db.delete(obj)
    db.commit()
