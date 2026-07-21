import path from "path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8092',  // 自建 FastAPI 后端
        changeOrigin: true,
      },
    },
  },
  optimizeDeps: {
    include: ['react-preview-excel', 'xlsx'],
  },
  build: {
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      output: {
        manualChunks: {
          'excel-preview': ['react-preview-excel'],
          xlsx: ['xlsx'],
        },
      },
    },
  },
});
