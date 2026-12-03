import { describe, expect, it } from "vitest";
import {
  abreviaturaEspera,
  cuentaEspera,
  desgloseEspera,
  enLugarEspera,
  esperaPasaDelUmbral,
  lugarEspera,
  partirDetalleUrgencias,
  textoEsperaCama,
  unirDetalleUrgencias,
  porTiempoDeEspera,
  resumenEspera,
  textoEspera,
  tiempoEspera,
  tiempoEsperaDe,
  UMBRAL_ESPERA_FABRICA,
} from "./espera";

// Mérida = UTC−6 sin horario de verano.
const merida = (pared: string) => new Date(`${pared}:00-06:00`);
const espera = (
  desde: string,
  detalle: string | null = null,
  lugar: "urgencias" | "recuperacion" | "otro" = "urgencias",
) => ({
  id: desde,
  lugar,
  detalle,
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

  it("dónde espera, corto: URG / REC con su detalle; en «otro», lo escrito (sin repetir URG)", () => {
    expect(lugarEspera({ lugar: "urgencias", detalle: null })).toBe("URG");
    expect(lugarEspera({ lugar: "urgencias", detalle: "Camilla 4" })).toBe("URG · Camilla 4");
    expect(lugarEspera({ lugar: "urgencias", detalle: "urg pasillo 2" })).toBe("URG · pasillo 2");
    expect(lugarEspera({ lugar: "urgencias", detalle: "" })).toBe("URG");
    // Datos sin lugar (anteriores a 0410): urgencias.
    expect(lugarEspera({ detalle: "Pasillo 1" })).toBe("URG · Pasillo 1");
    expect(lugarEspera({ lugar: "recuperacion", detalle: null })).toBe("REC");
    expect(lugarEspera({ lugar: "recuperacion", detalle: "Recuperación cubículo 2" })).toBe(
      "REC · cubículo 2",
    );
    expect(lugarEspera({ lugar: "otro", detalle: "UCI" })).toBe("UCI");
    expect(abreviaturaEspera({ lugar: "urgencias", detalle: "Camilla 4" })).toBe("URG");
    expect(abreviaturaEspera({ lugar: "recuperacion" })).toBe("REC");
  });

  it("«Espera cama» siempre dice dónde (antes «Sin cama»)", () => {
    expect(textoEsperaCama({ lugar: "urgencias", detalle: null })).toBe("Espera cama · Urgencias");
    expect(textoEsperaCama({ lugar: "urgencias", detalle: "Camilla 4" })).toBe(
      "Espera cama · Urgencias · Camilla 4",
    );
    expect(textoEsperaCama({ lugar: "recuperacion" })).toBe("Espera cama · Recuperación");
    expect(textoEsperaCama({ lugar: "otro", detalle: "Hemodinamia" })).toBe(
      "Espera cama · Hemodinamia",
    );
    expect(enLugarEspera({ lugar: "recuperacion" })).toBe("en recuperación");
  });

  it("detalle de urgencias con chips de un toque: Camilla / Pasillo / Choque + número", () => {
    expect(partirDetalleUrgencias("Camilla 4")).toEqual({ tipo: "Camilla", resto: "4" });
    expect(partirDetalleUrgencias("choque")).toEqual({ tipo: "Choque", resto: "" });
    expect(partirDetalleUrgencias("Camillas")).toEqual({ tipo: null, resto: "Camillas" });
    expect(partirDetalleUrgencias(null)).toEqual({ tipo: null, resto: "" });
    expect(unirDetalleUrgencias("Pasillo", "2")).toBe("Pasillo 2");
    expect(unirDetalleUrgencias(null, "Junto a ")).toBe("Junto a ");
    // Mientras se escribe, el espacio del final se conserva.
    expect(partirDetalleUrgencias(unirDetalleUrgencias("Camilla", "4 B "))).toEqual({
      tipo: "Camilla",
      resto: "4 B ",
    });
  });

  it("cifra por lugar: «4 en urgencias · 1 en recuperación» solo si hay de más de uno", () => {
    const filas = [
      { espera_cama: espera("2026-12-01T08:00") },
      { espera_cama: espera("2026-12-01T08:00", "Camilla 1") },
      { espera_cama: espera("2026-12-01T08:00", null, "recuperacion") },
      { espera_cama: null },
    ];
    const c = cuentaEspera(filas);
    expect(c).toEqual({ total: 3, urgencias: 2, recuperacion: 1, otro: 0 });
    expect(desgloseEspera(c)).toBe("2 en urgencias · 1 en recuperación");
    expect(desgloseEspera({ urgencias: 5, recuperacion: 0, otro: 0 })).toBeNull();
    expect(desgloseEspera({ urgencias: 0, recuperacion: 1, otro: 1 })).toBe(
      "1 en recuperación · 1 en otro lugar",
    );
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
