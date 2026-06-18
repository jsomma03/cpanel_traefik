"""Modelos Pydantic de la configuración dinámica de Traefik v3.7.

Basados en la referencia oficial:
https://github.com/traefik/traefik/blob/v3.7/docs/content/reference/dynamic-configuration/file.yaml

Se modelan los campos documentados con tipos estrictos y se permite `extra`
para no bloquear configs válidas de versiones futuras.
"""

from pydantic import BaseModel, ConfigDict, Field


class _Permissive(BaseModel):
    model_config = ConfigDict(extra="allow")


# ---------- Comunes ----------

class TlsDomain(_Permissive):
    main: str | None = None
    sans: list[str] | None = None


# ---------- HTTP routers ----------

class HttpRouterTls(_Permissive):
    options: str | None = None
    certResolver: str | None = None
    domains: list[TlsDomain] | None = None


class RouterObservability(_Permissive):
    accessLogs: bool | None = None
    metrics: bool | None = None
    tracing: bool | None = None
    traceVerbosity: str | None = None


class HttpRouter(_Permissive):
    rule: str = Field(min_length=1)
    service: str = Field(min_length=1)
    entryPoints: list[str] | None = None
    middlewares: list[str] | None = None
    ruleSyntax: str | None = None
    priority: int | None = None
    tls: HttpRouterTls | None = None
    observability: RouterObservability | None = None


# ---------- HTTP services ----------

class StickyCookie(_Permissive):
    name: str | None = None
    secure: bool | None = None
    httpOnly: bool | None = None
    sameSite: str | None = None
    maxAge: int | None = None
    path: str | None = None
    domain: str | None = None


class Sticky(_Permissive):
    cookie: StickyCookie | None = None


class LbServer(_Permissive):
    url: str
    weight: int | None = None
    preservePath: bool | None = None


class HealthCheck(_Permissive):
    scheme: str | None = None
    mode: str | None = None
    path: str | None = None
    method: str | None = None
    status: int | None = None
    port: int | None = None
    interval: str | None = None
    unhealthyInterval: str | None = None
    timeout: str | None = None
    hostname: str | None = None
    followRedirects: bool | None = None
    headers: dict[str, str] | None = None


class PassiveHealthCheck(_Permissive):
    failureWindow: str | None = None
    maxFailedAttempts: int | None = None


class ResponseForwarding(_Permissive):
    flushInterval: str | None = None


class LoadBalancer(_Permissive):
    servers: list[LbServer] = Field(min_length=1)
    sticky: Sticky | None = None
    strategy: str | None = None
    healthCheck: HealthCheck | None = None
    passiveHealthCheck: PassiveHealthCheck | None = None
    passHostHeader: bool | None = None
    responseForwarding: ResponseForwarding | None = None
    serversTransport: str | None = None


class ServiceRef(_Permissive):
    name: str
    weight: int | None = None


class Weighted(_Permissive):
    services: list[ServiceRef] | None = None
    sticky: Sticky | None = None
    healthCheck: dict | None = None


class MirrorRef(_Permissive):
    name: str
    percent: int | None = None


class Mirroring(_Permissive):
    service: str
    mirrorBody: bool | None = None
    maxBodySize: int | None = None
    mirrors: list[MirrorRef] | None = None
    healthCheck: dict | None = None


class Failover(_Permissive):
    service: str
    fallback: str
    healthCheck: dict | None = None


class HttpService(_Permissive):
    loadBalancer: LoadBalancer | None = None
    weighted: Weighted | None = None
    mirroring: Mirroring | None = None
    failover: Failover | None = None
    highestRandomWeight: Weighted | None = None


# ---------- TCP ----------

class TcpRouterTls(_Permissive):
    passthrough: bool | None = None
    options: str | None = None
    certResolver: str | None = None
    domains: list[TlsDomain] | None = None


class TcpRouter(_Permissive):
    rule: str = Field(min_length=1)
    service: str = Field(min_length=1)
    entryPoints: list[str] | None = None
    middlewares: list[str] | None = None
    ruleSyntax: str | None = None
    priority: int | None = None
    tls: TcpRouterTls | None = None


class TcpLbServer(_Permissive):
    address: str
    tls: bool | None = None


class TcpLoadBalancer(_Permissive):
    servers: list[TcpLbServer] = Field(min_length=1)
    serversTransport: str | None = None
    proxyProtocol: dict | None = None
    terminationDelay: int | None = None


class TcpService(_Permissive):
    loadBalancer: TcpLoadBalancer | None = None
    weighted: Weighted | None = None


# ---------- UDP ----------

class UdpRouter(_Permissive):
    service: str = Field(min_length=1)
    entryPoints: list[str] | None = None


class UdpLbServer(_Permissive):
    address: str


class UdpLoadBalancer(_Permissive):
    servers: list[UdpLbServer] = Field(min_length=1)


class UdpService(_Permissive):
    loadBalancer: UdpLoadBalancer | None = None
    weighted: Weighted | None = None


# ---------- ServersTransports ----------

class CertKeyPair(_Permissive):
    certFile: str
    keyFile: str


class HttpServersTransport(_Permissive):
    serverName: str | None = None
    insecureSkipVerify: bool | None = None
    rootCAs: list[str] | None = None
    certificates: list[CertKeyPair] | None = None
    cipherSuites: list[str] | None = None
    minVersion: str | None = None
    maxVersion: str | None = None
    maxIdleConnsPerHost: int | None = None
    forwardingTimeouts: dict | None = None
    disableHTTP2: bool | None = None
    peerCertURI: str | None = None
    spiffe: dict | None = None


class TcpServersTransport(_Permissive):
    dialKeepAlive: str | None = None
    dialTimeout: str | None = None
    proxyProtocol: dict | None = None
    terminationDelay: str | None = None
    tls: dict | None = None


# ---------- TLS ----------

class TlsCertificate(_Permissive):
    # En providers KV, certFile/keyFile llevan el CONTENIDO PEM del certificado/clave.
    certFile: str = Field(min_length=1)
    keyFile: str = Field(min_length=1)
    stores: list[str] | None = None


class TlsClientAuth(_Permissive):
    caFiles: list[str] | None = None
    clientAuthType: str | None = None


class TlsOption(_Permissive):
    minVersion: str | None = None
    maxVersion: str | None = None
    cipherSuites: list[str] | None = None
    curvePreferences: list[str] | None = None
    clientAuth: TlsClientAuth | None = None
    sniStrict: bool | None = None
    alpnProtocols: list[str] | None = None
    disableSessionTickets: bool | None = None
    preferServerCipherSuites: bool | None = None


class TlsStore(_Permissive):
    defaultCertificate: CertKeyPair | None = None
    defaultGeneratedCert: dict | None = None


# ---------- Registro de kinds ----------
# kind -> (ruta de sección en el árbol dinámico, modelo, es_lista)
KINDS: dict[str, tuple[tuple[str, ...], type[BaseModel], bool]] = {
    "http_router": (("http", "routers"), HttpRouter, False),
    "http_service": (("http", "services"), HttpService, False),
    "http_middleware": (("http", "middlewares"), _Permissive, False),
    "http_serversTransport": (("http", "serversTransports"), HttpServersTransport, False),
    "tcp_router": (("tcp", "routers"), TcpRouter, False),
    "tcp_service": (("tcp", "services"), TcpService, False),
    "tcp_middleware": (("tcp", "middlewares"), _Permissive, False),
    "tcp_serversTransport": (("tcp", "serversTransports"), TcpServersTransport, False),
    "udp_router": (("udp", "routers"), UdpRouter, False),
    "udp_service": (("udp", "services"), UdpService, False),
    "tls_certificate": (("tls", "certificates"), TlsCertificate, True),
    "tls_option": (("tls", "options"), TlsOption, False),
    "tls_store": (("tls", "stores"), TlsStore, False),
}

# Tipos de middleware según la referencia v3.7 (ipWhiteList existe pero está
# deprecado en favor de ipAllowList).
HTTP_MIDDLEWARE_TYPES = [
    "addPrefix", "basicAuth", "buffering", "chain", "circuitBreaker", "compress",
    "contentType", "digestAuth", "errors", "forwardAuth", "grpcWeb", "headers",
    "ipAllowList", "ipWhiteList", "inFlightReq", "passTLSClientCert", "plugin",
    "rateLimit", "redirectRegex", "redirectScheme", "replacePath",
    "replacePathRegex", "retry", "stripPrefix", "stripPrefixRegex",
]

TCP_MIDDLEWARE_TYPES = ["ipAllowList", "ipWhiteList", "inFlightConn"]


def validate_config(kind: str, config: dict) -> dict:
    """Valida y normaliza la config JSON de un objeto según su kind."""
    _, model, _ = KINDS[kind]

    if kind.endswith("_middleware"):
        if len(config) != 1:
            raise ValueError(
                "Un middleware debe tener exactamente una clave raíz con su tipo "
                "(ej: {\"stripPrefix\": {\"prefixes\": [\"/api\"]}})"
            )
        mw_type = next(iter(config))
        valid_types = HTTP_MIDDLEWARE_TYPES if kind == "http_middleware" else TCP_MIDDLEWARE_TYPES
        if mw_type not in valid_types:
            raise ValueError(
                f"Tipo de middleware desconocido '{mw_type}'. Válidos: {', '.join(valid_types)}"
            )
        if not isinstance(config[mw_type], dict):
            raise ValueError(f"La config de '{mw_type}' debe ser un objeto JSON")

    validated = model.model_validate(config)
    normalized = validated.model_dump(exclude_none=True)

    # Validación de parámetros (CIDR, duraciones, URLs, rules, catálogos TLS,
    # campos por tipo de middleware) para no publicar nada que rompa Traefik.
    from app.services.validators import validate_object

    errors = validate_object(kind, normalized)
    if errors:
        raise ValueError("; ".join(errors))
    return normalized
