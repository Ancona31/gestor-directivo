import { describe, expect, it } from "vitest";
import {
  esperaPasaDelUmbral,
  lugarEspera,
  porTiempoDeEspera,
  resumenEspera,
  textoEspera,
  tiempoEspera,
  tiempoEsperaDe,
  UMBRAL_ESPERA_FABRICA,
} from "./espera";

// Mérida = UTC−6 sin horario de verano.
const merida = (pared: string) => new Date(`${pared}:00-06:00`);
const espera = (desde: string, ubicacion = "URG") => ({
  id: desde,
  ubicacion,
  desde: merida(desde).toISOString(),
});

describe("esperando cama (0193)", () => {
  it("llegada desconocida (0195): el tiempo lleva «~» en todas partes", () => {
    const ahora = merida("2026-12-01T10:00");
    const e = { ...espera("2026-11-30T15:00", "Pasillo 1"), aproximada: true };
    expect(tiempoEsperaDe(e, ahora)).toBe("~19 h");
    expect(textoEspera(e, ahora)).toBe("URG · Pasillo 1 · ~19 h");
    expect(tiempoEsperaDe({ ...e, aproximada: false }, ahora)).toBe("19 h");
  });

  it("dónde espera: URG de fábrica, o URG y el lugar que usa el personal (sin repetir URG)", () => {
    expect(lugarEspera({ ubicacion: "URG" })).toBe("URG");
    expect(lugarEspera({ ubicacion: "Pasillo 1" })).toBe("URG · Pasillo 1");
    expect(lugarEspera({ ubicacion: "urg pasillo 2" })).toBe("URG · pasillo 2");
    expect(lugarEspera({ ubicacion: "" })).toBe("URG");
  });

  it("cuánto lleva: minutos, horas hasta 47 h y luego días (al leer)", () => {
    const ahora = merida("2026-12-01T10:00");
    expect(tiempoEspera(merida("2026-12-01T09:20"), ahora)).toBe("40 min");
    expect(tiempoEspera(merida("2026-11-30T15:00"), ahora)).toBe("19 h");
    expect(tiempoEspera(merida("2026-11-29T12:00"), ahora)).toBe("46 h");
    expect(tiempoEspera(merida("2026-11-28T09:00"), ahora)).toBe("3 días");
    // Nunca negativo (reloj del teléfono adelantado).
    expect(tiempoEspera(merida("2026-12-01T10:05"), ahora)).toBe("1 min");
    expect(textoEspera(espera("2026-11-30T15:00", "Pasillo 1"), ahora)).toBe(
      "URG · Pasillo 1 · 19 h",
    );
  });

  it("el umbral es estrictamente MÁS de N horas (8 de fábrica), como los pendientes", () => {
    const ahora = merida("2026-12-01T10:00");
    expect(UMBRAL_ESPERA_FABRICA).toBe(8);
    expect(esperaPasaDelUmbral(espera("2026-12-01T02:00"), 8, ahora)).toBe(false);
    expect(esperaPasaDelUmbral(espera("2026-12-01T01:59"), 8, ahora)).toBe(true);
    expect(esperaPasaDelUmbral(espera("2026-12-01T01:59"), 12, ahora)).toBe(false);
    expect(esperaPasaDelUmbral(null, 8, ahora)).toBe(false);
    // Umbral inválido: el de fábrica.
    expect(esperaPasaDelUmbral(espera("2026-12-01T01:59"), Number.NaN, ahora)).toBe(true);
  });

  it("el más antiguo primero; resumen para el jefe", () => {
    const ahora = merida("2026-12-01T10:00");
    const filas = [
      { n: "a", espera_cama: espera("2026-12-01T08:00") },
      { n: "b", espera_cama: null },
      { n: "c", espera_cama: espera("2026-11-30T15:00") },
      { n: "d", espera_cama: espera("2026-12-01T01:00") },
    ];
    expect(porTiempoDeEspera(filas).map((f) => f.n)).toEqual(["c", "d", "a", "b"]);
    const r = resumenEspera(filas, 8, ahora);
    expect(r.total).toBe(3);
    expect(r.mucho).toBe(2);
    expect(r.masAntiguo?.n).toBe("c");
    expect(resumenEspera([], 8, ahora)).toEqual({ total: 0, mucho: 0, masAntiguo: null });
  });
});
