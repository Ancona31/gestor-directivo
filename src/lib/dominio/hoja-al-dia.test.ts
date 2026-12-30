import { describe, expect, it } from "vitest";
import { datosDemo } from "@/lib/pdf/plantillas/formatos/demo";
import type { TipoPendiente } from "./censo";
import {
  conCamposFijos,
  contenidoInicial,
  normalizarCatalogos,
  normalizarContenido,
  normalizarDatosFormato,
  type Formato,
} from "./formatos";
import { queCambioEnLaHoja, textoDeLoQueCambio } from "./hoja-al-dia";

const cambio = (f: Formato, antes: object, hoy: object, tipoSangre: string | null = null) =>
  queCambioEnLaHoja(
    f,
    normalizarContenido(f, antes),
    normalizarContenido(f, hoy),
    normalizarDatosFormato({ paciente: { nombre: "Prueba", tipo_sangre: tipoSangre } }),
  );

const MOTIVO =
  "Antecedentes: diabetes tipo 2 y hipertensión. Hemoglobina 11.5 g/dL, glucosa 90 mg/dL.";
const inter = { para: "Neumología", motivo: MOTIVO, diagnostico: "Fractura de radio (S52.5)" };

describe("la hoja con folio y los datos de hoy", () => {
  it("igual: nada que revisar", () => {
    expect(cambio("servicios", inter, { ...inter })).toEqual([]);
  });
  it("ninguna hoja recién hecha pide revisarse, de cualquier pendiente", () => {
    const datos = datosDemo();
    const tipos: [TipoPendiente, Formato][] = [
      ["labs_prequirurgicos", "estudios"],
      ["actualizar_labs", "estudios"],
      ["hb_posquirurgica", "estudios"],
      ["tomar_tsh", "estudios"],
      ["rx_torax", "estudios"],
      ["rx_control", "estudios"],
      ["vpo", "servicios"],
      ["vpa", "servicios"],
      ["ecg", "servicios"],
      ["otra_unidad", "referencia"],
      ["donadores", "transfusion"],
      ["transfundir", "transfusion"],
    ];
    for (const [tipo, f] of tipos) {
      const p = { id: "p", tipo, descripcion: "Lo que se pidió", datos: {} };
      const inicial = contenidoInicial(f, datos, normalizarCatalogos(null), p);
      const hoy = conCamposFijos(f, normalizarContenido(f, inicial), datos);
      // Como la guarda la base: la de «Imprimir todas» y la que pasó por la captura.
      for (const g of [inicial, hoy]) {
        const guardado = normalizarContenido(f, JSON.parse(JSON.stringify(g)));
        expect([tipo, queCambioEnLaHoja(f, guardado, hoy, datos)]).toEqual([tipo, []]);
      }
    }
  });
  it("los espacios y el orden no cuentan", () => {
    const otra =
      "Glucosa 90 mg/dL,  hemoglobina 11.5 g/dL.\nAntecedentes: diabetes tipo 2 y hipertensión.";
    const antes = { ...inter, motivo: otra.replace("Glucosa", "glucosa").replace("hemo", "Hemo") };
    expect(cambio("servicios", antes, inter)).toEqual([]);
    const lab = (estudios: string[]) => ({ laboratorio: { estudios, prioridad: "ordinaria" } });
    expect(cambio("estudios", lab(["TP", "Biometría"]), lab(["Biometría", "TP"]))).toEqual([]);
  });
  it("un número distinto sí", () => {
    const hoy = { ...inter, motivo: MOTIVO.replace("11.5", "9.5") };
    expect(cambio("servicios", inter, hoy)).toEqual(["motivo"]);
  });
  it("dice qué partes: las de un mismo renglón, una vez", () => {
    const antes = { laboratorio: { estudios: ["TP"], otros: "PCR", prioridad: "ordinaria" } };
    const hoy = { laboratorio: { estudios: ["TSH"], prioridad: "urgente" } };
    expect(cambio("estudios", antes, hoy)).toEqual(["estudios", "prioridad"]);
  });
  it("sin diagnóstico escrito, la 4-30-200 ya imprime el de hoy", () => {
    expect(cambio("servicios", { ...inter, diagnostico: "" }, inter)).toEqual([]);
    expect(cambio("servicios", inter, { ...inter, diagnostico: "Otro" })).toEqual(["diagnostico"]);
  });
  it("el tipo de sangre dicho al pedir solo cuenta si el expediente no lo trae", () => {
    const don = { producto: "concentrado", paquetes: 2, donacion: true };
    expect(cambio("transfusion", { ...don, tipo_sangre: "O+" }, don, "O+")).toEqual([]);
    expect(cambio("transfusion", { ...don, tipo_sangre: "O+" }, don)).toEqual(["tipo_sangre"]);
    expect(cambio("transfusion", don, { ...don, paquetes: 3 })).toEqual(["cantidad"]);
  });
  it("0 ml no es lo mismo que en blanco", () => {
    const t = { producto: "concentrado" };
    expect(cambio("transfusion", { ...t, reserva_ml: 0 }, t)).toEqual(["cantidad"]);
  });
  it("lo cuenta en palabras", () => {
    expect(textoDeLoQueCambio(["motivo"])).toBe("el motivo");
    expect(textoDeLoQueCambio(["motivo", "diagnostico"])).toBe("el motivo y el diagnóstico");
    expect(textoDeLoQueCambio(["para", "motivo", "diagnostico", "prioridad"])).toBe(
      "el servicio que atiende, el motivo y otros datos",
    );
    expect(textoDeLoQueCambio([])).toBe("lo que se pide");
  });
});
