import { describe, expect, it } from "vitest";
import type { JuicioProtocolo } from "./fila";
import {
  accionSinProtocolo,
  gravesSinCubrir,
  leyendaLabsAlterados,
  leyendaSinProtocolo,
  ofrecerSinProtocolo,
  puedeProgramarSinProtocolo,
} from "./sin-protocolo";

const falta: JuicioProtocolo = {
  listo: false,
  requiere: true,
  motivos: [{ clave: "falta_vpa", nivel: "amarillo", texto: "Falta VPA" }],
};

describe("camino 2: programar sin protocolo (0641)", () => {
  it("solo el jefe y los médicos de base", () => {
    expect(puedeProgramarSinProtocolo("jefe")).toBe(true);
    expect(puedeProgramarSinProtocolo("medico_base")).toBe(true);
    expect(puedeProgramarSinProtocolo("residente")).toBe(false);
    expect(puedeProgramarSinProtocolo(null)).toBe(false);
  });

  it("se ofrece solo si la base dice que algo del protocolo lo detiene", () => {
    expect(ofrecerSinProtocolo(falta, "medico_base")).toBe(true);
    expect(ofrecerSinProtocolo(falta, "residente")).toBe(false);
    expect(ofrecerSinProtocolo({ ...falta, listo: true, motivos: [] }, "jefe")).toBe(false);
    // Lo que detiene a «Programar» o el estado a mano no son del protocolo: no se saltan aquí.
    expect(
      ofrecerSinProtocolo(
        { ...falta, motivos: [{ clave: "detencion", nivel: "amarillo", texto: "Piel" }] },
        "jefe",
      ),
    ).toBe(false);
    expect(ofrecerSinProtocolo({ ...falta, requiere: false }, "jefe")).toBe(false);
  });

  it("la marca: «Sin protocolo completo · motivo · quién»; ya puesta, no se ofrece otra", () => {
    const puesta: JuicioProtocolo = {
      listo: true,
      requiere: true,
      motivos: [],
      sin_protocolo_completo: {
        origen: "excepcion",
        id: "x",
        motivo: "urgencia",
        motivo_texto: "Urgencia",
        nota: null,
        en: "2026-12-06T10:00:00Z",
        por: "Dra. Base",
        puede_deshacer: true,
        faltan: falta.motivos,
      },
    };
    expect(leyendaSinProtocolo(puesta)).toBe("Sin protocolo completo · Urgencia · Dra. Base");
    expect(leyendaSinProtocolo(falta)).toBeNull();
    expect(ofrecerSinProtocolo(puesta, "jefe")).toBe(false);
  });
});

describe("«Programar de todos modos» (0960; Ángel, 11 dic)", () => {
  const hb = { clave: "hb_transfusion", nivel: "rojo", texto: "Corregir Hb 7.5, menor de 8" };
  const conGrave: JuicioProtocolo = { listo: false, requiere: true, motivos: [hb] };
  it("se ofrece a jefe y base, no al residente, con su nombre", () => {
    expect(gravesSinCubrir(conGrave)).toEqual([hb]);
    expect(ofrecerSinProtocolo(conGrave, "jefe")).toBe(true);
    expect(ofrecerSinProtocolo(conGrave, "medico_base")).toBe(true);
    expect(ofrecerSinProtocolo(conGrave, "residente")).toBe(false);
    expect(accionSinProtocolo(conGrave)).toBe("Programar de todos modos");
    expect(accionSinProtocolo(falta)).toBe("Programar sin protocolo");
  });
  it("aunque ya tenga la marca de 0641, un grave sin cubrir se ofrece", () => {
    const conMarca: JuicioProtocolo = {
      ...conGrave,
      sin_protocolo_completo: {
        origen: "excepcion",
        id: "x",
        motivo: "urgencia",
        motivo_texto: "Urgencia",
        nota: null,
        en: "2026-12-11T10:00:00Z",
        por: "Dra. Base",
        puede_deshacer: true,
        faltan: falta.motivos,
      },
    };
    expect(ofrecerSinProtocolo(conMarca, "jefe")).toBe(true);
  });
  it("la marca puesta lleva el valor", () => {
    const puesta: JuicioProtocolo = {
      listo: true,
      requiere: true,
      motivos: [],
      labs_alterados: {
        origen: "excepcion",
        id: "y",
        motivo: "indicacion",
        motivo_texto: "Indicación de la dirección o del servicio",
        nota: null,
        en: "2026-12-11T10:00:00Z",
        por: "Jefe Prueba",
        puede_deshacer: true,
        registrado: [{ clave: "hb_transfusion", valor: 7.5, texto: hb.texto }],
        valores: [hb],
      },
    };
    expect(leyendaLabsAlterados(puesta)).toBe(
      "Programar con labs alterados · Corregir Hb 7.5, menor de 8 · Indicación de la dirección o del servicio · Jefe Prueba",
    );
    expect(gravesSinCubrir(puesta)).toEqual([]);
    expect(ofrecerSinProtocolo(puesta, "jefe")).toBe(false);
  });
});
