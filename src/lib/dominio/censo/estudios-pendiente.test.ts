import { describe, expect, it } from "vitest";
import { textoRecabar } from "./ciclo";
import {
  ESTUDIOS_DEL_PENDIENTE,
  ESTUDIOS_PRIMEROS,
  capturadoDelLaboratorio,
  estudiosDePendiente,
  estudiosEnTexto,
  faltaDelLaboratorio,
  sugerirEstudios,
  textoSoloEstudios,
  tituloLabs,
} from "./estudios-pendiente";
import { armarPedido } from "./pedido";

describe("«Laboratorio» con estudios marcados (0962; Ángel, 11 dic)", () => {
  it("los botones: primero los seis de siempre, después los demás", () => {
    expect(ESTUDIOS_PRIMEROS).toEqual(["hb", "tp", "plaquetas", "glucosa", "creatinina", "tsh"]);
    expect(ESTUDIOS_DEL_PENDIENTE.slice(6)).toEqual(["inr", "ttpa", "pcr", "procalcitonina"]);
  });

  it("varios marcados son UN pendiente «Labs: Hb, glucosa»; el escrito va aparte", () => {
    expect(tituloLabs(["glucosa", "hb"])).toBe("Labs: Hb, glucosa");
    expect(tituloLabs(["hb"], "Ferritina")).toBe("Labs: Hb · Ferritina");
    const r = armarPedido({ categoria: "laboratorio", texto: "", estudios: ["glucosa", "hb"] });
    expect(r).toEqual({
      ok: true,
      valor: {
        tipo: "lab_especial",
        descripcion: "Labs: Hb, glucosa",
        datos: { escrito: true, estudios: ["hb", "glucosa"] },
        nombre: "Labs: Hb, glucosa",
      },
    });
    const conRaro = armarPedido({
      categoria: "laboratorio",
      texto: "Ferritina",
      estudios: ["tsh"],
    });
    expect(conRaro.ok && conRaro.valor.datos).toEqual({
      escrito: true,
      estudios: ["tsh"],
      raro: "Ferritina",
    });
    expect(armarPedido({ categoria: "laboratorio", texto: "", estudios: ["colesterol"] }).ok).toBe(
      false,
    );
    // Sin marcar nada sigue siendo el de solo texto de siempre.
    expect(armarPedido({ categoria: "laboratorio", texto: "", estudios: [] })).toEqual({
      ok: false,
      error: "Escribe el pendiente.",
    });
  });

  it("si lo escrito nombra un estudio con botón, sugiere el botón", () => {
    expect(estudiosEnTexto("nueva hemoglobina")).toEqual(["hb"]);
    expect(estudiosEnTexto("Hb y glucosa")).toEqual(["hb", "glucosa"]);
    expect(estudiosEnTexto("Ferritina")).toEqual([]);
    expect(sugerirEstudios("hb, glucosa", ["hb"])).toEqual(["glucosa"]);
    expect(textoSoloEstudios("tomar hb y glucosa")).toBe(true);
    expect(textoSoloEstudios("hb y ferritina")).toBe(false);
  });

  it("se captura por partes: dice lo que falta y lo ya capturado", () => {
    const p = {
      tipo: "lab_especial" as const,
      descripcion: "Labs: Hb, glucosa · Ferritina",
      solicitud: {
        modo: "impresa" as const,
        folio: 1,
        formato: null,
        formatoEmitidoId: null,
        desde: "2026-12-11T10:00:00Z",
        por: null,
      },
      datos: {
        escrito: true,
        estudios: ["hb", "glucosa"],
        raro: "Ferritina",
        capturados: { hb: { valor: 8, laboratorio_id: "x", en: "2026-12-11T11:00:00Z" } },
      },
    };
    const e = estudiosDePendiente(p);
    expect(e).toEqual({
      estudios: ["hb", "glucosa"],
      raro: "Ferritina",
      capturados: { hb: 8 },
      faltan: ["glucosa"],
    });
    expect(faltaDelLaboratorio(e!)).toBe("falta glucosa, Ferritina");
    expect(capturadoDelLaboratorio(e!)).toBe("Hb 8");
    expect(textoRecabar(p)).toBe("Labs: Hb, glucosa · Ferritina · falta glucosa, Ferritina · Hb 8");
  });

  it("los viejos de solo texto no cambian", () => {
    expect(estudiosDePendiente({ tipo: "lab_especial", datos: { escrito: true } })).toBeNull();
    expect(estudiosDePendiente({ tipo: "otro", datos: { estudios: ["hb"] } })).toBeNull();
  });
});
