import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react-swc';
import tailwindcss from '@tailwindcss/vite';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const port = Number(env.VITE_PORT) || 3006;
  const backendPort = env.VITE_BACKEND_PORT || '5006';
  const backendTarget = env.VITE_API_BASE_URL || `http://localhost:${backendPort}`;

  return {
    plugins: [
      react(),
      tailwindcss(),
    ],
    server: {
      host: true,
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
    build: {
      outDir: 'dist',
      sourcemap: false,
    },
  };
});
