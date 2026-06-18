import { useQuery } from '@tanstack/react-query'
import { Alert, Card, Col, Empty, Row, Segmented, Statistic, Switch } from 'antd'
import { useState } from 'react'
import {
  CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { api } from '../api/client'
import { useInstances } from '../state'

const COLORS = ['#00e08a', '#38d1ff', '#ffb224', '#ff4d5e', '#a78bfa', '#f472b6', '#facc15']

interface PromSeries {
  metric: Record<string, string>
  values: [number, string][]
}

function seriesName(metric: Record<string, string>): string {
  const { __name__, ...rest } = metric
  const vals = Object.values(rest)
  return vals.length ? vals.join(' / ') : 'total'
}

function useMetric(query: string, minutes: number, refetch: boolean) {
  const { selected } = useInstances()
  return useQuery({
    queryKey: ['metrics', selected?.id, query, minutes],
    enabled: !!selected?.prometheus_url,
    refetchInterval: refetch ? 30000 : false,
    queryFn: async () =>
      (await api.get(`/instances/${selected!.id}/metrics/${query}`, { params: { minutes } })).data,
  })
}

function lastSum(data: any, filter?: (name: string) => boolean): number {
  const result: PromSeries[] = data?.data?.result ?? []
  let sum = 0
  for (const s of result) {
    if (filter && !filter(seriesName(s.metric))) continue
    const last = s.values[s.values.length - 1]
    if (last) sum += Number(last[1]) || 0
  }
  return sum
}

function Chart({ data, title, unit, isError }: { data: any; title: string; unit?: string; isError: boolean }) {
  const result: PromSeries[] = data?.data?.result ?? []
  const byTs = new Map<number, Record<string, number | string>>()
  for (const s of result) {
    const name = seriesName(s.metric)
    for (const [ts, val] of s.values) {
      const row = byTs.get(ts) ?? { ts }
      row[name] = Number(Number(val).toFixed(4))
      byTs.set(ts, row)
    }
  }
  const rows = [...byTs.values()].sort((a, b) => (a.ts as number) - (b.ts as number))
  const names = result.map((s) => seriesName(s.metric))

  return (
    <Card size="small" title={title}>
      {isError && <Alert type="warning" message="No se pudieron obtener métricas" />}
      <ResponsiveContainer width="100%" height={230}>
        <LineChart data={rows}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e2937" />
          <XAxis dataKey="ts" tickFormatter={(ts) => new Date(ts * 1000).toLocaleTimeString()} fontSize={11} stroke="#8a96a8" />
          <YAxis fontSize={11} unit={unit} stroke="#8a96a8" />
          <Tooltip
            labelFormatter={(ts) => new Date(Number(ts) * 1000).toLocaleString()}
            contentStyle={{ background: '#161d26', border: '1px solid #2c3b4e', borderRadius: 8 }}
          />
          <Legend />
          {names.map((n, i) => (
            <Line key={n} dataKey={n} stroke={COLORS[i % COLORS.length]} dot={false} type="monotone" isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </Card>
  )
}

export default function Metrics() {
  const { selected } = useInstances()
  const [minutes, setMinutes] = useState(60)
  const [live, setLive] = useState(true)

  const rpsEp = useMetric('rps_by_entrypoint', minutes, live)
  const rpsCode = useMetric('rps_by_code', minutes, live)
  const rpsSvc = useMetric('rps_by_service', minutes, live)
  const p50 = useMetric('latency_p50', minutes, live)
  const p95 = useMetric('latency_p95', minutes, live)
  const p99 = useMetric('latency_p99', minutes, live)
  const conns = useMetric('open_connections', minutes, live)
  const cpu = useMetric('cpu_percent', minutes, live)
  const mem = useMetric('memory_mb', minutes, live)

  if (!selected) return <Empty description="Creá y seleccioná una instancia primero (menú Instancias)" />
  if (!selected.prometheus_url)
    return <Alert type="warning" showIcon message="La instancia no tiene URL de Prometheus configurada (editala en Instancias)." />

  const totalRps = lastSum(rpsEp.data)
  const errRps = lastSum(rpsCode.data, (n) => n.startsWith('5'))
  const errRate = totalRps > 0 ? (errRps / totalRps) * 100 : 0
  const fmtMs = (data: any) => {
    const v = lastSum(data)
    return v ? `${(v * 1000).toFixed(0)}` : '—'
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 12, marginBottom: 14, alignItems: 'center' }}>
        <Segmented value={minutes} onChange={(v) => setMinutes(v as number)}
          options={[{ label: '30 min', value: 30 }, { label: '1 h', value: 60 }, { label: '6 h', value: 360 }, { label: '24 h', value: 1440 }]} />
        <span style={{ color: 'var(--muted)' }}>
          <Switch size="small" checked={live} onChange={setLive} /> auto-refresh 30s
        </span>
      </div>

      <Row gutter={14} style={{ marginBottom: 14 }}>
        <Col span={6}><Card size="small"><Statistic title="Requests/s (ahora)" value={totalRps.toFixed(1)} /></Card></Col>
        <Col span={6}><Card size="small">
          <Statistic title="Latencia p50 / p95 / p99 (ms)" value={`${fmtMs(p50.data)} / ${fmtMs(p95.data)} / ${fmtMs(p99.data)}`} /></Card></Col>
        <Col span={6}><Card size="small">
          <Statistic title="Error rate 5xx" value={errRate.toFixed(2)} suffix="%"
            valueStyle={errRate > 1 ? { color: '#ef4444' } : { color: '#10b981' }} /></Card></Col>
        <Col span={6}><Card size="small"><Statistic title="Conexiones abiertas" value={lastSum(conns.data).toFixed(0)} /></Card></Col>
      </Row>

      <Row gutter={[14, 14]}>
        <Col xs={24} lg={12}><Chart data={rpsEp.data} isError={rpsEp.isError} title="Requests/s por entrypoint" /></Col>
        <Col xs={24} lg={12}><Chart data={rpsCode.data} isError={rpsCode.isError} title="Requests/s por código HTTP" /></Col>
        <Col xs={24} lg={12}><Chart data={rpsSvc.data} isError={rpsSvc.isError} title="Requests/s por service" /></Col>
        <Col xs={24} lg={12}><Chart data={p95.data} isError={p95.isError} title="Latencia p95" unit="s" /></Col>
        <Col xs={24} lg={12}><Chart data={p50.data} isError={p50.isError} title="Latencia p50" unit="s" /></Col>
        <Col xs={24} lg={12}><Chart data={conns.data} isError={conns.isError} title="Conexiones abiertas" /></Col>
        <Col xs={24} lg={12}><Chart data={cpu.data} isError={cpu.isError} title="CPU del proceso Traefik" unit="%" /></Col>
        <Col xs={24} lg={12}><Chart data={mem.data} isError={mem.isError} title="Memoria del proceso Traefik" unit="MB" /></Col>
      </Row>
    </div>
  )
}
