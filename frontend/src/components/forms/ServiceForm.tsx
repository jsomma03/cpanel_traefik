import { Button, Card, Col, Form, Input, InputNumber, Row, Select, Space, Switch } from 'antd'
import { refOptions, useCatalogs, useRefs } from '../../api/hooks'
import { DurationField, setKey } from './fields'

type Cfg = Record<string, any>
const SERVICE_TYPES = ['loadBalancer', 'weighted', 'mirroring', 'failover']

/** Fila de server HTTP: scheme + host + puerto + weight (sin texto libre de URL) */
function HttpServerRow({ server, onChange, onRemove }: { server: Cfg; onChange: (s: Cfg) => void; onRemove: () => void }) {
  const m = String(server.url ?? '').match(/^(https?|h2c):\/\/([^:/]+)(?::(\d+))?/) ?? []
  const scheme = m[1] ?? 'http'
  const host = m[2] ?? ''
  const port = m[3] ? Number(m[3]) : undefined
  const build = (s: string, h: string, p?: number) => ({ ...server, url: h ? `${s}://${h}${p ? `:${p}` : ''}` : '' })
  return (
    <Space.Compact style={{ width: '100%', marginBottom: 6 }}>
      <Select style={{ width: 95 }} value={scheme} onChange={(s) => onChange(build(s, host, port))}
        options={['http', 'https', 'h2c'].map((v) => ({ value: v, label: v }))} />
      <Input style={{ flex: 1 }} value={host} placeholder="IP / host" onChange={(e) => onChange(build(scheme, e.target.value.trim(), port))} />
      <InputNumber style={{ width: 95 }} min={1} max={65535} value={port} placeholder="puerto"
        onChange={(p) => onChange(build(scheme, host, p ?? undefined))} />
      <InputNumber style={{ width: 90 }} min={0} value={server.weight} placeholder="weight"
        onChange={(w) => onChange(setKey(server, 'weight', w ?? undefined))} />
      <Button onClick={onRemove}>✕</Button>
    </Space.Compact>
  )
}

function AddrServerRow({ server, onChange, onRemove }: { server: Cfg; onChange: (s: Cfg) => void; onRemove: () => void }) {
  const [host, port] = (() => {
    const a = String(server.address ?? '')
    const i = a.lastIndexOf(':')
    return i > 0 ? [a.slice(0, i), Number(a.slice(i + 1)) || undefined] : [a, undefined]
  })()
  const build = (h: string, p?: number) => ({ ...server, address: h ? `${h}${p ? `:${p}` : ''}` : '' })
  return (
    <Space.Compact style={{ width: '100%', marginBottom: 6 }}>
      <Input style={{ flex: 1 }} value={host} placeholder="IP / host" onChange={(e) => onChange(build(e.target.value.trim(), port))} />
      <InputNumber style={{ width: 100 }} min={1} max={65535} value={port} placeholder="puerto" onChange={(p) => onChange(build(host, p ?? undefined))} />
      <Button onClick={onRemove}>✕</Button>
    </Space.Compact>
  )
}

export function ServiceForm({ kind, cfg, onChange }: { kind: string; cfg: Cfg; onChange: (c: Cfg) => void }) {
  const proto = kind.split('_')[0]
  const { data: refs } = useRefs()
  const { data: catalogs } = useCatalogs()
  const svcOptions = refOptions(refs, `${proto}_service`)

  const type = SERVICE_TYPES.find((t) => cfg[t] !== undefined) ?? 'loadBalancer'
  const types = proto === 'http' ? SERVICE_TYPES : ['loadBalancer', 'weighted']
  const lb: Cfg = cfg.loadBalancer ?? {}
  const setLb = (key: string, value: unknown) => onChange({ ...cfg, loadBalancer: setKey(lb, key, value) })
  const servers: Cfg[] = lb.servers ?? []
  const setServers = (s: Cfg[]) => onChange({ ...cfg, loadBalancer: { ...lb, servers: s } })
  const hc: Cfg | undefined = lb.healthCheck
  const setHc = (key: string, value: unknown) => setLb('healthCheck', setKey(hc ?? {}, key, value))

  const switchType = (t: string) => {
    const next: Cfg = {}
    if (t === 'loadBalancer') next.loadBalancer = { servers: [proto === 'http' ? { url: '' } : { address: '' }] }
    if (t === 'weighted') next.weighted = { services: [] }
    if (t === 'mirroring') next.mirroring = { service: '', mirrors: [] }
    if (t === 'failover') next.failover = { service: '', fallback: '' }
    onChange(next)
  }

  return (
    <>
      <Form.Item label="Tipo de service">
        <Select value={type} onChange={switchType} options={types.map((t) => ({ value: t, label: t }))} />
      </Form.Item>

      {type === 'loadBalancer' && (
        <>
          <Form.Item label="Backend servers" required>
            {servers.map((s, i) =>
              proto === 'http' ? (
                <HttpServerRow key={i} server={s} onChange={(ns) => setServers(servers.map((x, j) => (j === i ? ns : x)))} onRemove={() => setServers(servers.filter((_, j) => j !== i))} />
              ) : (
                <AddrServerRow key={i} server={s} onChange={(ns) => setServers(servers.map((x, j) => (j === i ? ns : x)))} onRemove={() => setServers(servers.filter((_, j) => j !== i))} />
              ),
            )}
            <Button size="small" onClick={() => setServers([...servers, proto === 'http' ? { url: '' } : { address: '' }])}>
              + Agregar server
            </Button>
          </Form.Item>

          {proto === 'http' && (
            <>
              <Card size="small" title="Health check" style={{ marginBottom: 14 }}
                extra={<Switch checked={hc !== undefined} onChange={(v) => setLb('healthCheck', v ? { path: '/', interval: '10s', timeout: '3s' } : undefined)} />}>
                {hc !== undefined && (
                  <Row gutter={10}>
                    <Col span={8}><Form.Item label="Path" style={{ marginBottom: 0 }}>
                      <Input value={hc.path ?? ''} onChange={(e) => setHc('path', e.target.value)} /></Form.Item></Col>
                    <Col span={6}><Form.Item label="Interval" style={{ marginBottom: 0 }}>
                      <DurationField value={hc.interval} onChange={(v) => setHc('interval', v)} /></Form.Item></Col>
                    <Col span={6}><Form.Item label="Timeout" style={{ marginBottom: 0 }}>
                      <DurationField value={hc.timeout} onChange={(v) => setHc('timeout', v)} /></Form.Item></Col>
                    <Col span={4}><Form.Item label="Status" style={{ marginBottom: 0 }}>
                      <InputNumber style={{ width: '100%' }} min={100} max={599} value={hc.status} onChange={(v) => setHc('status', v ?? undefined)} /></Form.Item></Col>
                  </Row>
                )}
              </Card>
              <Row gutter={12}>
                <Col span={8}><Form.Item label="Strategy">
                  <Select allowClear value={lb.strategy} onChange={(v) => setLb('strategy', v)}
                    options={(catalogs?.lb_strategies ?? ['wrr', 'p2c']).map((s) => ({ value: s, label: s }))} placeholder="wrr" /></Form.Item></Col>
                <Col span={8}><Form.Item label="ServersTransport">
                  <Select allowClear value={lb.serversTransport} onChange={(v) => setLb('serversTransport', v)}
                    options={refOptions(refs, 'http_serversTransport')} placeholder="—" /></Form.Item></Col>
                <Col span={4}><Form.Item label="Pass Host header">
                  <Switch checked={lb.passHostHeader !== false} onChange={(v) => setLb('passHostHeader', v)} /></Form.Item></Col>
                <Col span={4}><Form.Item label="Sticky">
                  <Switch checked={lb.sticky !== undefined} onChange={(v) => setLb('sticky', v ? { cookie: {} } : undefined)} /></Form.Item></Col>
              </Row>
            </>
          )}
          {proto === 'tcp' && (
            <Row gutter={12}>
              <Col span={10}><Form.Item label="ServersTransport">
                <Select allowClear value={lb.serversTransport} onChange={(v) => setLb('serversTransport', v)}
                  options={refOptions(refs, 'tcp_serversTransport')} placeholder="—" /></Form.Item></Col>
              <Col span={8}><Form.Item label="ProxyProtocol">
                <Select allowClear value={(lb.proxyProtocol as Cfg | undefined)?.version}
                  onChange={(v) => setLb('proxyProtocol', v ? { version: v } : undefined)}
                  options={[{ value: 1, label: 'v1' }, { value: 2, label: 'v2' }]} placeholder="—" /></Form.Item></Col>
            </Row>
          )}
        </>
      )}

      {type === 'weighted' && (
        <Form.Item label="Services con peso" required>
          {((cfg.weighted?.services ?? []) as Cfg[]).map((s, i) => (
            <Space.Compact key={i} style={{ width: '100%', marginBottom: 6 }}>
              <Select style={{ flex: 1 }} showSearch value={s.name || undefined} options={svcOptions} placeholder="service"
                onChange={(v) => onChange({ ...cfg, weighted: { ...cfg.weighted, services: cfg.weighted.services.map((x: Cfg, j: number) => (j === i ? { ...x, name: v } : x)) } })} />
              <InputNumber style={{ width: 100 }} min={0} value={s.weight} placeholder="peso"
                onChange={(w) => onChange({ ...cfg, weighted: { ...cfg.weighted, services: cfg.weighted.services.map((x: Cfg, j: number) => (j === i ? setKey(x, 'weight', w ?? undefined) : x)) } })} />
              <Button onClick={() => onChange({ ...cfg, weighted: { ...cfg.weighted, services: cfg.weighted.services.filter((_: Cfg, j: number) => j !== i) } })}>✕</Button>
            </Space.Compact>
          ))}
          <Button size="small" onClick={() => onChange({ ...cfg, weighted: { ...(cfg.weighted ?? {}), services: [...(cfg.weighted?.services ?? []), { name: '', weight: 1 }] } })}>
            + Agregar service
          </Button>
        </Form.Item>
      )}

      {type === 'failover' && (
        <Row gutter={12}>
          <Col span={12}><Form.Item label="Service principal" required>
            <Select showSearch value={cfg.failover?.service || undefined} options={svcOptions}
              onChange={(v) => onChange({ ...cfg, failover: { ...cfg.failover, service: v } })} /></Form.Item></Col>
          <Col span={12}><Form.Item label="Fallback" required>
            <Select showSearch value={cfg.failover?.fallback || undefined} options={svcOptions}
              onChange={(v) => onChange({ ...cfg, failover: { ...cfg.failover, fallback: v } })} /></Form.Item></Col>
        </Row>
      )}

      {type === 'mirroring' && (
        <>
          <Form.Item label="Service principal" required>
            <Select showSearch value={cfg.mirroring?.service || undefined} options={svcOptions}
              onChange={(v) => onChange({ ...cfg, mirroring: { ...cfg.mirroring, service: v } })} />
          </Form.Item>
          <Form.Item label="Mirrors (service + % del tráfico)">
            {((cfg.mirroring?.mirrors ?? []) as Cfg[]).map((m, i) => (
              <Space.Compact key={i} style={{ width: '100%', marginBottom: 6 }}>
                <Select style={{ flex: 1 }} showSearch value={m.name || undefined} options={svcOptions}
                  onChange={(v) => onChange({ ...cfg, mirroring: { ...cfg.mirroring, mirrors: cfg.mirroring.mirrors.map((x: Cfg, j: number) => (j === i ? { ...x, name: v } : x)) } })} />
                <InputNumber style={{ width: 100 }} min={0} max={100} value={m.percent} placeholder="%"
                  onChange={(p) => onChange({ ...cfg, mirroring: { ...cfg.mirroring, mirrors: cfg.mirroring.mirrors.map((x: Cfg, j: number) => (j === i ? setKey(x, 'percent', p ?? undefined) : x)) } })} />
                <Button onClick={() => onChange({ ...cfg, mirroring: { ...cfg.mirroring, mirrors: cfg.mirroring.mirrors.filter((_: Cfg, j: number) => j !== i) } })}>✕</Button>
              </Space.Compact>
            ))}
            <Button size="small" onClick={() => onChange({ ...cfg, mirroring: { ...(cfg.mirroring ?? { service: '' }), mirrors: [...(cfg.mirroring?.mirrors ?? []), { name: '', percent: 10 }] } })}>
              + Agregar mirror
            </Button>
          </Form.Item>
        </>
      )}
    </>
  )
}
