"""Inspección de certificados PEM: dominios, emisor, vencimiento y
verificación de que la clave privada corresponde al certificado."""

from datetime import datetime, timezone

from cryptography import x509
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.serialization import load_pem_private_key
from cryptography.x509.oid import NameOID


def _public_bytes(key) -> bytes:
    return key.public_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )


def inspect_certificate(cert_pem: str, key_pem: str | None = None) -> dict:
    """Devuelve metadatos del certificado y errores de parseo/correspondencia.

    {
      "valid": bool, "errors": [..],
      "subject_cn": str, "issuer": str,
      "not_before": iso, "not_after": iso, "expired": bool, "days_left": int,
      "domains": [..], "key_match": bool | None,
    }
    """
    out: dict = {"valid": False, "errors": [], "domains": [], "key_match": None}

    cert = None
    try:
        cert = x509.load_pem_x509_certificate(cert_pem.encode())
    except Exception:
        out["errors"].append("certFile: no es un certificado PEM válido")

    if cert is not None:
        out["valid"] = True
        cn = cert.subject.get_attributes_for_oid(NameOID.COMMON_NAME)
        out["subject_cn"] = cn[0].value if cn else None
        issuer_cn = cert.issuer.get_attributes_for_oid(NameOID.COMMON_NAME)
        out["issuer"] = issuer_cn[0].value if issuer_cn else cert.issuer.rfc4514_string()

        not_before = cert.not_valid_before_utc
        not_after = cert.not_valid_after_utc
        now = datetime.now(timezone.utc)
        out["not_before"] = not_before.isoformat()
        out["not_after"] = not_after.isoformat()
        out["expired"] = now > not_after
        out["days_left"] = (not_after - now).days

        domains: list[str] = []
        try:
            san = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName)
            domains = san.value.get_values_for_type(x509.DNSName)
        except x509.ExtensionNotFound:
            if out["subject_cn"]:
                domains = [out["subject_cn"]]
        out["domains"] = domains

    if key_pem:
        key = None
        try:
            key = load_pem_private_key(key_pem.encode(), password=None)
        except Exception:
            out["errors"].append("keyFile: no es una clave privada PEM válida (o tiene passphrase)")
        if key is not None and cert is not None:
            try:
                out["key_match"] = _public_bytes(key.public_key()) == _public_bytes(cert.public_key())
            except Exception:
                out["key_match"] = None

    return out
