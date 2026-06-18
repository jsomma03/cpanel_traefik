import Editor from '@monaco-editor/react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Alert, Col, Form, Input, message, Modal, Row, Segmented, Switch } from 'antd'
import { useEffect, useState } from 'react'
import { api, errMsg, type ConfigObject } from '../api/client'
import type { KindPage } from '../kinds'
import { useInstances } from '../state'
import { validateObject } from '../validation'
import { MiddlewareForm } from './forms/MiddlewareForm'
import { RouterForm } from './forms/RouterForm'
import { ServiceForm } from './forms/ServiceForm'
import { TlsCertForm, TlsOptionForm } from './forms/TlsForms'
import { TransportForm } from './forms/TransportForm'

export function ObjectModal({
  page,
  open,
  editing,
  onClose,
}: {
  page: KindPage
  open: boolean
  editing: ConfigObject | null
  onClose: () => void
}) {
  const { selected } = useInstances()
  const qc = useQueryClient()
  const kind = page.kind

  const hasForm =
    kind.endsWith('_router') || kind.endsWith('_service') || kind.endsWith('_middleware') ||
    kind.endsWith('_serversTransport') || kind === 'tls_certificate' || kind === 'tls_option'

  const [mode, setMode] = useState<'form' | 'json'>('form')
  const [name, setName] = useState('')
  const [enabled, setEnabled] = useState(true)
  const [cfg, setCfg] = useState<Record<string, any>>({})
  const [jsonText, setJsonText] = useState('')
  const [clientErrors, setClientErrors] = useState<string[]>([])

  useEffect(() => {
    if (!open) return
    const initial = (editing?.config as Record<string, any>) ?? page.template
    setName(editing?.name ?? '')
    setEnabled(editing?.enabled ?? true)
    setCfg(initial)
    setJsonText(JSON.stringify(initial, null, 2))
    setMode(hasForm ? 'form' : 'json')
    setClientErrors([])
  }, [open, editing, page])

  const save = useMutation({
    mutationFn: async (config: Record<string, unknown>) => {
      const body = { name: name.trim(), enabled, config }
      if (editing) await api.put(`/instances/${selected!.id}/configs/${kind}/${editing.id}`, body)
      else await api.post(`/instances/${selected!.id}/configs/${kind}`, body)
    },
    onSuccess: () => {
      message.success(editing ? 'Actualizado' : 'Creado')
      qc.invalidateQueries({ queryKey: ['configs', selected?.id, kind] })
      qc.invalidateQueries({ queryKey: ['refs', selected?.id] })
      onClose()
    },
    onError: (err) => message.error(errMsg(err), 8),
  })

  const onOk = () => {
    if (!name.trim() || !/^[a-zA-Z0-9_.@-]+$/.test(name.trim())) {
      message.error('Nombre requerido (solo letras, números, _ . @ -)')
      return
    }
    let config = cfg
    if (mode === 'json' || !hasForm) {
      try {
        config = JSON.parse(jsonText)
      } catch {
        message.error('El JSON de configuración no es válido')
        return
      }
    }
    const errors = validateObject(kind, config)
    setClientErrors(errors)
    if (errors.length) return
    save.mutate(config)
  }

  const switchMode = (m: 'form' | 'json') => {
    if (m === mode) return
    if (m === 'json') setJsonText(JSON.stringify(cfg, null, 2))
    else {
      try {
        setCfg(JSON.parse(jsonText))
      } catch {
        message.warning('JSON inválido: se mantiene el formulario anterior')
      }
    }
    setMode(m)
  }

  return (
    <Modal
      title={`${editing ? 'Editar' : 'Nuevo'} — ${page.title}`}
      open={open}
      onCancel={onClose}
      onOk={onOk}
      okText={editing ? 'Guardar' : 'Crear'}
      confirmLoading={save.isPending}
      width={820}
      destroyOnClose
    >
      <Form layout="vertical">
        <Row gutter={12}>
          <Col span={hasForm ? 14 : 19}>
            <Form.Item label="Nombre" required>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!!editing}
                placeholder="mi-objeto"
                status={!editing && !name.trim() ? 'error' : undefined}
              />
            </Form.Item>
          </Col>
          <Col span={5}>
            <Form.Item label="Habilitado">
              <Switch checked={enabled} onChange={setEnabled} />
            </Form.Item>
          </Col>
          {hasForm && (
            <Col span={5}>
              <Form.Item label="Modo">
                <Segmented value={mode} onChange={(v) => switchMode(v as 'form' | 'json')}
                  options={[{ label: 'Form', value: 'form' }, { label: 'JSON', value: 'json' }]} />
              </Form.Item>
            </Col>
          )}
        </Row>

        {mode === 'form' && kind.endsWith('_router') && (
          <RouterForm kind={kind} cfg={cfg} onChange={setCfg} isNew={!editing} />
        )}
        {mode === 'form' && kind.endsWith('_service') && <ServiceForm kind={kind} cfg={cfg} onChange={setCfg} />}
        {mode === 'form' && kind.endsWith('_middleware') && <MiddlewareForm kind={kind} cfg={cfg} onChange={setCfg} />}
        {mode === 'form' && kind.endsWith('_serversTransport') && <TransportForm kind={kind} cfg={cfg} onChange={setCfg} />}
        {mode === 'form' && kind === 'tls_certificate' && <TlsCertForm cfg={cfg} onChange={setCfg} />}
        {mode === 'form' && kind === 'tls_option' && <TlsOptionForm cfg={cfg} onChange={setCfg} />}

        {(mode === 'json' || !hasForm) && (
          <Form.Item label="Configuración (JSON)">
            <div style={{ border: '1px solid #2c3546', borderRadius: 6 }}>
              <Editor height="340px" language="json" theme="vs-dark" value={jsonText}
                onChange={(v) => setJsonText(v ?? '')}
                options={{ minimap: { enabled: false }, fontSize: 13, scrollBeyondLastLine: false }} />
            </div>
          </Form.Item>
        )}

        {clientErrors.length > 0 && (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: 10 }}
            message="Corregí estos errores antes de guardar"
            description={
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {clientErrors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            }
          />
        )}
        <Alert type="info" showIcon style={{ marginTop: 4 }}
          message="Se valida al guardar (formato, parámetros) y de nuevo al publicar (referencias). Recordá ir a Publicar para aplicar en Traefik." />
      </Form>
    </Modal>
  )
}
