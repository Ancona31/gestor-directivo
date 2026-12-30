import type { Choque } from "@/lib/dominio/guardado";
import { describe, expect, it } from "vitest";
import {
  escribirMotivo,
  motivoCorregido,
  motivoQueSeManda,
  motivoTrasAviso,
  motivoYaVisto,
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
    expect(motivoCorregido({ texto: "x", visto: null })).toEqual({ texto: "x", visto: null });
    for (const v of [null, undefined, "x", { texto: "x" }, { texto: 1, visto: "a" }])
      expect(motivoCorregido(v)).toBeUndefined();
  });
});

describe("lo que se manda al corregir el motivo", () => {
  const hay = (t: string) => motivoPorCorregir({ motivoGuardado: t })!;
  const antes = hay("Manejo médico");
  const aviso = (ahora: unknown): Choque => ({
    tipo: "cambio",
    datos: [{ dato: "motivo", ahora, por: null, en: null }],
  });

  it("sin tocarlo, nada; escrito, con lo que se vio al empezar aunque la pantalla se refresque", () => {
    expect(motivoQueSeManda(null, antes)).toBeNull();
    const m = escribirMotivo(escribirMotivo(null, "lo m", antes), "lo mío", hay("lo de otra"));
    expect(motivoQueSeManda(m, hay("lo de otra"))).toEqual({
      texto: "lo mío",
      visto: "Manejo médico",
    });
    expect(motivoQueSeManda(escribirMotivo(m, "Manejo médico ", antes), antes)).toBeNull();
  });

  it("si otra persona ya lo cambió, lo que dice el renglón se manda aunque quede como al empezar", () => {
    const m = escribirMotivo(null, "Manejo médico", antes);
    expect(motivoQueSeManda(m, hay("lo de otra"))).toEqual({
      texto: "Manejo médico",
      visto: "Manejo médico",
    });
    // Ya no hay motivo guardado: lo escrito no se calla.
    expect(motivoQueSeManda(escribirMotivo(m, "lo mío", antes), null)?.texto).toBe("lo mío");
  });

  it("sin respuesta, lo visto no cambia: la base puede avisar; solo un aviso lo cambia", () => {
    const m = escribirMotivo(null, "lo mío", antes);
    expect(motivoTrasAviso(m, undefined)).toBe(m);
    const visto = motivoTrasAviso(m, aviso("lo de otra"));
    expect(motivoQueSeManda(visto, hay("lo de una tercera"))?.visto).toBe("lo de otra");
    expect(motivoQueSeManda(motivoTrasAviso(m, aviso(null)), null)).toEqual({
      texto: "lo mío",
      visto: null,
    });
    // Tras el aviso, regresar al texto del principio también es una decisión.
    const regresa = escribirMotivo(visto, "Manejo médico", antes);
    expect(motivoQueSeManda(regresa, antes)?.visto).toBe("lo de otra");
    expect(motivoTrasAviso(null, aviso("x"))).toBeNull();
  });

  it("el aviso de que cambió su estado ya se vio: su motivo pasa a ser lo visto; en manejo conjunto no lo dice", () => {
    const m = escribirMotivo(null, "lo mío", antes);
    const visto = motivoYaVisto(m, hay("lo de otra"), "lo de otra");
    expect(motivoQueSeManda(visto, hay("lo de otra"))).toEqual({
      texto: "lo mío",
      visto: "lo de otra",
    });
    expect(motivoYaVisto(m, null, null)?.visto).toEqual({ motivo: null });
    // La pantalla aún no trae lo mismo que el aviso, o el renglón es el del manejo conjunto.
    expect(motivoYaVisto(m, antes, "lo de otra")).toBe(m);
    // Nada nuevo, o nadie tocó el renglón.
    expect(motivoYaVisto(m, antes, "Manejo médico")).toBe(m);
    expect(motivoYaVisto(null, antes, "Manejo médico")).toBeNull();
  });
});
