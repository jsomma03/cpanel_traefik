import { Button, Input, InputNumber, Select, Space, message } from 'antd'

/** Duración estilo Go ("10s", "500ms") como número + unidad */
export function DurationField({
  value,
  onChange,
  defaultUnit = 's',
}: {
  value?: string | number
  onChange: (v: string | undefined) => void
  defaultUnit?: string
}) {
  const str = value === undefined || value === null ? '' : String(value)
  const m = str.match(/^(\d+(?:\.\d+)?)(ms|s|m|h)?$/)
  const num = m ? Number(m[1]) : undefined
  const unit = m?.[2] ?? defaultUnit
  return (
    <Space.Compact style={{ width: '100%' }}>
      <InputNumber
        style={{ flex: 1 }}
        min={0}
        value={num}
        onChange={(n) => onChange(n === null || n === undefined ? undefined : `${n}${unit}`)}
      />
      <Select
        style={{ width: 75 }}
        value={unit}
        onChange={(u) => onChange(num === undefined ? undefined : `${num}${u}`)}
        options={['ms', 's', 'm', 'h'].map((u) => ({ value: u, label: u }))}
      />
    </Space.Compact>
  )
}

/** Lista de strings como tags, con validador opcional por entrada */
export function ChipListField({
  value,
  onChange,
  placeholder,
  validate,
  invalidMsg,
  options,
}: {
  value?: string[]
  onChange: (v: string[]) => void
  placeholder?: string
  validate?: (v: string) => boolean
  invalidMsg?: string
  options?: { value: string; label: string }[]
}) {
  return (
    <Select
      mode="tags"
      style={{ width: '100%' }}
      value={value ?? []}
      placeholder={placeholder}
      options={options}
      onChange={(vals: string[]) => {
        if (validate) {
          const bad = vals.find((v) => !validate(v))
          if (bad) {
            message.error(invalidMsg ? `'${bad}': ${invalidMsg}` : `Valor inválido: ${bad}`)
            return
          }
        }
        onChange(vals)
      }}
    />
  )
}

/** Pares clave→valor (headers custom, etc.) */
export function KVField({
  value,
  onChange,
}: {
  value?: Record<string, string>
  onChange: (v: Record<string, string>) => void
}) {
  const entries = Object.entries(value ?? {})
  const set = (rows: [string, string][]) => onChange(Object.fromEntries(rows.filter(([k]) => k)))
  return (
    <div>
      {entries.map(([k, v], i) => (
        <Space.Compact key={i} style={{ width: '100%', marginBottom: 6 }}>
          <Input
            style={{ width: '45%' }}
            value={k}
            placeholder="Header"
            onChange={(e) => {
              const rows: [string, string][] = [...entries]
              rows[i] = [e.target.value, v]
              set(rows)
            }}
          />
          <Input
            style={{ width: '55%' }}
            value={v}
            placeholder="valor"
            onChange={(e) => {
              const rows: [string, string][] = [...entries]
              rows[i] = [k, e.target.value]
              set(rows)
            }}
          />
          <Button onClick={() => set(entries.filter((_, j) => j !== i))}>✕</Button>
        </Space.Compact>
      ))}
      <Button size="small" onClick={() => set([...entries, ['', '']])}>
        + Agregar
      </Button>
    </div>
  )
}

/** Helpers de mutación inmutable de la config */
export function setKey(cfg: Record<string, any>, key: string, value: unknown): Record<string, any> {
  const next = { ...cfg }
  if (value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) delete next[key]
  else next[key] = value
  return next
}
