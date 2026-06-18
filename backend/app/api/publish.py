from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_instance
from app.db import get_db
from app.models import Instance, PublishHistory, User
from app.services import publisher

router = APIRouter(prefix="/instances/{instance_id}", tags=["publish"])


@router.get("/diff")
def diff(instance: Instance = Depends(get_instance), db: Session = Depends(get_db),
         _: User = Depends(get_current_user)):
    try:
        return publisher.compute_diff(db, instance)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Error consultando el KV: {exc}")


@router.post("/publish")
def publish(instance: Instance = Depends(get_instance), db: Session = Depends(get_db),
            user: User = Depends(get_current_user)):
    try:
        return publisher.publish(db, instance, user.username)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Error publicando al KV: {exc}")


@router.get("/history")
def history(instance: Instance = Depends(get_instance), db: Session = Depends(get_db),
            _: User = Depends(get_current_user)):
    rows = (
        db.query(PublishHistory)
        .filter(PublishHistory.instance_id == instance.id)
        .order_by(PublishHistory.created_at.desc())
        .limit(50)
        .all()
    )
    return [
        {
            "id": r.id, "username": r.username, "status": r.status, "message": r.message,
            "keys_count": r.keys_count, "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.get("/history/{history_id}/snapshot")
def snapshot(history_id: int, instance: Instance = Depends(get_instance), db: Session = Depends(get_db),
             _: User = Depends(get_current_user)):
    row = db.get(PublishHistory, history_id)
    if not row or row.instance_id != instance.id:
        raise HTTPException(status_code=404, detail="Publicación no encontrada")
    return row.snapshot


@router.post("/rollback/{history_id}")
def rollback(history_id: int, instance: Instance = Depends(get_instance), db: Session = Depends(get_db),
             user: User = Depends(get_current_user)):
    try:
        return publisher.rollback(db, instance, history_id, user.username)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Error en rollback: {exc}")
