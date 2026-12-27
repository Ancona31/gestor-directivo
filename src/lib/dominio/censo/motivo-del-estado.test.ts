import { describe, expect, it } from "vitest";
import {
  motivoCorregido,
  motivoDelRenglon,
  motivoPorActualizar,
  motivoPorCorregir,
  partesDelMotivo,
} from "./motivo-del-estado";

describe("partesDelMotivo: quién y motivo, por su inicio conocido", () => {
  it.each([
    [
      "Por petición del médico de base: para impregnación antibiótica",
      "Por petición del médico de base",
      "para impregnación antibiótica",
    ],
    ["Manejo conjunto con Medicina Interna: TEP", "Manejo conjunto con Medicina Interna", "TEP"],
    ["A cargo de Cirugía General: apendicitis", "A cargo de Cirugía General", "apendicitis"],
    ["Complicación posquirúrgica: sangrado", "Complicación posquirúrgica", "sangrado"],
    ["Cirugía cancelada: sin sangre", "Cirugía cancelada", "sin sangre"],
  ])("«%s»", (frase, quien, motivo) => {
    expect(partesDelMotivo(frase)).toEqual({ quien, motivo });
  });

  it("el motivo va completo, con sus dos puntos y sus renglones", () => {
    const largo = `${"vigilar herida ".repeat(16)}fin: ya`.slice(0, 250);
    expect(partesDelMotivo(`Por petición del médico de base: ${largo}`).motivo).toHaveLength(
      largo.length,
    );
    expect(partesDelMotivo("Cirugía cancelada: fiebre\nplan: esperar").motivo).toBe(
      "fiebre\nplan: esperar",
    );
  });

  it("lo escrito se lee tal cual, sin cambiar mayúsculas", () => {
    expect(partesDelMotivo("pH bajo").motivo).toBe("pH bajo");
    expect(partesDelMotivo("Por petición del médico de base: pH bajo").motivo).toBe("pH bajo");
  });

  it("un texto que no se reconoce va entero, sin separar", () => {
    for (const t of [
      "Manejo médico",
      "Plan de hoy: curación y control",
      "Se queda por petición del médico de base: curación",
      "Terminó el manejo conjunto con Medicina Interna",
      "Por petición del médico de base:",
    ])
      expect(partesDelMotivo(t)).toEqual({ quien: null, motivo: t });
    expect(partesDelMotivo("no apto (VPO)").motivo).toBe("No apto (VPO)");
  });

  it("sin motivo, nada; la prealta no se repite", () => {
    for (const t of [null, undefined, "", "  "])
      expect(partesDelMotivo(t)).toEqual({ quien: null, motivo: null });
    expect(partesDelMotivo("Prealta (24 h)").motivo).toBe("24 h");
  });
});

describe("la frase de quien espera la actualización de hoy", () => {
  it("manejo conjunto manda; si no, el motivo del estado", () => {
    const conjunto = { servicio: "Medicina Interna", motivo: "TEP" };
    expect(motivoPorActualizar({ manejo_conjunto: conjunto, estado_motivo: "x" })).toBe(
      "Manejo conjunto con Medicina Interna: TEP",
    );
    expect(
      motivoPorActualizar({
        manejo_conjunto: { ...conjunto, motivo: "Manejo conjunto" },
        estado_motivo: null,
      }),
    ).toBe("Manejo conjunto con Medicina Interna");
    expect(motivoPorActualizar({ estado_motivo: "Manejo médico" })).toBe("Manejo médico");
    expect(motivoPorActualizar({ estado_motivo: null })).toBeNull();
  });

  it("el renglón de Resumen de piso suelta su «En evolución»", () => {
    expect(motivoDelRenglon("En evolución: Cirugía cancelada: fiebre")).toEqual({
      enEvolucion: true,
      frase: "Cirugía cancelada: fiebre",
    });
    expect(motivoDelRenglon("En evolución")).toEqual({ enEvolucion: true, frase: null });
    expect(motivoDelRenglon("Manejo conjunto con Medicina Interna")).toEqual({
      enEvolucion: false,
      frase: "Manejo conjunto con Medicina Interna",
    });
  });
});

describe("el motivo que se corrige en «Actualizar hoy»", () => {
  it("quién lo pidió se queda; se corrige lo demás, tal como está escrito", () => {
    const visto = "Por petición del médico de base: para impregnación";
    expect(motivoPorCorregir({ motivoGuardado: visto })).toEqual({
      quien: "Por petición del médico de base",
      texto: "para impregnación",
      visto,
      tope: 300 - "Por petición del médico de base: ".length,
    });
    expect(motivoPorCorregir({ motivoGuardado: "Manejo médico" })).toEqual({
      quien: null,
      texto: "Manejo médico",
      visto: "Manejo médico",
      tope: 300,
    });
  });

  it("en manejo conjunto, el motivo de la marca y no el del estado", () => {
    const c = { servicio: "Medicina Interna", motivo: "TEP" };
    expect(motivoPorCorregir({ manejo_conjunto: c, motivoGuardado: "Manejo médico" })).toEqual({
      quien: "Manejo conjunto con Medicina Interna",
      texto: "TEP",
      visto: "Medicina Interna: TEP",
      tope: 300,
    });
    expect(
      motivoPorCorregir({ manejo_conjunto: { ...c, motivo: null }, motivoGuardado: "x" }),
    ).toBeNull();
  });

  it("sin motivo escrito no hay renglón; del navegador solo pasa lo que tiene la forma", () => {
    for (const t of [null, undefined, " "])
      expect(motivoPorCorregir({ motivoGuardado: t })).toBeNull();
    expect(motivoCorregido({ texto: " fiebre ", visto: "a " })).toEqual({
      texto: "fiebre",
      visto: "a ",
    });
    expect(motivoCorregido({ texto: "", visto: "a" })).toEqual({ texto: "", visto: "a" });
    for (const v of [null, undefined, "x", { texto: "x" }, { texto: 1, visto: "a" }])
      expect(motivoCorregido(v)).toBeUndefined();
  });
});
