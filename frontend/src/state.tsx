import { useQuery } from '@tanstack/react-query'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { api, type Instance } from './api/client'

// ---------- Auth: estado reactivo del token (localStorage solo se lee al montar) ----------

interface AuthCtxType {
  token: string | null
  login: (token: string) => void
  logout: () => void
}

const AuthCtx = createContext<AuthCtxType>({ token: null, login: () => {}, logout: () => {} })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('token'))
  const login = (t: string) => {
    localStorage.setItem('token', t)
    setToken(t)
  }
  const logout = () => {
    localStorage.removeItem('token')
    setToken(null)
  }
  return <AuthCtx.Provider value={{ token, login, logout }}>{children}</AuthCtx.Provider>
}

export const useAuth = () => useContext(AuthCtx)

interface InstanceCtx {
  instances: Instance[]
  selected: Instance | null
  selectedId: number | null
  setSelectedId: (id: number) => void
  loading: boolean
}

const Ctx = createContext<InstanceCtx>({
  instances: [],
  selected: null,
  selectedId: null,
  setSelectedId: () => {},
  loading: false,
})

export function InstanceProvider({ children }: { children: ReactNode }) {
  const [selectedId, setSelectedIdState] = useState<number | null>(() => {
    const saved = localStorage.getItem('instanceId')
    return saved ? Number(saved) : null
  })

  const { data: instances = [], isLoading } = useQuery({
    queryKey: ['instances'],
    queryFn: async () => (await api.get<Instance[]>('/instances')).data,
  })

  const setSelectedId = (id: number) => {
    localStorage.setItem('instanceId', String(id))
    setSelectedIdState(id)
  }

  const selected = instances.find((i) => i.id === selectedId) ?? instances[0] ?? null

  return (
    <Ctx.Provider
      value={{ instances, selected, selectedId: selected?.id ?? null, setSelectedId, loading: isLoading }}
    >
      {children}
    </Ctx.Provider>
  )
}

export const useInstances = () => useContext(Ctx)
