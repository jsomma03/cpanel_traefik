import { useQuery } from '@tanstack/react-query'
import { Alert, Card, Col, Empty, Row, Statistic, Table, Tag } from 'antd'
import { api } from '../api/client'
import { useInstances } from '../state'

interface AppliedRouter {
  name: string
  rule?: string
  service?: string
  status?: string
  provider?: string
}

export default function Dashboard() {
  const { selected } = useInstances()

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

  if (!selected) return <Empty description="Creá y seleccioná una instancia primero (menú Instancias)" />

  const ov = status?.overview
  const counts = [
    { title: 'HTTP routers', value: ov?.http?.routers?.total ?? '—', errors: ov?.http?.routers?.errors },
    { title: 'HTTP services', value: ov?.http?.services?.total ?? '—', errors: ov?.http?.services?.errors },
    { title: 'HTTP middlewares', value: ov?.http?.middlewares?.total ?? '—', errors: ov?.http?.middlewares?.errors },
    { title: 'TCP routers', value: ov?.tcp?.routers?.total ?? '—', errors: ov?.tcp?.routers?.errors },
    { title: 'UDP routers', value: ov?.udp?.routers?.total ?? '—', errors: ov?.udp?.routers?.errors },
  ]

  return (
    <div>
      {status && !status.reachable && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message={`La API de Traefik no responde: ${status.error}`}
        />
      )}
      {status?.reachable && (
        <Alert
          type="success"
          showIcon
          style={{ marginBottom: 16 }}
          message={`Instancia '${selected.name}' conectada — Traefik ${status.version} — KV ${
            status.kv_reachable ? 'accesible' : 'INACCESIBLE'
          }`}
        />
      )}
      <Row gutter={16} style={{ marginBottom: 24 }}>
        {counts.map((c) => (
          <Col span={4} key={c.title}>
            <Card size="small">
              <Statistic title={c.title} value={c.value} />
              {!!c.errors && <Tag color="red">{c.errors} con error</Tag>}
            </Card>
          </Col>
        ))}
      </Row>
      <Card title="Routers HTTP aplicados (según la API de Traefik)" size="small">
        <Table<AppliedRouter>
          rowKey="name"
          dataSource={routers}
          size="small"
          pagination={{ pageSize: 10 }}
          columns={[
            { title: 'Nombre', dataIndex: 'name' },
            { title: 'Regla', dataIndex: 'rule' },
            { title: 'Service', dataIndex: 'service' },
            { title: 'Provider', dataIndex: 'provider', render: (v) => <Tag>{v}</Tag> },
            {
              title: 'Estado',
              dataIndex: 'status',
              render: (v) => <Tag color={v === 'enabled' ? 'green' : 'red'}>{v}</Tag>,
            },
          ]}
        />
      </Card>
    </div>
  )
}
