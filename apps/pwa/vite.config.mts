import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import { VitePWA } from "vite-plugin-pwa";
import path from "node:path";
import fs from "node:fs";

const certDir = path.resolve(import.meta.dirname, "../../certs");
const https =
  fs.existsSync(path.join(certDir, "cert.pem")) &&
  fs.existsSync(path.join(certDir, "key.pem"))
    ? {
        cert: fs.readFileSync(path.join(certDir, "cert.pem")),
        key: fs.readFileSync(path.join(certDir, "key.pem")),
      }
    : undefined;

const isProd = process.env.NODE_ENV === "production";
const useDevProxy = !process.env.VITE_API_URL;


function getAllowedHosts(): string[] {
  const hosts = ["localhost"];
  const pwaUrl = process.env.NEXT_PUBLIC_PWA_URL;
  if (pwaUrl) {
    try {
      const host = new URL(pwaUrl).hostname;
      if (!hosts.includes(host)) hosts.push(host);
    } catch {
      // ignore invalid URL
    }
  }
  return hosts;
}

export default defineConfig({
  envPrefix: ["VITE_", "NEXT_PUBLIC_"],
  define: {
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    TanStackRouterVite({
      target: "react",
      autoCodeSplitting: true,
      routesDirectory: "./src/routes",
      generatedRouteTree: "./src/routeTree.gen.ts",
    }),
    react(),
    VitePWA({
      strategies: "injectManifest",
      registerType: "prompt",
      injectRegister: null,
      srcDir: "src",
      filename: "sw.ts",
      devOptions: {
        enabled: true,
        type: "module",
        navigateFallback: "/index.html",
      },
      manifest: {
        // Stable install identity, independent of start_url.
        id: "/",
        name: "Tab - Split expenses with friends",
        short_name: "Tab",
        description: "Split expenses with friends. Open source and free forever, with no limits.",
        start_url: "/",
        scope: "/",
        display: "standalone",
        display_override: ["standalone"],
        orientation: "portrait",
        background_color: "#08090a",
        theme_color: "#08090a",
        categories: ["finance", "productivity"],
        icons: [
          { src: "/icon-192x192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icon-1024x1024.png", sizes: "1024x1024", type: "image/png", purpose: "any" },
          // Logo inset into the 80% safe zone for Android adaptive icons.
          { src: "/icon-maskable-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
        // Shown in Chrome's install dialog on Android.
        screenshots: [
          { src: "/screenshots/tab.png", sizes: "780x1560", type: "image/png", form_factor: "narrow", label: "A tab with balances, a spending chart and recent expenses" },
          { src: "/screenshots/add-expense.png", sizes: "780x1560", type: "image/png", form_factor: "narrow", label: "Adding an expense split three ways" },
          { src: "/screenshots/settle-up.png", sizes: "780x1560", type: "image/png", form_factor: "narrow", label: "Recording a payment to settle up" },
        ],
      },
      injectManifest: {
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        globPatterns: [
          "**/*.{js,css,html}",
          // Only the Latin Inter subsets; the rest are runtime-cached.
          "assets/inter-latin-wght-normal-*.woff2",
          "assets/inter-latin-ext-wght-normal-*.woff2",
        ],
      },
      includeAssets: [
        "favicon.ico",
        "apple-touch-icon.png",
        "icon-192x192.png",
        "icon-512x512.png",
        "offline.html",
      ],
    }),
  ],
  build: {
    // Skip gzip-size reporting; it only adds build time.
    reportCompressedSize: false,
  },
  resolve: {
    conditions: ["source"],
    alias: {
      "@": path.resolve(import.meta.dirname, "."),
      shared: path.resolve(import.meta.dirname, "../../packages/shared/src/index.ts"),
    },
  },
  preview: {
    allowedHosts: getAllowedHosts(),
  },
  server: {
    https: isProd ? undefined : https,
    proxy: useDevProxy
      ? {
          "/rpc": {
            target: "http://localhost:3001",
            changeOrigin: true,
          },
          "/api/auth": {
            target: "http://localhost:3001",
            changeOrigin: true,
          },
          "/export": {
            target: "http://localhost:3001",
            changeOrigin: true,
          },
        }
      : undefined,
  },
  optimizeDeps: {
    exclude: ["shared", "models", "services", "rpc"],
  },
});
