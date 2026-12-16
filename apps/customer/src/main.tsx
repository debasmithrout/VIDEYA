import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/App';
import '@/index.css';
import '@/styles/motion.css';
import '@/styles/flagship.css';
import '@/styles/campaign.css';
import '@/styles/runway.css';
import '@/styles/editions.css';

const device = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
if (device.hardwareConcurrency < 4 || (device.deviceMemory ?? 8) <= 2 || device.connection?.saveData) {
  document.documentElement.dataset.lite = '';
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root mount element #root not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>
);
