import { describe, expect, it, vi } from "vitest";

const base = vi.hoisted(() => ({
  cliente: { rpc: vi.fn() },
  captura: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  connection: async () => undefined,
}));
vi.mock("@/lib/datos/servidor", () => ({ clienteServidor: async () => base.cliente }));
vi.mock("@/lib/datos/censo/sesion", () => ({ sesionDeCaptura: base.captura }));
vi.mock("@/lib/datos/series", () => ({ leerSeriesDelPiso: async () => [{ id: "s1" }] }));
vi.mock("@/lib/datos/quirofano/en-vivo", () => ({
  leerCanalQuirofano: async () => ({ topico: "quirofano:u", token: "t", expira: 1 }),
  leerVersionQuirofano: async (_c: unknown, desde: string, hasta: string) => `${desde}|${hasta}`,
  leerPacientesEnQuirofano: async () => null,
}));

import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/lecturas/[cual]/route";
import { LECTURAS_POR_POST } from "@/lib/navegacion/ruta-de-lectura";
import { esLecturaAparte, type LecturasAparte, type NombreDeLectura } from "./lecturas-aparte";

/** Los nombres de las lecturas cuya respuesta trae algo que no cabe en JSON (se compara con `never`). */
type NoCabe<T, N extends 0[] = []> = N["length"] extends 8
  ? false
  : T extends Date | Map<unknown, unknown> | Set<unknown> | bigint
    ? true
    : T extends string | number | boolean | null | undefined
      ? false
      : T extends readonly (infer U)[]
        ? NoCabe<U, [...N, 0]>
        : T extends object
          ? { [K in keyof T]-?: NoCabe<T[K], [...N, 0]> }[keyof T]
          : false;
type QueNoCaben = {
  [K in NombreDeLectura]: true extends NoCabe<Awaited<ReturnType<LecturasAparte[K]>>> ? K : never;
}[NombreDeLectura];

const pedir = (metodo: "GET" | "POST", cual: string, datos?: unknown) =>
  (metodo === "GET" ? GET : POST)(
    new NextRequest(
      `http://x/api/lecturas/${cual}${datos === undefined ? "" : `?d=${encodeURIComponent(typeof datos === "string" ? datos : JSON.stringify(datos))}`}`,
      { method: metodo },
    ),
    { params: Promise.resolve({ cual }) },
  );

describe("las lecturas que van aparte", () => {
  it("todas caben en JSON", () => {
    const ninguna: QueNoCaben[] = [];
    expect(ninguna satisfies never[]).toEqual([]);
  });

  it("pasan sus datos y nunca se guardan en caché", async () => {
    const r = await pedir("GET", "versionDeQuirofano", {
      desde: "2026-12-28",
      hasta: "2027-01-03",
    });
    expect(await r.json()).toEqual({ valor: "2026-12-28|2027-01-03" });
    expect(r.headers.get("cache-control")).toContain("no-store");
  });

  it("las que traen un secreto o anotan algo, solo por POST; las demás, solo por GET", async () => {
    for (const cual of LECTURAS_POR_POST) {
      expect(esLecturaAparte(cual)).toBe(true);
      expect((await pedir("GET", cual)).status).toBe(404);
    }
    expect((await pedir("POST", "canalDeQuirofano")).status).toBe(200);
    expect((await pedir("POST", "seriesDelPiso")).status).toBe(404);
  });

  it("un nombre que no está en la lista no existe, y lo que no es JSON no se lee", async () => {
    for (const cual of ["otra", "constructor", "toString", "__proto__"])
      expect((await pedir("GET", cual)).status).toBe(404);
    expect((await pedir("GET", "miServicioMes", "{no")).status).toBe(400);
  });

  it("sin sesión del piso no leen: null, o lo dicen con `sesionVencida`", async () => {
    base.captura.mockResolvedValue(null);
    expect(await (await pedir("GET", "seriesDelPiso")).json()).toEqual({ valor: null });
    const { valor } = await (await pedir("GET", "detallesDelPersonal")).json();
    expect(valor).toMatchObject({ ok: false, sesionVencida: true });
    base.captura.mockResolvedValue({ tipo: "jefe", jefe: { id: "j" } });
    expect(await (await pedir("GET", "seriesDelPiso")).json()).toEqual({ valor: [{ id: "s1" }] });
  });

  it("si no se pudo comprobar la sesión no se dice que terminó", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    base.captura.mockRejectedValue(new Error("sin base"));
    const { valor } = await (await pedir("GET", "detallesDelPersonal")).json();
    expect(valor).toMatchObject({ ok: false });
    expect(valor.sesionVencida).toBeUndefined();
  });

  it("un id que no lo es ni llega a la base", async () => {
    const { valor } = await (await pedir("GET", "historialDelPase", { estanciaId: "x" })).json();
    expect(valor).toMatchObject({ ok: false });
  });
});
