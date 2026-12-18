import { describe, expect, it } from "vitest";
import { datosDeBorrador } from "./borrador-ingreso";
import { datosEnBlanco, type DatosEmbudoIngreso } from "./flujo-ingreso";

const ctx = {
  siguienteRol: { id: "m1", nombre: "Dr. Prueba Uno" },
  yo: { id: "r1", nombre: "Residente", esMedico: false },
};
const blanco = () => ({
  ...datosEnBlanco("urgencias", ctx, new Date("2026-12-05T15:00:00Z")),
  complemento: "Fractura de prueba",
});

describe("borradores de antes de 0598 («¿Ya tiene valoraciones?»)", () => {
  it("la valoración con resultado pasa a su casilla de estudios", () => {
    const viejo = {
      ...blanco(),
      estudios: ["ecg"],
      valModo: "capt",
      vpo: "apto",
      vpa: "no_apto",
    } as unknown as DatosEmbudoIngreso;
    const d = datosDeBorrador(viejo);
    expect(d.estudios).toEqual(["ecg", "vpo", "vpa"]);
    expect(d.vpa).toBe("no_apto");
    expect("valModo" in d).toBe(false);
  });
  it("«No, pedir VPO y VPA»: nada marcado, nacen pendientes", () => {
    const viejo = { ...blanco(), valModo: "pedir", vpo: "apto" } as unknown as DatosEmbudoIngreso;
    const d = datosDeBorrador(viejo);
    expect(d.estudios).toBeNull();
    expect(d.vpo).toBeNull();
  });
  it("un borrador nuevo queda igual", () => {
    const d = { ...blanco(), estudios: ["vpa"], vpa: "apto" as const };
    expect(datosDeBorrador(d)).toBe(d);
  });
});

describe("fotos del estudio de imagen (1129)", () => {
  it("no viajan en el borrador: lo contestado con fotos vuelve a preguntarse; lo demás se conserva", () => {
    const conFotos = {
      ...blanco(),
      estudios: ["rx", "ecg"],
      estudioLesion: {
        decision: "fotos" as const,
        vistas: [{ vista: "ap" as const, modalidad: "rx" as const }],
      },
      estudioResultado: { decision: "en_espera" as const },
    };
    const r = datosDeBorrador(conFotos);
    expect(r.estudioLesion).toBeNull();
    expect(r.estudioResultado).toEqual({ decision: "en_espera" });
    // La imagen de la lesión marcada en casillas (borradores de antes) ya no cuenta.
    expect(r.estudios).toEqual(["ecg"]);
    const sinEstudio = {
      ...blanco(),
      estudioLesion: { decision: "sin_estudio" as const, motivo: "urgencia" as const },
    };
    expect(datosDeBorrador(sinEstudio).estudioLesion).toEqual(sinEstudio.estudioLesion);
  });
});
