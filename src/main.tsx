import React from 'react';
import ReactDOM from 'react-dom/client';
import { initGlobalErrorReporter, registerProductionServiceWorker } from '@yggdrasil-lab/ui';
import '@yggdrasil-lab/ui/style.css';
import './index.css';
import { App } from './App';

initGlobalErrorReporter();
registerProductionServiceWorker({ isProd: import.meta.env.PROD });

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root mount element #root not found');
}

ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
