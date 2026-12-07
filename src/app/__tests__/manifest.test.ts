import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import { brand } from "@/config/brand";

const rootDir = process.cwd();
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = readFileSync(filePath);
  expect(buf.subarray(0, 8)).toEqual(PNG_SIGNATURE);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe("PWA manifest and assets", () => {
  it("exposes valid standalone manifest metadata", () => {
    const data = manifest();
    expect(data.name).toBe(brand.name);
    expect(data.short_name).toBe(brand.name);
    expect(data.start_url).toBe("/app");
    expect(data.scope).toBe("/");
    expect(data.display).toBe("standalone");
    expect(data.background_color).toBe("#0a0a0a");
    expect(data.theme_color).toBe("#0a0a0a");
  });

  it("declares 192x192 and 512x512 icons for both any and maskable purposes", () => {
    const icons = manifest().icons ?? [];
    for (const purpose of ["any", "maskable"] as const) {
      for (const size of ["192x192", "512x512"]) {
        expect(icons.some((icon) => icon.purpose === purpose && icon.sizes === size && icon.type === "image/png")).toBe(
          true
        );
      }
    }

    for (const icon of icons) {
      const publicPath = path.join(rootDir, "public", icon.src.replace(/^\//, ""));
      const [expectedW, expectedH] = (icon.sizes ?? "0x0").split("x").map(Number);
      expect(readPngDimensions(publicPath)).toEqual({ width: expectedW, height: expectedH });
    }
  });

  it("includes valid Apple icon, favicon, service worker, and offline fallback", () => {
    expect(readPngDimensions(path.join(rootDir, "src/app/apple-icon.png"))).toEqual({ width: 180, height: 180 });

    const favicon = readFileSync(path.join(rootDir, "src/app/favicon.ico"));
    expect(favicon.subarray(0, 6)).toEqual(Buffer.from([0x00, 0x00, 0x01, 0x00, 0x02, 0x00]));

    const sw = readFileSync(path.join(rootDir, "public/sw.js"), "utf8");
    expect(sw.length).toBeGreaterThan(0);
    expect(sw).toContain("/offline.html");

    const offline = readFileSync(path.join(rootDir, "public/offline.html"), "utf8");
    expect(offline.length).toBeGreaterThan(0);
    expect(offline).toContain("Sin conexión");
  });
});
