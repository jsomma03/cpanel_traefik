import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Card, Form, Input, message, Modal, Popconfirm, Space, Table, Tag } from 'antd'
import { useState } from 'react'
import { api, errMsg } from '../api/client'

interface UserRow {
  id: number
  username: string
  created_at: string
}

export default function Users() {
  const qc = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)
  const [resetUser, setResetUser] = useState<UserRow | null>(null)
  const [changeMyOpen, setChangeMyOpen] = useState(false)
  const [createForm] = Form.useForm()
  const [resetForm] = Form.useForm()
  const [myForm] = Form.useForm()

  const { data: me } = useQuery({
    queryKey: ['me'],
    queryFn: async () => (await api.get<{ username: string }>('/auth/me')).data,
  })

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['users'],
    queryFn: async () => (await api.get<UserRow[]>('/users')).data,
  })

  const invalidate = () => qc.invalidateQueries({ queryKey: ['users'] })

  const create = useMutation({
    mutationFn: async (v: { username: string; password: string }) => api.post('/users', v),
    onSuccess: () => {
      message.success('Usuario creado')
      setCreateOpen(false)
      createForm.resetFields()
      invalidate()
    },
    onError: (err) => message.error(errMsg(err), 6),
  })

  const reset = useMutation({
    mutationFn: async (v: { id: number; password: string }) =>
      api.put(`/users/${v.id}/password`, { password: v.password }),
    onSuccess: () => {
      message.success(`Contraseña de '${resetUser?.username}' actualizada`)
      setResetUser(null)
      resetForm.resetFields()
    },
    onError: (err) => message.error(errMsg(err), 6),
  })

  const changeMine = useMutation({
    mutationFn: async (v: { current_password: string; new_password: string }) =>
      api.put('/users/me/password', v),
    onSuccess: () => {
      message.success('Tu contraseña fue actualizada')
      setChangeMyOpen(false)
      myForm.resetFields()
    },
    onError: (err) => message.error(errMsg(err), 6),
  })

  const remove = useMutation({
    mutationFn: async (id: number) => api.delete(`/users/${id}`),
    onSuccess: () => {
      message.success('Usuario eliminado')
      invalidate()
    },
    onError: (err) => message.error(errMsg(err), 6),
  })

  return (
    <Card
      title="Usuarios del panel"
      extra={
        <Space>
          <Button onClick={() => setChangeMyOpen(true)}>Cambiar mi contraseña</Button>
          <Button type="primary" onClick={() => setCreateOpen(true)}>+ Nuevo usuario</Button>
        </Space>
      }
    >
      <Table<UserRow>
        rowKey="id"
        loading={isLoading}
        dataSource={users}
        size="small"
        pagination={false}
        columns={[
          {
            title: 'Usuario', dataIndex: 'username',
            render: (v) => (
              <span className="mono">
                {v} {v === me?.username && <Tag color="green">vos</Tag>}
              </span>
            ),
          },
          { title: 'Creado', dataIndex: 'created_at', render: (v) => new Date(v).toLocaleString() },
          {
            title: 'Acciones', width: 260,
            render: (_, r) => (
              <Space>
                <Button size="small" onClick={() => setResetUser(r)}>Resetear contraseña</Button>
                {r.username !== me?.username && (
                  <Popconfirm title={`¿Eliminar a '${r.username}'?`} onConfirm={() => remove.mutate(r.id)}>
                    <Button size="small" danger>Eliminar</Button>
                  </Popconfirm>
                )}
              </Space>
            ),
          },
        ]}
      />

      {/* Crear usuario */}
      <Modal title="Nuevo usuario" open={createOpen} onCancel={() => setCreateOpen(false)}
        onOk={() => createForm.submit()} confirmLoading={create.isPending} destroyOnClose>
        <Form form={createForm} layout="vertical" onFinish={(v) => create.mutate(v)}>
          <Form.Item name="username" label="Usuario" rules={[
            { required: true, message: 'Requerido' },
            { pattern: /^[a-zA-Z0-9_.@-]+$/, message: 'Solo letras, números, _ . @ -' },
          ]}>
            <Input autoFocus />
          </Form.Item>
          <Form.Item name="password" label="Contraseña" rules={[{ required: true, min: 6, message: 'Mínimo 6 caracteres' }]}>
            <Input.Password />
          </Form.Item>
        </Form>
      </Modal>

      {/* Reset contraseña de otro usuario */}
      <Modal title={`Resetear contraseña — ${resetUser?.username}`} open={!!resetUser}
        onCancel={() => setResetUser(null)} onOk={() => resetForm.submit()}
        confirmLoading={reset.isPending} destroyOnClose>
        <Form form={resetForm} layout="vertical"
          onFinish={(v) => resetUser && reset.mutate({ id: resetUser.id, password: v.password })}>
          <Form.Item name="password" label="Nueva contraseña" rules={[{ required: true, min: 6, message: 'Mínimo 6 caracteres' }]}>
            <Input.Password autoFocus />
          </Form.Item>
        </Form>
      </Modal>

      {/* Cambiar mi contraseña */}
      <Modal title="Cambiar mi contraseña" open={changeMyOpen} onCancel={() => setChangeMyOpen(false)}
        onOk={() => myForm.submit()} confirmLoading={changeMine.isPending} destroyOnClose>
        <Form form={myForm} layout="vertical" onFinish={(v) => changeMine.mutate(v)}>
          <Form.Item name="current_password" label="Contraseña actual" rules={[{ required: true, message: 'Requerida' }]}>
            <Input.Password autoFocus />
          </Form.Item>
          <Form.Item name="new_password" label="Nueva contraseña" rules={[{ required: true, min: 6, message: 'Mínimo 6 caracteres' }]}>
            <Input.Password />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  )
}
