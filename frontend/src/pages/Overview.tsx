import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Card, Col, Empty, List, Row, Space, Statistic, Table, Tag, Typography } from 'antd'
import { Area, AreaChart, ResponsiveContainer, Tooltip as ChartTooltip } from 'recharts'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useEntrypoints } from '../api/hooks'
import { useInstances } from '../state'

interface AppliedRouter {
  name: string
  rule?: string
  service?: string
  status?: string
  provider?: string
}

/** Serie Prometheus → filas {ts, v} sumando todas las series */
function seriesRows(data: any): { ts: number; v: number }[] {
  const result: { values: [number, string][] }[] = data?.data?.result ?? []
  const byTs = new Map<number, number>()
  for (const s of result)
    for (const [ts, val] of s.values) byTs.set(ts, (byTs.get(ts) ?? 0) + (Number(val) || 0))
  return [...byTs.entries()].sort((a, b) => a[0] - b[0]).map(([ts, v]) => ({ ts, v }))
}

function lastVal(data: any): number | null {
  const rows = seriesRows(data)
  return rows.length ? rows[rows.length - 1].v : null
}

function fmtBytes(v: number): string {
  if (v >= 1024 ** 3) return `${(v / 1024 ** 3).toFixed(2)} GiB`
  if (v >= 1024 ** 2) return `${(v / 1024 ** 2).toFixed(1)} MiB`
  return `${(v / 1024).toFixed(0)} KiB`
}

function fmtUptime(v: number): string {
  const d = Math.floor(v / 86400)
  const h = Math.floor((v % 86400) / 3600)
  const m = Math.floor((v % 3600) / 60)
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m}m`
  return `${m}m`
}

function useOvMetric(name: string) {
  const { selected } = useInstances()
  return useQuery({
    queryKey: ['ovm', selected?.id, name],
    enabled: !!selected?.prometheus_url,
    refetchInterval: 30000,
    queryFn: async () =>
      (await api.get(`/instances/${selected!.id}/metrics/${name}`, { params: { minutes: 60 } })).data,
  })
}

/** Tile de recurso: valor grande + sparkline de la última hora */
function SparkStat({ title, color, data, format }: {
  title: string
  color: string
  data: any
  format: (v: number) => string
}) {
  const rows = seriesRows(data)
  const last = rows.length ? rows[rows.length - 1].v : null
  const gid = `g-${title.replace(/\W/g, '')}`
  return (
    <div className="spark-stat" style={{ ['--spark' as any]: color }}>
      <div className="ss-head">
        <span className="ss-title">{title}</span>
        <span className="ss-value">{last == null ? '—' : format(last)}</span>
      </div>
      <div className="ss-chart">
        <ResponsiveContainer width="100%" height={52}>
          <AreaChart data={rows} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.35} />
                <stop offset="100%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <ChartTooltip
              labelFormatter={() => ''}
              formatter={(v: any) => [format(Number(v)), title]}
              contentStyle={{ background: '#161d26', border: '1px solid #2c3b4e', borderRadius: 8, fontSize: 12 }}
            />
            <Area dataKey="v" stroke={color} strokeWidth={1.6} fill={`url(#${gid})`} type="monotone" isAnimationActive={false} dot={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="ss-foot">última hora</div>
    </div>
  )
}

export default function Overview() {
  const { selected } = useInstances()
  const navigate = useNavigate()
  const { data: entrypoints = [] } = useEntrypoints(true)

  const { data: status } = useQuery({
    queryKey: ['status', selected?.id],
    enabled: !!selected,
    refetchInterval: 15000,
    queryFn: async () => (await api.get(`/instances/${selected!.id}/status`)).data,
  })

  const { data: routers = [] } = useQuery({
    queryKey: ['applied', selected?.id, 'http/routers'],
    enabled: !!selected && !!status?.reachable,
    refetchInterval: 15000,
    queryFn: async () =>
      (await api.get<AppliedRouter[]>(`/instances/${selected!.id}/applied/http/routers`)).data,
  })

  const { data: diff } = useQuery({
    queryKey: ['diff', selected?.id],
    enabled: !!selected,
    refetchInterval: 30000,
    queryFn: async () => (await api.get(`/instances/${selected!.id}/diff`)).data,
  })

  const { data: history = [] } = useQuery({
    queryKey: ['history', selected?.id],
    enabled: !!selected,
    queryFn: async () => (await api.get(`/instances/${selected!.id}/history`)).data,
  })

  const { data: logErrors } = useQuery({
    queryKey: ['logErrors', selected?.id],
    enabled: !!selected,
    refetchInterval: 30000,
    queryFn: async () =>
      (await api.get(`/instances/${selected!.id}/logs/errors`, { params: { minutes: 15 } })).data,
  })

  // Recursos del proceso (vía Prometheus)
  const cpu = useOvMetric('cpu_percent')
  const mem = useOvMetric('memory_bytes')
  const rps = useOvMetric('rps_total')
  const conns = useOvMetric('open_connections')
  const goroutines = useOvMetric('goroutines')
  const fds = useOvMetric('open_fds')
  const uptime = useOvMetric('uptime_seconds')

  if (!selected) return <Empty description="Creá y seleccioná una instancia primero (menú Instancias)" />

  const ov = status?.overview
  const pendingChanges = diff
    ? Object.keys(diff.added ?? {}).length + Object.keys(diff.changed ?? {}).length + Object.keys(diff.removed ?? {}).length
    : 0
  const validationErrors: string[] = diff?.validation_errors ?? []
  const up = lastVal(uptime.data)
  const http5xx = logErrors?.http_5xx ?? 0
  const logLevelErrors = logErrors?.log_errors ?? 0

  return (
    <div>
      {/* ── Banda de alertas: cambios pendientes + errores de logs ── */}
      {pendingChanges > 0 && (
        <Alert type={validationErrors.length ? 'error' : 'warning'} showIcon style={{ marginBottom: 12 }}
          message={
            validationErrors.length
              ? `${pendingChanges} cambios sin publicar · ${validationErrors.length} con errores de validación`
              : `${pendingChanges} cambios sin publicar`
          }
          description={validationErrors.length ? validationErrors.slice(0, 3).join(' · ') : undefined}
          action={
            <Button size="small" type={validationErrors.length ? 'default' : 'primary'} onClick={() => navigate('/publish')}>
              {validationErrors.length ? 'Revisar' : 'Publicar'}
            </Button>
          } />
      )}
      {(http5xx > 0 || logLevelErrors > 0) && (
        <Alert type="error" showIcon style={{ marginBottom: 12 }}
          message={
            <Space size={16}>
              <span>Errores en los últimos {logErrors?.minutes ?? 15} min:</span>
              {http5xx > 0 && <Tag color="red">{http5xx} respuestas 5xx</Tag>}
              {logLevelErrors > 0 && <Tag color="red">{logLevelErrors} errores de log</Tag>}
            </Space>
          }
          action={<Button size="small" onClick={() => navigate('/logs')}>Ver logs</Button>} />
      )}
      {status && !status.reachable && (
        <Alert type="error" showIcon style={{ marginBottom: 14 }}
          message={`La API de Traefik no responde: ${status.error}`}
          description="El KV sigue sirviendo la última configuración publicada." />
      )}
      {status && (
        <Card size="small" style={{ marginBottom: 14 }}
          title="Salud de la instancia"
          extra={
            status.reachable && status.kv_reachable
              ? <span className="mono" style={{ color: 'var(--green)', fontSize: 12 }}><span className="live-dot" />Operativa</span>
              : <span className="mono" style={{ color: 'var(--red)', fontSize: 12 }}><span className="live-dot off" />Degradada</span>
          }>
          <div className="health">
            <div className={`h ${status.reachable ? 'ok' : 'bad'}`}>
              <div className="hv">{status.reachable ? `v${status.version}` : 'DOWN'}</div>
              <div className="hk">API Traefik</div>
            </div>
            <div className={`h ${status.kv_reachable ? 'ok' : 'bad'}`}>
              <div className="hv">{status.kv_reachable ? 'OK' : 'DOWN'}</div>
              <div className="hk">KV {selected.kv_type}</div>
            </div>
            <div className={`h ${up != null ? 'ok' : ''}`}>
              <div className="hv">{up != null ? fmtUptime(up) : '—'}</div>
              <div className="hk">uptime</div>
            </div>
            <div className={`h ${routers.some((r) => r.status !== 'enabled') ? 'warn' : 'ok'}`}>
              <div className="hv">{routers.filter((r) => r.status === 'enabled').length}/{routers.length}</div>
              <div className="hk">routers aplicados</div>
            </div>
            <div className={`h ${pendingChanges ? 'warn' : 'ok'}`}>
              <div className="hv">{pendingChanges}</div>
              <div className="hk">cambios sin publicar</div>
            </div>
            <div className={`h ${validationErrors.length ? 'bad' : 'ok'}`}>
              <div className="hv">{validationErrors.length}</div>
              <div className="hk">errores validación</div>
            </div>
          </div>
        </Card>
      )}
      {selected.prometheus_url ? (
        <div className="spark-grid" style={{ marginBottom: 14 }}>
          <SparkStat title="CPU" color="#38d1ff" data={cpu.data} format={(v) => `${v.toFixed(1)} %`} />
          <SparkStat title="Memoria" color="#a78bfa" data={mem.data} format={fmtBytes} />
          <SparkStat title="Requests/s" color="#00e08a" data={rps.data} format={(v) => v.toFixed(1)} />
          <SparkStat title="Conexiones" color="#ffb224" data={conns.data} format={(v) => v.toFixed(0)} />
        </div>
      ) : (
        <Alert type="info" showIcon style={{ marginBottom: 14 }}
          message="Sin Prometheus configurado: no se pueden mostrar CPU/memoria/tráfico de la instancia (configuralo en Instancias)." />
      )}

      <Row gutter={14} style={{ marginBottom: 14 }}>
        <Col span={4}><Card size="small"><Statistic title="HTTP routers" value={ov?.http?.routers?.total ?? '—'} />
          {!!ov?.http?.routers?.errors && <Tag color="red">{ov.http.routers.errors} con error</Tag>}</Card></Col>
        <Col span={4}><Card size="small"><Statistic title="HTTP services" value={ov?.http?.services?.total ?? '—'} /></Card></Col>
        <Col span={4}><Card size="small"><Statistic title="HTTP middlewares" value={ov?.http?.middlewares?.total ?? '—'} /></Card></Col>
        <Col span={4}><Card size="small"><Statistic title="TCP routers" value={ov?.tcp?.routers?.total ?? '—'} /></Card></Col>
        <Col span={4}><Card size="small"><Statistic title="UDP routers" value={ov?.udp?.routers?.total ?? '—'} /></Card></Col>
        <Col span={4}><Card size="small">
          <Statistic title="Cambios sin publicar" value={pendingChanges}
            valueStyle={pendingChanges ? { color: 'var(--amber)' } : undefined} /></Card></Col>
      </Row>

      <Row gutter={14}>
        <Col span={15}>
          <Card title="Routers HTTP aplicados (API de Traefik)" size="small">
            <Table<AppliedRouter>
              rowKey="name"
              dataSource={routers}
              size="small"
              pagination={{ pageSize: 8 }}
              columns={[
                { title: 'Nombre', dataIndex: 'name', render: (v) => <span className="mono">{v}</span> },
                { title: 'Regla', dataIndex: 'rule', render: (v) => <Typography.Text code>{v}</Typography.Text> },
                { title: 'Service', dataIndex: 'service', render: (v) => <span className="mono">→ {v}</span> },
                { title: 'Provider', dataIndex: 'provider', width: 90, render: (v) => <Tag>{v}</Tag> },
                {
                  title: 'Estado', dataIndex: 'status', width: 100,
                  render: (v) => <Tag color={v === 'enabled' ? 'green' : 'red'}>{v}</Tag>,
                },
              ]}
            />
          </Card>
        </Col>
        <Col span={9}>
          <Card title="Instancia" size="small" style={{ marginBottom: 14 }}>
            <div className="kv-box">
              <div><span className="k">API Traefik</span><span className="v">{selected.traefik_api_url}</span></div>
              <div><span className="k">KV</span><span className="v">{selected.kv_type} · {selected.kv_address}</span></div>
              <div><span className="k">prefijo (rootKey)</span><span className="v">{selected.kv_prefix}</span></div>
              {selected.prometheus_url && (
                <div><span className="k">goroutines / fds</span>
                  <span className="v">{lastVal(goroutines.data)?.toFixed(0) ?? '—'} / {lastVal(fds.data)?.toFixed(0) ?? '—'}</span></div>
              )}
              {selected.cert_resolvers && (
                <div><span className="k">cert resolvers</span><span className="v">{selected.cert_resolvers}</span></div>
              )}
            </div>
          </Card>
          <Card title="Entry points de la instancia" size="small" style={{ marginBottom: 14 }}>
            {entrypoints.length ? (
              <List
                size="small"
                dataSource={entrypoints as { name: string; address?: string }[]}
                renderItem={(ep) => {
                  const isHttps = ep.address?.includes(':443') || ep.name === 'websecure'
                  return (
                    <List.Item>
                      <span className="mono">{ep.name}</span>
                      <span>
                        <span className="mono" style={{ color: 'var(--muted)', marginRight: 8 }}>{ep.address}</span>
                        {isHttps && <Tag color="green">https · default</Tag>}
                      </span>
                    </List.Item>
                  )
                }}
              />
            ) : (
              <Typography.Text type="secondary">API de la instancia inaccesible</Typography.Text>
            )}
          </Card>
          <Card title="Actividad reciente (publicaciones)" size="small">
            <List
              size="small"
              dataSource={history.slice(0, 6)}
              renderItem={(h: any) => (
                <List.Item>
                  <List.Item.Meta
                    title={
                      <span>
                        <Tag color={h.status === 'ok' ? 'green' : h.status === 'rollback' ? 'orange' : 'red'}>{h.status}</Tag>
                        <span className="mono">#{h.id} · {h.message}</span>
                      </span>
                    }
                    description={`${new Date(h.created_at).toLocaleString()} · ${h.username} · ${h.keys_count} claves`}
                  />
                </List.Item>
              )}
            />
          </Card>
        </Col>
      </Row>
    </div>
  )
}
