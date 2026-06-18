import { Tabs, Typography } from 'antd'
import { useParams } from 'react-router-dom'
import { ConfigCrudPage } from '../components/ConfigCrudPage'
import { PROTOCOL_LABEL, PROTOCOL_TABS } from '../kinds'
import TlsStatus from './TlsStatus'

export default function ProtocolPage() {
  const { proto = 'http' } = useParams()
  const tabs = PROTOCOL_TABS[proto] ?? []

  const items = tabs.map(({ tab, page }) => ({
    key: page.kind,
    label: tab,
    children: <ConfigCrudPage page={page} />,
  }))

  if (proto === 'tls') {
    items.push({ key: 'acme-status', label: 'ACME / Estado', children: <TlsStatus /> })
  }

  return (
    <div>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        {PROTOCOL_LABEL[proto] ?? proto}
      </Typography.Title>
      <Tabs destroyInactiveTabPane items={items} />
    </div>
  )
}
