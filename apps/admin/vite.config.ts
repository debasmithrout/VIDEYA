import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const vercelEnv = process.env.VERCEL_ENV ?? env.VERCEL_ENV;
  const previewFlag = process.env.VITE_ENABLE_PREVIEW_DEMO ?? env.VITE_ENABLE_PREVIEW_DEMO;
  const isVercelPreviewDemo =
    command === 'serve' || (vercelEnv === 'preview' && previewFlag === 'true');

  return {
    plugins: [react()],
    define: {
      __VIDEYA_PREVIEW_DEMO__: JSON.stringify(isVercelPreviewDemo),
    },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      port: 5174,
    },
  };
});
