import { useQuery } from '@tanstack/react-query'
import { api } from './client'
import { useInstances } from '../state'

export type Refs = Record<string, { name: string; enabled: boolean }[]>

export interface Catalogs {
  tls_versions: string[]
  cipher_suites: string[]
  curves: string[]
  client_auth_types: string[]
  http_matchers: string[]
  tcp_matchers: string[]
  lb_strategies: string[]
  redirect_schemes: string[]
  samesite: string[]
}

/** Nombres existentes por kind, para selects de referencias */
export function useRefs(enabled = true) {
  const { selected } = useInstances()
  return useQuery({
    queryKey: ['refs', selected?.id],
    enabled: !!selected && enabled,
    queryFn: async () => (await api.get<Refs>(`/instances/${selected!.id}/configs/meta/refs`)).data,
  })
}

/** Catálogos del backend (ciphers, versiones TLS, matchers…) */
export function useCatalogs() {
  const { selected } = useInstances()
  return useQuery({
    queryKey: ['catalogs'],
    enabled: !!selected,
    staleTime: Infinity,
    queryFn: async () =>
      (await api.get<{ catalogs: Catalogs }>(`/instances/${selected!.id}/configs/meta/kinds`)).data.catalogs,
  })
}

/** EntryPoints reales leídos de la API de la instancia */
export function useEntrypoints(enabled = true) {
  const { selected } = useInstances()
  return useQuery({
    queryKey: ['entrypoints', selected?.id],
    enabled: !!selected && enabled,
    queryFn: async () => {
      try {
        return (await api.get<{ name: string; address?: string }[]>(`/instances/${selected!.id}/entrypoints`)).data
      } catch {
        return []
      }
    },
  })
}

export function refOptions(refs: Refs | undefined, kind: string) {
  return (refs?.[kind] ?? []).map((r) => ({
    value: r.name,
    label: r.enabled ? r.name : `${r.name} (deshabilitado)`,
  }))
}
