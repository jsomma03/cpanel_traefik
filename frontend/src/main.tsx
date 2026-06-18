import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ConfigProvider, theme as antdTheme } from 'antd'
import esES from 'antd/locale/es_ES'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './theme.css'

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <ConfigProvider
        locale={esES}
        theme={{
          algorithm: antdTheme.darkAlgorithm,
          token: {
            colorPrimary: '#00e08a',
            colorSuccess: '#00e08a',
            colorWarning: '#ffb224',
            colorError: '#ff4d5e',
            colorInfo: '#38d1ff',
            colorText: '#e8edf4',
            colorTextSecondary: '#8a96a8',
            colorBgBase: '#07090d',
            colorBgContainer: '#10151c',
            colorBgElevated: '#161d26',
            colorBorder: '#1e2937',
            colorBorderSecondary: '#1e2937',
            borderRadius: 9,
            colorLink: '#00e08a',
            fontFamily: "'IBM Plex Sans', 'Segoe UI', sans-serif",
          },
          components: {
            Layout: { siderBg: '#0b0f14', headerBg: '#0b0f14', bodyBg: 'transparent' },
            Menu: {
              darkItemBg: 'transparent',
              darkSubMenuItemBg: 'transparent',
              darkItemSelectedBg: 'rgba(0,224,138,.1)',
              darkItemSelectedColor: '#00e08a',
            },
            Table: { headerBg: 'rgba(255,255,255,.018)' },
            Card: { colorBgContainer: '#10151c' },
          },
        }}
      >
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </ConfigProvider>
    </QueryClientProvider>
  </React.StrictMode>,
)
