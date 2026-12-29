import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

import { selectFirebaseConfig } from './src/services/firebase/environment.mjs';

export default defineConfig(({mode}) => {
  if (process.env.VERCEL_GIT_COMMIT_REF === 'staging' && mode !== 'staging') {
    throw new Error('The staging branch must use the staging build and Firebase project.');
  }
  const firebase = selectFirebaseConfig(mode, loadEnv(mode, '.', 'VITE_'));
  return {
    plugins: [react(), tailwindcss()],
    envPrefix: 'VITE_PUBLIC_',
    define: { __FIREBASE_CONFIG__: JSON.stringify(firebase) },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
