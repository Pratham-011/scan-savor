import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // The dev proxy follows VITE_API_URL (e.g. the Railway test backend), like src/lib/api.ts does.
  const env = { ...loadEnv(mode, process.cwd(), "VITE_"), ...process.env };
  const apiTarget = (env.VITE_API_URL || "http://localhost:5001").replace(/\/+$/, "").replace(/\/api$/, "");
  return {
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
    allowedHosts: ["operation-added-peterson-providing.trycloudflare.com"],
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: true,
      },
    },

  },
  plugins: [react(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  };
});
