import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Configuração recomendada para Tauri: porta fixa e sem vigiar a pasta Rust
// nem o código nativo gerado (android/ios).
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 5174,
    strictPort: true,
    host: '0.0.0.0',
    watch: {
      ignored: ['**/src-tauri/**', '**/android/**', '**/ios/**'],
    },
  },
  build: {
    target: 'es2020',
    minify: 'esbuild',
    sourcemap: false,
  },
});
