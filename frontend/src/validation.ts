/** Validación en el formulario (espejo liviano de los validadores del backend).
 *  El backend revalida todo al guardar y al publicar. */

import { CIDR_RE } from './kinds'

export const HTTP_MATCHERS = [
  'Host', 'HostRegexp', 'Path', 'PathPrefix', 'PathRegexp',
  'Header', 'HeaderRegexp', 'Method', 'Query', 'QueryRegexp', 'ClientIP',
]
export const TCP_MATCHERS = ['HostSNI', 'HostSNIRegexp', 'ClientIP', 'ALPN']

const URL_RE = /^(https?|h2c):\/\/[^\s:/]+(:\d{1,5})?(\/.*)?$/
const HOSTPORT_RE = /^(\[[0-9a-fA-F:]+\]|[^\s:]+):\d{1,5}$/
const STATUS_RANGE_RE = /^[1-5]\d{2}(-[1-5]\d{2})?$/

export function validateRule(rule: string, proto: string): string[] {
  const errors: string[] = []
  if (!rule.trim()) return ['la rule es requerida']
  if ((rule.match(/`/g) ?? []).length % 2 !== 0) errors.push('backticks (`) sin balancear')
  if ((rule.match(/\(/g) ?? []).length !== (rule.match(/\)/g) ?? []).length)
    errors.push('paréntesis sin balancear')
  const matchers = proto === 'tcp' ? TCP_MATCHERS : HTTP_MATCHERS
  for (const m of rule.matchAll(/([A-Za-z]+)\s*\(/g)) {
    if (!matchers.includes(m[1]))
      errors.push(`matcher '${m[1]}' no existe para ${proto.toUpperCase()}`)
  }
  if (/\(\s*`\s*`\s*\)/.test(rule)) errors.push('hay un matcher con valor vacío')
  return errors
}

export function validateObject(kind: string, cfg: Record<string, any>): string[] {
  const e: string[] = []
  const proto = kind.split('_')[0]

  if (kind.endsWith('_router')) {
    if (!cfg.service?.trim?.()) e.push('el router necesita un service')
    if (proto !== 'udp') e.push(...validateRule(cfg.rule ?? '', proto))
    const tls = cfg.tls
    if (tls && Array.isArray(tls.domains)) {
      for (const d of tls.domains) if (!d?.main) e.push('TLS domains: cada entrada requiere un dominio main')
    }
  }

  if (kind.endsWith('_service')) {
    const lb = cfg.loadBalancer
    if (lb) {
      const servers = lb.servers ?? []
      if (!servers.length) e.push('loadBalancer necesita al menos un server')
      for (const s of servers) {
        if (proto === 'http' && !URL_RE.test(s.url ?? ''))
          e.push(`server '${s.url || '(vacío)'}': URL inválida (http/https/h2c + host + puerto)`)
        if (proto !== 'http' && !HOSTPORT_RE.test(s.address ?? ''))
          e.push(`server '${s.address || '(vacío)'}': address inválida (host:puerto)`)
      }
    }
    for (const variant of ['weighted', 'highestRandomWeight'] as const) {
      for (const s of cfg[variant]?.services ?? []) if (!s.name) e.push(`${variant}: falta el nombre de un service`)
      if (cfg[variant] && !(cfg[variant].services ?? []).length) e.push(`${variant}: agregá al menos un service`)
    }
    if (cfg.failover) {
      if (!cfg.failover.service) e.push('failover: falta el service principal')
      if (!cfg.failover.fallback) e.push('failover: falta el fallback')
    }
    if (cfg.mirroring && !cfg.mirroring.service) e.push('mirroring: falta el service principal')
  }

  if (kind.endsWith('_middleware')) {
    const type = Object.keys(cfg)[0]
    const conf = (cfg[type] ?? {}) as Record<string, any>
    if (!type) e.push('elegí un tipo de middleware')
    else if (['ipAllowList', 'ipWhiteList'].includes(type)) {
      if (!(conf.sourceRange ?? []).length) e.push(`${type}: agregá al menos una IP/CIDR`)
      for (const r of conf.sourceRange ?? []) if (!CIDR_RE.test(r)) e.push(`${type}: '${r}' no es IP/CIDR válida`)
    } else if (type === 'rateLimit' && conf.average === undefined) e.push('rateLimit: average es requerido')
    else if (type === 'stripPrefix' && !(conf.prefixes ?? []).length) e.push('stripPrefix: agregá al menos un prefijo')
    else if (type === 'chain' && !(conf.middlewares ?? []).length) e.push('chain: agregá al menos un middleware')
    else if (type === 'errors') {
      if (!(conf.status ?? []).length) e.push('errors: agregá códigos de estado')
      for (const s of conf.status ?? []) if (!STATUS_RANGE_RE.test(String(s))) e.push(`errors: status '${s}' inválido`)
      if (!conf.service) e.push('errors: falta el service de páginas de error')
    } else if (type === 'forwardAuth' && !/^https?:\/\//.test(conf.address ?? ''))
      e.push('forwardAuth: address debe ser una URL http(s)')
    else if (['basicAuth', 'digestAuth'].includes(type) && !(conf.users ?? []).length && !conf.usersFile)
      e.push(`${type}: agregá al menos un usuario`)
    else if (type === 'plugin') {
      const name = Object.keys(conf)[0]
      if (!name) e.push('plugin: falta el nombre del plugin')
    }
  }

  if (kind === 'tls_certificate') {
    if (!String(cfg.certFile ?? '').includes('-----BEGIN')) e.push('falta el certificado PEM')
    if (!String(cfg.keyFile ?? '').includes('-----BEGIN')) e.push('falta la clave privada PEM')
  }

  return e
}
