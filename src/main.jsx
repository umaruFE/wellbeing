import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import enUS from 'antd/locale/en_US'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'
import './index.css'
import App from './App.jsx'
import { appAntdTheme } from './theme/buildAntdTheme'
import { applyWorkbenchTokens } from './theme/workbenchTokens.js'
import './i18n';
import { registerSW } from 'virtual:pwa-register'

applyWorkbenchTokens(document.documentElement);
if (import.meta.env.DEV && import.meta.env.VITE_WELLBEING_READ_ONLY_PREVIEW === 'true') {
  window.WB_WORKBENCH_LIVE = true;
  window.WB_WORKBENCH_READ_ONLY = true;
  window.WB_WORKBENCH_ACTIVITY_WRITES = import.meta.env.VITE_WELLBEING_ACTIVITY_WRITES === 'true';
}
function LocalizedApp() {
  const { i18n } = useTranslation();
  const english = i18n.language?.startsWith('en');
  useEffect(() => {
    document.documentElement.lang = english ? 'en' : 'zh-CN';
  }, [english]);
  return <ConfigProvider theme={appAntdTheme} locale={english ? enUS : zhCN}><App /></ConfigProvider>;
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  console.error('找不到 root 元素！');
} else {
  try {
    const root = createRoot(rootElement);
    root.render(
      <StrictMode>
        <LocalizedApp />
      </StrictMode>
    );
  } catch (error) {
    console.error('渲染错误:', error);
    rootElement.innerHTML = `
      <div style="padding: 20px; color: red; font-family: monospace;">
        <h1>${i18next.t('common.renderError')}</h1>
        <p><strong>${i18next.t('common.errorMessageLabel')}:</strong> ${error.message}</p>
        <pre style="background: #f0f0f0; padding: 10px; overflow: auto;">${error.stack}</pre>
      </div>
    `;
  }
}

registerSW({ immediate: true });
