from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_instance
from app.db import get_db
from app.models import Instance, User
from app.services import loki, prometheus

router = APIRouter(prefix="/instances/{instance_id}", tags=["observability"],
                   dependencies=[Depends(get_current_user)])


@router.get("/metrics/queries")
def list_queries():
    return {"queries": sorted(prometheus.QUERIES)}


@router.get("/metrics/{query_name}")
def metrics(
    query_name: str,
    minutes: int = Query(default=60, ge=5, le=1440),
    instance: Instance = Depends(get_instance),
):
    if not instance.prometheus_url:
        raise HTTPException(status_code=400, detail="La instancia no tiene Prometheus configurado")
    try:
        return prometheus.query_range(instance.prometheus_url, query_name, minutes, instance.prometheus_label)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Error consultando Prometheus: {exc}")


@router.get("/logs/errors")
def log_errors(
    minutes: int = Query(default=15, ge=1, le=1440),
    instance: Instance = Depends(get_instance),
):
    """Resumen de errores recientes (access 5xx/4xx + log level error) para el Overview."""
    if not instance.loki_url:
        return {"http_5xx": 0, "http_4xx": 0, "log_errors": 0, "minutes": minutes, "configured": False}
    try:
        data = loki.error_summary(instance.loki_url, instance.loki_label, minutes)
        data["configured"] = True
        return data
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Error consultando Loki: {exc}")


@router.get("/logs")
def logs(
    minutes: int = Query(default=15, ge=1, le=1440),
    limit: int = Query(default=200, ge=1, le=1000),
    source: str = Query(default="access", pattern="^(access|traefik)$"),
    status: str | None = None,
    method: str | None = None,
    router_name: str | None = None,
    level: str | None = None,
    search: str | None = None,
    instance: Instance = Depends(get_instance),
):
    if not instance.loki_url:
        raise HTTPException(status_code=400, detail="La instancia no tiene Loki configurado")
    try:
        return loki.query_logs(
            instance.loki_url, instance.loki_label, minutes, limit, source=source,
            status=status, method=method, router=router_name, level=level, search=search,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Error consultando Loki: {exc}")
