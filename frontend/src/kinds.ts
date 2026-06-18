export interface KindPage {
  kind: string
  title: string
  description: string
  template: Record<string, unknown>
}

const T = (kind: string, title: string, description: string, template: Record<string, unknown>): KindPage => ({
  kind, title, description, template,
})

/** Sub-pestañas por protocolo según la doc Traefik v3.7 */
export const PROTOCOL_TABS: Record<string, { tab: string; page: KindPage }[]> = {
  http: [
    { tab: 'Routers', page: T('http_router', 'HTTP Routers', 'Match de requests (rule) hacia services, aplicando middlewares en orden.', { rule: '', service: '', entryPoints: [] }) },
    { tab: 'Services', page: T('http_service', 'HTTP Services', 'Pools de backends: loadBalancer, weighted, mirroring o failover.', { loadBalancer: { servers: [{ url: 'http://10.0.0.1:80' }], passHostHeader: true } }) },
    { tab: 'Middlewares', page: T('http_middleware', 'HTTP Middlewares', 'Modifican requests/responses. La config es parametrizada según el tipo.', { stripPrefix: { prefixes: ['/api'] } }) },
    { tab: 'ServersTransports', page: T('http_serversTransport', 'HTTP ServersTransports', 'Transporte hacia backends: TLS, timeouts, HTTP/2. Referenciados desde loadBalancer.serversTransport.', { insecureSkipVerify: false, maxIdleConnsPerHost: 200 }) },
  ],
  tcp: [
    { tab: 'Routers', page: T('tcp_router', 'TCP Routers', 'Rules HostSNI/ClientIP. TLS con terminación o passthrough.', { rule: 'HostSNI(`*`)', service: '', entryPoints: [] }) },
    { tab: 'Services', page: T('tcp_service', 'TCP Services', 'Backends TCP con direcciones host:puerto.', { loadBalancer: { servers: [{ address: '10.0.0.1:5432' }] } }) },
    { tab: 'Middlewares', page: T('tcp_middleware', 'TCP Middlewares', 'Solo ipAllowList e inFlightConn en v3.7.', { ipAllowList: { sourceRange: ['10.0.0.0/8'] } }) },
    { tab: 'ServersTransports', page: T('tcp_serversTransport', 'TCP ServersTransports', 'Keep-alive, dial timeout, proxyProtocol y TLS hacia backends.', { dialTimeout: '30s', dialKeepAlive: '15s' }) },
  ],
  udp: [
    { tab: 'Routers', page: T('udp_router', 'UDP Routers', 'Sin rules, middlewares ni TLS: solo entry points → service.', { service: '', entryPoints: [] }) },
    { tab: 'Services', page: T('udp_service', 'UDP Services', 'Backends UDP con direcciones host:puerto.', { loadBalancer: { servers: [{ address: '10.0.0.1:514' }] } }) },
  ],
  tls: [
    { tab: 'Certificates', page: T('tls_certificate', 'Certificados TLS', 'Subí los PEM: dominios y vencimiento se detectan automáticamente. El contenido se publica al KV.', { certFile: '', keyFile: '' }) },
    { tab: 'Options', page: T('tls_option', 'TLS Options', 'Referenciables desde routers (tls.options): versiones, ciphers, mTLS, ALPN.', { minVersion: 'VersionTLS12', sniStrict: true }) },
    { tab: 'Stores', page: T('tls_store', 'TLS Stores', 'Traefik solo usa el store "default" (certificado por defecto).', { defaultCertificate: { certFile: '', keyFile: '' } }) },
  ],
}

export const PROTOCOL_LABEL: Record<string, string> = { http: 'HTTP', tcp: 'TCP', udp: 'UDP', tls: 'TLS' }

/** Plantillas por tipo de middleware (referencia v3.7) — base para el formulario tipado */
export const HTTP_MW_TEMPLATES: Record<string, Record<string, unknown>> = {
  addPrefix: { prefix: '/foo' },
  basicAuth: { users: [] },
  buffering: { maxRequestBodyBytes: 2000000 },
  chain: { middlewares: [] },
  circuitBreaker: { expression: 'NetworkErrorRatio() > 0.30' },
  compress: {},
  contentType: { autoDetect: true },
  digestAuth: { users: [] },
  errors: { status: ['500-599'], service: '', query: '/{status}.html' },
  forwardAuth: { address: '', trustForwardHeader: true },
  grpcWeb: { allowOrigins: ['*'] },
  headers: { customRequestHeaders: {}, customResponseHeaders: {} },
  ipAllowList: { sourceRange: [] },
  ipWhiteList: { sourceRange: [] },
  inFlightReq: { amount: 100 },
  passTLSClientCert: { pem: true },
  plugin: { 'mi-plugin': {} },
  rateLimit: { average: 100, burst: 200, period: '1s' },
  redirectRegex: { regex: '', replacement: '', permanent: true },
  redirectScheme: { scheme: 'https', permanent: true },
  replacePath: { path: '/' },
  replacePathRegex: { regex: '', replacement: '' },
  retry: { attempts: 3, initialInterval: '100ms' },
  stripPrefix: { prefixes: [] },
  stripPrefixRegex: { regex: [] },
}

/**
 * Presets de plugins de seguridad (deben estar declarados en experimental.plugins
 * de la config estática de la instancia — ver traefik/traefik-secure.yml).
 * El nombre de la clave raíz DEBE coincidir con el alias del plugin en la config estática.
 */
export const PLUGIN_PRESETS: Record<string, { label: string; hint: string; config: Record<string, unknown> }> = {
  geoblock: {
    label: 'GeoBlock (geofence por país)',
    hint: 'Permite solo países listados (códigos ISO 3166-1 alfa-2). Consulta geojs.io con caché.',
    config: {
      geoblock: {
        silentStartUp: false,
        allowLocalRequests: true,
        logLocalRequests: false,
        logAllowedRequests: false,
        logApiRequests: false,
        api: 'https://get.geojs.io/v1/ip/country/{ip}',
        apiTimeoutMs: 750,
        cacheSize: 25,
        forceMonthlyUpdate: true,
        allowUnknownCountries: false,
        unknownCountryApiResponse: 'nil',
        countries: ['AR'],
      },
    },
  },
  coraza: {
    label: 'Coraza WAF (OWASP CRS)',
    hint: 'WAF con Core Rule Set embebido. SecRuleEngine On = bloquea; DetectionOnly = solo loguea.',
    config: {
      coraza: {
        directives: [
          'Include @demo-conf',
          'Include @crs-setup-demo-conf',
          'Include @owasp_crs/*.conf',
          'SecRuleEngine On',
        ],
      },
    },
  },
  bouncer: {
    label: 'CrowdSec bouncer (reputación IP)',
    hint: 'Consulta decisiones del LAPI de CrowdSec. crowdsecLapiKey DEBE coincidir con CROWDSEC_BOUNCER_KEY (.env).',
    config: {
      bouncer: {
        enabled: true,
        crowdsecMode: 'live',
        crowdsecLapiScheme: 'http',
        crowdsecLapiHost: 'crowdsec:8080',
        crowdsecLapiKey: 'cambiame-bouncer-key',
      },
    },
  },
}

export const TCP_MW_TEMPLATES: Record<string, Record<string, unknown>> = {
  ipAllowList: { sourceRange: [] },
  ipWhiteList: { sourceRange: [] },
  inFlightConn: { amount: 10 },
}

export const CIDR_RE =
  /^([0-9]{1,3}\.){3}[0-9]{1,3}(\/\d{1,2})?$|^[0-9a-fA-F:]+(\/\d{1,3})?$/
