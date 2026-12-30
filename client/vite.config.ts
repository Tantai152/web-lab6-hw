import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Vite 5 + @vitejs/plugin-react 4.x (pinned to ^4.3.0 for React 19 Fast Refresh).
export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
  },
  build: {
    target: "es2022",
    sourcemap: false,
  },
});
