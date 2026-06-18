import { useQuery } from '@tanstack/react-query'
import { Alert, Card, Empty, Input, Segmented, Select, Space, Switch, Table, Tag, Typography } from 'antd'
import { useState } from 'react'
import { api } from '../api/client'
import { useInstances } from '../state'

interface AccessRow {
  key: string
  ts: string
  status?: number
  method?: string
  path?: string
  router?: string
  service?: string
  duration?: number
  clientIp?: string
  raw: string
}

interface TraefikRow {
  key: string
  ts: string
  level?: string
  msg?: string
  raw: string
}

const LEVEL_COLOR: Record<string, string> = { error: 'red', warn: 'orange', warning: 'orange', info: 'blue', debug: 'default' }

export default function Logs() {
  const { selected } = useInstances()
  const [source, setSource] = useState<'access' | 'traefik'>('access')
  const [minutes, setMinutes] = useState(15)
  const [status, setStatus] = useState<string | undefined>()
  const [method, setMethod] = useState<string | undefined>()
  const [level, setLevel] = useState<string | undefined>()
  const [search, setSearch] = useState('')
  const [live, setLive] = useState(false)

  const { data, isError, error, isFetching } = useQuery({
    queryKey: ['logs', selected?.id, source, minutes, status, method, level, search],
    enabled: !!selected && !!selected.loki_url,
    refetchInterval: live ? 5000 : false,
    queryFn: async () =>
      (
        await api.get(`/instances/${selected!.id}/logs`, {
          params: {
            minutes, limit: 300, source,
            status: source === 'access' ? status : undefined,
            method: source === 'access' ? method : undefined,
            level: source === 'traefik' ? level : undefined,
            search: search || undefined,
          },
        })
      ).data,
  })

  if (!selected) return <Empty description="Creá y seleccioná una instancia primero (menú Instancias)" />
  if (!selected.loki_url)
    return <Alert type="warning" showIcon message="La instancia no tiene URL de Loki configurada (editala en Instancias)." />

  const accessRows: AccessRow[] = []
  const traefikRows: TraefikRow[] = []
  for (const stream of data?.data?.result ?? []) {
    for (const [ts, line] of stream.values ?? []) {
      let parsed: Record<string, unknown> = {}
      try {
        parsed = JSON.parse(line)
      } catch { /* línea no JSON */ }
      const when = new Date(Number(ts) / 1e6).toLocaleString()
      if (source === 'access') {
        accessRows.push({
          key: `${ts}-${accessRows.length}`,
          ts: when,
          status: parsed.DownstreamStatus as number,
          method: parsed.RequestMethod as string,
          path: parsed.RequestPath as string,
          router: parsed.RouterName as string,
          service: parsed.ServiceName as string,
          duration: parsed.Duration ? Number(parsed.Duration) / 1e6 : undefined,
          clientIp: parsed.ClientHost as string,
          raw: line,
        })
      } else {
        traefikRows.push({
          key: `${ts}-${traefikRows.length}`,
          ts: when,
          level: (parsed.level as string) ?? undefined,
          msg: (parsed.msg ?? parsed.message ?? line) as string,
          raw: line,
        })
      }
    }
  }
  accessRows.sort((a, b) => (a.ts < b.ts ? 1 : -1))
  traefikRows.sort((a, b) => (a.ts < b.ts ? 1 : -1))

  const counts = { ok: 0, warn: 0, err: 0 }
  for (const r of accessRows) {
    if (!r.status) continue
    if (r.status >= 500) counts.err++
    else if (r.status >= 400) counts.warn++
    else counts.ok++
  }

  return (
    <Card
      title={
        <Space>
          Logs — {selected.name}
          <Segmented
            value={source}
            onChange={(v) => setSource(v as 'access' | 'traefik')}
            options={[
              { label: '≡ Access (requests)', value: 'access' },
              { label: '⚙ Traefik (servicio)', value: 'traefik' },
            ]}
          />
        </Space>
      }
      extra={
        source === 'access' ? (
          <span>
            <Tag color="green">2xx/3xx {counts.ok}</Tag>
            <Tag color="orange">4xx {counts.warn}</Tag>
            <Tag color="red">5xx {counts.err}</Tag>
          </span>
        ) : (
          <Tag>{traefikRows.length} líneas</Tag>
        )
      }
    >
      <Space style={{ marginBottom: 16 }} wrap>
        <Select
          value={minutes}
          onChange={setMinutes}
          style={{ width: 140 }}
          options={[
            { value: 5, label: 'Últimos 5 min' },
            { value: 15, label: 'Últimos 15 min' },
            { value: 60, label: 'Última hora' },
            { value: 360, label: 'Últimas 6 h' },
            { value: 1440, label: 'Últimas 24 h' },
          ]}
        />
        {source === 'access' && (
          <>
            <Select placeholder="Status" allowClear style={{ width: 110 }} value={status} onChange={setStatus}
              options={['2..', '3..', '4..', '5..'].map((v) => ({ value: v, label: v.replace('..', 'xx') }))} />
            <Select placeholder="Método" allowClear style={{ width: 120 }} value={method} onChange={setMethod}
              options={['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD'].map((v) => ({ value: v, label: v }))} />
          </>
        )}
        {source === 'traefik' && (
          <Select placeholder="Nivel" allowClear style={{ width: 120 }} value={level} onChange={setLevel}
            options={['error', 'warning', 'info', 'debug'].map((v) => ({ value: v, label: v }))} />
        )}
        <Input.Search placeholder="Buscar texto en el log" style={{ width: 260 }} allowClear onSearch={setSearch} />
        <span>
          <Switch checked={live} onChange={setLive} /> Tail en vivo
        </span>
      </Space>
      {isError && <Alert type="error" showIcon style={{ marginBottom: 12 }} message={`Error consultando Loki: ${String(error)}`} />}

      {source === 'access' ? (
        <Table<AccessRow>
          rowKey="key"
          dataSource={accessRows}
          loading={isFetching && !accessRows.length}
          size="small"
          pagination={{ pageSize: 50 }}
          locale={{ emptyText: 'Sin access logs en el rango — generá tráfico por el entrypoint y verificá que el label de Loki de la instancia coincida con instance_name de promtail' }}
          expandable={{
            expandedRowRender: (r) => (
              <Typography.Paragraph code copyable style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{r.raw}</Typography.Paragraph>
            ),
          }}
          columns={[
            { title: 'Hora', dataIndex: 'ts', width: 175 },
            {
              title: 'Status', dataIndex: 'status', width: 85,
              render: (v?: number) => (v ? <Tag color={v < 400 ? 'green' : v < 500 ? 'orange' : 'red'}>{v}</Tag> : null),
            },
            { title: 'Método', dataIndex: 'method', width: 85 },
            { title: 'Path', dataIndex: 'path', ellipsis: true },
            { title: 'Router', dataIndex: 'router', ellipsis: true },
            {
              title: 'Duración', dataIndex: 'duration', width: 105,
              render: (v?: number) => (v != null ? `${v.toFixed(1)} ms` : null),
            },
            { title: 'Cliente', dataIndex: 'clientIp', width: 135 },
          ]}
        />
      ) : (
        <Table<TraefikRow>
          rowKey="key"
          dataSource={traefikRows}
          loading={isFetching && !traefikRows.length}
          size="small"
          pagination={{ pageSize: 50 }}
          locale={{ emptyText: 'Sin logs del servicio en el rango' }}
          expandable={{
            expandedRowRender: (r) => (
              <Typography.Paragraph code copyable style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{r.raw}</Typography.Paragraph>
            ),
          }}
          columns={[
            { title: 'Hora', dataIndex: 'ts', width: 175 },
            {
              title: 'Nivel', dataIndex: 'level', width: 95,
              render: (v?: string) => (v ? <Tag color={LEVEL_COLOR[v] ?? 'default'}>{v}</Tag> : null),
            },
            { title: 'Mensaje', dataIndex: 'msg', ellipsis: true },
          ]}
        />
      )}
    </Card>
  )
}
