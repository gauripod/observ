/// <reference types="vitest" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Live mode: set OBSERV_API_TARGET in .env.local (git-ignored) and run `npm run dev`.
// The dev server then proxies /api/* to that base, so no backend URL lives in the repo.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const target = env.OBSERV_API_TARGET;

  return {
    plugins: [react()],
    define: {
      __LIVE__: JSON.stringify(Boolean(target)),
    },
    server: target
      ? { proxy: { '/api': { target, changeOrigin: true, secure: true } } }
      : undefined,
    test: {
      environment: 'node',
    },
  };
});
