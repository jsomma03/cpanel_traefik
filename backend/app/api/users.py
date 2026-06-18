from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.core.security import hash_password, verify_password
from app.db import get_db
from app.models import User

router = APIRouter(prefix="/users", tags=["users"])


class UserCreate(BaseModel):
    username: str = Field(min_length=2, max_length=64, pattern=r"^[a-zA-Z0-9_.@-]+$")
    password: str = Field(min_length=6, max_length=128)


class PasswordSet(BaseModel):
    password: str = Field(min_length=6, max_length=128)


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=6, max_length=128)


@router.get("")
def list_users(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return [
        {"id": u.id, "username": u.username, "created_at": u.created_at.isoformat()}
        for u in db.query(User).order_by(User.username).all()
    ]


@router.post("", status_code=201)
def create_user(body: UserCreate, db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    user = User(username=body.username, password_hash=hash_password(body.password))
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"Ya existe el usuario '{body.username}'")
    return {"id": user.id, "username": user.username}


@router.put("/me/password")
def change_my_password(
    body: PasswordChange, db: Session = Depends(get_db), me: User = Depends(get_current_user)
):
    """Cambio de la propia contraseña verificando la actual."""
    if not verify_password(body.current_password, me.password_hash):
        raise HTTPException(status_code=403, detail="La contraseña actual es incorrecta")
    me.password_hash = hash_password(body.new_password)
    db.commit()
    return {"ok": True}


@router.put("/{user_id}/password")
def set_password(
    user_id: int, body: PasswordSet, db: Session = Depends(get_db), _: User = Depends(get_current_user)
):
    """Reset de contraseña de otro usuario por un usuario logueado."""
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    user.password_hash = hash_password(body.password)
    db.commit()
    return {"ok": True}


@router.delete("/{user_id}", status_code=204)
def delete_user(user_id: int, db: Session = Depends(get_db), me: User = Depends(get_current_user)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    if user.id == me.id:
        raise HTTPException(status_code=400, detail="No podés eliminar tu propio usuario")
    if db.query(User).count() <= 1:
        raise HTTPException(status_code=400, detail="No se puede eliminar el último usuario")
    db.delete(user)
    db.commit()
