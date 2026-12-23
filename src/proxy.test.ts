import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EstadoCuenta, EstadoDispositivo } from "@/lib/datos/sesion";

// El proxy con la base de mentira: lo que dirían app.fn_estado_sesion, app.jefe() y
// app.fn_estado_cuenta. Aquí solo se prueba a dónde manda a cada quien (proveedor, 0819).
const base = vi.hoisted(() => ({
  dispositivo: null as EstadoDispositivo | null,
  jefe: null as { id: string } | null,
  cuenta: null as EstadoCuenta | null,
}));

vi.mock("@/lib/datos/sesion", async (original) => ({
  ...(await original<typeof import("@/lib/datos/sesion")>()),
  estadoDispositivo: async () => base.dispositivo,
  jefeVigente: async () => base.jefe,
  estadoCuenta: async () => base.cuenta,
  usoSegundoFactor: async () => null,
}));
vi.mock("@/lib/datos/cookies", () => ({
  clienteConCookies: () => ({
    auth: { getClaims: async () => ({ data: null }) },
    schema: () => ({ rpc: async () => ({ data: null, error: true }) }),
  }),
}));
vi.mock("@/lib/servidor/primer-arranque-disponible", () => ({
  primerArranqueDisponible: async () => false,
  recuperacionJefeDisponible: async () => false,
}));

const { proxy } = await import("./proxy");

function proveedor(cambios: Partial<EstadoDispositivo> = {}): EstadoDispositivo {
  return {
    estado: "vigente",
    ambito: "proveedor",
    compartida: false,
    nombreFijo: true,
    personaId: "p",
    personaNombre: "Pedro Proveedor",
    tienePasskey: false,
    tienePin: true,
    bloqueoMin: 15,
    porPersona: true,
    recordado: true,
    tienePin6: true,
    ...cambios,
  };
}

async function abrir(ruta: string) {
  const r = await proxy(
    new NextRequest(`http://localhost:3100${ruta}`, {
      headers: { accept: "text/html", host: "localhost:3100" },
    }),
  );
  const destino = r.headers.get("location");
  return destino ? new URL(destino).pathname + new URL(destino).search : null;
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:1");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "clave-de-prueba");
  base.dispositivo = null;
  base.jefe = null;
  base.cuenta = null;
});
afterEach(() => vi.unstubAllEnvs());

describe("proxy: sesión de proveedor (0819)", () => {
  it("se queda en /proveedor, /mi-acceso, /bienvenida y /desbloquear", async () => {
    base.dispositivo = proveedor();
    for (const ruta of ["/proveedor", "/mi-acceso", "/bienvenida", "/desbloquear"])
      expect(await abrir(ruta)).toBeNull();
  });

  it("cualquier otra pantalla (Piso, la colegiada, la jefatura, el tema) lo manda a /proveedor", async () => {
    base.dispositivo = proveedor();
    for (const ruta of ["/hoy", "/censo", "/colegiada", "/tema", "/inicio", "/mas"])
      expect(await abrir(ruta)).toBe("/proveedor");
  });

  it("sin PIN de 6, a /bienvenida; bloqueado, a /desbloquear", async () => {
    base.dispositivo = proveedor({ tienePin6: false });
    expect(await abrir("/proveedor")).toBe("/bienvenida");
    base.dispositivo = proveedor({ estado: "bloqueada" });
    expect(await abrir("/mi-acceso")).toBe("/desbloquear?siguiente=%2Fproveedor");
  });

  it("la entrada del hospital en su teléfono lo regresa a /proveedor", async () => {
    base.dispositivo = proveedor();
    expect(await abrir("/entrada")).toBe("/proveedor");
  });
});

describe("proxy: nadie más entra a /proveedor (0819)", () => {
  it("el residente va a su pantalla; la colegiada, a la suya", async () => {
    base.dispositivo = proveedor({ ambito: "personal" });
    expect(await abrir("/proveedor")).toBe("/hoy");
    base.dispositivo = proveedor({ ambito: "colegiada" });
    expect(await abrir("/proveedor")).toBe("/colegiada");
  });

  it("el jefe va a la jefatura; el moderador sin jefatura, a la colegiada; sin sesión, fuera", async () => {
    base.jefe = { id: "j" };
    expect(await abrir("/proveedor")).toBe("/jefatura");
    base.jefe = null;
    base.cuenta = {
      grupo: "moderador",
      requiereSegundoFactor: false,
      verificada: true,
    } as unknown as EstadoCuenta;
    expect(await abrir("/proveedor")).toBe("/colegiada");
    base.cuenta = null;
    expect(await abrir("/proveedor")).toBe("/sin-acceso");
  });
});

describe("proxy: «Más» y Quirófano (Q0B, decisión del jefe 11 dic)", () => {
  it("el personal (médico de base, residente) abre «Más» y Quirófano con su sesión normal", async () => {
    base.dispositivo = proveedor({ ambito: "personal" });
    for (const ruta of ["/mas", "/quirofano"]) expect(await abrir(ruta)).toBeNull();
  });

  it("la colegiada y el proveedor no abren «Más» ni Quirófano: cada quien va a su pantalla", async () => {
    base.dispositivo = proveedor({ ambito: "colegiada" });
    for (const ruta of ["/mas", "/quirofano"]) expect(await abrir(ruta)).toBe("/colegiada");
    base.dispositivo = proveedor();
    for (const ruta of ["/mas", "/quirofano"]) expect(await abrir(ruta)).toBe("/proveedor");
  });
});
