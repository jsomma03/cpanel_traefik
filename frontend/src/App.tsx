import {
  ApartmentOutlined,
  ApiOutlined,
  AreaChartOutlined,
  CloudServerOutlined,
  CloudUploadOutlined,
  DashboardOutlined,
  FileSearchOutlined,
  LogoutOutlined,
  NodeIndexOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
} from '@ant-design/icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge, Button, Layout, Menu, message, Popconfirm, Select, Space, Tag, Tooltip, Typography } from 'antd'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { api, errMsg } from './api/client'
import Instances from './pages/Instances'
import Login from './pages/Login'
import Logs from './pages/Logs'
import Metrics from './pages/Metrics'
import Overview from './pages/Overview'
import ProtocolPage from './pages/ProtocolPage'
import Publish from './pages/Publish'
import Users from './pages/Users'
import { AuthProvider, InstanceProvider, useAuth, useInstances } from './state'

const { Sider, Content, Header } = Layout

/** Botón de sincronización: muestra cambios pendientes y publica al KV */
function SyncButton() {
  const { selected } = useInstances()
  const navigate = useNavigate()
  const qc = useQueryClient()

  const { data: diff, isLoading } = useQuery({
    queryKey: ['diff', selected?.id],
    enabled: !!selected,
    refetchInterval: 20000,
    queryFn: async () => (await api.get(`/instances/${selected!.id}/diff`)).data,
  })

  const publish = useMutation({
    mutationFn: async () => (await api.post(`/instances/${selected!.id}/publish`)).data,
    onSuccess: (data) => {
      message.success(`Configuración aplicada: ${data.keys} claves (${data.diff_summary})`)
      qc.invalidateQueries({ queryKey: ['diff', selected?.id] })
      qc.invalidateQueries({ queryKey: ['history', selected?.id] })
      qc.invalidateQueries({ queryKey: ['applied'] })
    },
    onError: (err) => message.error(errMsg(err), 8),
  })

  if (!selected || isLoading || !diff) return null

  const pending =
    Object.keys(diff.added ?? {}).length +
    Object.keys(diff.changed ?? {}).length +
    Object.keys(diff.removed ?? {}).length
  const errors: string[] = diff.validation_errors ?? []

  if (errors.length)
    return (
      <Tooltip title={errors.slice(0, 4).join(' · ')}>
        <Button danger size="small" onClick={() => navigate('/publish')}>
          ⚠ {errors.length} {errors.length === 1 ? 'error' : 'errores'} de validación
        </Button>
      </Tooltip>
    )

  if (pending === 0) return <Tag color="green">✓ sincronizado</Tag>

  return (
    <Space size={6}>
      <Button size="small" onClick={() => navigate('/publish')}>ver diff</Button>
      <Popconfirm
        title={`Se aplican ${pending} cambios al KV (${selected.kv_type}). ¿Continuar?`}
        onConfirm={() => publish.mutate()}
      >
        <Badge count={pending} size="small" offset={[-4, 2]}>
          <Button type="primary" size="small" loading={publish.isPending}>
            ⬆ Aplicar config
          </Button>
        </Badge>
      </Popconfirm>
    </Space>
  )
}

function TopBar() {
  const { instances, selected, selectedId, setSelectedId } = useInstances()
  const { data: status } = useQuery({
    queryKey: ['status', selected?.id],
    enabled: !!selected,
    refetchInterval: 15000,
    queryFn: async () => (await api.get(`/instances/${selected!.id}/status`)).data,
  })
  return (
    <Header
      style={{
        display: 'flex', alignItems: 'center', gap: 14, paddingInline: 22,
        borderBottom: '1px solid var(--border)', height: 52, lineHeight: 'normal',
      }}
    >
      <Typography.Text strong>{selected ? selected.name : 'Sin instancia'}</Typography.Text>
      <SyncButton />
      <div style={{ flex: 1 }} />
      <Select
        size="small"
        style={{ width: 220 }}
        placeholder="Seleccionar instancia"
        value={selectedId ?? undefined}
        onChange={setSelectedId}
        options={instances.map((i) => ({ value: i.id, label: `${i.name} (${i.kv_type})` }))}
      />
      {status?.reachable ? (
        <Space size={6}>
          <Tag color="green" className="mono">v{status.version}</Tag>
          <Tag color="green"><span className="live-dot" />Online</Tag>
        </Space>
      ) : selected ? (
        <Tag color="red"><span className="live-dot off" />API caída</Tag>
      ) : null}
    </Header>
  )
}

function Shell() {
  const navigate = useNavigate()
  const location = useLocation()
  const { logout } = useAuth()

  const items = [
    { key: '/', icon: <DashboardOutlined />, label: 'Overview' },
    {
      type: 'group' as const,
      label: 'CONFIGURACIÓN',
      children: [
        { key: '/config/http', icon: <ApartmentOutlined />, label: 'HTTP' },
        { key: '/config/tcp', icon: <NodeIndexOutlined />, label: 'TCP' },
        { key: '/config/udp', icon: <ApiOutlined />, label: 'UDP' },
        { key: '/config/tls', icon: <SafetyCertificateOutlined />, label: 'TLS' },
      ],
    },
    {
      type: 'group' as const,
      label: 'OPERACIÓN',
      children: [
        { key: '/publish', icon: <CloudUploadOutlined />, label: 'Publicar' },
        { key: '/metrics', icon: <AreaChartOutlined />, label: 'Métricas' },
        { key: '/logs', icon: <FileSearchOutlined />, label: 'Logs' },
      ],
    },
    {
      type: 'group' as const,
      label: 'ADMINISTRACIÓN',
      children: [
        { key: '/instances', icon: <CloudServerOutlined />, label: 'Instancias' },
        { key: '/users', icon: <TeamOutlined />, label: 'Usuarios' },
      ],
    },
    { key: 'logout', icon: <LogoutOutlined />, label: 'Salir' },
  ]

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider width={218} style={{ borderRight: '1px solid var(--border)' }}>
        <div className="sidebar-brand">
          <span className="brand-glyph">⬡</span>
          <div>
            traefik<span className="accent">/control</span>
            <div className="brand-sub">infra panel</div>
          </div>
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[location.pathname]}
          items={items}
          onClick={({ key }) => {
            if (key === 'logout') {
              logout()
              navigate('/login')
            } else navigate(key)
          }}
        />
      </Sider>
      <Layout>
        <TopBar />
        <Content style={{ padding: 22 }}>
          <div key={location.pathname} className="page-enter">
            <Routes>
            <Route path="/" element={<Overview />} />
            <Route path="/instances" element={<Instances />} />
            <Route path="/users" element={<Users />} />
            <Route path="/config/:proto" element={<ProtocolPage />} />
            <Route path="/publish" element={<Publish />} />
            <Route path="/metrics" element={<Metrics />} />
            <Route path="/logs" element={<Logs />} />
              <Route path="*" element={<Navigate to="/" />} />
            </Routes>
          </div>
        </Content>
      </Layout>
    </Layout>
  )
}

function Guard() {
  const { token } = useAuth()
  return (
    <Routes>
      <Route path="/login" element={token ? <Navigate to="/" replace /> : <Login />} />
      <Route
        path="/*"
        element={
          token ? (
            <InstanceProvider>
              <Shell />
            </InstanceProvider>
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
    </Routes>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <Guard />
    </AuthProvider>
  )
}
