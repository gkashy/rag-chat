import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  optimizeDeps: { include: ["pdfjs-dist"] },
  server: {
    port: 3031,
    proxy: {
      "/api": { target: "http://localhost:3030", changeOrigin: true },
      "/uploads": { target: "http://localhost:3030", changeOrigin: true },
    },
  },
});
