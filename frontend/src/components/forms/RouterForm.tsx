import { AutoComplete, Button, Col, Divider, Form, Input, InputNumber, Row, Segmented, Select, Space, Switch, Tag, Typography } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { refOptions, useEntrypoints, useRefs } from '../../api/hooks'
import { useInstances } from '../../state'
import { HTTP_MATCHERS, TCP_MATCHERS, validateRule } from '../../validation'
import { setKey } from './fields'

type Cfg = Record<string, any>

/** Matchers que reciben dos argumentos: nombre y valor (doc: rules-and-priority) */
const TWO_ARG = new Set(['Header', 'HeaderRegexp', 'Query', 'QueryRegexp'])

const PLACEHOLDERS: Record<string, string> = {
  Host: 'api.example.com (admite *.example.com)',
  HostRegexp: '^.+\\.example\\.com$',
  Path: '/productos',
  PathPrefix: '/api',
  PathRegexp: '^/api/v[0-9]+',
  Header: 'X-Api-Key, valor   (nombre, valor)',
  HeaderRegexp: 'X-Forwarded-Proto, ^https?$',
  Method: 'GET',
  Query: 'token, abc   (nombre, valor)',
  QueryRegexp: 'id, ^[0-9]+$',
  ClientIP: '10.0.0.0/8',
  HostSNI: 'mqtt.example.com (o * para cualquiera)',
  HostSNIRegexp: '^.+\\.example\\.com$',
  ALPN: 'h2',
}

interface MatcherRow {
  op: '&&' | '||'
  matcher: string
  value: string
}

function genRule(rows: MatcherRow[]): string {
  return rows
    .map((r, i) => {
      const args =
        TWO_ARG.has(r.matcher) && r.value.includes(',')
          ? r.value.split(',').slice(0, 2).map((s) => `\`${s.trim()}\``).join(', ')
          : `\`${r.value.trim()}\``
      const m = `${r.matcher}(${args})`
      return i === 0 ? m : ` ${r.op} ${m}`
    })
    .join('')
}

/** Quita paréntesis externos que envuelven toda la rule: (Host(`a`) || Host(`b`)) */
function stripOuterParens(rule: string): string {
  let s = rule.trim()
  while (s.startsWith('(') && s.endsWith(')')) {
    let depth = 0
    let wrapsAll = true
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '(') depth++
      else if (s[i] === ')') {
        depth--
        if (depth === 0 && i < s.length - 1) {
          wrapsAll = false
          break
        }
      }
    }
    if (!wrapsAll) break
    s = s.slice(1, -1).trim()
  }
  return s
}

/** Intenta descomponer la rule en filas simples; null si usa !, agrupación interna
 *  u otra sintaxis avanzada → modo manual. */
function parseRuleRows(rawRule: string): MatcherRow[] | null {
  const rule = stripOuterParens(rawRule)
  if (!rule.trim()) return []
  if (rule.includes('!')) return null
  const matcherRe = /^\s*([A-Za-z]+)\(\s*`([^`]*)`(?:\s*,\s*`([^`]*)`)?\s*\)\s*/
  let rest = rule
  let op: '&&' | '||' = '&&'
  const rows: MatcherRow[] = []
  while (rest.trim()) {
    const m = rest.match(matcherRe)
    if (!m) return null
    rows.push({ op, matcher: m[1], value: m[3] !== undefined ? `${m[2]}, ${m[3]}` : m[2] })
    rest = rest.slice(m[0].length)
    const opm = rest.match(/^\s*(&&|\|\|)\s*/)
    if (opm) {
      op = opm[1] as '&&' | '||'
      rest = rest.slice(opm[0].length)
    } else if (rest.trim()) return null
  }
  return rows
}

/** Editor de tls.domains (main + sans) — tiene precedencia sobre el Host de la rule
 *  para la generación ACME (doc: http/tls/overview). */
function DomainsEditor({ domains, onChange }: { domains: Cfg[]; onChange: (d: Cfg[] | undefined) => void }) {
  return (
    <Form.Item
      label="Dominios del certificado (opcional)"
      extra="Tiene precedencia sobre el Host de la rule. Usalo para wildcards (*.example.com requiere DNS challenge)."
    >
      {domains.map((d, i) => (
        <Space.Compact key={i} style={{ width: '100%', marginBottom: 6 }}>
          <Input
            style={{ width: '40%' }}
            value={d.main ?? ''}
            placeholder="main: example.com"
            onChange={(e) => onChange(domains.map((x, j) => (j === i ? { ...x, main: e.target.value } : x)))}
          />
          <Select
            mode="tags"
            style={{ width: '52%' }}
            value={d.sans ?? []}
            placeholder="sans: *.example.com"
            open={false}
            suffixIcon={null}
            onChange={(v: string[]) => onChange(domains.map((x, j) => (j === i ? { ...x, sans: v.length ? v : undefined } : x)))}
          />
          <Button onClick={() => onChange(domains.length === 1 ? undefined : domains.filter((_, j) => j !== i))}>✕</Button>
        </Space.Compact>
      ))}
      <Button size="small" onClick={() => onChange([...domains, { main: '' }])}>+ Agregar dominio</Button>
    </Form.Item>
  )
}

export function RouterForm({
  kind,
  cfg,
  onChange,
  isNew = false,
}: {
  kind: string
  cfg: Cfg
  onChange: (cfg: Cfg) => void
  isNew?: boolean
}) {
  const proto = kind.split('_')[0]
  const isUdp = proto === 'udp'
  const { data: refs } = useRefs()
  const { data: entrypoints = [] } = useEntrypoints(true)

  // Al crear un router HTTP nuevo, preseleccionar el entrypoint :443 (https)
  const defaulted = useRef(false)
  useEffect(() => {
    if (!isNew || defaulted.current || proto !== 'http' || !entrypoints.length) return
    defaulted.current = true
    if ((cfg.entryPoints ?? []).length) return
    const https = entrypoints.find((e) => e.address?.includes(':443') || e.name === 'websecure')
    if (https) onChange(setKey(cfg, 'entryPoints', [https.name]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entrypoints, isNew])

  const matchers = proto === 'tcp' ? TCP_MATCHERS : HTTP_MATCHERS
  const parsedRows = parseRuleRows(cfg.rule ?? '')
  const [manualRule, setManualRule] = useState(!isUdp && parsedRows === null)
  const rows = parsedRows ?? []
  const setRows = (r: MatcherRow[]) => onChange(setKey(cfg, 'rule', genRule(r)))
  const ruleErrors = isUdp ? [] : validateRule(cfg.rule ?? '', proto)

  const tls = cfg.tls as Cfg | undefined
  const setTls = (key: string, value: unknown) => onChange(setKey(cfg, 'tls', setKey(tls ?? {}, key, value)))

  return (
    <>
      {!isUdp && !manualRule && (
        <>
          <Form.Item label="Rule (builder de matchers)" required style={{ marginBottom: 8 }}>
            {rows.map((r, i) => (
              <Space.Compact key={i} style={{ width: '100%', marginBottom: 6 }}>
                {i > 0 ? (
                  <Select
                    style={{ width: 72 }}
                    value={r.op}
                    onChange={(op) => setRows(rows.map((x, j) => (j === i ? { ...x, op } : x)))}
                    options={[{ value: '&&', label: 'Y' }, { value: '||', label: 'O' }]}
                  />
                ) : (
                  <span style={{ width: 72, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', border: '1px solid #2c3546', borderRadius: '8px 0 0 8px' }}>SI</span>
                )}
                <Select
                  style={{ width: 150 }}
                  showSearch
                  value={r.matcher}
                  onChange={(matcher) => setRows(rows.map((x, j) => (j === i ? { ...x, matcher } : x)))}
                  options={matchers.map((m) => ({ value: m, label: m }))}
                />
                <Input
                  style={{ flex: 1 }}
                  value={r.value}
                  placeholder={PLACEHOLDERS[r.matcher] ?? 'valor'}
                  onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}
                />
                <Button onClick={() => setRows(rows.filter((_, j) => j !== i))}>✕</Button>
              </Space.Compact>
            ))}
            <Button size="small" onClick={() => setRows([...rows, { op: '&&', matcher: proto === 'tcp' ? 'HostSNI' : 'Host', value: '' }])}>
              + Agregar condición
            </Button>
          </Form.Item>
          <div className="rule-preview">
            <span className="lbl">rule:</span>
            {cfg.rule || '—'}
            <a style={{ float: 'right', fontSize: 12 }} onClick={() => setManualRule(true)}>modo manual</a>
          </div>
        </>
      )}
      {!isUdp && manualRule && (
        <Form.Item
          label="Rule (manual)"
          required
          extra={`Matchers ${proto.toUpperCase()}: ${matchers.join(', ')} — operadores && || ! y paréntesis`}
        >
          <Input
            value={cfg.rule ?? ''}
            onChange={(e) => onChange(setKey(cfg, 'rule', e.target.value))}
            status={ruleErrors.length ? 'error' : undefined}
            addonAfter={<a onClick={() => setManualRule(parseRuleRows(cfg.rule ?? '') === null)}>builder</a>}
          />
        </Form.Item>
      )}
      {!isUdp && ruleErrors.length > 0 && (cfg.rule ?? '') !== '' && (
        <Typography.Text type="danger" style={{ display: 'block', marginBottom: 10, fontSize: 12.5 }}>
          ✗ {ruleErrors.join(' · ')}
        </Typography.Text>
      )}

      <Row gutter={12}>
        <Col span={isUdp ? 12 : 10}>
          <Form.Item label="Service" required extra="De esta instancia o cross-provider (@)">
            <AutoComplete
              value={cfg.service ?? ''}
              onChange={(v) => onChange(setKey(cfg, 'service', v))}
              options={refOptions(refs, `${proto}_service`)}
              filterOption={(i, o) => String(o?.value ?? '').toLowerCase().includes(i.toLowerCase())}
              placeholder="mi-service"
              status={!cfg.service ? 'error' : undefined}
            />
          </Form.Item>
        </Col>
        <Col span={isUdp ? 12 : 9}>
          <Form.Item label="Entry points" extra="Vacío = todos">
            <Select
              mode="tags"
              value={cfg.entryPoints ?? []}
              onChange={(v: string[]) => onChange(setKey(cfg, 'entryPoints', v))}
              options={entrypoints.map((e) => ({ value: e.name, label: e.name }))}
            />
          </Form.Item>
        </Col>
        {!isUdp && (
          <Col span={5}>
            <Form.Item label="Priority" extra="0/vacío = por longitud de rule">
              <InputNumber
                style={{ width: '100%' }}
                value={cfg.priority}
                onChange={(v) => onChange(setKey(cfg, 'priority', v ?? undefined))}
              />
            </Form.Item>
          </Col>
        )}
      </Row>

      {!isUdp && (
        <Form.Item label="Middlewares" extra="Se aplican en orden">
          <Select
            mode="multiple"
            value={cfg.middlewares ?? []}
            onChange={(v: string[]) => onChange(setKey(cfg, 'middlewares', v))}
            options={refOptions(refs, `${proto}_middleware`)}
            placeholder="seleccionar middlewares existentes"
          />
        </Form.Item>
      )}

      {!isUdp && (
        <TlsSection proto={proto} cfg={cfg} onChange={onChange} tls={tls} setTls={setTls} refs={refs} />
      )}
    </>
  )
}

/** Sección TLS del router: terminación con certificados cargados (SNI) o ACME. */
function TlsSection({
  proto,
  cfg,
  onChange,
  tls,
  setTls,
  refs,
}: {
  proto: string
  cfg: Cfg
  onChange: (c: Cfg) => void
  tls: Cfg | undefined
  setTls: (k: string, v: unknown) => void
  refs: ReturnType<typeof useRefs>['data']
}) {
  const { selected } = useInstances()
  const resolvers = (selected?.cert_resolvers ?? '')
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean)
  const uploadedCerts = (refs?.tls_certificate ?? []).filter((c) => c.enabled)

  // Modo derivado de la config: con certResolver = ACME; sin él = certificados cargados (SNI)
  const certMode: 'static' | 'acme' = tls?.certResolver ? 'acme' : 'static'
  const switchCertMode = (m: 'static' | 'acme') => {
    if (m === 'static') {
      const next = { ...(tls ?? {}) }
      delete next.certResolver
      delete next.domains
      onChange(setKey(cfg, 'tls', next))
    } else {
      setTls('certResolver', resolvers[0] ?? 'letsencrypt')
    }
  }

  return (
    <>
      <Divider plain style={{ margin: '6px 0' }}>TLS</Divider>
      <Row gutter={12} align="bottom">
        <Col span={4}>
          <Form.Item label="TLS">
            <Switch checked={tls !== undefined} onChange={(v) => onChange(setKey(cfg, 'tls', v ? {} : undefined))} />
          </Form.Item>
        </Col>
        {tls !== undefined && proto === 'tcp' && (
          <Col span={6}>
            <Form.Item label="Passthrough" extra="El backend termina TLS">
              <Switch checked={!!tls.passthrough} onChange={(v) => setTls('passthrough', v || undefined)} />
            </Form.Item>
          </Col>
        )}
        {tls !== undefined && !tls.passthrough && (
          <Col span={proto === 'tcp' ? 14 : 20}>
            <Form.Item label="Origen del certificado" required>
              <Segmented
                value={certMode}
                onChange={(v) => switchCertMode(v as 'static' | 'acme')}
                options={[
                  { label: '📜 Certificados cargados (SNI)', value: 'static' },
                  { label: '🔄 ACME automático (resolver)', value: 'acme' },
                ]}
              />
            </Form.Item>
          </Col>
        )}
      </Row>

      {tls !== undefined && !tls.passthrough && (
        <>
          {certMode === 'static' && (
            <Form.Item
              label="Certificados disponibles"
              extra="Traefik elige automáticamente por SNI el certificado cuyo dominio (SAN) coincida con la conexión. Se gestionan en TLS → Certificates."
            >
              <div className="kv-summary">
                {uploadedCerts.length ? (
                  uploadedCerts.map((c) => (
                    <Tag key={c.name} color="green" style={{ fontFamily: 'var(--mono)' }}>📜 {c.name}</Tag>
                  ))
                ) : (
                  <Typography.Text type="warning">
                    ⚠ No hay certificados cargados en esta instancia — subí uno en TLS → Certificates o usá ACME.
                  </Typography.Text>
                )}
              </div>
            </Form.Item>
          )}

          {certMode === 'acme' && (
            <Row gutter={12}>
              <Col span={12}>
                <Form.Item
                  label="Cert resolver (cuenta ACME)"
                  required
                  extra={
                    resolvers.length
                      ? 'Resolvers declarados en la instancia'
                      : 'La instancia no tiene resolvers declarados — agregalos en Instancias → Cert resolvers'
                  }
                >
                  <AutoComplete
                    value={tls.certResolver ?? ''}
                    onChange={(v) => setTls('certResolver', v)}
                    options={resolvers.map((r) => ({ value: r, label: r }))}
                    placeholder="letsencrypt"
                    status={!tls.certResolver ? 'error' : undefined}
                  />
                </Form.Item>
              </Col>
            </Row>
          )}

          <Form.Item label="TLS options" extra="Política TLS (versiones, ciphers, mTLS) — vacío = 'default'">
            <AutoComplete
              value={tls.options ?? ''}
              onChange={(v) => setTls('options', v)}
              options={refOptions(refs, 'tls_option')}
              placeholder="default"
              style={{ maxWidth: 320 }}
            />
          </Form.Item>

          {certMode === 'acme' && (
            <DomainsEditor domains={(tls.domains as Cfg[]) ?? [{ main: '' }]} onChange={(d) => setTls('domains', d)} />
          )}
        </>
      )}
    </>
  )
}
