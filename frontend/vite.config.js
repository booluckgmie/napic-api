import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development the FastAPI app (uvicorn napic.api:app) answers the data routes.
const api = "http://127.0.0.1:8000";
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: Object.fromEntries(
      ["/data", "/summary", "/coverage", "/catalog", "/years", "/health", "/docs", "/openapi.json"]
        .map((p) => [p, api])),
  },
});
