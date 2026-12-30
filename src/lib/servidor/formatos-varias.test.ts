import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { HojaFormato } from "@/lib/pdf/plantillas/formatos/hojas";
import { generarOriginales, normalizarHojasPedidas } from "./formatos";

const papel = vi.hoisted(() => ({ hojas: [] as unknown[] }));
vi.mock("@/lib/pdf/renderizar", () => ({
  renderizarPDF: async (d: ReactElement<{ hojas: unknown[] }>) => {
    papel.hojas = d.props.hojas;
    return Buffer.from("%PDF-");
  },
}));
vi.mock("./identidad", () => ({
  comprobarIdentidad: async () => ({ instituciones: [], unidad: "Hospital de prueba" }),
  logosParaImprimir: async () => ({ logo: null, logoSecundario: null }),
}));

const ID = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
describe("las hojas que «No se imprimió» vuelve a pedir", () => {
  it("un pedido de pendientes no es de hojas", () => {
    expect(normalizarHojasPedidas({ pendientes: [] })).toBeNull();
    expect(normalizarHojasPedidas(null)).toBeNull();
  });
  it("limpia repetidas e ids que no lo son, y sin ninguna lo dice", () => {
    expect(normalizarHojasPedidas({ hojas: [ID, ID, "x", 3] })).toEqual([ID]);
    expect(() => normalizarHojasPedidas({ hojas: ["x"] })).toThrow("No hay solicitudes");
  });
});

/** Hoy firman otros: la hoja guardada dice quién la firmó y quién la autorizó. */
async function salen(guardado: { firma: unknown; autoriza: unknown }) {
  const llamadas: string[] = [];
  const hoja = {
    id: ID,
    formato: "referencia",
    folio: 7,
    contenido: {},
    estancia_id: ID,
    emitido_en: "2026-12-26T10:00:00Z",
    reimpresion_de: null,
    pendiente_id: ID,
    ...guardado,
  };
  const contesta: Record<string, unknown> = {
    fn_datos_formato: {
      paciente: { nombre: "Prueba" },
      firma: { nombre: "Firma de Hoy" },
      jefe: { nombre: "Jefe de Hoy" },
    },
    fn_firma_de_hoja: { nombre: "Firma según la base", matricula: "1" },
    fn_autoriza_de_hoja: { nombre: "Autoriza según la base", matricula: "2" },
  };
  const q = {
    select: () => q,
    in: () => q,
    is: async () => ({ data: [hoja], error: null }),
  };
  const cliente = {
    from: () => q,
    schema: () => ({
      rpc: async (f: string) => {
        llamadas.push(f);
        return { data: contesta[f] ?? null, error: null };
      },
    }),
  } as unknown as ClienteSupabase;
  const r = await generarOriginales(cliente, [ID]);
  const [h] = papel.hojas as HojaFormato[];
  return { r, h, firmas: [h.datos?.firma?.nombre, h.datos?.jefe?.nombre], llamadas };
}

describe("la misma hoja, con quien la firmó y quien la autorizó", () => {
  it("lo guardado con ella, no lo de hoy, y con su folio", async () => {
    const s = await salen({
      firma: { nombre: "Firmó Antes", matricula: "11" },
      autoriza: { nombre: "Autorizó Antes", matricula: "22" },
    });
    expect(s.firmas).toEqual(["Firmó Antes", "Autorizó Antes"]);
    expect(s.r.emitidas).toEqual([{ pendienteId: ID, id: ID, folio: 7 }]);
    expect(s.h.pie.reimpresion).toBe(false);
    expect(s.llamadas).not.toContain("fn_firma_de_hoja");
    expect(s.llamadas).toContain("registrar_lectura");
  });
  it("lo que no se guardó, o le faltaba la matrícula, lo contesta la base", async () => {
    const s = await salen({ firma: null, autoriza: { nombre: "Autorizó Antes", matricula: null } });
    expect(s.firmas).toEqual(["Firma según la base", "Autoriza según la base"]);
  });
});
