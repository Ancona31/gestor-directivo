import { describe, expect, it } from "vitest";
import {
  faltaParaCorregir,
  materialYaPedido,
  puedeCorregir,
  textoAntes,
  textoRevisar,
  textosDeCorreccion,
  vistoDeProcedimiento,
} from "./corregir-procedimiento";

const antes = { codigo: "81.54", complemento: "Cadera der." };
const opcion = (codigo: string) => ({ codigo, descripcion: "Del catálogo" });

describe("corregir el procedimiento de una cirugía ya programada", () => {
  it("lo corrigen el servicio y quien la programó, hasta que se cierra; sin código se completa, no se corrige", () => {
    const suya = { suya: true, cerrada: false };
    const ajena = { suya: false, cerrada: false };
    expect(puedeCorregir(antes, suya)).toBe(true);
    expect(puedeCorregir(antes, ajena)).toBe(false);
    expect(puedeCorregir({ ...antes, laProgramaste: true }, ajena)).toBe(true);
    expect(puedeCorregir({ ...antes, laProgramaste: true }, { suya: true, cerrada: true })).toBe(
      false,
    );
    expect(puedeCorregir({ codigo: null, complemento: "Cadera" }, suya)).toBe(false);
  });

  it("lo visto va como lo guarda la base: sin complemento, vacío es null", () => {
    expect(vistoDeProcedimiento(antes).operacion).toEqual({
      codigo: "81.54",
      texto: "Cadera der.",
    });
    expect(vistoDeProcedimiento({ codigo: "81.54", complemento: "" }).operacion).toEqual({
      codigo: "81.54",
      texto: null,
    });
  });

  it("dice qué falta; con el mismo código se puede cambiar solo el complemento", () => {
    expect(faltaParaCorregir(antes, { codigo: null, texto: "Cadera der." })).toBe(
      "Falta elegir el procedimiento.",
    );
    expect(faltaParaCorregir(antes, { codigo: opcion("81.51"), texto: "" })).not.toBeNull();
    expect(faltaParaCorregir(antes, { codigo: opcion("81.54"), texto: " Cadera  der." })).toBe(
      "Es el mismo que ya tiene.",
    );
    expect(faltaParaCorregir(antes, { codigo: opcion("81.54"), texto: "Cadera izq." })).toBeNull();
    expect(faltaParaCorregir(antes, { codigo: opcion("81.51"), texto: "Cadera der." })).toBeNull();
  });

  it("queda escrito qué decía, quién lo cambió y cuándo", () => {
    const correccion = {
      codigo: "81.54",
      texto: "Cadera der.",
      por: "Ana Ruiz",
      en: "2026-12-29T23:40:00Z",
    };
    expect(textoAntes({ correccion }, "America/Mexico_City")).toBe(
      "Antes: 81.54 Cadera der. Lo cambió Ana Ruiz, mar 29 · 17:40",
    );
    expect(textoAntes({ correccion: null }, "America/Mexico_City")).toBe("");
  });

  it("avisa de lo que ya se hizo con el de antes", () => {
    expect((["solicitado", "confirmado", "sin_existencia"] as const).every(materialYaPedido)).toBe(
      true,
    );
    expect(
      (["falta_pedir", "no_requiere", "sin_contestar", undefined] as const).some(materialYaPedido),
    ).toBe(false);
    expect(textoRevisar({ material: false, hoja: false })).toBe("");
    expect(textoRevisar({ material: true, hoja: false })).toContain("material");
    expect(textoRevisar({ material: false, hoja: true })).toContain("hoja");
    expect(textoRevisar({ material: true, hoja: true })).toMatch(/material.*hoja/);
  });

  it("si otra persona lo cambió: el de ahora, el mío y el que se veía al abrir", () => {
    const t = textosDeCorreccion(
      { dato: "operacion", ahora: { codigo: "81.52", texto: "Bipolar" }, por: null, en: null },
      antes,
      { codigo: "81.51", complemento: "Total" },
      { "81.52": "Reemplazo parcial" },
      "Luis Chan",
    );
    expect(t.ahora).toBe("81.52 · Reemplazo parcial · Bipolar");
    expect(t.tuyo).toBe("81.51 · Total");
    expect(t.alAbrir).toBe("Al abrir decía 81.54 · Cadera der.");
  });
});
