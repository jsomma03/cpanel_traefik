import { Alert, Col, Form, Row, Select, Spin, Switch, Tag, Upload } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import { refOptions, useCatalogs, useRefs } from '../../api/hooks'
import { setKey } from './fields'

type Cfg = Record<string, any>

interface InspectResult {
  valid: boolean
  errors: string[]
  subject_cn?: string
  issuer?: string
  not_after?: string
  expired?: boolean
  days_left?: number
  domains: string[]
  key_match: boolean | null
}

function PemDrop({
  label,
  value,
  onChange,
  hint,
}: {
  label: string
  value: string
  onChange: (pem: string) => void
  hint: string
}) {
  return (
    <Form.Item label={label} required>
      <Upload.Dragger
        accept=".pem,.crt,.cer,.key"
        maxCount={1}
        showUploadList={false}
        beforeUpload={async (file) => {
          onChange(await file.text())
          return false
        }}
      >
        {value ? (
          <span style={{ color: '#10b981' }}>✓ archivo cargado ({value.length.toLocaleString()} caracteres) — click para reemplazar</span>
        ) : (
          <span style={{ color: '#8b93a5' }}>{hint}</span>
        )}
      </Upload.Dragger>
    </Form.Item>
  )
}

/** Certificado: upload de PEM, metadatos auto-detectados vía /tls/inspect */
export function TlsCertForm({ cfg, onChange }: { cfg: Cfg; onChange: (c: Cfg) => void }) {
  const { data: refs } = useRefs()

  const { data: inspect, isFetching } = useQuery({
    queryKey: ['inspect', cfg.certFile, cfg.keyFile],
    enabled: !!cfg.certFile,
    queryFn: async () =>
      (await api.post<InspectResult>('/tls/inspect', { cert_pem: cfg.certFile, key_pem: cfg.keyFile || null })).data,
  })

  return (
    <>
      <PemDrop label="Certificado (.crt / .pem)" value={cfg.certFile ?? ''}
        onChange={(pem) => onChange({ ...cfg, certFile: pem })}
        hint="Arrastrá el certificado o hacé click — el contenido se publica al KV" />
      <PemDrop label="Clave privada (.key)" value={cfg.keyFile ?? ''}
        onChange={(pem) => onChange({ ...cfg, keyFile: pem })}
        hint="Arrastrá la clave privada — se verifica que corresponda al certificado" />

      {isFetching && <Spin size="small" />}
      {inspect && (
        <div className="kv-summary" style={{ marginBottom: 14 }}>
          {inspect.errors.map((e) => (
            <div key={e} style={{ color: '#ef4444' }}>✗ {e}</div>
          ))}
          {inspect.valid && (
            <>
              <div>CN: {inspect.subject_cn ?? '—'} · Emisor: {inspect.issuer ?? '—'}</div>
              <div>
                Vence: {inspect.not_after?.slice(0, 10)}{' '}
                {inspect.expired ? <Tag color="red">VENCIDO</Tag> : <Tag color={inspect.days_left! < 30 ? 'orange' : 'green'}>{inspect.days_left} días</Tag>}
              </div>
              <div style={{ marginTop: 4 }}>
                Dominios:{' '}
                {inspect.domains.map((d) => (
                  <Tag key={d} color="green" style={{ fontFamily: 'var(--mono)' }}>{d}</Tag>
                ))}
              </div>
              {inspect.key_match !== null && (
                <div style={{ marginTop: 4 }}>
                  {inspect.key_match ? <Tag color="green">✓ la clave corresponde al certificado</Tag> : <Tag color="red">✗ la clave NO corresponde al certificado</Tag>}
                </div>
              )}
            </>
          )}
        </div>
      )}

      <Form.Item label="Stores" extra="Vacío = default">
        <Select mode="multiple" allowClear value={cfg.stores ?? []}
          onChange={(v: string[]) => onChange(setKey(cfg, 'stores', v))}
          options={[{ value: 'default', label: 'default' }, ...refOptions(refs, 'tls_store')]} placeholder="default" />
      </Form.Item>
    </>
  )
}

/** TLS Options: todo desde catálogos del backend */
export function TlsOptionForm({ cfg, onChange }: { cfg: Cfg; onChange: (c: Cfg) => void }) {
  const { data: catalogs } = useCatalogs()
  const set = (key: string, value: unknown) => onChange(setKey(cfg, key, value))
  const versions = catalogs?.tls_versions ?? []
  const ca: Cfg = cfg.clientAuth ?? {}
  const setCa = (key: string, value: unknown) => set('clientAuth', setKey(ca, key, value))
  const needsCa = ['RequireAndVerifyClientCert', 'VerifyClientCertIfGiven'].includes(ca.clientAuthType)

  return (
    <>
      <Row gutter={12}>
        <Col span={8}><Form.Item label="Min version">
          <Select allowClear value={cfg.minVersion} onChange={(v) => set('minVersion', v)}
            options={versions.map((v) => ({ value: v, label: v.replace('Version', '') }))} placeholder="TLS12" /></Form.Item></Col>
        <Col span={8}><Form.Item label="Max version">
          <Select allowClear value={cfg.maxVersion} onChange={(v) => set('maxVersion', v)}
            options={versions.map((v) => ({ value: v, label: v.replace('Version', '') }))} placeholder="—" /></Form.Item></Col>
        <Col span={8}><Form.Item label="SNI strict">
          <Switch checked={!!cfg.sniStrict} onChange={(v) => set('sniStrict', v || undefined)} /></Form.Item></Col>
      </Row>
      <Form.Item label="Cipher suites" extra="Catálogo Go TLS — vacío = defaults de Traefik">
        <Select mode="multiple" allowClear value={cfg.cipherSuites ?? []}
          onChange={(v: string[]) => set('cipherSuites', v)}
          options={(catalogs?.cipher_suites ?? []).map((c) => ({ value: c, label: c }))} />
      </Form.Item>
      <Row gutter={12}>
        <Col span={12}><Form.Item label="Curvas">
          <Select mode="multiple" allowClear value={cfg.curvePreferences ?? []}
            onChange={(v: string[]) => set('curvePreferences', v)}
            options={(catalogs?.curves ?? []).map((c) => ({ value: c, label: c }))} placeholder="defaults" /></Form.Item></Col>
        <Col span={12}><Form.Item label="ALPN">
          <Select mode="tags" value={cfg.alpnProtocols ?? []}
            onChange={(v: string[]) => set('alpnProtocols', v)}
            options={['h2', 'http/1.1', 'acme-tls/1'].map((a) => ({ value: a, label: a }))} placeholder="defaults" /></Form.Item></Col>
      </Row>
      <Form.Item label="mTLS (clientAuth)">
        <Select allowClear value={ca.clientAuthType} onChange={(v) => set('clientAuth', v ? { ...ca, clientAuthType: v } : undefined)}
          options={(catalogs?.client_auth_types ?? []).map((t) => ({ value: t, label: t }))} placeholder="NoClientCert" />
      </Form.Item>
      {needsCa && (
        <>
          <Form.Item label="CAs de clientes (.pem)" required>
            <Upload.Dragger accept=".pem,.crt" multiple showUploadList={false}
              beforeUpload={async (file) => {
                const pem = await file.text()
                setCa('caFiles', [...(ca.caFiles ?? []), pem])
                return false
              }}>
              <span style={{ color: '#8b93a5' }}>Arrastrá los .pem de las CAs — se publican al KV como contenido</span>
            </Upload.Dragger>
            <div style={{ marginTop: 6 }}>
              {(ca.caFiles ?? []).map((_: string, i: number) => (
                <Tag key={i} closable onClose={() => setCa('caFiles', ca.caFiles.filter((_: string, j: number) => j !== i))}>CA #{i + 1}</Tag>
              ))}
            </div>
          </Form.Item>
          {!(ca.caFiles ?? []).length && <Alert type="warning" showIcon message={`'${ca.clientAuthType}' requiere al menos una CA`} />}
        </>
      )}
    </>
  )
}
