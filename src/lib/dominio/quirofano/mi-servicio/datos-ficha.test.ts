import { describe, expect, it } from "vitest";
import { congelar, type Choque, type DatoCambiado } from "@/lib/dominio/guardado";
import {
  datosDeFicha,
  escribirDato,
  textosDelChoque,
  unDato,
  vistoDeLoTocado,
  vistoValido,
  type DatosFicha,
} from "./datos-ficha";

const nombreDe = (id: string) => ({ a: "Ana Luna", b: "Beto Ríos" })[id] ?? "Otro cirujano";
const base: DatosFicha = { cirujano: "a", sangre: { paquetes: 2, tipo: "O+" }, notas: " Torre " };
const cambio = (dato: string, ahora: unknown): DatoCambiado => ({
  dato,
  ahora,
  por: null,
  en: null,
});

describe("datos de la ficha: lo que se manda", () => {
  it("lo visto sale de la ficha, tal como está en la base", () => {
    expect(datosDeFicha({})).toEqual({ cirujano: null, sangre: null, notas: null });
    expect(
      datosDeFicha({ cirujanoId: "a", sangre: { paquetes: 2, tipo: "O+" }, notas: " Torre " }),
    ).toEqual(base);
  });

  it("solo lo que se tocó; un espacio de más en las notas no cuenta", () => {
    const visto = congelar(base);
    expect(vistoDeLoTocado(visto, { ...base, notas: "Torre" })).toEqual({});
    expect(vistoDeLoTocado(visto, { ...base, cirujano: null })).toEqual({ cirujano: "a" });
    expect(vistoDeLoTocado(visto, { ...base, sangre: { paquetes: 2, tipo: "O-" } })).toEqual({
      sangre: { paquetes: 2, tipo: "O+" },
    });
    expect(vistoDeLoTocado(visto, { cirujano: "b", sangre: null, notas: "" })).toEqual(base);
  });

  it("no acepta un visto con otra forma", () => {
    expect(vistoValido({ notas: null })).toBe(true);
    for (const x of [null, [], "notas", { cama: 1 }]) expect(vistoValido(x)).toBe(false);
  });
});

describe("la tarjeta: un dato a la vez, con su valor", () => {
  it("con dos cambiados, primero el cirujano", () => {
    const c: Choque = { tipo: "cambio", datos: [cambio("notas", "x"), cambio("cirujano", "b")] };
    expect(unDato(c)?.choque).toEqual({ tipo: "cambio", datos: [cambio("cirujano", "b")] });
    expect(unDato({ tipo: "egresado", egreso: { tipo: null, por: null, en: null } })).toBeNull();
  });

  it("cirujano y sangre", () => {
    expect(
      textosDelChoque(cambio("cirujano", "b"), base, { ...base, cirujano: null }, nombreDe),
    ).toEqual({
      titulo: "El cirujano ya cambió",
      tuyo: "Ana Luna",
      alAbrir: "Al abrir decía sin asignar",
      textoDejar: "Dejar Beto Ríos",
      textoPoner: "Poner Ana Luna",
      juntas: null,
    });
    expect(
      textosDelChoque(cambio("sangre", null), { ...base, sangre: null }, base, nombreDe),
    ).toMatchObject({
      titulo: "La sangre ya cambió",
      tuyo: "Sin sangre",
      alAbrir: "Al abrir decía 2 paquetes O+",
      textoDejar: "Dejar sin sangre",
      textoPoner: "Quitar la sangre",
    });
    expect(escribirDato("sangre", { paquetes: 1, tipo: "O-" }, nombreDe)).toBe("1 paquete O−");
    expect(escribirDato("cirujano", null, nombreDe)).toBe("Sin asignar");
  });

  it("notas: se juntan si hay de los dos y caben", () => {
    const di = (ahora: string | null, mia: string) =>
      textosDelChoque(cambio("notas", ahora), { ...base, notas: mia }, base, nombreDe);
    expect(di("Arco en C", "Torre")).toMatchObject({
      titulo: "Alguien más ya lo escribió",
      juntas: "Arco en C\nTorre",
      textoDejar: "Dejar solo el de ahora",
      textoPoner: "Poner solo el mío",
    });
    expect(di("a".repeat(300), "b".repeat(300)).juntas).toBeNull();
    expect(di(null, "Torre")).toMatchObject({ textoDejar: "Dejar sin notas", juntas: null });
    expect(di("Arco", "")).toMatchObject({ textoPoner: "Quitar las notas", juntas: null });
  });
});
