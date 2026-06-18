import Editor from '@monaco-editor/react'
import { Alert, Col, Collapse, Form, Input, InputNumber, Row, Select, Switch } from 'antd'
import { refOptions, useRefs } from '../../api/hooks'
import { CIDR_RE, HTTP_MW_TEMPLATES, PLUGIN_PRESETS, TCP_MW_TEMPLATES } from '../../kinds'
import { ChipListField, DurationField, KVField, setKey } from './fields'

type Cfg = Record<string, any>
type SetFn = (key: string, value: unknown) => void

const reqStatus = (ok: boolean) => (ok ? undefined : ('error' as const))

/** Bloque sourceCriterion compartido por rateLimit / inFlightReq */
function SourceCriterion({ conf, set }: { conf: Cfg; set: SetFn }) {
  const sc: Cfg = conf.sourceCriterion ?? {}
  const mode = sc.requestHeaderName ? 'header' : sc.requestHost ? 'host' : 'ip'
  const setSc = (next: Cfg | undefined) => set('sourceCriterion', next)
  return (
    <Row gutter={12}>
      <Col span={10}>
        <Form.Item label="Criterio de origen" extra="Cómo se agrupan los clientes">
          <Select
            value={mode}
            onChange={(m) => {
              if (m === 'ip') setSc(undefined)
              if (m === 'header') setSc({ requestHeaderName: 'X-Api-Key' })
              if (m === 'host') setSc({ requestHost: true })
            }}
            options={[
              { value: 'ip', label: 'IP del cliente (default)' },
              { value: 'header', label: 'Header de request' },
              { value: 'host', label: 'Host de request' },
            ]}
          />
        </Form.Item>
      </Col>
      {mode === 'header' && (
        <Col span={8}>
          <Form.Item label="Nombre del header" required>
            <Input value={sc.requestHeaderName ?? ''} status={reqStatus(!!sc.requestHeaderName)}
              onChange={(e) => setSc({ requestHeaderName: e.target.value })} />
          </Form.Item>
        </Col>
      )}
      {mode === 'ip' && (
        <Col span={8}>
          <Form.Item label="Depth X-Forwarded-For" extra="0 = IP directa">
            <InputNumber min={0} style={{ width: '100%' }} value={sc.ipStrategy?.depth}
              onChange={(v) => setSc(v ? { ipStrategy: { depth: v } } : undefined)} />
          </Form.Item>
        </Col>
      )}
    </Row>
  )
}

function IpStrategyPanel({ conf, set }: { conf: Cfg; set: SetFn }) {
  const st: Cfg = conf.ipStrategy ?? {}
  const setSt = (k: string, v: unknown) => set('ipStrategy', Object.keys(setKey(st, k, v)).length ? setKey(st, k, v) : undefined)
  return (
    <Row gutter={12}>
      <Col span={6}>
        <Form.Item label="Depth X-Fwd-For" extra="0 = IP directa">
          <InputNumber min={0} style={{ width: '100%' }} value={st.depth} onChange={(v) => setSt('depth', v ?? undefined)} />
        </Form.Item>
      </Col>
      <Col span={12}>
        <Form.Item label="IPs excluidas (proxies confiables)">
          <ChipListField value={st.excludedIPs} onChange={(v) => setSt('excludedIPs', v)}
            validate={(v) => CIDR_RE.test(v)} invalidMsg="IP/CIDR inválida" placeholder="10.0.0.1" />
        </Form.Item>
      </Col>
      <Col span={6}>
        <Form.Item label="Subnet IPv6">
          <InputNumber min={0} max={128} style={{ width: '100%' }} value={st.ipv6Subnet} onChange={(v) => setSt('ipv6Subnet', v ?? undefined)} />
        </Form.Item>
      </Col>
    </Row>
  )
}

function AuthUsers({ conf, set, format }: { conf: Cfg; set: SetFn; format: string }) {
  return (
    <>
      <Form.Item label="Usuarios" required={!conf.usersFile} extra={`Formato ${format}`}>
        <ChipListField value={conf.users} onChange={(v) => set('users', v)} placeholder={format}
          validate={(v) => v.includes(':')} invalidMsg={`formato ${format}`} />
      </Form.Item>
      <Collapse ghost size="small" items={[{
        key: 'adv', label: 'Opciones avanzadas',
        children: (
          <Row gutter={12}>
            <Col span={10}><Form.Item label="Realm">
              <Input value={conf.realm ?? ''} onChange={(e) => set('realm', e.target.value || undefined)} placeholder="traefik" /></Form.Item></Col>
            <Col span={8}><Form.Item label="Header con el usuario" extra="Se agrega al request">
              <Input value={conf.headerField ?? ''} onChange={(e) => set('headerField', e.target.value || undefined)} placeholder="X-WebAuth-User" /></Form.Item></Col>
            <Col span={6}><Form.Item label="Quitar Authorization">
              <Switch checked={!!conf.removeHeader} onChange={(v) => set('removeHeader', v || undefined)} /></Form.Item></Col>
          </Row>
        ),
      }]} />
    </>
  )
}

function TypedConf({ kind, mwType, conf, onConf }: { kind: string; mwType: string; conf: Cfg; onConf: (c: Cfg) => void }) {
  const proto = kind.split('_')[0]
  const { data: refs } = useRefs()
  const set: SetFn = (key, value) => onConf(setKey(conf, key, value))

  switch (mwType) {
    case 'ipAllowList':
    case 'ipWhiteList':
      return (
        <>
          <Form.Item label="Redes permitidas (IP o CIDR)" required extra="Enter para agregar — se valida el formato">
            <ChipListField value={conf.sourceRange} onChange={(v) => set('sourceRange', v)}
              placeholder="10.0.0.0/8" validate={(v) => CIDR_RE.test(v)} invalidMsg="no es una IP/CIDR válida" />
          </Form.Item>
          {!(conf.sourceRange ?? []).length && (
            <Alert type="error" showIcon style={{ marginBottom: 12 }} message="Agregá al menos una IP/CIDR (obligatorio)" />
          )}
          {mwType === 'ipAllowList' && proto === 'http' && (
            <Form.Item label="Reject status">
              <Select allowClear style={{ width: 220 }} value={conf.rejectStatusCode} onChange={(v) => set('rejectStatusCode', v)}
                options={[{ value: 403, label: '403 Forbidden' }, { value: 404, label: '404 Not Found' }, { value: 421, label: '421 Misdirected' }]}
                placeholder="403 (default)" />
            </Form.Item>
          )}
          {proto === 'http' && (
            <Collapse ghost size="small" items={[{ key: 'ip', label: 'Estrategia de IP (detrás de proxies)', children: <IpStrategyPanel conf={conf} set={set} /> }]} />
          )}
        </>
      )

    case 'rateLimit':
      return (
        <>
          <Row gutter={12}>
            <Col span={8}><Form.Item label="Average (req por period)" required>
              <InputNumber style={{ width: '100%' }} min={0} value={conf.average} status={reqStatus(conf.average !== undefined)}
                onChange={(v) => set('average', v ?? undefined)} /></Form.Item></Col>
            <Col span={8}><Form.Item label="Burst (pico permitido)">
              <InputNumber style={{ width: '100%' }} min={0} value={conf.burst} onChange={(v) => set('burst', v ?? undefined)} /></Form.Item></Col>
            <Col span={8}><Form.Item label="Period" extra="Default: 1s">
              <DurationField value={conf.period} onChange={(v) => set('period', v)} /></Form.Item></Col>
          </Row>
          <SourceCriterion conf={conf} set={set} />
        </>
      )

    case 'inFlightReq':
    case 'inFlightConn':
      return (
        <>
          <Form.Item label={mwType === 'inFlightConn' ? 'Conexiones simultáneas máximas' : 'Requests simultáneos máximos'} required>
            <InputNumber style={{ width: 240 }} min={1} value={conf.amount} status={reqStatus(conf.amount !== undefined)}
              onChange={(v) => set('amount', v ?? undefined)} />
          </Form.Item>
          {mwType === 'inFlightReq' && <SourceCriterion conf={conf} set={set} />}
        </>
      )

    case 'stripPrefix':
      return (
        <Form.Item label="Prefijos a quitar" required extra="Deben empezar con /">
          <ChipListField value={conf.prefixes} onChange={(v) => set('prefixes', v)} placeholder="/api"
            validate={(v) => v.startsWith('/')} invalidMsg="debe empezar con /" />
        </Form.Item>
      )

    case 'stripPrefixRegex':
      return (
        <Form.Item label="Regex de prefijos a quitar" required>
          <ChipListField value={conf.regex} onChange={(v) => set('regex', v)} placeholder="/api/v[0-9]+" />
        </Form.Item>
      )

    case 'addPrefix':
      return (
        <Form.Item label="Prefijo a agregar" required>
          <Input style={{ width: 300 }} value={conf.prefix ?? ''} placeholder="/foo" status={reqStatus(!!conf.prefix)}
            onChange={(e) => set('prefix', e.target.value)} />
        </Form.Item>
      )

    case 'replacePath':
      return (
        <Form.Item label="Path de reemplazo" required extra="El path original queda en X-Replaced-Path">
          <Input style={{ width: 300 }} value={conf.path ?? ''} placeholder="/otro" status={reqStatus(!!conf.path)}
            onChange={(e) => set('path', e.target.value)} />
        </Form.Item>
      )

    case 'redirectScheme':
      return (
        <Row gutter={12}>
          <Col span={8}><Form.Item label="Scheme destino" required>
            <Select value={conf.scheme} status={reqStatus(!!conf.scheme)} onChange={(v) => set('scheme', v)}
              options={[{ value: 'https', label: 'https' }, { value: 'http', label: 'http' }]} /></Form.Item></Col>
          <Col span={8}><Form.Item label="Puerto (opcional)">
            <InputNumber style={{ width: '100%' }} min={1} max={65535} value={conf.port ? Number(conf.port) : undefined}
              onChange={(v) => set('port', v ? String(v) : undefined)} /></Form.Item></Col>
          <Col span={8}><Form.Item label="Permanente (301)">
            <Switch checked={!!conf.permanent} onChange={(v) => set('permanent', v || undefined)} /></Form.Item></Col>
        </Row>
      )

    case 'redirectRegex':
    case 'replacePathRegex':
      return (
        <>
          <Form.Item label="Regex" required extra={'Sintaxis Go — capturas con ${1}'}>
            <Input value={conf.regex ?? ''} status={reqStatus(!!conf.regex)} placeholder="^/api/(.*)"
              onChange={(e) => set('regex', e.target.value)} />
          </Form.Item>
          <Form.Item label="Replacement" required>
            <Input value={conf.replacement ?? ''} status={reqStatus(!!conf.replacement)} placeholder="/v2/${1}"
              onChange={(e) => set('replacement', e.target.value)} />
          </Form.Item>
          {mwType === 'redirectRegex' && (
            <Form.Item label="Permanente (301)">
              <Switch checked={!!conf.permanent} onChange={(v) => set('permanent', v || undefined)} />
            </Form.Item>
          )}
        </>
      )

    case 'retry':
      return (
        <Row gutter={12}>
          <Col span={8}><Form.Item label="Intentos" required>
            <InputNumber style={{ width: '100%' }} min={1} value={conf.attempts} status={reqStatus(conf.attempts !== undefined)}
              onChange={(v) => set('attempts', v ?? undefined)} /></Form.Item></Col>
          <Col span={10}><Form.Item label="Intervalo inicial" extra="Backoff exponencial">
            <DurationField value={conf.initialInterval} onChange={(v) => set('initialInterval', v)} defaultUnit="ms" /></Form.Item></Col>
        </Row>
      )

    case 'circuitBreaker':
      return (
        <>
          <Form.Item label="Expression" required
            extra="Ej: NetworkErrorRatio() > 0.30 · ResponseCodeRatio(500,600,0,600) > 0.25 · LatencyAtQuantileMS(50.0) > 100">
            <Input value={conf.expression ?? ''} status={reqStatus(!!conf.expression)}
              onChange={(e) => set('expression', e.target.value)} />
          </Form.Item>
          <Row gutter={12}>
            <Col span={6}><Form.Item label="Check period"><DurationField value={conf.checkPeriod} onChange={(v) => set('checkPeriod', v)} /></Form.Item></Col>
            <Col span={6}><Form.Item label="Fallback duration"><DurationField value={conf.fallbackDuration} onChange={(v) => set('fallbackDuration', v)} /></Form.Item></Col>
            <Col span={6}><Form.Item label="Recovery duration"><DurationField value={conf.recoveryDuration} onChange={(v) => set('recoveryDuration', v)} /></Form.Item></Col>
            <Col span={6}><Form.Item label="Response code">
              <InputNumber style={{ width: '100%' }} min={100} max={599} value={conf.responseCode} onChange={(v) => set('responseCode', v ?? undefined)} /></Form.Item></Col>
          </Row>
        </>
      )

    case 'buffering':
      return (
        <>
          <Row gutter={12}>
            <Col span={6}><Form.Item label="Max request body (bytes)">
              <InputNumber style={{ width: '100%' }} min={0} value={conf.maxRequestBodyBytes} onChange={(v) => set('maxRequestBodyBytes', v ?? undefined)} /></Form.Item></Col>
            <Col span={6}><Form.Item label="Mem request body">
              <InputNumber style={{ width: '100%' }} min={0} value={conf.memRequestBodyBytes} onChange={(v) => set('memRequestBodyBytes', v ?? undefined)} /></Form.Item></Col>
            <Col span={6}><Form.Item label="Max response body">
              <InputNumber style={{ width: '100%' }} min={0} value={conf.maxResponseBodyBytes} onChange={(v) => set('maxResponseBodyBytes', v ?? undefined)} /></Form.Item></Col>
            <Col span={6}><Form.Item label="Mem response body">
              <InputNumber style={{ width: '100%' }} min={0} value={conf.memResponseBodyBytes} onChange={(v) => set('memResponseBodyBytes', v ?? undefined)} /></Form.Item></Col>
          </Row>
          <Form.Item label="Retry expression" extra="Ej: IsNetworkError() && Attempts() < 2">
            <Input value={conf.retryExpression ?? ''} onChange={(e) => set('retryExpression', e.target.value || undefined)} />
          </Form.Item>
        </>
      )

    case 'compress':
      return (
        <Row gutter={12}>
          <Col span={8}><Form.Item label="Mínimo body (bytes)" extra="Default: 1024">
            <InputNumber style={{ width: '100%' }} min={0} value={conf.minResponseBodyBytes} onChange={(v) => set('minResponseBodyBytes', v ?? undefined)} /></Form.Item></Col>
          <Col span={8}><Form.Item label="Encodings">
            <Select mode="multiple" value={conf.encodings ?? []} onChange={(v: string[]) => set('encodings', v)}
              options={['gzip', 'br', 'zstd'].map((x) => ({ value: x, label: x }))} placeholder="todos" /></Form.Item></Col>
          <Col span={8}><Form.Item label="Encoding por defecto">
            <Select allowClear value={conf.defaultEncoding} onChange={(v) => set('defaultEncoding', v)}
              options={['gzip', 'br', 'zstd'].map((x) => ({ value: x, label: x }))} placeholder="—" /></Form.Item></Col>
        </Row>
      )

    case 'errors':
      return (
        <>
          <Form.Item label="Códigos de estado" required extra="Formato: 404 o 500-599">
            <ChipListField value={conf.status} onChange={(v) => set('status', v)} placeholder="500-599"
              validate={(v) => /^[1-5]\d{2}(-[1-5]\d{2})?$/.test(v)} invalidMsg="formato 404 o 500-599" />
          </Form.Item>
          <Row gutter={12}>
            <Col span={12}><Form.Item label="Service de páginas de error" required>
              <Select showSearch value={conf.service || undefined} status={reqStatus(!!conf.service)}
                onChange={(v) => set('service', v)} options={refOptions(refs, 'http_service')} /></Form.Item></Col>
            <Col span={12}><Form.Item label="Query" extra="{status} se reemplaza por el código">
              <Input value={conf.query ?? ''} placeholder="/{status}.html" onChange={(e) => set('query', e.target.value || undefined)} /></Form.Item></Col>
          </Row>
        </>
      )

    case 'basicAuth':
      return <AuthUsers conf={conf} set={set} format="usuario:hash (htpasswd/bcrypt)" />
    case 'digestAuth':
      return <AuthUsers conf={conf} set={set} format="usuario:realm:hash" />

    case 'forwardAuth':
      return (
        <>
          <Form.Item label="Address del servicio de autenticación" required>
            <Input value={conf.address ?? ''} placeholder="http://auth:4181"
              status={reqStatus(/^https?:\/\//.test(conf.address ?? ''))}
              onChange={(e) => set('address', e.target.value)} />
          </Form.Item>
          <Row gutter={12}>
            <Col span={8}><Form.Item label="Trust X-Forwarded-*">
              <Switch checked={!!conf.trustForwardHeader} onChange={(v) => set('trustForwardHeader', v || undefined)} /></Form.Item></Col>
            <Col span={16}><Form.Item label="Headers de respuesta a copiar al request">
              <ChipListField value={conf.authResponseHeaders} onChange={(v) => set('authResponseHeaders', v)} placeholder="X-Forwarded-User" /></Form.Item></Col>
          </Row>
          <Collapse ghost size="small" items={[{
            key: 'adv', label: 'Opciones avanzadas',
            children: (
              <>
                <Row gutter={12}>
                  <Col span={12}><Form.Item label="Headers del request a reenviar" extra="Vacío = todos">
                    <ChipListField value={conf.authRequestHeaders} onChange={(v) => set('authRequestHeaders', v)} placeholder="Authorization" /></Form.Item></Col>
                  <Col span={12}><Form.Item label="Cookies de auth a copiar a la respuesta">
                    <ChipListField value={conf.addAuthCookiesToResponse} onChange={(v) => set('addAuthCookiesToResponse', v)} placeholder="session" /></Form.Item></Col>
                </Row>
                <Row gutter={12}>
                  <Col span={6}><Form.Item label="Reenviar body">
                    <Switch checked={!!conf.forwardBody} onChange={(v) => set('forwardBody', v || undefined)} /></Form.Item></Col>
                  <Col span={8}><Form.Item label="Max body (bytes)">
                    <InputNumber style={{ width: '100%' }} min={-1} value={conf.maxBodySize} onChange={(v) => set('maxBodySize', v ?? undefined)} /></Form.Item></Col>
                  <Col span={5}><Form.Item label="Preservar Location">
                    <Switch checked={!!conf.preserveLocationHeader} onChange={(v) => set('preserveLocationHeader', v || undefined)} /></Form.Item></Col>
                  <Col span={5}><Form.Item label="Preservar método">
                    <Switch checked={!!conf.preserveRequestMethod} onChange={(v) => set('preserveRequestMethod', v || undefined)} /></Form.Item></Col>
                </Row>
              </>
            ),
          }]} />
        </>
      )

    case 'chain':
      return (
        <Form.Item label="Middlewares encadenados (en orden)" required>
          <Select mode="multiple" value={conf.middlewares ?? []} status={reqStatus(!!(conf.middlewares ?? []).length)}
            onChange={(v: string[]) => set('middlewares', v)} options={refOptions(refs, `${proto}_middleware`)} />
        </Form.Item>
      )

    case 'headers':
      return (
        <>
          <Form.Item label="Request headers (agregar / sobrescribir — valor vacío lo elimina)">
            <KVField value={conf.customRequestHeaders} onChange={(v) => set('customRequestHeaders', Object.keys(v).length ? v : undefined)} />
          </Form.Item>
          <Form.Item label="Response headers">
            <KVField value={conf.customResponseHeaders} onChange={(v) => set('customResponseHeaders', Object.keys(v).length ? v : undefined)} />
          </Form.Item>
          <Collapse ghost size="small" items={[
            {
              key: 'sec', label: 'Seguridad (HSTS, CSP, frames)',
              children: (
                <>
                  <Row gutter={12}>
                    <Col span={6}><Form.Item label="HSTS (stsSeconds)">
                      <InputNumber style={{ width: '100%' }} min={0} value={conf.stsSeconds} onChange={(v) => set('stsSeconds', v ?? undefined)} /></Form.Item></Col>
                    <Col span={5}><Form.Item label="Incluir subdominios">
                      <Switch checked={!!conf.stsIncludeSubdomains} onChange={(v) => set('stsIncludeSubdomains', v || undefined)} /></Form.Item></Col>
                    <Col span={4}><Form.Item label="Preload">
                      <Switch checked={!!conf.stsPreload} onChange={(v) => set('stsPreload', v || undefined)} /></Form.Item></Col>
                    <Col span={4}><Form.Item label="frameDeny">
                      <Switch checked={!!conf.frameDeny} onChange={(v) => set('frameDeny', v || undefined)} /></Form.Item></Col>
                    <Col span={5}><Form.Item label="noSniff">
                      <Switch checked={!!conf.contentTypeNosniff} onChange={(v) => set('contentTypeNosniff', v || undefined)} /></Form.Item></Col>
                  </Row>
                  <Form.Item label="Content-Security-Policy">
                    <Input value={conf.contentSecurityPolicy ?? ''} onChange={(e) => set('contentSecurityPolicy', e.target.value || undefined)}
                      placeholder="default-src 'self'" />
                  </Form.Item>
                  <Row gutter={12}>
                    <Col span={12}><Form.Item label="Referrer-Policy">
                      <Select allowClear value={conf.referrerPolicy} onChange={(v) => set('referrerPolicy', v)}
                        options={['no-referrer', 'origin', 'same-origin', 'strict-origin', 'strict-origin-when-cross-origin'].map((x) => ({ value: x, label: x }))} /></Form.Item></Col>
                    <Col span={12}><Form.Item label="Permissions-Policy">
                      <Input value={conf.permissionsPolicy ?? ''} onChange={(e) => set('permissionsPolicy', e.target.value || undefined)}
                        placeholder="camera=(), microphone=()" /></Form.Item></Col>
                  </Row>
                </>
              ),
            },
            {
              key: 'cors', label: 'CORS',
              children: (
                <>
                  <Form.Item label="Allow origins">
                    <ChipListField value={conf.accessControlAllowOriginList} onChange={(v) => set('accessControlAllowOriginList', v)} placeholder="https://app.example.com o *" />
                  </Form.Item>
                  <Row gutter={12}>
                    <Col span={10}><Form.Item label="Allow methods">
                      <Select mode="multiple" value={conf.accessControlAllowMethods ?? []} onChange={(v: string[]) => set('accessControlAllowMethods', v)}
                        options={['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD'].map((m) => ({ value: m, label: m }))} /></Form.Item></Col>
                    <Col span={14}><Form.Item label="Allow headers">
                      <ChipListField value={conf.accessControlAllowHeaders} onChange={(v) => set('accessControlAllowHeaders', v)} placeholder="Content-Type" /></Form.Item></Col>
                  </Row>
                  <Row gutter={12}>
                    <Col span={10}><Form.Item label="Expose headers">
                      <ChipListField value={conf.accessControlExposeHeaders} onChange={(v) => set('accessControlExposeHeaders', v)} placeholder="X-Total-Count" /></Form.Item></Col>
                    <Col span={5}><Form.Item label="Max age (s)">
                      <InputNumber style={{ width: '100%' }} min={0} value={conf.accessControlMaxAge} onChange={(v) => set('accessControlMaxAge', v ?? undefined)} /></Form.Item></Col>
                    <Col span={5}><Form.Item label="Credentials">
                      <Switch checked={!!conf.accessControlAllowCredentials} onChange={(v) => set('accessControlAllowCredentials', v || undefined)} /></Form.Item></Col>
                    <Col span={4}><Form.Item label="Vary header">
                      <Switch checked={!!conf.addVaryHeader} onChange={(v) => set('addVaryHeader', v || undefined)} /></Form.Item></Col>
                  </Row>
                </>
              ),
            },
          ]} />
        </>
      )

    case 'contentType':
      return (
        <Form.Item label="Auto-detectar Content-Type">
          <Switch checked={conf.autoDetect !== false} onChange={(v) => onConf({ autoDetect: v })} />
        </Form.Item>
      )

    case 'grpcWeb':
      return (
        <Form.Item label="Orígenes permitidos" required>
          <ChipListField value={conf.allowOrigins} onChange={(v) => set('allowOrigins', v)} placeholder="*" />
        </Form.Item>
      )

    case 'passTLSClientCert': {
      const info: Cfg = conf.info ?? {}
      const setInfo = (k: string, v: unknown) => set('info', Object.keys(setKey(info, k, v)).length ? setKey(info, k, v) : undefined)
      return (
        <>
          <Form.Item label="Enviar certificado completo (PEM) en X-Forwarded-Tls-Client-Cert">
            <Switch checked={!!conf.pem} onChange={(v) => set('pem', v || undefined)} />
          </Form.Item>
          <Collapse ghost size="small" items={[{
            key: 'info', label: 'Enviar solo información del certificado (X-Forwarded-Tls-Client-Cert-Info)',
            children: (
              <Row gutter={12}>
                {[['notAfter', 'Not after'], ['notBefore', 'Not before'], ['sans', 'SANs'], ['serialNumber', 'Serial']].map(([k, label]) => (
                  <Col span={6} key={k}><Form.Item label={label}>
                    <Switch checked={!!info[k]} onChange={(v) => setInfo(k, v || undefined)} /></Form.Item></Col>
                ))}
                <Col span={12}><Form.Item label="Subject CN">
                  <Switch checked={!!info.subject?.commonName} onChange={(v) => setInfo('subject', v ? { commonName: true } : undefined)} /></Form.Item></Col>
                <Col span={12}><Form.Item label="Issuer CN">
                  <Switch checked={!!info.issuer?.commonName} onChange={(v) => setInfo('issuer', v ? { commonName: true } : undefined)} /></Form.Item></Col>
              </Row>
            ),
          }]} />
        </>
      )
    }

    case 'plugin': {
      const pluginName = Object.keys(conf)[0] ?? ''
      const pluginConf = conf[pluginName] ?? {}
      const preset = PLUGIN_PRESETS[pluginName]
      return (
        <>
          <Form.Item label="Preset de seguridad" extra="Plantillas listas: requieren el plugin declarado en la config estática de la instancia (ver traefik/traefik-secure.yml)">
            <Select
              style={{ width: 360 }}
              placeholder="Elegir preset (opcional)"
              value={preset ? pluginName : undefined}
              onChange={(k) => onConf({ ...PLUGIN_PRESETS[k].config })}
              options={Object.entries(PLUGIN_PRESETS).map(([k, p]) => ({ value: k, label: p.label }))}
            />
          </Form.Item>
          {preset && <Alert type="info" showIcon style={{ marginBottom: 12 }} message={preset.hint} />}
          <Form.Item label="Nombre del plugin" required extra="Debe estar declarado en experimental.plugins (config estática)">
            <Input style={{ width: 320 }} value={pluginName} status={reqStatus(!!pluginName)}
              onChange={(e) => onConf({ [e.target.value]: pluginConf })} />
          </Form.Item>
          <Form.Item label="Configuración del plugin (JSON)">
            <div style={{ border: '1px solid #2c3546', borderRadius: 6 }}>
              <Editor height="180px" language="json" theme="vs-dark" value={JSON.stringify(pluginConf, null, 2)}
                onChange={(v) => { try { onConf({ [pluginName]: JSON.parse(v ?? '{}') }) } catch { /* typing */ } }}
                options={{ minimap: { enabled: false }, fontSize: 13 }} />
            </div>
          </Form.Item>
        </>
      )
    }

    default:
      return (
        <Form.Item label={`Configuración de "${mwType}" (JSON)`}>
          <div style={{ border: '1px solid #2c3546', borderRadius: 6 }}>
            <Editor height="220px" language="json" theme="vs-dark" value={JSON.stringify(conf, null, 2)}
              onChange={(v) => { try { onConf(JSON.parse(v ?? '{}')) } catch { /* typing */ } }}
              options={{ minimap: { enabled: false }, fontSize: 13 }} />
          </div>
        </Form.Item>
      )
  }
}

export function MiddlewareForm({ kind, cfg, onChange }: { kind: string; cfg: Cfg; onChange: (c: Cfg) => void }) {
  const templates = kind === 'tcp_middleware' ? TCP_MW_TEMPLATES : HTTP_MW_TEMPLATES
  const mwType = Object.keys(cfg)[0] ?? 'stripPrefix'
  const conf: Cfg = (cfg[mwType] as Cfg) ?? {}

  return (
    <>
      <Form.Item label="Tipo de middleware" required>
        <Select showSearch value={mwType}
          onChange={(t) => onChange({ [t]: templates[t] ?? {} })}
          options={Object.keys(templates).map((t) => ({ value: t, label: t }))} />
      </Form.Item>
      <TypedConf kind={kind} mwType={mwType} conf={conf} onConf={(c) => onChange({ [mwType]: c })} />
      {(mwType === 'chain' || mwType === 'errors') && (
        <Alert type="info" showIcon style={{ marginTop: 4 }}
          message="Las referencias a otros middlewares/services se validan también al publicar." />
      )}
    </>
  )
}
