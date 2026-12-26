import { describe, expect, it } from "vitest";
import type { DatoCambiado } from "@/lib/dominio/guardado";
import { textosDeServicio, textosDeVigencia, vistoMarcados } from "./choque-servicio";

const cambio = (dato: string, ahora: unknown): DatoCambiado => ({
  dato,
  ahora,
  por: null,
  en: null,
});

describe("lo que dice la tarjeta de un servicio", () => {
  it("nombre, siglas y color", () => {
    expect(
      textosDeServicio(
        cambio("nombre", "Cirugía de Ana"),
        { nombre: "Cirugía de Beto" },
        { nombre: "Cirugía general" },
        "Cirugía general",
      ),
    ).toEqual({
      titulo: "El nombre ya cambió",
      ahora: "Cirugía de Ana",
      tuyo: "Cirugía de Beto",
      alAbrir: "Al abrir decía Cirugía general",
      textoDejar: "Dejar el de ahora",
      textoPoner: "Poner el mío",
      descripcion: "Cirugía general",
    });
    expect(
      textosDeServicio(
        cambio("abreviatura", "Cx"),
        { abreviatura: "CIR" },
        { abreviatura: "CG" },
        "Cirugía",
      ),
    ).toMatchObject({ textoDejar: "Dejar Cx", textoPoner: "Poner CIR" });
    const t = textosDeServicio(cambio("color", 0), { color: 1 }, { color: 2 }, "Cirugía");
    expect(t.ahora).not.toBe(t.tuyo);
    expect(textosDeServicio(cambio("color", 99), {}, {}, "x").ahora).toBe("Otro color");
  });
  it("el icono, con su nombre; en blanco también se dice", () => {
    const nombre = (x: string) => (x === "rinon" ? "Riñón" : x);
    expect(
      textosDeServicio(
        cambio("icono", "rinon"),
        { icono: null },
        { icono: "hueso" },
        "Urología",
        nombre,
      ),
    ).toMatchObject({ ahora: "Riñón", tuyo: "Sin icono", textoPoner: "Poner Sin icono" });
    expect(textosDeServicio(cambio("opera", true), { opera: false }, {}, "x").ahora).toBe("Opera");
  });
  it("lo marcado se congela", () => {
    const ids = ["a"];
    const v = vistoMarcados(ids);
    ids.push("b");
    expect(v.marcados).toEqual(["a"]);
  });
});

describe("vigencias", () => {
  it("meses y días hábiles", () => {
    expect(textosDeVigencia(cambio("vpo", 9), 1, { vpo: 6 })).toMatchObject({
      ahora: "9 meses",
      tuyo: "1 mes",
      alAbrir: "Al abrir decía 6 meses",
      descripcion: "Valoración preoperatoria",
    });
    expect(textosDeVigencia(cambio("espera", 25), 15, { espera: 20 })).toMatchObject({
      titulo: "La espera ya cambió",
      textoDejar: "Dejar 25 días hábiles",
      descripcion: "Semáforo de espera",
    });
  });
});
