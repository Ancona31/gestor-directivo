import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guardaPapel, pedirVarias } from "./pedir";

vi.mock("@/componentes/impresion/pdf", () => ({ liberarHojas: () => undefined }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("lo que contesta el servidor al pedir varias", () => {
  const contesta = (r: Response) => vi.stubGlobal("fetch", async () => r);
  const APARTE = {
    "X-Formatos-Por-Revisar": "h2,h3",
    "X-Formatos-Por-Revisar-De": "p2,p3",
    "X-Formatos-Por-Revisar-Folios": "2,3",
    "X-Formatos-Cambio": "motivo+diagnostico,inventado",
    "X-Formatos-A-Mano": "no,motivo",
  };
  it("las que salieron y, aparte, las que hay que revisar", async () => {
    contesta(
      new Response("%PDF-", {
        headers: {
          ...APARTE,
          "X-Formatos-Emitidos": "h1",
          "X-Formatos-Pendientes": "p1",
          "X-Formatos-Folios": "1",
        },
      }),
    );
    const r = await pedirVarias({ hojas: ["h1", "h2", "h3"] });
    expect(r.hojas).toEqual([{ hojaId: "h1", pendienteId: "p1", folio: 1 }]);
    expect(r.porRevisar).toEqual([
      { hojaId: "h2", pendienteId: "p2", folio: 2, cambio: ["motivo", "diagnostico"], aMano: [] },
      { hojaId: "h3", pendienteId: "p3", folio: 3, cambio: [], aMano: ["motivo"] },
    ]);
  });
  it("todas por revisar: sin documento", async () => {
    contesta(new Response(null, { status: 204, headers: APARTE }));
    const r = await pedirVarias({ hojas: ["h2", "h3"] });
    expect([r.blob, r.hojas.length, r.porRevisar.length]).toEqual([null, 0, 2]);
  });
});

describe("el último papel guardado", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
  });
  it("vale 10 minutos; después se vuelve a pedir, para que el servidor diga si algo cambió", () => {
    const g = guardaPapel();
    const hojas = [{ hojaId: "h1" }];
    const papel = { blob: new Blob(["x"]), nombre: "x.pdf", dibujadas: null };
    g.poner(hojas, papel);
    vi.advanceTimersByTime(9 * 60_000);
    expect(g.de(hojas)?.nombre).toBe("x.pdf");
    // Volver a mandarlo no lo hace más nuevo.
    g.poner(hojas, papel);
    vi.advanceTimersByTime(60_000);
    expect(g.de(hojas)).toBeNull();
  });
});
