"""Validación de parámetros de la configuración dinámica de Traefik v3.7.

Objetivo: que nada llegue al KV con un formato que Traefik no pueda aplicar.
Cada función devuelve una lista de errores legibles (vacía = válido).
Se ejecutan al guardar cada objeto y de nuevo al publicar (defensa en profundidad).
"""

import ipaddress
import re
from urllib.parse import urlparse

# ---------- Catálogos (crypto/tls de Go, usados por Traefik) ----------

TLS_VERSIONS = ["VersionTLS10", "VersionTLS11", "VersionTLS12", "VersionTLS13"]

CLIENT_AUTH_TYPES = [
    "NoClientCert", "RequestClientCert", "RequireAnyClientCert",
    "VerifyClientCertIfGiven", "RequireAndVerifyClientCert",
]

CIPHER_SUITES = [
    # TLS 1.3
    "TLS_AES_128_GCM_SHA256", "TLS_AES_256_GCM_SHA384", "TLS_CHACHA20_POLY1305_SHA256",
    # TLS 1.0-1.2 ECDHE
    "TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256", "TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256",
    "TLS_ECDHE_ECDSA_WITH_AES_256_GCM_SHA384", "TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384",
    "TLS_ECDHE_ECDSA_WITH_CHACHA20_POLY1305_SHA256", "TLS_ECDHE_RSA_WITH_CHACHA20_POLY1305_SHA256",
    "TLS_ECDHE_ECDSA_WITH_AES_128_CBC_SHA", "TLS_ECDHE_RSA_WITH_AES_128_CBC_SHA",
    "TLS_ECDHE_ECDSA_WITH_AES_256_CBC_SHA", "TLS_ECDHE_RSA_WITH_AES_256_CBC_SHA",
    # RSA legacy
    "TLS_RSA_WITH_AES_128_GCM_SHA256", "TLS_RSA_WITH_AES_256_GCM_SHA384",
    "TLS_RSA_WITH_AES_128_CBC_SHA", "TLS_RSA_WITH_AES_256_CBC_SHA",
    "TLS_RSA_WITH_3DES_EDE_CBC_SHA", "TLS_ECDHE_RSA_WITH_3DES_EDE_CBC_SHA",
]

CURVES = ["CurveP256", "CurveP384", "CurveP521", "X25519"]

HTTP_MATCHERS = [
    "Header", "HeaderRegexp", "Host", "HostRegexp", "Method",
    "Path", "PathPrefix", "PathRegexp", "Query", "QueryRegexp", "ClientIP",
]
TCP_MATCHERS = ["HostSNI", "HostSNIRegexp", "ClientIP", "ALPN"]

LB_STRATEGIES = ["wrr", "p2c"]
REDIRECT_SCHEMES = ["http", "https"]
SAMESITE = ["none", "lax", "strict"]

# Duración estilo Go: "10s", "1m30s", "100ms" o entero (segundos)
_DURATION_RE = re.compile(r"^(\d+(\.\d+)?(ns|us|µs|ms|s|m|h))+$")
_STATUS_RANGE_RE = re.compile(r"^[1-5]\d{2}(-[1-5]\d{2})?$")
_MATCHER_RE = re.compile(r"([A-Za-z]+)\s*\(")


# ---------- Primitivas ----------

def is_duration(value) -> bool:
    if isinstance(value, (int, float)):
        return value >= 0
    return isinstance(value, str) and bool(_DURATION_RE.match(value))


def is_ip_or_cidr(value: str) -> bool:
    try:
        if "/" in str(value):
            ipaddress.ip_network(value, strict=False)
        else:
            ipaddress.ip_address(value)
        return True
    except ValueError:
        return False


def is_port(value) -> bool:
    try:
        return 1 <= int(value) <= 65535
    except (TypeError, ValueError):
        return False


def is_http_url(value: str) -> bool:
    """URL de server HTTP: http/https/h2c con host (puerto opcional)."""
    try:
        p = urlparse(str(value))
    except ValueError:
        return False
    if p.scheme not in ("http", "https", "h2c") or not p.hostname:
        return False
    if p.port is not None and not is_port(p.port):
        return False
    return True


def is_host_port(value: str) -> bool:
    """address de TCP/UDP: host:puerto (soporta [ipv6]:puerto)."""
    value = str(value)
    if value.startswith("["):
        m = re.match(r"^\[(.+)\]:(\d+)$", value)
        if not m:
            return False
        try:
            ipaddress.ip_address(m.group(1))
        except ValueError:
            return False
        return is_port(m.group(2))
    host, sep, port = value.rpartition(":")
    return bool(sep) and bool(host) and is_port(port)


def is_int(value, minimum=None, maximum=None) -> bool:
    if isinstance(value, bool) or not isinstance(value, int):
        return False
    if minimum is not None and value < minimum:
        return False
    if maximum is not None and value > maximum:
        return False
    return True


def regex_compiles(value: str) -> bool:
    try:
        re.compile(str(value))
        return True
    except re.error:
        return False


def validate_rule(rule: str, proto: str) -> list[str]:
    """Valida sintaxis básica de la rule: backticks/paréntesis balanceados y
    matchers conocidos del protocolo."""
    errors = []
    if rule.count("`") % 2 != 0:
        errors.append("rule: backticks (`) sin balancear")
    if rule.count("(") != rule.count(")"):
        errors.append("rule: paréntesis sin balancear")
    matchers = HTTP_MATCHERS if proto == "http" else TCP_MATCHERS
    for m in _MATCHER_RE.findall(rule):
        if m not in matchers:
            errors.append(f"rule: matcher '{m}' no existe para {proto} (válidos: {', '.join(matchers)})")
    return errors


# ---------- Middlewares HTTP/TCP: validación por tipo ----------

def _v_source_range(conf: dict, errors: list[str], prefix: str):
    ranges = conf.get("sourceRange")
    if not isinstance(ranges, list) or not ranges:
        errors.append(f"{prefix}: sourceRange debe ser una lista no vacía de IPs/CIDRs")
        return
    for r in ranges:
        if not is_ip_or_cidr(r):
            errors.append(f"{prefix}: '{r}' no es una IP ni un CIDR válido")


def validate_middleware_config(mw_type: str, conf: dict) -> list[str]:
    e: list[str] = []
    p = mw_type

    if mw_type in ("ipAllowList", "ipWhiteList"):
        _v_source_range(conf, e, p)
        rsc = conf.get("rejectStatusCode")
        if rsc is not None and not is_int(rsc, 100, 599):
            e.append(f"{p}: rejectStatusCode debe ser un entero 100-599")

    elif mw_type == "rateLimit":
        for field in ("average", "burst"):
            if field in conf and not is_int(conf[field], 0):
                e.append(f"{p}: {field} debe ser un entero ≥ 0")
        if "period" in conf and not is_duration(conf["period"]):
            e.append(f"{p}: period debe ser una duración (ej: 1s, 500ms, 1m)")

    elif mw_type in ("inFlightReq", "inFlightConn"):
        if not is_int(conf.get("amount"), 1):
            e.append(f"{p}: amount debe ser un entero ≥ 1")

    elif mw_type == "stripPrefix":
        prefixes = conf.get("prefixes")
        if not isinstance(prefixes, list) or not prefixes:
            e.append(f"{p}: prefixes debe ser una lista no vacía")
        else:
            for pref in prefixes:
                if not str(pref).startswith("/"):
                    e.append(f"{p}: el prefijo '{pref}' debe empezar con /")

    elif mw_type == "addPrefix":
        if not str(conf.get("prefix", "")).startswith("/"):
            e.append(f"{p}: prefix debe empezar con /")

    elif mw_type == "replacePath":
        if not str(conf.get("path", "")).startswith("/"):
            e.append(f"{p}: path debe empezar con /")

    elif mw_type in ("stripPrefixRegex",):
        for rx in conf.get("regex") or []:
            if not regex_compiles(rx):
                e.append(f"{p}: regex inválida '{rx}'")

    elif mw_type in ("redirectRegex", "replacePathRegex"):
        if not regex_compiles(conf.get("regex", "")):
            e.append(f"{p}: regex inválida")
        if not conf.get("replacement"):
            e.append(f"{p}: replacement es requerido")

    elif mw_type == "redirectScheme":
        if conf.get("scheme") not in REDIRECT_SCHEMES:
            e.append(f"{p}: scheme debe ser http o https")
        port = conf.get("port")
        if port is not None and not is_port(port):
            e.append(f"{p}: port inválido")

    elif mw_type == "retry":
        if not is_int(conf.get("attempts"), 1):
            e.append(f"{p}: attempts debe ser un entero ≥ 1")
        if "initialInterval" in conf and not is_duration(conf["initialInterval"]):
            e.append(f"{p}: initialInterval debe ser una duración")

    elif mw_type == "circuitBreaker":
        if not conf.get("expression"):
            e.append(f"{p}: expression es requerida")
        for field in ("checkPeriod", "fallbackDuration", "recoveryDuration"):
            if field in conf and not is_duration(conf[field]):
                e.append(f"{p}: {field} debe ser una duración")
        if "responseCode" in conf and not is_int(conf["responseCode"], 100, 599):
            e.append(f"{p}: responseCode debe ser 100-599")

    elif mw_type == "buffering":
        for field in ("maxRequestBodyBytes", "memRequestBodyBytes",
                      "maxResponseBodyBytes", "memResponseBodyBytes"):
            if field in conf and not is_int(conf[field], 0):
                e.append(f"{p}: {field} debe ser un entero ≥ 0")

    elif mw_type == "compress":
        if "minResponseBodyBytes" in conf and not is_int(conf["minResponseBodyBytes"], 0):
            e.append(f"{p}: minResponseBodyBytes debe ser un entero ≥ 0")

    elif mw_type == "errors":
        statuses = conf.get("status")
        if not isinstance(statuses, list) or not statuses:
            e.append(f"{p}: status debe ser una lista (ej: [\"500-599\", \"404\"])")
        else:
            for s in statuses:
                if not _STATUS_RANGE_RE.match(str(s)):
                    e.append(f"{p}: status '{s}' inválido (formato: 404 o 500-599)")
        if not conf.get("service"):
            e.append(f"{p}: service es requerido")

    elif mw_type in ("basicAuth", "digestAuth"):
        users = conf.get("users")
        if users is not None:
            if not isinstance(users, list):
                e.append(f"{p}: users debe ser una lista")
            else:
                for u in users:
                    if ":" not in str(u):
                        e.append(f"{p}: el usuario '{u}' debe tener formato usuario:hash")
        if not users and not conf.get("usersFile"):
            e.append(f"{p}: se requiere users o usersFile")

    elif mw_type == "forwardAuth":
        addr = conf.get("address", "")
        if not (str(addr).startswith("http://") or str(addr).startswith("https://")):
            e.append(f"{p}: address debe ser una URL http(s)")

    elif mw_type == "headers":
        for field in ("stsSeconds", "accessControlMaxAge"):
            if field in conf and not is_int(conf[field], 0):
                e.append(f"{p}: {field} debe ser un entero ≥ 0")
        for field in ("customRequestHeaders", "customResponseHeaders", "sslProxyHeaders"):
            val = conf.get(field)
            if val is not None and (
                not isinstance(val, dict)
                or not all(isinstance(k, str) and isinstance(v, str) for k, v in val.items())
            ):
                e.append(f"{p}: {field} debe ser un objeto nombre→valor (strings)")

    elif mw_type == "chain":
        if not conf.get("middlewares"):
            e.append(f"{p}: middlewares debe ser una lista no vacía")

    elif mw_type == "grpcWeb":
        if not isinstance(conf.get("allowOrigins"), list) or not conf["allowOrigins"]:
            e.append(f"{p}: allowOrigins debe ser una lista no vacía")

    elif mw_type == "plugin":
        if not isinstance(conf, dict) or len(conf) != 1:
            e.append(f"{p}: debe tener exactamente una clave con el nombre del plugin")
        elif not isinstance(next(iter(conf.values())), dict):
            e.append(f"{p}: la config del plugin debe ser un objeto JSON")

    # contentType / passTLSClientCert / etc.: sin parámetros críticos que validar
    return e


# ---------- Routers ----------

def validate_router_config(kind: str, cfg: dict) -> list[str]:
    e: list[str] = []
    proto = kind.split("_")[0]

    if proto != "udp":
        rule = cfg.get("rule", "")
        e += validate_rule(rule, proto)
        if "priority" in cfg and not is_int(cfg["priority"], 0):
            e.append("priority debe ser un entero ≥ 0")
        tls = cfg.get("tls")
        if isinstance(tls, dict):
            for d in tls.get("domains") or []:
                if not d.get("main"):
                    e.append("tls.domains: cada dominio requiere 'main'")

    eps = cfg.get("entryPoints")
    if eps is not None and (not isinstance(eps, list) or not all(isinstance(x, str) and x for x in eps)):
        e.append("entryPoints debe ser una lista de nombres")
    return e


# ---------- Services ----------

def _v_sticky(sticky: dict, e: list[str]):
    cookie = (sticky or {}).get("cookie") or {}
    if "sameSite" in cookie and str(cookie["sameSite"]).lower() not in SAMESITE:
        e.append(f"sticky.cookie.sameSite debe ser uno de: {', '.join(SAMESITE)}")
    if "maxAge" in cookie and not is_int(cookie["maxAge"]):
        e.append("sticky.cookie.maxAge debe ser un entero")


def _v_service_refs(items, e: list[str], ctx: str):
    for ref in items or []:
        if not ref.get("name"):
            e.append(f"{ctx}: cada service requiere 'name'")
        if "weight" in ref and not is_int(ref["weight"], 0):
            e.append(f"{ctx}: weight de '{ref.get('name')}' debe ser un entero ≥ 0")


def validate_service_config(kind: str, cfg: dict) -> list[str]:
    e: list[str] = []
    proto = kind.split("_")[0]

    lb = cfg.get("loadBalancer")
    if isinstance(lb, dict):
        for s in lb.get("servers") or []:
            if proto == "http":
                url = s.get("url", "")
                if not is_http_url(url):
                    e.append(f"loadBalancer: URL inválida '{url}' (esquema http/https/h2c + host[:puerto])")
            else:
                addr = s.get("address", "")
                if not is_host_port(addr):
                    e.append(f"loadBalancer: address inválida '{addr}' (formato host:puerto)")
            if "weight" in s and not is_int(s["weight"], 0):
                e.append(f"loadBalancer: weight inválido en '{s.get('url') or s.get('address')}'")

        if proto == "http":
            if "strategy" in lb and lb["strategy"] not in LB_STRATEGIES:
                e.append(f"loadBalancer.strategy debe ser uno de: {', '.join(LB_STRATEGIES)}")
            hc = lb.get("healthCheck")
            if isinstance(hc, dict):
                for field in ("interval", "unhealthyInterval", "timeout"):
                    if field in hc and not is_duration(hc[field]):
                        e.append(f"healthCheck.{field} debe ser una duración (ej: 10s)")
                if "status" in hc and not is_int(hc["status"], 100, 599):
                    e.append("healthCheck.status debe ser 100-599")
                if "port" in hc and not is_port(hc["port"]):
                    e.append("healthCheck.port inválido")
                path = hc.get("path")
                if path is not None and not str(path).startswith("/"):
                    e.append("healthCheck.path debe empezar con /")
            _v_sticky(lb.get("sticky"), e)

        if proto == "tcp":
            ppv = (lb.get("proxyProtocol") or {}).get("version")
            if ppv is not None and ppv not in (1, 2):
                e.append("proxyProtocol.version debe ser 1 o 2")

    for variant in ("weighted", "highestRandomWeight"):
        block = cfg.get(variant)
        if isinstance(block, dict):
            _v_service_refs(block.get("services"), e, variant)
            _v_sticky(block.get("sticky"), e)

    mirroring = cfg.get("mirroring")
    if isinstance(mirroring, dict):
        for m in mirroring.get("mirrors") or []:
            if "percent" in m and not is_int(m["percent"], 0, 100):
                e.append(f"mirroring: percent de '{m.get('name')}' debe ser 0-100")
        if "maxBodySize" in mirroring and not is_int(mirroring["maxBodySize"], -1):
            e.append("mirroring.maxBodySize debe ser un entero ≥ -1")

    return e


# ---------- TLS ----------

def validate_tls_option_config(cfg: dict) -> list[str]:
    e: list[str] = []
    for field in ("minVersion", "maxVersion"):
        if field in cfg and cfg[field] not in TLS_VERSIONS:
            e.append(f"{field} debe ser uno de: {', '.join(TLS_VERSIONS)}")
    for cs in cfg.get("cipherSuites") or []:
        if cs not in CIPHER_SUITES:
            e.append(f"cipherSuite desconocida: '{cs}'")
    for c in cfg.get("curvePreferences") or []:
        if c not in CURVES:
            e.append(f"curve desconocida: '{c}' (válidas: {', '.join(CURVES)})")
    ca = cfg.get("clientAuth")
    if isinstance(ca, dict):
        cat = ca.get("clientAuthType")
        if cat is not None and cat not in CLIENT_AUTH_TYPES:
            e.append(f"clientAuthType debe ser uno de: {', '.join(CLIENT_AUTH_TYPES)}")
        if cat in ("RequireAndVerifyClientCert", "VerifyClientCertIfGiven") and not ca.get("caFiles"):
            e.append(f"clientAuth: '{cat}' requiere caFiles")
    return e


def validate_certificate_config(cfg: dict) -> list[str]:
    """Valida que el PEM parsee y que la clave corresponda al certificado."""
    from app.services.tls_inspect import inspect_certificate

    result = inspect_certificate(cfg.get("certFile", ""), cfg.get("keyFile", ""))
    e = list(result["errors"])
    if result.get("key_match") is False:
        e.append("la clave privada NO corresponde al certificado")
    if result.get("expired"):
        e.append(f"el certificado está vencido (expiró {result.get('not_after')})")
    return e


# ---------- Punto de entrada ----------

def validate_object(kind: str, cfg: dict) -> list[str]:
    """Validación de parámetros según el kind. Devuelve lista de errores."""
    if kind.endswith("_router"):
        return validate_router_config(kind, cfg)
    if kind.endswith("_service"):
        return validate_service_config(kind, cfg)
    if kind.endswith("_middleware"):
        mw_type = next(iter(cfg), None)
        if mw_type:
            return validate_middleware_config(mw_type, cfg[mw_type] if isinstance(cfg[mw_type], dict) else {})
        return []
    if kind == "tls_option":
        return validate_tls_option_config(cfg)
    if kind == "tls_certificate":
        return validate_certificate_config(cfg)
    return []
