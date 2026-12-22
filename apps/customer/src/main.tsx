import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/App';
import '@/index.css';
import '@/styles/motion.css';
import '@/styles/after-dark.css';
import '@/styles/theme.css';
import '@/styles/liquid-glass.css';

const device = navigator as Navigator & { connection?: {saveData?: boolean; effectiveType?: string} };
if (device.connection?.saveData || device.connection?.effectiveType?.includes('2g')) {
  document.documentElement.dataset.saveData = '';
}
if (device.hardwareConcurrency < 4 || device.connection?.saveData || device.connection?.effectiveType?.includes('2g')) {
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
