"""Estado real de los certificados servidos por Traefik (ACME o cargados).

Se conecta al entrypoint TLS de la instancia con el SNI de cada dominio
gestionado y reporta emisor, vencimiento y si el certificado matchea.
"""

import re
import socket
import ssl
from datetime import datetime, timezone
from urllib.parse import urlparse

from cryptography import x509
from cryptography.x509.oid import NameOID
from sqlalchemy.orm import Session

from app.models import ConfigObject, Instance

_HOST_RE = re.compile(r"Host(?:SNI)?\(`([^`]+)`\)")


def _collect_domains(db: Session, instance: Instance) -> list[dict]:
    """Dominios con TLS terminado en Traefik, desde routers HTTP/TCP habilitados."""
    routers = (
        db.query(ConfigObject)
        .filter(
            ConfigObject.instance_id == instance.id,
            ConfigObject.kind.in_(["http_router", "tcp_router"]),
            ConfigObject.enabled.is_(True),
        )
        .all()
    )
    domains: dict[str, dict] = {}
    for r in routers:
        tls = r.config.get("tls")
        if tls is None or not isinstance(tls, dict) or tls.get("passthrough"):
            continue
        source = tls.get("certResolver") or "certificado cargado (SNI)"
        names = {n for n in _HOST_RE.findall(r.config.get("rule", "")) if n and n != "*"}
        for d in tls.get("domains") or []:
            if d.get("main"):
                names.add(d["main"])
            names.update(d.get("sans") or [])
        for n in sorted(names):
            entry = domains.setdefault(n, {"domain": n, "routers": [], "source": source})
            if r.name not in entry["routers"]:
                entry["routers"].append(r.name)
    return list(domains.values())


def _sni_matches(cert_names: list[str], domain: str) -> bool:
    for name in cert_names:
        if name == domain:
            return True
        if name.startswith("*.") and domain.count(".") >= 1:
            if domain.split(".", 1)[1] == name[2:] or domain == name[2:]:
                return True
        if domain.startswith("*.") and name.startswith("*."):
            if domain[2:] == name[2:]:
                return True
    return False


def _probe(host: str, port: int, domain: str, timeout: float = 5) -> dict:
    # Para wildcards se sondea con un subdominio sintético
    sni = domain.replace("*", "wildcard-probe") if "*" in domain else domain
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    try:
        with socket.create_connection((host, port), timeout=timeout) as sock:
            with ctx.wrap_socket(sock, server_hostname=sni) as ssock:
                der = ssock.getpeercert(binary_form=True)
    except Exception as exc:
        return {"ok": False, "error": f"{type(exc).__name__}: {exc}"}

    try:
        cert = x509.load_der_x509_certificate(der)
    except Exception:
        return {"ok": False, "error": "no se pudo parsear el certificado recibido"}

    cn = cert.subject.get_attributes_for_oid(NameOID.COMMON_NAME)
    issuer_cn = cert.issuer.get_attributes_for_oid(NameOID.COMMON_NAME)
    try:
        san = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName)
        names = list(san.value.get_values_for_type(x509.DNSName))
    except x509.ExtensionNotFound:
        names = [cn[0].value] if cn else []

    not_after = cert.not_valid_after_utc
    now = datetime.now(timezone.utc)
    return {
        "ok": True,
        "issuer": issuer_cn[0].value if issuer_cn else cert.issuer.rfc4514_string(),
        "subject_cn": cn[0].value if cn else None,
        "sans": names,
        "not_after": not_after.isoformat(),
        "days_left": (not_after - now).days,
        "expired": now > not_after,
        "matches": _sni_matches(names, domain),
        "is_default_cert": "TRAEFIK DEFAULT CERT" in (cn[0].value if cn else ""),
    }


def tls_status(db: Session, instance: Instance, port: int = 443) -> dict:
    host = urlparse(instance.traefik_api_url).hostname or "localhost"
    items = _collect_domains(db, instance)[:30]
    for item in items:
        item.update(_probe(host, port, item["domain"]))
    return {"probe_target": f"{host}:{port}", "domains": items}
