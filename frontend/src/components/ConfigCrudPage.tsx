import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Card, Empty, Input, message, Popconfirm, Space, Switch, Table, Tag, Tooltip, Typography } from 'antd'
import { useState } from 'react'
import type { ColumnsType } from 'antd/es/table'
import { api, errMsg, type ConfigObject } from '../api/client'
import type { KindPage } from '../kinds'
import { useInstances } from '../state'
import { ObjectModal } from './ObjectModal'

type Cfg = Record<string, any>

const mono = { fontFamily: 'var(--mono)', fontSize: 12.5 } as const

function Chips({ items, color }: { items?: string[]; color?: string }) {
  if (!items?.length) return null
  return (
    <Space size={[4, 4]} wrap>
      {items.map((m) => (
        <Tag key={m} color={color} style={{ ...mono, marginInlineEnd: 0 }}>{m}</Tag>
      ))}
    </Space>
  )
}

function RuleBox({ rule }: { rule?: string }) {
  if (!rule) return null
  return (
    <Tooltip title={rule}>
      <code
        style={{
          ...mono, background: '#0d1117', border: '1px solid var(--border)', borderRadius: 6,
          padding: '3px 9px', color: '#9fb0c7', display: 'inline-block', maxWidth: 300,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', verticalAlign: 'middle',
        }}
      >
        {rule}
      </code>
    </Tooltip>
  )
}

function TlsCell({ cfg }: { cfg: Cfg }) {
  const tls = cfg.tls
  if (tls === undefined || tls === null)
    return <span style={{ ...mono, color: 'var(--muted)' }}>off</span>
  if (tls.passthrough)
    return <span style={{ ...mono, color: '#f59e0b' }}>⇄ passthrough</span>
  const detail = [tls.certResolver ?? 'certs (SNI)', tls.options].filter(Boolean).join(' · ')
  return <span style={{ ...mono, color: '#10b981' }}>🔒 {detail}</span>
}

/** Tags de relaciones para services / middlewares / tls */
function Relations({ obj }: { obj: ConfigObject }) {
  const cfg = obj.config as Cfg
  const tags: { text: string; color?: string }[] = []

  if (obj.kind.endsWith('_service')) {
    if (cfg.loadBalancer) {
      tags.push({ text: `${cfg.loadBalancer.servers?.length ?? 0} servers`, color: 'blue' })
      if (cfg.loadBalancer.serversTransport) tags.push({ text: `transport: ${cfg.loadBalancer.serversTransport}`, color: 'cyan' })
      if (cfg.loadBalancer.healthCheck) tags.push({ text: 'healthCheck', color: 'green' })
      if (cfg.loadBalancer.sticky) tags.push({ text: 'sticky', color: 'purple' })
    }
    for (const variant of ['weighted', 'highestRandomWeight'] as const)
      for (const s of cfg[variant]?.services ?? [])
        tags.push({ text: `→ ${s.name}${s.weight != null ? ` (${s.weight})` : ''}`, color: 'blue' })
    if (cfg.mirroring) {
      tags.push({ text: `→ ${cfg.mirroring.service}`, color: 'blue' })
      for (const m of cfg.mirroring.mirrors ?? []) tags.push({ text: `mirror: ${m.name} ${m.percent ?? 0}%`, color: 'geekblue' })
    }
    if (cfg.failover)
      tags.push({ text: `→ ${cfg.failover.service}`, color: 'blue' }, { text: `fallback: ${cfg.failover.fallback}`, color: 'orange' })
  } else if (obj.kind.endsWith('_middleware')) {
    for (const mw of cfg.chain?.middlewares ?? []) tags.push({ text: `→ ${mw}`, color: 'purple' })
    if (cfg.errors?.service) tags.push({ text: `→ ${cfg.errors.service}`, color: 'blue' })
    if (Object.keys(cfg)[0] === 'plugin')
      for (const p of Object.keys(cfg.plugin ?? {})) tags.push({ text: `plugin: ${p}`, color: 'magenta' })
  } else if (obj.kind === 'tls_certificate') {
    for (const s of cfg.stores ?? ['default']) tags.push({ text: `store: ${s}`, color: 'gold' })
  }

  return (
    <Space size={[4, 4]} wrap>
      {tags.map((t, i) => (
        <Tag key={i} color={t.color} style={{ ...mono, marginInlineEnd: 0 }}>{t.text}</Tag>
      ))}
    </Space>
  )
}

function fmtVal(v: unknown): string {
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(', ')
  if (typeof v === 'object' && v !== null) return `{${Object.keys(v).length} campos}`
  return String(v)
}

/** Card de objeto al estilo del diseño (services / middlewares / transports / tls) */
function ObjectCard({
  obj,
  onEdit,
  onDelete,
  onToggle,
  toggling,
}: {
  obj: ConfigObject
  onEdit: () => void
  onDelete: () => void
  onToggle: () => void
  toggling: boolean
}) {
  const cfg = obj.config as Cfg
  const kind = obj.kind
  const badges: string[] = []
  let tile = 'blue'
  let icon = '▤'
  let servers: { text: string; extra?: string }[] = []
  let kv: [string, string][] = []
  const foot: string[] = []

  if (kind.endsWith('_service')) {
    const type = Object.keys(cfg)[0] ?? ''
    badges.push(type === 'loadBalancer' ? 'LOAD BALANCER' : type.toUpperCase())
    const lb = cfg.loadBalancer
    if (lb) {
      if (lb.strategy) badges.push(lb.strategy.toUpperCase())
      servers = (lb.servers ?? []).map((s: Cfg) => ({
        text: s.url ?? s.address ?? '',
        extra: s.weight != null ? `w:${s.weight}` : undefined,
      }))
      if (lb.healthCheck) foot.push(`∿ ${lb.healthCheck.path ?? '/'}${lb.healthCheck.interval ? ` · ${lb.healthCheck.interval}` : ''}`)
      if (lb.passHostHeader !== false) foot.push('passHostHeader')
      if (lb.sticky) foot.push('sticky: cookie')
      if (lb.serversTransport) foot.push(`transport: ${lb.serversTransport}`)
    }
    for (const variant of ['weighted', 'highestRandomWeight'] as const)
      for (const s of cfg[variant]?.services ?? []) kv.push([`→ ${s.name}`, String(s.weight ?? '')])
    if (cfg.failover) kv.push(['service', cfg.failover.service], ['fallback', cfg.failover.fallback])
    if (cfg.mirroring) {
      kv.push(['service', cfg.mirroring.service])
      for (const m of cfg.mirroring.mirrors ?? []) kv.push([`mirror: ${m.name}`, `${m.percent ?? 0}%`])
    }
  } else if (kind.endsWith('_middleware')) {
    tile = 'amber'
    icon = '≣'
    const type = Object.keys(cfg)[0] ?? ''
    badges.push(type)
    const conf = (cfg[type] ?? {}) as Cfg
    if (type === 'plugin') {
      const pname = Object.keys(conf)[0]
      if (pname) {
        badges.push(pname)
        kv = Object.entries((conf[pname] ?? {}) as Cfg).slice(0, 5).map(([k, v]) => [k, fmtVal(v)])
      }
      foot.push('requiere experimental.plugins (estática)')
    } else {
      kv = Object.entries(conf).slice(0, 5).map(([k, v]) => [k, fmtVal(v)])
    }
    if (cfg.chain) foot.push(...(conf.middlewares ?? []).map((m: string) => `→ ${m}`))
    if (cfg.errors?.service) foot.push(`→ ${conf.service}`)
  } else if (kind.endsWith('_serversTransport')) {
    tile = 'purple'
    icon = '⇉'
    if (cfg.insecureSkipVerify) badges.push('INSECURE')
    if (cfg.certificates?.length || cfg.rootCAs?.length || cfg.tls) badges.push('TLS')
    if (cfg.disableHTTP2) badges.push('HTTP/1.1')
    kv = Object.entries(cfg)
      .filter(([k]) => !['certificates', 'rootCAs'].includes(k))
      .slice(0, 5)
      .map(([k, v]) => [k, fmtVal(v)])
    if (cfg.rootCAs?.length) foot.push(`${cfg.rootCAs.length} rootCA(s)`)
    if (cfg.certificates?.length) foot.push(`${cfg.certificates.length} cert(s) mTLS`)
  } else {
    tile = 'red'
    icon = '🛡'
    if (kind === 'tls_option') {
      if (cfg.minVersion) badges.push(cfg.minVersion.replace('Version', ''))
      if (cfg.clientAuth) badges.push('mTLS')
      kv = Object.entries(cfg)
        .filter(([k]) => k !== 'clientAuth')
        .slice(0, 5)
        .map(([k, v]) => [k, fmtVal(v)])
      if (cfg.clientAuth?.clientAuthType) kv.push(['clientAuthType', cfg.clientAuth.clientAuthType])
    } else {
      badges.push('STORE')
      if (cfg.defaultCertificate) kv.push(['defaultCertificate', 'definido'])
      if (cfg.defaultGeneratedCert?.resolver) kv.push(['defaultGeneratedCert', cfg.defaultGeneratedCert.resolver])
    }
  }

  return (
    <div className={`obj-card${obj.enabled ? '' : ' disabled'}`}>
      <div className="obj-head">
        <span className={`tile ${tile}`}>{icon}</span>
        <div>
          <b>{obj.name}</b>
          <Space size={4} style={{ marginTop: 4 }} wrap>
            {badges.map((b) => (
              <Tag key={b} style={{ ...mono, fontSize: 10.5, marginInlineEnd: 0 }}>{b}</Tag>
            ))}
          </Space>
        </div>
        <div className="actions">
          <Switch size="small" checked={obj.enabled} loading={toggling} onChange={onToggle} />
          <Button size="small" onClick={onEdit}>Editar</Button>
          <Popconfirm title="¿Eliminar?" onConfirm={onDelete}>
            <Button size="small" danger>✕</Button>
          </Popconfirm>
        </div>
      </div>
      {servers.map((s, i) => (
        <div className="server-row" key={i}>
          <span>{s.text}</span>
          {s.extra && <span className="w">{s.extra}</span>}
        </div>
      ))}
      {kv.length > 0 && (
        <div className="kv-box">
          {kv.map(([k, v], i) => (
            <div key={i}>
              <span className="k">{k}</span>
              <span className="v">{v}</span>
            </div>
          ))}
        </div>
      )}
      {foot.length > 0 && (
        <div className="obj-foot">
          {foot.map((f, i) => (
            <span key={i} style={f.startsWith('transport') ? { color: '#22d3ee' } : undefined}>{f}</span>
          ))}
        </div>
      )}
    </div>
  )
}

function summary(obj: ConfigObject): string {
  const cfg = obj.config as Cfg
  if (obj.kind.endsWith('_middleware') || obj.kind.endsWith('_service')) return Object.keys(cfg)[0] ?? ''
  if (obj.kind === 'tls_option') return [cfg.minVersion, cfg.clientAuth && 'mTLS', cfg.sniStrict && 'sniStrict'].filter(Boolean).join(' · ') || 'options'
  if (obj.kind === 'tls_certificate') return 'PEM'
  return Object.keys(cfg).slice(0, 3).join(', ')
}

export function ConfigCrudPage({ page }: { page: KindPage }) {
  const { selected } = useInstances()
  const qc = useQueryClient()
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<ConfigObject | null>(null)
  const [filter, setFilter] = useState('')

  const isRouter = page.kind.endsWith('_router')
  const isUdp = page.kind.startsWith('udp')
  // Routers y certificados como tabla; el resto como cards (diseño de referencia)
  const isCards = !isRouter && page.kind !== 'tls_certificate'
  const queryKey = ['configs', selected?.id, page.kind]

  const { data = [], isLoading } = useQuery({
    queryKey,
    enabled: !!selected,
    queryFn: async () =>
      (await api.get<ConfigObject[]>(`/instances/${selected!.id}/configs/${page.kind}`)).data,
  })

  const rows = filter
    ? data.filter(
        (o) =>
          o.name.toLowerCase().includes(filter.toLowerCase()) ||
          JSON.stringify(o.config).toLowerCase().includes(filter.toLowerCase()),
      )
    : data

  const invalidate = () => {
    qc.invalidateQueries({ queryKey })
    qc.invalidateQueries({ queryKey: ['refs', selected?.id] })
    qc.invalidateQueries({ queryKey: ['diff', selected?.id] })
  }

  const toggle = useMutation({
    mutationFn: async (obj: ConfigObject) =>
      api.put(`/instances/${selected!.id}/configs/${page.kind}/${obj.id}`, {
        name: obj.name,
        config: obj.config,
        enabled: !obj.enabled,
      }),
    onSuccess: (_, obj) => {
      message.success(`'${obj.name}' ${obj.enabled ? 'deshabilitado' : 'habilitado'} — recordá publicar`)
      invalidate()
    },
    onError: (err) => message.error(errMsg(err), 6),
  })

  const remove = useMutation({
    mutationFn: async (id: number) => api.delete(`/instances/${selected!.id}/configs/${page.kind}/${id}`),
    onSuccess: () => {
      message.success('Eliminado')
      invalidate()
    },
    onError: (err) => message.error(errMsg(err), 6),
  })

  const openModal = (obj: ConfigObject | null) => {
    setEditing(obj)
    setModalOpen(true)
  }

  if (!selected) return <Empty description="Creá y seleccioná una instancia primero (menú Instancias)" />

  const nameCol = {
    title: 'Name',
    dataIndex: 'name',
    width: 190,
    sorter: (a: ConfigObject, b: ConfigObject) => a.name.localeCompare(b.name),
    render: (_: unknown, r: ConfigObject) => (
      <span>
        <span style={{ color: r.enabled ? '#10b981' : '#4b5563', marginRight: 7 }}>●</span>
        <Typography.Text strong style={mono}>{r.name}</Typography.Text>
        {isRouter && (r.config as Cfg).priority != null && (
          <div style={{ marginLeft: 17 }}>
            <Tag style={{ ...mono, fontSize: 10.5 }}>priority {(r.config as Cfg).priority}</Tag>
          </div>
        )}
      </span>
    ),
  }

  const enabledCol = {
    title: 'Enabled',
    width: 90,
    render: (_: unknown, r: ConfigObject) => (
      <Switch
        size="small"
        checked={r.enabled}
        loading={toggle.isPending && toggle.variables?.id === r.id}
        onChange={() => toggle.mutate(r)}
      />
    ),
  }

  const actionsCol = {
    title: '',
    width: 150,
    render: (_: unknown, r: ConfigObject) => (
      <Space>
        <Button size="small" onClick={() => openModal(r)}>Editar</Button>
        <Popconfirm title="¿Eliminar?" onConfirm={() => remove.mutate(r.id)}>
          <Button size="small" danger>Eliminar</Button>
        </Popconfirm>
      </Space>
    ),
  }

  const columns: ColumnsType<ConfigObject> = isRouter
    ? [
        nameCol,
        ...(!isUdp
          ? [{ title: 'Rule', render: (_: unknown, r: ConfigObject) => <RuleBox rule={(r.config as Cfg).rule} /> }]
          : []),
        {
          title: 'Entry points', width: 140,
          render: (_, r) =>
            (r.config as Cfg).entryPoints?.length ? (
              <Chips items={(r.config as Cfg).entryPoints} />
            ) : (
              <span style={{ ...mono, color: 'var(--muted)' }}>todos</span>
            ),
        },
        {
          title: 'Service', width: 170,
          render: (_, r) => (
            <span style={mono}><span style={{ color: '#10b981' }}>→ </span>{(r.config as Cfg).service}</span>
          ),
        },
        ...(!isUdp
          ? [
              { title: 'Middlewares', render: (_: unknown, r: ConfigObject) => <Chips items={(r.config as Cfg).middlewares} color="purple" /> },
              { title: 'TLS', width: 180, render: (_: unknown, r: ConfigObject) => <TlsCell cfg={r.config as Cfg} /> },
            ]
          : []),
        enabledCol,
        actionsCol,
      ]
    : [
        nameCol,
        {
          title: 'Tipo / resumen', width: 200,
          render: (_, r) => <Typography.Text code style={mono}>{summary(r)}</Typography.Text>,
        },
        { title: 'Relaciones', render: (_, r) => <Relations obj={r} /> },
        enabledCol,
        actionsCol,
      ]

  return (
    <Card
      title={
        <Space>
          {page.title}
          <Tag style={mono}>{rows.length}</Tag>
        </Space>
      }
      extra={
        <Space>
          <Input.Search
            allowClear
            placeholder="filtrar…"
            size="small"
            style={{ width: 200 }}
            onSearch={setFilter}
            onChange={(e) => !e.target.value && setFilter('')}
          />
          <Button type="primary" onClick={() => openModal(null)}>+ Nuevo</Button>
        </Space>
      }
    >
      <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>{page.description}</Typography.Paragraph>
      {isCards ? (
        rows.length ? (
          <div className="obj-grid">
            {rows.map((r) => (
              <ObjectCard
                key={r.id}
                obj={r}
                onEdit={() => openModal(r)}
                onDelete={() => remove.mutate(r.id)}
                onToggle={() => toggle.mutate(r)}
                toggling={toggle.isPending && toggle.variables?.id === r.id}
              />
            ))}
          </div>
        ) : (
          <Empty description={isLoading ? 'Cargando…' : 'Sin objetos — creá el primero con + Nuevo'} />
        )
      ) : (
        <Table<ConfigObject>
          rowKey="id"
          loading={isLoading}
          dataSource={rows}
          size="small"
          pagination={{ pageSize: 20, hideOnSinglePage: true }}
          columns={columns}
        />
      )}
      <ObjectModal page={page} open={modalOpen} editing={editing} onClose={() => setModalOpen(false)} />
    </Card>
  )
}
