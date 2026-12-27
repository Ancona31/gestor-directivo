import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sesion = vi.hoisted(() => ({
  jefe: null as { servicioId: string; unidadId: string; zonaHoraria: string } | null,
  contexto: null as { unidadId: string; esModerador: boolean; zonaHoraria: string } | null,
}));
vi.mock("@/lib/datos/sesion", () => ({
  jefeVigente: async () => (sesion.jefe ? { id: "j", nombre: "Jefa", ...sesion.jefe } : null),
}));
vi.mock("@/lib/datos/acceso", () => ({
  contextoAcceso: async () => sesion.contexto,
}));

import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  abrirSello,
  abrirSelloParaQuienEnvia,
  duenoDelSello,
  sellarCodigo,
  selloEsDe,
} from "./sello-codigo";

const entorno = { ACCESO_PIMIENTA: randomBytes(32).toString("base64") };
const otra = { ACCESO_PIMIENTA: randomBytes(32).toString("base64") };
const ahora = new Date("2026-12-10T16:00:00Z");
const SERVICIO = "1a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const OTRO_SERVICIO = "2a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const UNIDAD = "3a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const OTRA_UNIDAD = "4a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const datos = {
  personaId: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
  codigo: "7304",
  tipo: "pin" as const,
  venceEn: "2026-12-10T16:10:00Z",
  servicioId: SERVICIO,
  unidadId: UNIDAD,
};

describe("sello del código (para «No le llegó: ver el código»)", () => {
  it("no deja leer el código y solo este servidor lo abre", () => {
    const sello = sellarCodigo(datos, entorno);
    expect(sello).not.toContain("7304");
    expect(Buffer.from(sello, "base64url").toString("latin1")).not.toContain("7304");
    expect(abrirSello(sello, ahora, entorno)).toEqual(datos);
    expect(abrirSello(sello, ahora, otra)).toBeNull();
  });

  it("alterado o vencido: nada", () => {
    const sello = sellarCodigo(datos, entorno);
    const bytes = Buffer.from(sello, "base64url");
    bytes[bytes.length - 1] ^= 1;
    expect(abrirSello(bytes.toString("base64url"), ahora, entorno)).toBeNull();
    expect(abrirSello(sello, new Date("2026-12-10T16:11:00Z"), entorno)).toBeNull();
    expect(abrirSello("basura", ahora, entorno)).toBeNull();
  });

  it("solo códigos de 4 números y siempre con dueño", () => {
    expect(() => sellarCodigo({ ...datos, codigo: "7KQM" }, entorno)).toThrow();
    expect(() => sellarCodigo({ ...datos, codigo: "73041952" }, entorno)).toThrow();
    expect(() => sellarCodigo({ ...datos, unidadId: "" }, entorno)).toThrow();
    expect(() => sellarCodigo({ ...datos, servicioId: "x" }, entorno)).toThrow();
    const delModerador = sellarCodigo({ ...datos, servicioId: null }, entorno);
    expect(abrirSello(delModerador, ahora, entorno)?.servicioId).toBeNull();
  });
});

describe("a quién se le abre", () => {
  const jefe = { servicioId: SERVICIO, unidadId: UNIDAD };

  it("el de la jefatura: solo la jefatura de ese servicio y unidad", () => {
    expect(selloEsDe(datos, { jefe, moderadorDe: null })).toBe(true);
    expect(
      selloEsDe(datos, {
        jefe: { servicioId: OTRO_SERVICIO, unidadId: UNIDAD },
        moderadorDe: null,
      }),
    ).toBe(false);
    expect(
      selloEsDe(datos, {
        jefe: { servicioId: SERVICIO, unidadId: OTRA_UNIDAD },
        moderadorDe: null,
      }),
    ).toBe(false);
    // Un moderador de la misma unidad no abre el de una jefatura.
    expect(selloEsDe(datos, { jefe: null, moderadorDe: UNIDAD })).toBe(false);
  });

  it("el del moderador: solo un moderador de esa unidad", () => {
    const delModerador = { servicioId: null, unidadId: UNIDAD };
    expect(selloEsDe(delModerador, { jefe: null, moderadorDe: UNIDAD })).toBe(true);
    expect(selloEsDe(delModerador, { jefe: null, moderadorDe: OTRA_UNIDAD })).toBe(false);
    // La jefatura (que no modera) no abre el del moderador.
    expect(selloEsDe(delModerador, { jefe, moderadorDe: null })).toBe(false);
  });
});

/** La de su hospital: con ella se escribe cuándo vence el código. */
const ZONA = "America/Tijuana";

describe("con la sesión (sin ids libres)", () => {
  let administra = true;
  const rpc = vi.fn<(personaId: string) => Promise<boolean>>(async () => administra);
  const cliente = {} as unknown as ClienteSupabase;

  beforeEach(() => {
    vi.stubEnv("ACCESO_PIMIENTA", entorno.ACCESO_PIMIENTA);
    vi.useFakeTimers({ now: ahora, toFake: ["Date"] });
    administra = true;
    rpc.mockClear();
    sesion.jefe = null;
    sesion.contexto = null;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("la jefatura sella con su servicio; el moderador, con su unidad", async () => {
    sesion.jefe = { servicioId: SERVICIO, unidadId: UNIDAD, zonaHoraria: ZONA };
    expect(await duenoDelSello(cliente)).toEqual({ servicioId: SERVICIO, unidadId: UNIDAD });
    sesion.jefe = null;
    sesion.contexto = { unidadId: UNIDAD, esModerador: true, zonaHoraria: ZONA };
    expect(await duenoDelSello(cliente)).toEqual({ servicioId: null, unidadId: UNIDAD });
    sesion.contexto = { unidadId: UNIDAD, esModerador: false, zonaHoraria: ZONA };
    expect(await duenoDelSello(cliente)).toBeNull();
  });

  it("lo abre la jefatura de ese servicio si aún administra a la persona", async () => {
    const sello = sellarCodigo(datos);
    sesion.jefe = { servicioId: SERVICIO, unidadId: UNIDAD, zonaHoraria: ZONA };
    expect(await abrirSelloParaQuienEnvia(cliente, sello, rpc)).toEqual({
      ...datos,
      zona: ZONA,
    });
    expect(rpc).toHaveBeenCalledWith(datos.personaId);
    administra = false;
    expect(await abrirSelloParaQuienEnvia(cliente, sello, rpc)).toBeNull();
  });

  it("el jefe de otro servicio, el moderador de otra unidad o nadie: nada", async () => {
    const sello = sellarCodigo(datos);
    sesion.jefe = { servicioId: OTRO_SERVICIO, unidadId: UNIDAD, zonaHoraria: ZONA };
    expect(await abrirSelloParaQuienEnvia(cliente, sello, rpc)).toBeNull();
    sesion.jefe = { servicioId: SERVICIO, unidadId: OTRA_UNIDAD, zonaHoraria: ZONA };
    expect(await abrirSelloParaQuienEnvia(cliente, sello, rpc)).toBeNull();
    sesion.jefe = null;
    const delModerador = sellarCodigo({ ...datos, servicioId: null });
    sesion.contexto = { unidadId: OTRA_UNIDAD, esModerador: true, zonaHoraria: ZONA };
    expect(await abrirSelloParaQuienEnvia(cliente, delModerador, rpc)).toBeNull();
    sesion.contexto = null;
    expect(await abrirSelloParaQuienEnvia(cliente, delModerador, rpc)).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
    sesion.contexto = { unidadId: UNIDAD, esModerador: true, zonaHoraria: ZONA };
    expect(await abrirSelloParaQuienEnvia(cliente, delModerador, rpc)).toMatchObject({
      servicioId: null,
      unidadId: UNIDAD,
      zona: ZONA,
    });
  });
});
