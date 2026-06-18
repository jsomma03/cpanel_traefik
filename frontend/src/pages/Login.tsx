import { LockOutlined, UserOutlined } from '@ant-design/icons'
import { Button, Form, Input, message } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, errMsg } from '../api/client'
import { useAuth } from '../state'

export default function Login() {
  const navigate = useNavigate()
  const { login } = useAuth()
  const [loading, setLoading] = useState(false)

  const onFinish = async (values: { username: string; password: string }) => {
    setLoading(true)
    try {
      const { data } = await api.post('/auth/login', values)
      login(data.access_token)
      navigate('/', { replace: true })
    } catch (err) {
      message.error(errMsg(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-wrap">
      <div className="login-orb" />
      <div className="login-card">
        <div className="login-title">
          <span className="brand-glyph">⬡</span>
          traefik<span className="accent">/control</span>
        </div>
        <div className="login-sub">
          ▸ autenticación requerida<span className="cursor">▊</span>
        </div>
        <Form onFinish={onFinish} layout="vertical" className="login-stagger" size="large">
          <Form.Item name="username" rules={[{ required: true, message: 'Ingresá tu usuario' }]}>
            <Input prefix={<UserOutlined style={{ color: '#8a96a8' }} />} placeholder="usuario" autoFocus className="mono" />
          </Form.Item>
          <Form.Item name="password" rules={[{ required: true, message: 'Ingresá tu contraseña' }]}>
            <Input.Password prefix={<LockOutlined style={{ color: '#8a96a8' }} />} placeholder="contraseña" className="mono" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={loading} style={{ height: 42 }}>
            INGRESAR
          </Button>
        </Form>
      </div>
    </div>
  )
}
