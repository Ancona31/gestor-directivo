import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProgramacionDelDia } from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { GUION_ADELANTO, type Adelanto } from "./adelanto";

const programacion = vi.fn<() => Promise<ProgramacionDelDia>>();
vi.mock("@/lib/servidor/quirofano/programacion-publica", () => ({
  programacionDelDiaDelEnlace: () => programacion(),
  huellaDelDiaDelEnlace: async () => null,
}));
import { GET } from "@/app/api/quirofano/dia/[token]/route";

const TOKEN = "a".repeat(43);
const APAGADO =
  "La programación de ese día terminó o el enlace se apagó. Pide el nuevo a quien te lo compartió.";

/** La página sin su programa: solo corre el guion, con la respuesta de verdad del servidor. */
function abrirSinPrograma(leer: () => Promise<Response>) {
  const caja = { innerHTML: "" };
  const oyentes = new Map<string, () => void>();
  const d = {
    visibilityState: "visible",
    getElementById: () => caja,
    addEventListener: (que: string, f: () => void) => oyentes.set(que, f),
  };
  const w: { adelantoDelDia?: Adelanto; addEventListener: typeof d.addEventListener } = {
    addEventListener: d.addEventListener,
  };
  new Function("window", "document", "location", "fetch", GUION_ADELANTO)(
    w,
    d,
    { pathname: `/dia/${TOKEN}` },
    leer,
  );
  return {
    caja,
    w,
    ver: (visible: boolean) => {
      d.visibilityState = visible ? "visible" : "hidden";
      oyentes.get("visibilitychange")!();
    },
  };
}
const delServidor = () =>
  GET(
    new NextRequest(`http://localhost:3100/api/quirofano/dia/${TOKEN}`, {
      headers: { "user-agent": "Mozilla/5.0" },
    }),
    {
      params: Promise.resolve({ token: TOKEN }),
    },
  );

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("la página del día si su programa no carga", () => {
  it("con el enlace apagado lo dice en cuanto llega la respuesta, y se queda", async () => {
    programacion.mockResolvedValue({ estado: "no_disponible" });
    const p = abrirSinPrograma(delServidor);
    await p.w.adelantoDelDia!.peticion;
    expect(p.caja.innerHTML).toContain("<h1>Este enlace ya no está activo</h1>");
    expect(p.caja.innerHTML).toContain(APAGADO);
    p.ver(false);
    p.ver(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(p.caja.innerHTML).toContain("Este enlace ya no está activo");
    // El programa, si al fin carga, usa esa misma respuesta.
    expect((await p.w.adelantoDelDia!.peticion)?.programacion).toEqual({ estado: "no_disponible" });
  });

  it("con demasiadas consultas, también", async () => {
    programacion.mockResolvedValue({ estado: "espera" });
    const p = abrirSinPrograma(delServidor);
    await p.w.adelantoDelDia!.peticion;
    expect(p.caja.innerHTML).toContain("<h1>Demasiadas consultas</h1>");
  });

  it.each([
    ["el servidor falla", () => Promise.resolve(new Response("{}", { status: 503 }))],
    ["no hay red", () => Promise.reject(new TypeError("fetch failed"))],
    ["nadie contesta", () => new Promise<Response>(() => {})],
  ])("sin datos porque %s: a los 15 segundos lo dice y ofrece reintentar", async (_, leer) => {
    const p = abrirSinPrograma(leer);
    await vi.advanceTimersByTimeAsync(14_000);
    expect(p.caja.innerHTML, "antes, el programa todavía puede cargar").toBe("");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(p.caja.innerHTML).toContain("<h1>Sin conexión</h1>");
    expect(p.caja.innerHTML).toContain("No se pudo comprobar que el enlace siga activo.");
    expect(p.caja.innerHTML).toContain("Reintentar");
  });

  it("si el programa ya tomó el control, el guion no pinta nada", async () => {
    const p = abrirSinPrograma(() => Promise.reject(new TypeError("fetch failed")));
    p.w.adelantoDelDia!.listo = true;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(p.caja.innerHTML).toBe("");
  });

  it("los datos se siguen quitando al salir; al volver sin programa, lo dice", async () => {
    const datos = {
      programacion: { estado: "publicada", faltanMs: 3_600_000 },
      html: "<b>Paciente ficticio</b>",
    };
    const p = abrirSinPrograma(async () => Response.json(datos));
    await p.w.adelantoDelDia!.peticion;
    expect(p.caja.innerHTML).toContain("Paciente ficticio");
    p.ver(false);
    expect(p.caja.innerHTML).toBe("");
    expect(await p.w.adelantoDelDia!.peticion).toBeUndefined();
    await vi.advanceTimersByTimeAsync(15_000);
    p.ver(true);
    expect(p.caja.innerHTML).toContain("Sin conexión");
  });
});
