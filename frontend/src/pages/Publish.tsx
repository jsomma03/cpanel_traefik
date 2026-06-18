import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Card,
  Empty,
  message,
  Popconfirm,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd'
import { api, errMsg } from '../api/client'
import { useInstances } from '../state'

interface Diff {
  added: Record<string, string>
  removed: Record<string, string>
  changed: Record<string, { from: string; to: string }>
  validation_errors: string[]
}

interface HistoryRow {
  id: number
  username: string
  status: string
  message: string
  keys_count: number
  created_at: string
}

export default function Publish() {
  const { selected } = useInstances()
  const qc = useQueryClient()

  const { data: diff, isLoading, refetch } = useQuery({
    queryKey: ['diff', selected?.id],
    enabled: !!selected,
    queryFn: async () => (await api.get<Diff>(`/instances/${selected!.id}/diff`)).data,
  })

  const { data: history = [] } = useQuery({
    queryKey: ['history', selected?.id],
    enabled: !!selected,
    queryFn: async () => (await api.get<HistoryRow[]>(`/instances/${selected!.id}/history`)).data,
  })

  const publish = useMutation({
    mutationFn: async () => (await api.post(`/instances/${selected!.id}/publish`)).data,
    onSuccess: (data) => {
      message.success(`Publicado: ${data.keys} claves (${data.diff_summary})`)
      qc.invalidateQueries({ queryKey: ['diff', selected?.id] })
      qc.invalidateQueries({ queryKey: ['history', selected?.id] })
    },
    onError: (err) => message.error(errMsg(err), 8),
  })

  const rollback = useMutation({
    mutationFn: async (historyId: number) =>
      (await api.post(`/instances/${selected!.id}/rollback/${historyId}`)).data,
    onSuccess: () => {
      message.success('Rollback aplicado al KV')
      qc.invalidateQueries({ queryKey: ['diff', selected?.id] })
      qc.invalidateQueries({ queryKey: ['history', selected?.id] })
    },
    onError: (err) => message.error(errMsg(err), 8),
  })

  if (!selected) return <Empty description="Creá y seleccioná una instancia primero (menú Instancias)" />

  const diffRows = diff
    ? [
        ...Object.entries(diff.added).map(([k, v]) => ({ key: k, type: 'añadida', value: v })),
        ...Object.entries(diff.changed).map(([k, v]) => ({
          key: k,
          type: 'modificada',
          value: `${v.from} → ${v.to}`,
        })),
        ...Object.entries(diff.removed).map(([k, v]) => ({ key: k, type: 'eliminada', value: v })),
      ]
    : []

  const colorByType: Record<string, string> = { añadida: 'green', modificada: 'orange', eliminada: 'red' }
  const hasChanges = diffRows.length > 0
  const hasErrors = !!diff?.validation_errors?.length

  return (
    <Space direction="vertical" style={{ width: '100%' }} size="large">
      <Card
        title={`Cambios pendientes — ${selected.name}`}
        loading={isLoading}
        extra={
          <Space>
            <Button onClick={() => refetch()}>Recalcular diff</Button>
            <Popconfirm
              title={`Se escriben ${diffRows.length} cambios en el KV (${selected.kv_type}). ¿Publicar?`}
              onConfirm={() => publish.mutate()}
              disabled={!hasChanges || hasErrors}
            >
              <Button type="primary" loading={publish.isPending} disabled={!hasChanges || hasErrors}>
                Publicar
              </Button>
            </Popconfirm>
          </Space>
        }
      >
        {hasErrors && (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: 12 }}
            message="Errores de validación — corregilos antes de publicar"
            description={
              <ul>
                {diff!.validation_errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            }
          />
        )}
        {!hasChanges && !hasErrors && (
          <Alert type="success" showIcon message="El KV está sincronizado con la configuración guardada." />
        )}
        {hasChanges && (
          <Table
            rowKey="key"
            dataSource={diffRows}
            size="small"
            pagination={{ pageSize: 50 }}
            columns={[
              {
                title: 'Clave',
                dataIndex: 'key',
                render: (v) => <Typography.Text code>{v}</Typography.Text>,
              },
              {
                title: 'Cambio',
                dataIndex: 'type',
                width: 120,
                render: (v) => <Tag color={colorByType[v]}>{v}</Tag>,
              },
              { title: 'Valor', dataIndex: 'value', ellipsis: true },
            ]}
          />
        )}
      </Card>

      <Card title="Historial de publicaciones" size="small">
        <Table<HistoryRow>
          rowKey="id"
          dataSource={history}
          size="small"
          pagination={{ pageSize: 10 }}
          columns={[
            { title: '#', dataIndex: 'id', width: 60 },
            {
              title: 'Fecha',
              dataIndex: 'created_at',
              render: (v) => new Date(v).toLocaleString(),
            },
            { title: 'Usuario', dataIndex: 'username' },
            {
              title: 'Estado',
              dataIndex: 'status',
              render: (v) => (
                <Tag color={v === 'ok' ? 'green' : v === 'rollback' ? 'orange' : 'red'}>{v}</Tag>
              ),
            },
            { title: 'Resumen', dataIndex: 'message' },
            { title: 'Claves', dataIndex: 'keys_count', width: 80 },
            {
              title: 'Acciones',
              width: 120,
              render: (_, r) =>
                r.status !== 'error' && (
                  <Popconfirm
                    title="Se restaura este snapshot en el KV. ¿Continuar?"
                    onConfirm={() => rollback.mutate(r.id)}
                  >
                    <Button size="small">Rollback</Button>
                  </Popconfirm>
                ),
            },
          ]}
        />
      </Card>
    </Space>
  )
}
