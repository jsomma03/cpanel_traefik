import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Card, Empty, InputNumber, Space, Table, Tag, Typography } from 'antd'
import { useState } from 'react'
import { api } from '../api/client'
import { useInstances } from '../state'

interface DomainStatus {
  domain: string
  routers: string[]
  source: string
  ok?: boolean
  error?: string
  issuer?: string
  sans?: string[]
  not_after?: string
  days_left?: number
  expired?: boolean
  matches?: boolean
  is_default_cert?: boolean
}

const mono = { fontFamily: 'var(--mono)', fontSize: 12.5 } as const

export default function TlsStatus() {
  const { selected } = useInstances()
  const [port, setPort] = useState(443)

  const { data, isFetching, refetch, isError, error } = useQuery({
    queryKey: ['tls-status', selected?.id, port],
    enabled: !!selected,
    refetchInterval: 5 * 60_000,
    queryFn: async () =>
      (await api.get<{ probe_target: string; domains: DomainStatus[] }>(
        `/instances/${selected!.id}/tls-status`, { params: { port } },
      )).data,
  })

  if (!selected) return <Empty description="Creá y seleccioná una instancia primero" />

  const rows = data?.domains ?? []

  return (
    <Card
      title={
        <Space>
          Estado de certificados (ACME / cargados)
          {data && <Tag style={mono}>sondeo a {data.probe_target}</Tag>}
        </Space>
      }
      extra={
        <Space>
          <span style={{ color: 'var(--muted)', fontSize: 13 }}>Puerto TLS</span>
          <InputNumber size="small" min={1} max={65535} value={port} onChange={(v) => v && setPort(v)} style={{ width: 90 }} />
          <Button size="small" loading={isFetching} onClick={() => refetch()}>↻ Sondear</Button>
        </Space>
      }
    >
      <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
        Se conecta al entrypoint TLS de la instancia con el SNI de cada dominio gestionado (routers con TLS,
        sin passthrough) y muestra el certificado que Traefik está sirviendo realmente — sea emitido por ACME
        (Let's Encrypt) o cargado manualmente. Los certificados ACME se renuevan solos; si acá aparece el
        certificado default de Traefik, el resolver todavía no emitió.
      </Typography.Paragraph>
      {isError && <Alert type="error" showIcon style={{ marginBottom: 12 }} message={String(error)} />}
      {!rows.length && !isFetching && (
        <Empty description="No hay routers habilitados con TLS terminado en Traefik (los passthrough no aplican)" />
      )}
      <Table<DomainStatus>
        rowKey="domain"
        dataSource={rows}
        loading={isFetching}
        size="small"
        pagination={false}
        columns={[
          { title: 'Dominio', dataIndex: 'domain', render: (v) => <span style={mono}>{v}</span> },
          {
            title: 'Routers', dataIndex: 'routers',
            render: (v: string[]) => v.map((r) => <Tag key={r} style={mono}>{r}</Tag>),
          },
          {
            title: 'Origen', dataIndex: 'source',
            render: (v: string) =>
              v.includes('SNI') ? <Tag color="gold" style={mono}>📜 {v}</Tag> : <Tag color="green" style={mono}>🔄 ACME: {v}</Tag>,
          },
          {
            title: 'Certificado servido',
            render: (_, r) => {
              if (r.ok === false) return <Tag color="red">sin respuesta: {r.error}</Tag>
              if (r.is_default_cert)
                return <Tag color="red">⚠ TRAEFIK DEFAULT CERT — ACME aún no emitió</Tag>
              return (
                <span style={mono}>
                  {r.issuer}
                  {r.matches === false && <Tag color="red" style={{ marginLeft: 6 }}>NO matchea el dominio</Tag>}
                </span>
              )
            },
          },
          {
            title: 'Vence',
            render: (_, r) => {
              if (!r.ok || !r.not_after) return null
              const color = r.expired ? 'red' : (r.days_left ?? 0) < 15 ? 'red' : (r.days_left ?? 0) < 30 ? 'orange' : 'green'
              return (
                <Space>
                  <span style={mono}>{r.not_after.slice(0, 10)}</span>
                  <Tag color={color}>{r.expired ? 'VENCIDO' : `${r.days_left} días`}</Tag>
                </Space>
              )
            },
          },
        ]}
      />
    </Card>
  )
}
