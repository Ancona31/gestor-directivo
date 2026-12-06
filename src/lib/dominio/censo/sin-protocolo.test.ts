import { describe, expect, it } from "vitest";
import type { JuicioProtocolo } from "./fila";
import {
  leyendaSinProtocolo,
  ofrecerSinProtocolo,
  puedeProgramarSinProtocolo,
} from "./sin-protocolo";

const falta: JuicioProtocolo = {
  listo: false,
  requiere: true,
  motivos: [{ clave: "falta_vpa", nivel: "amarillo", texto: "Falta VPA" }],
};

describe("camino 2: programar sin protocolo (0607)", () => {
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
