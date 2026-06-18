import { Button, Card, Col, Collapse, Form, Input, InputNumber, Row, Select, Switch, Tag, Upload } from 'antd'
import { DurationField, setKey } from './fields'

type Cfg = Record<string, any>

function PemListUpload({
  value,
  onChange,
  hint,
}: {
  value?: string[]
  onChange: (v: string[] | undefined) => void
  hint: string
}) {
  const list = value ?? []
  return (
    <>
      <Upload.Dragger
        accept=".pem,.crt,.cer"
        multiple
        showUploadList={false}
        beforeUpload={async (file) => {
          onChange([...list, await file.text()])
          return false
        }}
      >
        <span style={{ color: '#8b93a5' }}>{hint}</span>
      </Upload.Dragger>
      <div style={{ marginTop: 6 }}>
        {list.map((_, i) => (
          <Tag key={i} closable onClose={() => onChange(list.length === 1 ? undefined : list.filter((_, j) => j !== i))}>
            PEM #{i + 1}
          </Tag>
        ))}
      </div>
    </>
  )
}

/** Pares cert/key para mTLS hacia los backends */
function CertPairs({ value, onChange }: { value?: Cfg[]; onChange: (v: Cfg[] | undefined) => void }) {
  const pairs = value ?? []
  const setPair = (i: number, key: 'certFile' | 'keyFile', pem: string) =>
    onChange(pairs.map((p, j) => (j === i ? { ...p, [key]: pem } : p)))
  return (
    <>
      {pairs.map((p, i) => (
        <Card size="small" key={i} style={{ marginBottom: 8 }}
          extra={<Button size="small" danger onClick={() => onChange(pairs.length === 1 ? undefined : pairs.filter((_, j) => j !== i))}>✕</Button>}
          title={<span style={{ fontSize: 13 }}>Certificado cliente #{i + 1}</span>}>
          <Row gutter={10}>
            <Col span={12}>
              <Upload accept=".pem,.crt" showUploadList={false}
                beforeUpload={async (f) => { setPair(i, 'certFile', await f.text()); return false }}>
                <Button size="small" type={p.certFile ? 'default' : 'dashed'}>
                  {p.certFile ? '✓ cert cargado' : '⤒ subir cert (.crt)'}
                </Button>
              </Upload>
            </Col>
            <Col span={12}>
              <Upload accept=".pem,.key" showUploadList={false}
                beforeUpload={async (f) => { setPair(i, 'keyFile', await f.text()); return false }}>
                <Button size="small" type={p.keyFile ? 'default' : 'dashed'}>
                  {p.keyFile ? '✓ key cargada' : '⤒ subir key (.key)'}
                </Button>
              </Upload>
            </Col>
          </Row>
        </Card>
      ))}
      <Button size="small" onClick={() => onChange([...pairs, {}])}>+ Agregar par cert/key</Button>
    </>
  )
}

export function TransportForm({ kind, cfg, onChange }: { kind: string; cfg: Cfg; onChange: (c: Cfg) => void }) {
  const set = (key: string, value: unknown) => onChange(setKey(cfg, key, value))

  // ---------- TCP ----------
  if (kind === 'tcp_serversTransport') {
    const tls: Cfg | undefined = cfg.tls
    const setTls = (k: string, v: unknown) => set('tls', setKey(tls ?? {}, k, v))
    return (
      <>
        <Row gutter={12}>
          <Col span={8}><Form.Item label="Dial timeout" extra="Timeout de conexión al backend">
            <DurationField value={cfg.dialTimeout} onChange={(v) => set('dialTimeout', v)} /></Form.Item></Col>
          <Col span={8}><Form.Item label="Dial keep-alive">
            <DurationField value={cfg.dialKeepAlive} onChange={(v) => set('dialKeepAlive', v)} /></Form.Item></Col>
          <Col span={8}><Form.Item label="Termination delay">
            <DurationField value={cfg.terminationDelay} onChange={(v) => set('terminationDelay', v)} /></Form.Item></Col>
        </Row>
        <Form.Item label="ProxyProtocol hacia el backend">
          <Select allowClear style={{ width: 200 }} value={(cfg.proxyProtocol as Cfg | undefined)?.version}
            onChange={(v) => set('proxyProtocol', v ? { version: v } : undefined)}
            options={[{ value: 1, label: 'v1' }, { value: 2, label: 'v2' }]} placeholder="deshabilitado" />
        </Form.Item>
        <Card size="small" title="TLS hacia el backend"
          extra={<Switch checked={tls !== undefined} onChange={(v) => set('tls', v ? {} : undefined)} />}>
          {tls !== undefined && (
            <>
              <Row gutter={12}>
                <Col span={12}><Form.Item label="Server name (SNI esperado)">
                  <Input value={tls.serverName ?? ''} placeholder="backend.interno"
                    onChange={(e) => setTls('serverName', e.target.value || undefined)} /></Form.Item></Col>
                <Col span={12}><Form.Item label="Aceptar certificado inválido" extra="insecureSkipVerify — solo entornos de prueba">
                  <Switch checked={!!tls.insecureSkipVerify} onChange={(v) => setTls('insecureSkipVerify', v || undefined)} /></Form.Item></Col>
              </Row>
              <Form.Item label="Root CAs (.pem)">
                <PemListUpload value={tls.rootCAs} onChange={(v) => setTls('rootCAs', v)}
                  hint="Arrastrá las CAs que firman los certificados de los backends" />
              </Form.Item>
            </>
          )}
        </Card>
      </>
    )
  }

  // ---------- HTTP ----------
  const ft: Cfg = cfg.forwardingTimeouts ?? {}
  const setFt = (k: string, v: unknown) => set('forwardingTimeouts', Object.keys(setKey(ft, k, v)).length ? setKey(ft, k, v) : undefined)
  return (
    <>
      <Row gutter={12}>
        <Col span={10}><Form.Item label="Server name (SNI esperado)" extra="Si el backend usa https">
          <Input value={cfg.serverName ?? ''} placeholder="backend.interno"
            onChange={(e) => set('serverName', e.target.value || undefined)} /></Form.Item></Col>
        <Col span={7}><Form.Item label="Max conexiones idle por host" extra="Default: 200">
          <InputNumber style={{ width: '100%' }} min={0} value={cfg.maxIdleConnsPerHost}
            onChange={(v) => set('maxIdleConnsPerHost', v ?? undefined)} /></Form.Item></Col>
        <Col span={4}><Form.Item label="Deshabilitar HTTP/2">
          <Switch checked={!!cfg.disableHTTP2} onChange={(v) => set('disableHTTP2', v || undefined)} /></Form.Item></Col>
      </Row>
      <Row gutter={12}>
        <Col span={6}><Form.Item label="Aceptar cert inválido" extra="insecureSkipVerify — solo pruebas">
          <Switch checked={!!cfg.insecureSkipVerify} onChange={(v) => set('insecureSkipVerify', v || undefined)} /></Form.Item></Col>
        <Col span={6}><Form.Item label="Dial timeout">
          <DurationField value={ft.dialTimeout} onChange={(v) => setFt('dialTimeout', v)} /></Form.Item></Col>
        <Col span={6}><Form.Item label="Response header timeout" extra="0 = sin límite">
          <DurationField value={ft.responseHeaderTimeout} onChange={(v) => setFt('responseHeaderTimeout', v)} /></Form.Item></Col>
        <Col span={6}><Form.Item label="Idle conn timeout">
          <DurationField value={ft.idleConnTimeout} onChange={(v) => setFt('idleConnTimeout', v)} /></Form.Item></Col>
      </Row>
      <Collapse ghost size="small" items={[{
        key: 'tls', label: 'TLS hacia el backend (CAs propias / mTLS)',
        children: (
          <>
            <Form.Item label="Root CAs (.pem)" extra="CAs que firman los certificados de los backends (si no son públicas)">
              <PemListUpload value={cfg.rootCAs} onChange={(v) => set('rootCAs', v)}
                hint="Arrastrá los .pem de las CAs" />
            </Form.Item>
            <Form.Item label="Certificados cliente (mTLS hacia el backend)">
              <CertPairs value={cfg.certificates} onChange={(v) => set('certificates', v)} />
            </Form.Item>
          </>
        ),
      }]} />
    </>
  )
}
