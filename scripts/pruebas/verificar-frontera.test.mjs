import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { hostPermitido, revisarRaiz, revisarTexto } from "../verificar-frontera.mjs";

const GUION = fileURLToPath(new URL("../verificar-frontera.mjs", import.meta.url));
const caso = (nombre) => fileURLToPath(new URL(`./casos/frontera/${nombre}`, import.meta.url));

describe("hostPermitido", () => {
  it.each(["localhost", "xyz.supabase.co", "api.telegram.org", "api.resend.com", "a.example.com"])(
    "permite %s",
    (h) => expect(hostPermitido(h)).toBe(true),
  );
  it.each([
    "imss.gob.mx",
    "pheds.imss.gob.mx",
    "www.imss.gob.mx",
    "imssbienestar.gob.mx",
    "pheds.example.com", // aunque el dominio sea de ejemplo
    "supabase.co.evil.com",
    "evilsupabase.co",
    "10.0.0.1",
  ])("rechaza %s", (h) => expect(hostPermitido(h)).toBe(false));
});

describe("revisarTexto", () => {
  it("encuentra URLs con esquema y hosts entre comillas", () => {
    const t = [
      'fetch("https://api.otro.com/x")',
      "const h = 'hooks.slack.com';",
      "ws://1.2.3.4:9/",
    ];
    expect(revisarTexto(t.join("\n")).map((h) => h.host)).toEqual([
      "api.otro.com",
      "hooks.slack.com",
      "1.2.3.4",
    ]);
  });

  it("no confunde imports, extensiones ni propiedades con hosts", () => {
    const t = [
      'import x from "./datos.json";',
      'import "next/font/google";',
      "NextResponse.json({ estado: 'ok' });",
      'const archivo = "fechas.test.ts";',
      "process.env.SUPABASE_URL",
    ];
    expect(revisarTexto(t.join("\n"))).toEqual([]);
  });

  it("en comentarios ignora hosts comunes pero no los institucionales", () => {
    expect(revisarTexto('// descarta trucos como "api.telegram.org.otro.com"')).toEqual([]);
    expect(revisarTexto("# ver https://pheds.imss.gob.mx")).toHaveLength(1);
  });

  it("toma un host sin punto como marcador de posición, salvo si es institucional", () => {
    expect(revisarTexto("DATABASE_URL=postgres://U:C@HOST_DE_LA_BASE:5432/x")).toEqual([]);
    expect(revisarTexto('fetch("http://pheds/captura")')).toHaveLength(1);
  });

  it("marca un dominio institucional aunque no sea URL ni esté entre comillas", () => {
    expect(revisarTexto("// copiar de imss.gob.mx")[0].motivo).toMatch(/institucional/);
  });
});

describe("revisarRaiz con casos sembrados", () => {
  it("verde: el caso limpio no tiene hallazgos (docs/, pruebas, lockfile, comentarios y .env.example)", () => {
    expect(revisarRaiz(caso("limpio"))).toEqual([]);
  });

  it("rojo: el caso sembrado tiene 5 hallazgos en src/ y worker/, ninguno en docs/", () => {
    const hallazgos = revisarRaiz(caso("sembrado"));
    expect(hallazgos.map((h) => `${h.archivo}:${h.linea}`).sort()).toEqual([
      "src/app/acciones.ts:2",
      "src/app/acciones.ts:3",
      "src/app/acciones.ts:4",
      "worker/salida.mjs:2",
      "worker/salida.mjs:3",
    ]);
  });

  it("el guion sale con 0 y 1 respectivamente", () => {
    const correr = (raiz) => spawnSync(process.execPath, [GUION, "--raiz", raiz]).status;
    expect(correr(caso("limpio"))).toBe(0);
    expect(correr(caso("sembrado"))).toBe(1);
  });
});
