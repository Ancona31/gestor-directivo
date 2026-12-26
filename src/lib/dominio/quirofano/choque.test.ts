import { describe, expect, it } from "vitest";
import type { DatoCambiado } from "@/lib/dominio/guardado";
import { textosDeEnlace, textosDeFoto, vistoDeLaFoto } from "./choque-acta";
import { codigosVistosValidos, textosDeCodigo, vistoSinCodigo } from "./choque-codigo";
import { textosDeRevision } from "./mesa/choque-compromiso";
import { textosDeAnestesiologo, textosDeProcedencia } from "./mesa/choque-oficial";
import { textosDeRequisito, vistoAlPalomear } from "./mesa/choque-requisito";
import type { ProtocoloMesa } from "./mesa/tipos";
import { ordenVisto, ordenVistoValido, textosDelOrden } from "./mi-servicio/cola";
import type { ItemColaMs } from "./mi-servicio/tipos";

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
  it("foto del acta: se reconoce por cuándo se subió", () => {
    expect(vistoDeLaFoto(null)).toEqual({ foto: null });
    expect(vistoDeLaFoto({ subidaEn: "2026-12-26T10:00:00Z" })).toEqual({
      foto: { subida_en: "2026-12-26T10:00:00Z" },
    });
    const hay = cambio("foto", { subida_en: "2026-12-26T10:00:00Z" });
    expect(textosDeFoto(hay, "poner", "Acta")).toMatchObject({
      titulo: "El acta ya tiene foto",
      textoDejar: "Dejar la de ahora",
      textoPoner: "Poner la mía",
    });
    expect(textosDeFoto(hay, "quitar", "Acta")).toMatchObject({
      titulo: "La foto del acta ya cambió",
      textoPoner: "Quitar la de ahora",
    });
    expect(textosDeFoto(cambio("foto", null), "poner", "Acta")).toMatchObject({
      ahora: "Sin foto",
      textoDejar: "Dejar sin foto",
    });
  });
  it("enlace de la semana: ya es otro, o ya lo apagaron", () => {
    const otro = cambio("enlace", "11111111-1111-4111-8111-111111111111");
    expect(textosDeEnlace(otro, "cambiar")).toMatchObject({
      titulo: "El enlace ya cambió",
      textoPoner: "Cambiar el de ahora",
    });
    expect(textosDeEnlace(otro, "apagar").textoPoner).toBe("Apagar el de ahora");
    expect(textosDeEnlace(cambio("enlace", null), "cambiar")).toMatchObject({
      ahora: "Apagado",
      textoDejar: "Dejar apagado",
      textoPoner: "Crear uno nuevo",
    });
  });
  it("compromiso ya revisado", () => {
    expect(
      textosDeRevision(cambio("estado", "cumplido"), "no_cumplido", "pendiente", "Sangre"),
    ).toEqual({
      titulo: "Ese compromiso ya se revisó",
      ahora: "Cumplido",
      tuyo: "No cumplido",
      alAbrir: "Al abrir decía por revisar",
      textoDejar: "Dejar cumplido",
      textoPoner: "Poner no cumplido",
      descripcion: "Sangre",
    });
    expect(
      textosDeRevision(cambio("estado", "pendiente"), "cumplido", "no_cumplido", "x"),
    ).toMatchObject({ ahora: "Por revisar", textoDejar: "Dejar por revisar" });
  });
  it("código, con su complemento", () => {
    const mio = { operacion: { codigo: "47.09", complemento: "Abierta" } };
    expect(
      textosDeCodigo(cambio("operacion", { codigo: "47.01", texto: "Laparoscopia" }), mio),
    ).toMatchObject({
      titulo: "La operación ya tiene código",
      ahora: "47.01 · Laparoscopia",
      tuyo: "47.09 · Abierta",
    });
    const nombres = { "47.01": "Apendicectomía laparoscópica" };
    expect(
      textosDeCodigo(cambio("operacion", { codigo: "47.01", texto: "Laparoscopia" }), mio, {
        nombres,
      }),
    ).toMatchObject({
      ahora: "47.01 · Apendicectomía laparoscópica · Laparoscopia",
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

describe("el orden de la cola", () => {
  const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  const nombre = (x: string) => ["Ana", "Beto", "Carla", "Dora", "Eva"][Number(x.at(-1))];
  it("se manda lo acomodado, en su orden, y todo lo que se veía", () => {
    const i = (n: number, posicion: number | null) =>
      ({ ref: { id: id(n) }, posicion }) as ItemColaMs;
    const v = ordenVisto([i(0, 2), i(1, null), i(2, 1)]);
    expect(v).toEqual({ orden: [id(2), id(0)], lista: [id(0), id(1), id(2)] });
    expect(ordenVistoValido(v)).toBe(true);
    expect(ordenVistoValido({ orden: ["x"], lista: [] })).toBe(false);
  });
  it("enseña los dos desde donde difieren", () => {
    const t = textosDelOrden(
      cambio("orden", [id(0), id(3), id(1), id(2), id(4)]),
      [id(0), id(2), id(1), id(3), id(4)],
      nombre,
    );
    expect(t.ahora).toBe("2. Dora\n3. Beto\n4. Carla");
    expect(t.tuyo).toBe("2. Carla\n3. Beto\n4. Dora");
    const volver = textosDelOrden(cambio("orden", [id(1)]), [], nombre);
    expect(volver).toMatchObject({
      ahora: "1. Beto",
      tuyo: "El orden sugerido",
      textoPoner: "Volver al sugerido",
    });
    expect(textosDelOrden(cambio("orden", []), [id(9)], nombre)).toMatchObject({
      ahora: "El orden sugerido",
      tuyo: "1. Otro paciente",
    });
  });
});
