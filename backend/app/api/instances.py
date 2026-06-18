from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_instance
from app.db import get_db
from app.models import Instance, User
from app.schemas.common import InstanceIn, InstanceOut
from app.services.kv_stores import get_kv_store
from app.services.traefik_api import TraefikAPI

router = APIRouter(prefix="/instances", tags=["instances"], dependencies=[Depends(get_current_user)])


@router.get("", response_model=list[InstanceOut])
def list_instances(db: Session = Depends(get_db)):
    return db.query(Instance).order_by(Instance.name).all()


@router.post("", response_model=InstanceOut, status_code=201)
def create_instance(body: InstanceIn, db: Session = Depends(get_db)):
    instance = Instance(**body.model_dump())
    db.add(instance)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"Ya existe una instancia '{body.name}'")
    db.refresh(instance)
    return instance


@router.get("/{instance_id}", response_model=InstanceOut)
def get_one(instance: Instance = Depends(get_instance)):
    return instance


@router.put("/{instance_id}", response_model=InstanceOut)
def update_instance(body: InstanceIn, instance: Instance = Depends(get_instance), db: Session = Depends(get_db)):
    data = body.model_dump()
    # No sobreescribir credenciales si el usuario no las reingresó (campo vacío)
    if not data.get("api_auth_credentials") and instance.api_auth_credentials:
        data["api_auth_credentials"] = instance.api_auth_credentials
    if not data.get("kv_password") and instance.kv_password:
        data["kv_password"] = instance.kv_password
    for field, value in data.items():
        setattr(instance, field, value)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"Ya existe una instancia '{body.name}'")
    db.refresh(instance)
    return instance


@router.delete("/{instance_id}", status_code=204)
def delete_instance(instance: Instance = Depends(get_instance), db: Session = Depends(get_db)):
    db.delete(instance)
    db.commit()


@router.get("/{instance_id}/status")
def instance_status(instance: Instance = Depends(get_instance)):
    api = TraefikAPI(instance.traefik_api_url, instance.api_auth_type, instance.api_auth_credentials)
    result = api.status()
    try:
        get_kv_store(instance).ping()
        result["kv_reachable"] = True
    except Exception as exc:
        result["kv_reachable"] = False
        result["kv_error"] = str(exc)
    return result


@router.get("/{instance_id}/applied/{proto}/{section}")
def applied_config(proto: str, section: str, instance: Instance = Depends(get_instance)):
    """Config efectivamente aplicada según la API de Traefik (ej: http/routers)."""
    api = TraefikAPI(instance.traefik_api_url, instance.api_auth_type, instance.api_auth_credentials)
    try:
        return api.applied(f"{proto}/{section}")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Instancia inaccesible: {exc}")


@router.get("/{instance_id}/entrypoints")
def entrypoints(instance: Instance = Depends(get_instance)):
    try:
        return TraefikAPI(instance.traefik_api_url, instance.api_auth_type, instance.api_auth_credentials).entrypoints()
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Instancia inaccesible: {exc}")


@router.get("/{instance_id}/tls-status")
def tls_status(port: int = 443, instance: Instance = Depends(get_instance), db: Session = Depends(get_db)):
    """Estado real de los certificados (ACME o cargados): se conecta al entrypoint
    TLS de la instancia con el SNI de cada dominio gestionado."""
    from app.services.tls_probe import tls_status as probe

    return probe(db, instance, port)
