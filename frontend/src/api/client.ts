import axios from 'axios'

export const api = axios.create({ baseURL: '/api' })

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && window.location.pathname !== '/login') {
      localStorage.removeItem('token')
      window.location.href = '/login'
    }
    return Promise.reject(err)
  },
)

export interface Instance {
  id: number
  name: string
  traefik_api_url: string
  kv_type: 'redis' | 'consul'
  kv_address: string
  kv_password?: string | null
  kv_prefix: string
  cert_resolvers?: string | null
  api_auth_type?: 'basic' | 'bearer' | null
  api_auth_credentials?: string | null
  prometheus_url?: string | null
  prometheus_label?: string | null
  loki_url?: string | null
  loki_label?: string | null
}

export interface ConfigObject {
  id: number
  kind: string
  name: string
  config: Record<string, unknown>
  enabled: boolean
}

export function errMsg(err: unknown): string {
  const e = err as { response?: { data?: { detail?: unknown } }; message?: string }
  const detail = e.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (detail) return JSON.stringify(detail)
  return e.message ?? 'Error desconocido'
}
