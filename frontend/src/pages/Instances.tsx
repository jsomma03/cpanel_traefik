import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Button,
  Card,
  Form,
  Input,
  message,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
} from 'antd'
import { useState } from 'react'
import { api, errMsg, type Instance } from '../api/client'

type AuthType = 'basic' | 'bearer' | null

type InstanceForm = Omit<Instance, 'id'>

function StatusTag({ id }: { id: number }) {
  const { data } = useQuery({
    queryKey: ['status', id],
    queryFn: async () => (await api.get(`/instances/${id}/status`)).data,
    refetchInterval: 15000,
  })
  if (!data) return <Tag>...</Tag>
  return (
    <Space>
      {data.reachable ? <Tag color="green">API ok ({data.version})</Tag> : <Tag color="red">API caída</Tag>}
      {data.kv_reachable ? <Tag color="green">KV ok</Tag> : <Tag color="red">KV caído</Tag>}
    </Space>
  )
}

export default function Instances() {
  const qc = useQueryClient()
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Instance | null>(null)
  const [form] = Form.useForm<InstanceForm>()
  const [authType, setAuthType] = useState<AuthType>(null)

  const { data = [], isLoading } = useQuery({
    queryKey: ['instances'],
    queryFn: async () => (await api.get<Instance[]>('/instances')).data,
  })

  const save = useMutation({
    mutationFn: async (values: InstanceForm) => {
      if (editing) await api.put(`/instances/${editing.id}`, values)
      else await api.post('/instances', values)
    },
    onSuccess: () => {
      message.success('Guardado')
      setModalOpen(false)
      qc.invalidateQueries({ queryKey: ['instances'] })
    },
    onError: (err) => message.error(errMsg(err), 6),
  })

  const remove = useMutation({
    mutationFn: async (id: number) => api.delete(`/instances/${id}`),
    onSuccess: () => {
      message.success('Eliminada')
      qc.invalidateQueries({ queryKey: ['instances'] })
    },
    onError: (err) => message.error(errMsg(err), 6),
  })

  const openModal = (inst: Instance | null) => {
    setEditing(inst)
    const at = (inst?.api_auth_type as AuthType) ?? null
    setAuthType(at)
    form.setFieldsValue(
      inst
        ? { ...inst, api_auth_credentials: '' }  // nunca pre-rellenar credenciales al editar
        : {
            name: '',
            traefik_api_url: 'http://traefik:8081',
            kv_type: 'redis',
            kv_address: 'redis:6379',
            kv_password: '',
            kv_prefix: 'traefik',
            cert_resolvers: 'letsencrypt',
            api_auth_type: null,
            api_auth_credentials: '',
            prometheus_url: 'http://prometheus:9090',
            prometheus_label: 'traefik',
            loki_url: 'http://loki:3100',
            loki_label: 'traefik',
          },
    )
    setModalOpen(true)
  }

  return (
    <Card
      title="Instancias Traefik"
      extra={
        <Button type="primary" onClick={() => openModal(null)}>
          Nueva instancia
        </Button>
      }
    >
      <Table<Instance>
        rowKey="id"
        loading={isLoading}
        dataSource={data}
        size="small"
        columns={[
          { title: 'Nombre', dataIndex: 'name' },
          { title: 'API Traefik', dataIndex: 'traefik_api_url' },
          {
            title: 'KV',
            render: (_, r) => (
              <span>
                <Tag color={r.kv_type === 'redis' ? 'volcano' : 'purple'}>{r.kv_type}</Tag>
                {r.kv_address} (prefijo: {r.kv_prefix})
              </span>
            ),
          },
          {
            title: 'Auth API',
            width: 100,
            render: (_, r) => r.api_auth_type
              ? <Tag color="blue">{r.api_auth_type}</Tag>
              : <Tag>sin auth</Tag>,
          },
          { title: 'Estado', render: (_, r) => <StatusTag id={r.id} /> },
          {
            title: 'Acciones',
            width: 160,
            render: (_, r) => (
              <Space>
                <Button size="small" onClick={() => openModal(r)}>
                  Editar
                </Button>
                <Popconfirm
                  title="Se borran también sus configuraciones. ¿Eliminar?"
                  onConfirm={() => remove.mutate(r.id)}
                >
                  <Button size="small" danger>
                    Eliminar
                  </Button>
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />

      <Modal
        title={editing ? 'Editar instancia' : 'Nueva instancia'}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={save.isPending}
        width={640}
        destroyOnClose
      >
        <Form form={form} layout="vertical" onFinish={(v) => save.mutate(v)}>
          <Form.Item name="name" label="Nombre" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item
            name="traefik_api_url"
            label="URL de la API de Traefik"
            rules={[{ required: true }]}
            extra="Ej: http://traefik:8081 (entrypoint del dashboard/API)"
          >
            <Input />
          </Form.Item>
          <Space.Compact block style={{ marginBottom: 0 }}>
            <Form.Item name="api_auth_type" label="Auth de la API" style={{ width: 240 }}
              extra="Solo si el dashboard tiene middleware de autenticación">
              <Select
                allowClear
                placeholder="Sin autenticación"
                value={authType}
                onChange={(v) => { setAuthType(v as AuthType); form.setFieldValue('api_auth_credentials', '') }}
                options={[
                  { value: 'basic', label: 'Basic Auth (usuario:contraseña)' },
                  { value: 'bearer', label: 'Bearer Token' },
                ]}
              />
            </Form.Item>
            {authType === 'basic' && (
              <Form.Item name="api_auth_credentials" label="Credenciales" style={{ flex: 1 }}
                extra={editing ? 'Dejá vacío para conservar la actual' : undefined}>
                <Input.Password placeholder="usuario:contraseña" autoComplete="off" />
              </Form.Item>
            )}
            {authType === 'bearer' && (
              <Form.Item name="api_auth_credentials" label="Token" style={{ flex: 1 }}
                extra={editing ? 'Dejá vacío para conservar el actual' : undefined}>
                <Input.Password placeholder="token" autoComplete="off" />
              </Form.Item>
            )}
          </Space.Compact>
          <Space.Compact block>
            <Form.Item name="kv_type" label="Tipo de KV" rules={[{ required: true }]} style={{ width: 160 }}>
              <Select
                options={[
                  { value: 'redis', label: 'Redis' },
                  { value: 'consul', label: 'Consul' },
                ]}
              />
            </Form.Item>
            <Form.Item
              name="kv_address"
              label="Dirección KV"
              rules={[{ required: true }]}
              style={{ flex: 1 }}
              extra="Redis: host:6379 · Consul: host:8500"
            >
              <Input />
            </Form.Item>
          </Space.Compact>
          <Space.Compact block>
            <Form.Item name="kv_password" label="Password/Token KV" style={{ flex: 1 }}>
              <Input.Password />
            </Form.Item>
            <Form.Item name="kv_prefix" label="Prefijo (rootKey)" rules={[{ required: true }]} style={{ width: 200 }}>
              <Input />
            </Form.Item>
          </Space.Compact>
          <Form.Item
            name="cert_resolvers"
            label="Cert resolvers ACME (separados por coma)"
            extra="Cada resolver es una cuenta ACME definida en la config estática de Traefik (certificatesResolvers). Para varias cuentas de Let's Encrypt, definí varios resolvers (ej: letsencrypt, letsencrypt-dns) y listalos acá."
          >
            <Input placeholder="letsencrypt, letsencrypt-dns" />
          </Form.Item>
          <Space.Compact block>
            <Form.Item name="prometheus_url" label="URL Prometheus" style={{ flex: 1 }}>
              <Input />
            </Form.Item>
            <Form.Item
              name="prometheus_label"
              label="Label instance_name"
              style={{ width: 200 }}
              extra="DEBE coincidir con el label instance_name del scrape de Prometheus (vacío = sin filtro)"
            >
              <Input />
            </Form.Item>
          </Space.Compact>
          <Space.Compact block>
            <Form.Item name="loki_url" label="URL Loki" style={{ flex: 1 }}>
              <Input />
            </Form.Item>
            <Form.Item
              name="loki_label"
              label="Label instance_name"
              style={{ width: 200 }}
              extra="DEBE coincidir con instance_name de promtail (vacío = sin filtro)"
            >
              <Input />
            </Form.Item>
          </Space.Compact>
        </Form>
      </Modal>
    </Card>
  )
}
