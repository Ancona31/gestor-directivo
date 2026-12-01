import { describe, expect, it } from "vitest";
import {
  juegoDeNivel,
  leerTipoDelServicio,
  nivelDeTipo,
  textoTipo,
  TIPOS_HOSPITAL,
} from "./tipo-hospital";

describe("tipo de hospital", () => {
  it("HGS, HGZ y HGR son segundo nivel (CAISN, 12 h); las UMAE tercero (CUMAE, 8 h)", () => {
    for (const t of ["hgs", "hgz", "hgr"] as const) {
      expect(nivelDeTipo(t)).toBe(2);
      expect(leerTipoDelServicio({ tipo: t })).toEqual({
        tipo: t,
        nivel: 2,
        juego: "CAISN",
        umbralUrgenciasHoras: 12,
      });
    }
    for (const t of TIPOS_HOSPITAL.filter((x) => x.startsWith("umae_"))) {
      expect(nivelDeTipo(t)).toBe(3);
      expect(leerTipoDelServicio({ tipo: t }).umbralUrgenciasHoras).toBe(8);
      expect(leerTipoDelServicio({ tipo: t }).juego).toBe("CUMAE");
    }
    expect(juegoDeNivel(3)).toBe("CUMAE");
  });

  it("sin tipo elegido, todo como hoy: segundo nivel, CAISN y sin umbral derivado", () => {
    expect(leerTipoDelServicio(null)).toEqual({
      tipo: null,
      nivel: 2,
      juego: "CAISN",
      umbralUrgenciasHoras: null,
    });
    expect(leerTipoDelServicio({ tipo: "inventado", nivel: 3 }).juego).toBe("CUMAE");
  });

  it("texto con sigla y nombre", () => {
    expect(textoTipo("hgz")).toBe("HGZ · Hospital General de Zona");
    expect(textoTipo("umae_traumatologia")).toBe("UMAE · Traumatología y Ortopedia");
  });
});
