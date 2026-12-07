import type { NextConfig } from "next";

// Old English routes of the business app now live under /app with Spanish names.
const legacyRoutes: Record<string, string> = {
  "/materials": "/app/materiales",
  "/products": "/app/productos",
  "/inventory": "/app/inventario",
  "/sales": "/app/ventas",
  "/expenses": "/app/gastos",
  "/distributors": "/app/distribuidores",
  "/settings": "/app/configuracion",
};

const nextConfig: NextConfig = {
  async redirects() {
    return Object.entries(legacyRoutes).map(([source, destination]) => ({ source, destination, permanent: true }));
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Content-Security-Policy",
            value: "default-src 'self'; script-src 'self'",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
