import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // Backend dev port. This repo's backend defaults to PORT=3000
  // (transport-system/backend/.env); override with VITE_DEV_PROXY_TARGET
  // (e.g. http://localhost:5000) if you run it on another port.
  const proxyTarget = env.VITE_DEV_PROXY_TARGET || 'http://localhost:3000';
  const proxy = {
    '/api': {
      target: proxyTarget,
      changeOrigin: true,
      secure: false,
    },
  };

  return {
    plugins: [react()],
    server: {
      // One /api proxy serves every local frontend port: run the booking
      // site on 5174 and the tracking/admin app on 5175 against the same
      // backend (VITE_PORT=5174 / VITE_PORT=5175, or `vite --port 5175`).
      port: Number(env.VITE_PORT) || 5173,
      strictPort: false,
      proxy,
    },
    preview: {
      port: 4173,
      proxy,
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            vendor: ['react', 'react-dom', 'react-router-dom'],
            animations: ['framer-motion'],
            network: ['axios'],
            maps: ['@react-google-maps/api'],
          },
        },
      },
      sourcemap: false,
      cssCodeSplit: true,
    },
  };
});
