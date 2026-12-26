import { describe, expect, it } from "vitest";
import type { DatoCambiado } from "@/lib/dominio/guardado";
import { codigosVistosValidos, textosDeCodigo, vistoSinCodigo } from "./choque-codigo";
import { textosDeAnestesiologo, textosDeProcedencia } from "./mesa/choque-oficial";
import { textosDeRequisito, vistoAlPalomear } from "./mesa/choque-requisito";
import type { ProtocoloMesa } from "./mesa/tipos";

const cambio = (dato: string, ahora: unknown): DatoCambiado => ({
  dato,
  ahora,
  por: null,
  en: null,
});

describe("lo que se manda como visto", () => {
  it("código: solo de lo que faltaba", () => {
    const op = { codigo: "47.01", complemento: "x" };
    expect(vistoSinCodigo({ operacion: op })).toEqual({ operacion: null });
    expect(vistoSinCodigo({ operacion: null, diagnostico: op })).toEqual({ diagnostico: null });
    expect(codigosVistosValidos({ operacion: null })).toBe(true);
    for (const x of [null, [], { cama: 1 }]) expect(codigosVistosValidos(x)).toBe(false);
  });
  it("requisitos: solo lo que se toca; sin contestar es «no»", () => {
    const p = { vpo: null, donadores: 2 } as ProtocoloMesa;
    expect(vistoAlPalomear(p, { vpo: true })).toEqual({ vpo: false });
    expect(vistoAlPalomear(p, { donadores: 0 })).toEqual({ donadores: 2 });
  });
});

describe("lo que dice la tarjeta", () => {
  it("código, con su complemento", () => {
    const mio = { operacion: { codigo: "47.09", complemento: "Abierta" } };
    expect(
      textosDeCodigo(cambio("operacion", { codigo: "47.01", texto: "Laparoscopia" }), mio),
    ).toMatchObject({
      titulo: "La operación ya tiene código",
      ahora: "47.01 · Laparoscopia",
      tuyo: "47.09 · Abierta",
    });
    expect(textosDeCodigo(cambio("diagnostico", null), {}).titulo).toBe(
      "El diagnóstico ya tiene código",
    );
  });
  it("donadores, anestesiólogo y procedencia; en blanco también se dice", () => {
    expect(
      textosDeRequisito(cambio("donadores", 2), { donadores: 1 }, { donadores: 0 }),
    ).toMatchObject({
      alAbrir: "Al abrir decía sin donadores",
      textoDejar: "Dejar 2 donadores",
      textoPoner: "Poner 1 donador",
    });
    expect(textosDeAnestesiologo(cambio("nombre", null), "", "Dra. Uno", "Sala 1")).toMatchObject({
      ahora: "Sin anestesiólogo",
      textoDejar: "Dejar en blanco",
      textoPoner: "Quitar anestesiólogo",
    });
    expect(textosDeProcedencia(cambio("procedencia", "Cama 218"), "Externo", null)).toMatchObject({
      textoDejar: "Dejar Cama 218",
      textoPoner: "Poner Externo",
    });
  });
});
