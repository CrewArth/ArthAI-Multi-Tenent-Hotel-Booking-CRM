import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const port = Number(env.VITE_PORT) || 3005;
  const backendPort = env.VITE_SA_BACKEND_PORT || '5005';
  const backendTarget = env.VITE_SA_API_ORIGIN || `http://localhost:${backendPort}`;

  return {
    plugins: [react()],
    server: {
      port,
      proxy: {
        '/api': {
          target: backendTarget,
          changeOrigin: true,
        },
        '/images': {
          target: backendTarget,
          changeOrigin: true,
        },
      },
    },
  };
});
