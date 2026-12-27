import { describe, expect, it } from "vitest";
import { textoRecabar } from "./ciclo";
import {
  ESTUDIOS_DEL_PENDIENTE,
  ESTUDIOS_PRIMEROS,
  capturadoDelLaboratorio,
  cierraConFoto,
  estudioSeguro,
  estudiosDePendiente,
  estudiosEnTexto,
  faltaDelLaboratorio,
  leerPieza,
  piezasDelPedido,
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
      rarosFaltan: ["Ferritina"],
      rarosCapturados: [],
      delTexto: false,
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

// Pedido 98: lo que pide quien valora y lo escrito a mano entra a laboratorios. Las mismas
// tablas se comprueban en la base (supabase/tests/*_resultado_del_valorador.sql).
describe("lo pedido con texto", () => {
  it("solo reconoce el estudio cuando no hay duda", () => {
    for (const [texto, clave] of [
      ["Glucosa central", "glucosa"],
      ["Hemoglobina", "hb"],
      ["Biometría hemática", "hb"],
      ["creatinina sérica", "creatinina"],
      ["INR", "inr"],
      ["Proteína C", null],
      ["Hemoglobina glucosilada", null],
      ["proBNP", null],
      ["PCR de tuberculosis", null],
      ["Hb pre", null],
    ] as const)
      expect(estudioSeguro(texto), texto).toBe(clave);
  });

  it("parte lo escrito sin romper los decimales ni repetir", () => {
    expect(piezasDelPedido("Labs: proBNP, ferritina; sodio, ProBNP")).toEqual([
      "proBNP",
      "ferritina",
      "sodio",
    ]);
    expect(piezasDelPedido("Vitamina 1,25")).toEqual(["Vitamina 1,25"]);
    expect(piezasDelPedido(null)).toEqual([]);
  });

  it("pone la unidad solo si no hay duda", () => {
    const de = (t: string) => {
      const p = leerPieza(t);
      return p.clase === "renglones" ? p.renglones : p.clase;
    };
    expect(de("Solicitar proBNP urgente")).toEqual([{ nombre: "proBNP", unidad: "pg/mL" }]);
    expect(de("Ferritina sérica")).toEqual([{ nombre: "Ferritina sérica", unidad: "ng/mL" }]);
    expect(de("Troponina I")).toEqual([{ nombre: "Troponina I", unidad: "" }]);
    expect(de("Ceruloplasmina")).toEqual([{ nombre: "Ceruloplasmina", unidad: "" }]);
    expect(de("Anticuerpos raros")).toBe("duda");
    expect(de("Electrolitos séricos")).toEqual([
      { nombre: "Sodio", unidad: "mEq/L" },
      { nombre: "Potasio", unidad: "mEq/L" },
      { nombre: "Cloro", unidad: "mEq/L" },
    ]);
    expect(de("Hb pre")).toBe("duda");
    expect(de("Laboratorios de control")).toBe("abierta");
  });

  it("dice lo que falta y lo capturado sin renglón propio", () => {
    const e = estudiosDePendiente({
      tipo: "lab_especial",
      datos: {
        estudios: ["glucosa"],
        raro: "proBNP, Ferritina",
        del_texto: true,
        raro_capturados: { proBNP: [{ nombre: "proBNP", valor: "1450", unidad: "pg/mL" }] },
      },
    })!;
    expect(faltaDelLaboratorio(e)).toBe("falta glucosa, Ferritina");
    expect(capturadoDelLaboratorio(e)).toBe("proBNP 1450 pg/mL");
    expect(cierraConFoto(e)).toBe(true);
    expect(cierraConFoto({ ...e, delTexto: false })).toBe(false);
  });
});
