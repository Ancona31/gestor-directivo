import { describe, expect, it } from "vitest";
import { cuandoCirugia, textoCirugiaProgramada, textoEstadoConFecha } from "./cirugia-programada";
import { siguientePaso } from "./siguiente-paso";
import { filaPrueba } from "./fixtura.test-util";

// Reloj fijo: miércoles 2 dic 2026, 23:30 en la unidad (UTC−6) = jueves 3 dic 05:30 UTC.
const AHORA = new Date("2026-12-03T05:30:00Z");

describe("fecha de la cirugía programada (una sola función)", () => {
  it("hoy, mañana u otra fecha, con el calendario de la unidad", () => {
    expect(cuandoCirugia("2026-12-02", AHORA)).toBe("hoy");
    expect(cuandoCirugia("2026-12-03", AHORA)).toBe("mañana");
    expect(cuandoCirugia("2026-12-10", AHORA)).toBe("jueves 10 de diciembre");
    expect(cuandoCirugia("2026-12-10", AHORA, { corta: true })).toBe("jue 10 dic");
    expect(cuandoCirugia("2026-11-30", AHORA)).toBe("lunes 30 de noviembre");
    expect(cuandoCirugia(null, AHORA)).toBeNull();
    expect(cuandoCirugia("no es fecha", AHORA)).toBeNull();
    // Un instante se lee en la fecha de la unidad (05:30 UTC del 3 = 23:30 del 2).
    expect(cuandoCirugia("2026-12-03T05:30:00Z", AHORA)).toBe("hoy");
  });

  it("textos del siguiente paso y del estado", () => {
    expect(textoCirugiaProgramada("2026-12-03", AHORA)).toBe("Cirugía programada · mañana");
    expect(textoCirugiaProgramada(null, AHORA)).toBe("Cirugía programada");
    expect(textoEstadoConFecha("Programado", "programado", "2026-12-10", AHORA)).toBe(
      "Programado · jue 10 dic",
    );
    expect(textoEstadoConFecha("Programado", "programado", "2026-12-10", AHORA, false)).toBe(
      "Programado · jueves 10 de diciembre",
    );
    expect(textoEstadoConFecha("En evolución", "en_evolucion", "2026-12-10", AHORA)).toBe(
      "En evolución",
    );
  });

  it("el siguiente paso de la ficha dice la fecha", () => {
    const f = filaPrueba({
      estado: "programado",
      cirugia: {
        id: "cx-1",
        estado: "programada",
        entrada_quirofano: null,
        salida_quirofano: null,
        sangrado_ml: null,
        procedimiento: null,
        fecha_programada: "2026-12-10",
        salida: null,
      },
      pendientes: [],
    });
    expect(siguientePaso(f, AHORA).texto).toBe("Cirugía programada · jueves 10 de diciembre");
  });
});
