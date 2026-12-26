import { describe, expect, it } from "vitest";
import {
  ABIERTA_DE_FABRICA,
  BLOQUES_TARJETA,
  cambiarSeccion,
  cambiarTodas,
  escribirPreferenciaFicha,
  leerPreferenciaFicha,
  lineaPendientes,
  resumenPendientes,
  resumenProtocolo,
  seccionAbierta,
} from "./secciones-ficha";

describe("resumen del protocolo plegado", () => {
  it("completo cuando no falta nada", () => {
    expect(resumenProtocolo([])).toBe("Completo");
  });
  it("uno, dos y tres: todos los nombres", () => {
    expect(resumenProtocolo([{ tipo: "vpo" }])).toBe("Falta 1: VPO");
    expect(resumenProtocolo([{ tipo: "vpo" }, { tipo: "ecg" }])).toBe("Faltan 2: VPO, ECG");
    expect(resumenProtocolo([{ tipo: "vpo" }, { tipo: "ecg" }, { tipo: "rx_torax" }])).toBe(
      "Faltan 3: VPO, ECG, Tele de tórax",
    );
  });
  it("más de tres: dos nombres y «y N más»", () => {
    expect(
      resumenProtocolo([
        { tipo: "labs_prequirurgicos" },
        { tipo: "ecg" },
        { tipo: "rx_lesion" },
        { tipo: "rx_torax" },
        { tipo: "vpo" },
      ]),
    ).toBe("Faltan 5: Laboratorios, ECG y 3 más");
    expect(
      resumenProtocolo([{ tipo: "ecg" }, { tipo: "rx_torax" }, { tipo: "vpo" }, { tipo: "vpa" }]),
    ).toBe("Faltan 4: ECG, Tele de tórax y 2 más");
  });
  it("los laboratorios vencidos vuelven a faltar, con su nombre", () => {
    expect(resumenProtocolo([{ tipo: "labs_tomados", vencido: true }, { tipo: "vpa" }])).toBe(
      "Faltan 2: Laboratorios vencidos, VPA",
    );
  });
  it("pedir y recabar laboratorios es lo mismo que falta: no se repite", () => {
    expect(resumenProtocolo([{ tipo: "labs_prequirurgicos" }, { tipo: "labs_tomados" }])).toBe(
      "Falta 1: Laboratorios",
    );
  });
});

describe("resumen de pendientes plegados", () => {
  it("sin pendientes", () => {
    expect(lineaPendientes(resumenPendientes(0, 0))).toBe("Sin pendientes");
  });
  it("sin prioritarios", () => {
    expect(resumenPendientes(3, 0)).toEqual({ texto: "3 sin resolver", prioritarios: null });
    expect(lineaPendientes(resumenPendientes(1, 0))).toBe("1 sin resolver");
  });
  it("con prioritarios, aparte", () => {
    expect(lineaPendientes(resumenPendientes(3, 1))).toBe("3 sin resolver · 1 prioritario");
    expect(lineaPendientes(resumenPendientes(4, 2))).toBe("4 sin resolver · 2 prioritarios");
  });
});

describe("lo que se recuerda", () => {
  it("de fábrica: todo abierto salvo valoraciones, datos, registro y «Más»", () => {
    expect(ABIERTA_DE_FABRICA).toEqual({
      protocolo: true,
      pendientes: true,
      antecedentes: true,
      mas: false,
      resultado: true,
      material: true,
      laboratorios: true,
      estudios: true,
      acciones: true,
      valoraciones: false,
      datos: false,
      registro: false,
    });
    expect(seccionAbierta({}, "protocolo")).toBe(true);
    expect(seccionAbierta({}, "mas")).toBe(false);
    expect(seccionAbierta({}, "datos")).toBe(false);
  });
  it("plegar todo y abrir todo: solo guarda lo que difiere de fábrica", () => {
    const plegado = cambiarTodas({}, BLOQUES_TARJETA, false);
    expect(BLOQUES_TARJETA.every((s) => !seccionAbierta(plegado, s))).toBe(true);
    expect(plegado.datos).toBeUndefined();
    const abierto = cambiarTodas(plegado, BLOQUES_TARJETA, true);
    expect(BLOQUES_TARJETA.every((s) => seccionAbierta(abierto, s))).toBe(true);
    expect(leerPreferenciaFicha(escribirPreferenciaFicha(abierto))).toEqual({
      valoraciones: true,
      datos: true,
      registro: true,
    });
  });
  it("ida y vuelta; igual a fábrica no guarda nada", () => {
    const p = cambiarSeccion(cambiarSeccion({}, "pendientes", false), "mas", true);
    const crudo = escribirPreferenciaFicha(p);
    expect(crudo).not.toBeNull();
    expect(leerPreferenciaFicha(crudo)).toEqual({ pendientes: false, mas: true });
    const deVuelta = cambiarSeccion(cambiarSeccion(p, "pendientes", true), "mas", false);
    expect(deVuelta).toEqual({});
    expect(escribirPreferenciaFicha(deVuelta)).toBeNull();
  });
  it("lo que no se entiende vale fábrica", () => {
    for (const crudo of [
      null,
      "",
      "{",
      "[]",
      '{"v":2,"abiertas":{"protocolo":false}}',
      '{"v":1}',
      '{"v":1,"abiertas":{"protocolo":"no","otra":false}}',
    ])
      expect(leerPreferenciaFicha(crudo)).toEqual({});
    expect(leerPreferenciaFicha('{"v":1,"abiertas":{"protocolo":false,"mas":false}}')).toEqual({
      protocolo: false,
    });
  });
});
