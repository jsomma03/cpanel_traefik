"""Cliente de solo lectura de la API de Traefik (estado aplicado, salud, plugins)."""

import httpx


class TraefikAPI:
    def __init__(self, base_url: str, auth_type: str | None = None, credentials: str | None = None):
        auth = None
        headers: dict = {}
        if auth_type == "basic" and credentials and ":" in credentials:
            user, pwd = credentials.split(":", 1)
            auth = (user, pwd)
        elif auth_type == "bearer" and credentials:
            headers = {"Authorization": f"Bearer {credentials}"}
        self.client = httpx.Client(
            base_url=base_url.rstrip("/"),
            timeout=5,
            auth=auth,
            headers=headers if headers else None,
        )

    def _get(self, path: str):
        r = self.client.get(path)
        r.raise_for_status()
        return r.json()

    def overview(self) -> dict:
        return self._get("/api/overview")

    def version(self) -> dict:
        return self._get("/api/version")

    def entrypoints(self) -> list:
        return self._get("/api/entrypoints")

    def applied(self, section: str) -> list:
        """section: http/routers, http/services, http/middlewares, tcp/..., udp/..."""
        allowed = {
            "http/routers", "http/services", "http/middlewares",
            "tcp/routers", "tcp/services", "tcp/middlewares",
            "udp/routers", "udp/services",
        }
        if section not in allowed:
            raise ValueError(f"Sección inválida: {section}")
        return self._get(f"/api/{section}")

    def status(self) -> dict:
        """Resumen de salud: versión + overview, con manejo de instancia caída."""
        try:
            version = self.version()
            overview = self.overview()
            return {"reachable": True, "version": version.get("Version"), "overview": overview}
        except (httpx.HTTPError, ValueError) as exc:
            return {"reachable": False, "error": str(exc)}
