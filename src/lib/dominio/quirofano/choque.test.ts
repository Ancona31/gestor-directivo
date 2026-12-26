import { describe, expect, it } from "vitest";
import type { DatoCambiado } from "@/lib/dominio/guardado";
import {
  codigosVistosValidos,
  dejarCodigo,
  faltaTrasDejar,
  textosDeCodigo,
  vistoSinCodigo,
} from "./choque-codigo";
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

describe("«Dejar el de ahora» en los códigos", () => {
  const escrito = (texto: string) => ({ codigo: { codigo: "81.52", titulo: "x" } as never, texto });
  const codigos = { operacion: escrito("Mía"), diagnostico: escrito("Mío") };
  const falta = { operacion: true, diagnostico: true };
  it("quita solo ese dato y dice el de ahora", () => {
    const r = dejarCodigo(
      { codigos, dejados: {} },
      cambio("operacion", { codigo: "79.35", texto: "De Ana" }),
      { "79.35": "Reducción" },
    );
    expect(r.codigos).toEqual({
      operacion: { codigo: null, texto: "" },
      diagnostico: codigos.diagnostico,
    });
    expect(r.dejados).toEqual({ operacion: "79.35 · Reducción · De Ana" });
    expect(faltaTrasDejar(falta, r.dejados)).toEqual({ operacion: false, diagnostico: true });
  });
  it("si ahora no hay ninguno, sigue faltando", () => {
    const r = dejarCodigo({ codigos, dejados: {} }, cambio("diagnostico", null));
    expect(r.dejados).toEqual({});
    expect(r.codigos.operacion).toBe(codigos.operacion);
    expect(faltaTrasDejar(falta, r.dejados)).toEqual(falta);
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
  it("el código de una cirugía de otro servicio: solo se deja el de ahora", () => {
    const mio = { operacion: { codigo: "47.09", complemento: "Abierta" } };
    const c = cambio("operacion", { codigo: "47.01", texto: "Laparoscopia" });
    const ajena = textosDeCodigo(c, mio, { ajeno: true });
    expect(ajena).toMatchObject({ textoDejar: "Dejar el de ahora", sinPoner: expect.any(String) });
    expect(ajena).not.toHaveProperty("textoPoner");
    expect(textosDeCodigo(c, mio)).toMatchObject({ textoPoner: "Poner el mío" });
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
