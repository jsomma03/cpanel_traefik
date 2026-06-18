# cPanel Traefik

Panel web (frontend + backend en Docker) para gestionar la **configuración dinámica de instancias Traefik v3**: routers/services/middlewares HTTP, TCP y UDP, TLS (certificados, options, stores), middlewares de plugins, métricas (Prometheus) y access logs (Loki/Promtail).

## Arquitectura

```
[Frontend React+AntD] ⇄ [Backend FastAPI] ⇄ PostgreSQL (fuente de verdad + versiones + usuarios)
                              │
                              ├─ publica config → Redis / Consul KV ← lee Traefik (provider KV, watch)
                              ├─ consulta → Prometheus (métricas)
                              ├─ consulta → Loki (access logs, vía Promtail)
                              └─ consulta → API de cada Traefik (estado aplicado)
```

La API de Traefik es de solo lectura: la config se entrega vía **provider KV** (Redis o Consul, elegible por instancia). El flujo es: editar en el panel → se guarda en PostgreSQL → **Publicar** serializa al formato KV (`traefik/http/routers/<n>/rule`) y lo escribe en el KV de la instancia → Traefik lo aplica al instante sin reiniciar.

## Arranque rápido

```bash
cp .env.example .env       # ajustar JWT_SECRET y ADMIN_PASSWORD
docker compose up -d --build
```

- Panel: http://localhost (login: `admin` / `admin` por defecto)
- Traefik de ejemplo: http://localhost:8080 (tráfico) · http://localhost:8081 (dashboard/API)

### Probar el ciclo completo

1. En **Instancias** → "Nueva instancia" (los valores por defecto ya apuntan al Traefik del compose: API `http://traefik:8081`, KV redis `redis:6379`, prefijo `traefik`).
2. En **HTTP → Services**: crear `whoami-svc` con la plantilla (apunta a `http://whoami:80`).
3. En **HTTP → Routers**: crear `whoami` con rule `PathPrefix(`/whoami`)`, service `whoami-svc`, entryPoint `web`.
4. En **Publicar**: revisar el diff y publicar.
5. `curl http://localhost:8080/whoami` → responde el contenedor whoami vía Traefik.
6. Generar tráfico y ver **Métricas** (Prometheus) y **Logs** (Loki/Promtail).
7. Editar, ver diff, publicar, y probar **Rollback** desde el historial.

## Conectar instancias Traefik propias

En la config **estática** de cada Traefik, declarar el provider KV apuntando al Redis/Consul que gestione el panel (ver `traefik/traefik.yml` como referencia):

```yaml
providers:
  redis:               # o consul
    endpoints: ["mi-redis:6379"]
    rootKey: traefik   # debe coincidir con el prefijo de la instancia en el panel
```

Para métricas/logs: habilitar `metrics.prometheus` (y scrapearlo desde el Prometheus configurado en la instancia con label `instance_name`) y `accessLog` en formato JSON enviado con Promtail a Loki con labels `job=traefik` e `instance_name=<nombre>`.

**Redis**: requiere `notify-keyspace-events KEA` para que Traefik detecte cambios al instante.

**Plugins**: la instalación de plugins es config estática de Traefik (`experimental.plugins`); el panel gestiona los middlewares `plugin.<nombre>` que los usan (sección HTTP → Plugins).

**Certificados TLS**: en providers KV, `certFile`/`keyFile` llevan el **contenido PEM**, no rutas de archivo.

## Validación y relaciones

Los esquemas siguen la [referencia de configuración dinámica de Traefik v3.7](https://github.com/traefik/traefik/blob/v3.7/docs/content/reference/dynamic-configuration/file.yaml). Antes de publicar se valida el grafo de referencias completo (las cross-provider con `@` se omiten):

- router → service, middlewares y `tls.options`
- service `loadBalancer` → `serversTransport`; `weighted`/`highestRandomWeight`/`mirroring`/`failover` → services referenciados
- middleware `chain` → middlewares; `errors` → service
- certificado TLS → stores

Los formularios de routers ofrecen selects poblados con los objetos existentes de la instancia (services, middlewares, TLS options y entryPoints reales leídos de la API), con modo JSON para opciones avanzadas. Los middlewares se crean eligiendo el tipo (lista oficial v3.7) con plantilla precargada por tipo.

## Seguridad en profundidad (instancia `traefiksec`)

El compose incluye una instancia Traefik **endurecida** (`traefiksec`, puertos 8094/8095, Redis rootKey `traefiksec`) con tres capas declaradas en `traefik/traefik-secure.yml`:

| Capa | Plugin | Qué hace |
|---|---|---|
| 1. GeoBlock | `github.com/PascalMinder/geoblock` | Geofence por país (ISO alfa-2, API geojs.io con caché) |
| 2. Coraza WAF | `github.com/jcchavezs/coraza-http-wasm-traefik` | OWASP Core Rule Set embebido (SQLi, XSS, RCE…) |
| 3. CrowdSec | `github.com/maxlerebourg/crowdsec-bouncer-traefik-plugin` | Reputación de IP + detección por comportamiento (servicio `crowdsec` analiza los access logs) |

Puesta en marcha:

1. En `.env`: setear `CROWDSEC_BOUNCER_KEY` (o generar con `docker exec crowdsec cscli bouncers add traefik`).
2. `docker compose up -d crowdsec traefiksec` — los plugins se descargan de plugins.traefik.io al arrancar (**requiere internet**).
3. Crear la instancia en el panel: API `http://traefiksec:8081`, KV redis `redis:6379`, prefijo `traefiksec`, labels Prometheus/Loki `traefiksec`.
4. En **HTTP → Middlewares** crear tres middlewares tipo `plugin` usando los **presets de seguridad** (GeoBlock / Coraza WAF / CrowdSec bouncer). En el bouncer, `crowdsecLapiKey` debe ser igual a `CROWDSEC_BOUNCER_KEY`.
5. Crear un middleware `chain` (p. ej. `security-chain`) con los tres en orden: geoblock → bouncer → WAF, y asignarlo a los routers. Publicar.

Verificar: requests desde país no permitido → 403 (GeoBlock); `curl "http://localhost:8094/whoami?q=<script>alert(1)</script>"` → 403 (CRS); `docker exec crowdsec cscli decisions add --ip <tu-ip>` → 403 (bouncer). Decisiones: `docker exec crowdsec cscli decisions list`.

## Notas

- El esquema de base se crea automáticamente al arrancar el backend (`create_all`) y se siembra el usuario `ADMIN_USERNAME`/`ADMIN_PASSWORD`.
- El historial de publicaciones guarda un snapshot completo por publicación; el rollback reescribe el KV con ese snapshot (no modifica lo guardado en el panel).
- API docs del backend: http://localhost/api/docs
