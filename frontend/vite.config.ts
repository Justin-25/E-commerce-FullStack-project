import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// The security headers Vercel adds to every page (vercel.json, the "/(.*)" route). `vite preview` sends the same ones,
// so the end-to-end tests run under the real Content-Security-Policy and catch anything it would block in production.
type VercelRoute = { src?: string; headers?: Record<string, string>; continue?: boolean };
const vercel = JSON.parse(readFileSync(new URL("./vercel.json", import.meta.url), "utf8")) as { routes: VercelRoute[] };
const pageHeaders = vercel.routes.find((r) => r.src === "/(.*)" && r.continue && r.headers)?.headers;
if (!pageHeaders?.["Content-Security-Policy"]) throw new Error("vercel.json: the /(.*) route with the security headers is missing");

// The website calls the API at /api on its own address, like in production (Vercel passes /api on to Render), so the
// sign-in cookies are first-party everywhere. In development Vite does the passing on, to the API on port 4000.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    port: 5173,
    strictPort: true,
    proxy: { "/api": { target: "http://localhost:4000", changeOrigin: false } }
  },
  preview: { headers: pageHeaders },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    // Pages show times in the visitor's own time zone. The tests always run in Manila, also on GitHub (which is in UTC).
    env: { TZ: "Asia/Manila" }
  }
});
