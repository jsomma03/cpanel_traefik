"""Inspección de certificados: el frontend la usa al subir los archivos PEM
para autocompletar dominios/vencimiento y verificar cert↔key antes de guardar."""

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.core.deps import get_current_user
from app.services.tls_inspect import inspect_certificate

router = APIRouter(prefix="/tls", tags=["tls"], dependencies=[Depends(get_current_user)])


class InspectRequest(BaseModel):
    cert_pem: str
    key_pem: str | None = None


@router.post("/inspect")
def inspect(body: InspectRequest):
    return inspect_certificate(body.cert_pem, body.key_pem)
