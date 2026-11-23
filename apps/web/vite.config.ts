// apps/web/vite.config.ts

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // 서버의 CLIENT_ORIGINS 기본값(http://localhost:5173)과 맞추기 위해 포트를 고정한다.
    port: 5173,
    strictPort: true,
  },
});
