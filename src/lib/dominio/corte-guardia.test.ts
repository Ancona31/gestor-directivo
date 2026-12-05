import { describe, expect, it } from "vitest";
import {
  cuadroDeLaGuardia,
  diaDeGuardiaEn,
  esIngresoNuevo,
  esRecienIngresado,
  guardiaAnterior,
  guardiaDe,
  inicioDeGuardia,
  recienIngresadoHasta,
} from "./corte-guardia";

/** Hora de pared de Mérida (UTC−6 todo el año) → instante ISO. */
const m = (pared: string) => new Date(Date.parse(`${pared}:00-06:00`)).toISOString();

describe("día de guardia (07:00 a 07:00, zona de la unidad)", () => {
  it("06:59 es del día anterior; 07:00 y 07:01 ya son del día", () => {
    expect(diaDeGuardiaEn(m("2026-12-04T06:59"))).toBe("2026-12-03");
    expect(diaDeGuardiaEn(m("2026-12-04T07:00"))).toBe("2026-12-04");
    expect(diaDeGuardiaEn(m("2026-12-04T07:01"))).toBe("2026-12-04");
    expect(diaDeGuardiaEn(m("2026-12-04T16:59"))).toBe("2026-12-04");
  });

  it("las 03:00 de madrugada del día 5 son de la guardia del 4", () => {
    expect(diaDeGuardiaEn(m("2026-12-05T03:00"))).toBe("2026-12-04");
  });

  it("fin de año y la zona de otra unidad", () => {
    expect(diaDeGuardiaEn(m("2027-01-01T06:30"))).toBe("2026-12-31");
    // 2026-12-04 01:00Z es 10:00 en Tokio (UTC+9): ya es el día 4 allá, aún el 3 en Mérida.
    expect(diaDeGuardiaEn("2026-12-04T01:00:00Z", "Asia/Tokyo")).toBe("2026-12-04");
    expect(diaDeGuardiaEn("2026-12-04T01:00:00Z")).toBe("2026-12-03");
  });

  it("inicio y tramo de la guardia", () => {
    expect(inicioDeGuardia("2026-12-04").toISOString()).toBe(m("2026-12-04T07:00"));
    expect(inicioDeGuardia("2026-12-04", "Asia/Tokyo").toISOString()).toBe(
      "2026-12-03T22:00:00.000Z",
    );
    const g = guardiaDe(m("2026-12-05T03:00"));
    expect(g).toEqual({
      dia: "2026-12-04",
      desde: new Date(m("2026-12-04T07:00")),
      hasta: new Date(m("2026-12-05T07:00")),
    });
  });

  it("con horario de verano, las 07:00 de pared siguen siendo las 07:00", () => {
    // Nueva York: 1 nov 2026 regresa al horario estándar (UTC−5); el 31 oct es UTC−4.
    expect(inicioDeGuardia("2026-10-31", "America/New_York").toISOString()).toBe(
      "2026-10-31T11:00:00.000Z",
    );
    expect(inicioDeGuardia("2026-11-02", "America/New_York").toISOString()).toBe(
      "2026-11-02T12:00:00.000Z",
    );
  });
});

describe("«Recién ingresado»: lo que resta de su guardia más la guardia siguiente", () => {
  const ingreso = m("2026-12-04T17:00");

  it("el ejemplo de Ángel: ingresa el 4 a las 5 de la tarde; el 6 a las 07:00 ya no", () => {
    expect(recienIngresadoHasta(ingreso).toISOString()).toBe(m("2026-12-06T07:00"));
    expect(esRecienIngresado(ingreso, m("2026-12-04T17:00"))).toBe(true);
    expect(esRecienIngresado(ingreso, m("2026-12-05T03:00"))).toBe(true);
    expect(esRecienIngresado(ingreso, m("2026-12-05T07:01"))).toBe(true); // +1 día
    expect(esRecienIngresado(ingreso, m("2026-12-06T06:59"))).toBe(true);
    expect(esRecienIngresado(ingreso, m("2026-12-06T07:00"))).toBe(false); // +2 días
    expect(esRecienIngresado(ingreso, m("2026-12-06T07:01"))).toBe(false);
  });

  it("antes de ingresar no lo es", () => {
    expect(esRecienIngresado(ingreso, m("2026-12-04T16:59"))).toBe(false);
  });

  it("el que ingresa a las 03:00 del día 5 es de la guardia del 4: hasta las 07:00 del 6", () => {
    expect(recienIngresadoHasta(m("2026-12-05T03:00")).toISOString()).toBe(m("2026-12-06T07:00"));
  });

  it("06:59 cuenta en la guardia anterior; 07:00 y 07:01 en la del día", () => {
    expect(recienIngresadoHasta(m("2026-12-04T06:59")).toISOString()).toBe(m("2026-12-05T07:00"));
    expect(recienIngresadoHasta(m("2026-12-04T07:00")).toISOString()).toBe(m("2026-12-06T07:00"));
    expect(recienIngresadoHasta(m("2026-12-04T07:01")).toISOString()).toBe(m("2026-12-06T07:00"));
  });

  it("en otra zona, con sus propias 07:00", () => {
    // Ingresa el 4 a las 17:00 de Tokio (08:00Z): hasta el 6 a las 07:00 de Tokio (5 dic 22:00Z).
    expect(recienIngresadoHasta("2026-12-04T08:00:00Z", "Asia/Tokyo").toISOString()).toBe(
      "2026-12-05T22:00:00.000Z",
    );
  });
});

describe("«Ingresos nuevos»: los del día de guardia anterior", () => {
  it("el día 5 se reportan los que entraron el día 4 (de 07:00 a 07:00)", () => {
    const ahora = m("2026-12-05T08:00");
    expect(guardiaAnterior(ahora).dia).toBe("2026-12-04");
    expect(esIngresoNuevo(m("2026-12-04T17:00"), ahora)).toBe(true);
    expect(esIngresoNuevo(m("2026-12-05T03:00"), ahora)).toBe(true);
    expect(esIngresoNuevo(m("2026-12-04T06:59"), ahora)).toBe(false);
    // Lo que entra después de las 07:00 es de la guardia que va: «ingresos que van».
    expect(esIngresoNuevo(m("2026-12-05T07:00"), ahora)).toBe(false);
  });

  it("de madrugada todavía va la guardia del 4: sus ingresos nuevos son los del 3", () => {
    expect(guardiaAnterior(m("2026-12-05T03:00")).dia).toBe("2026-12-03");
  });
});

describe("el cuadro «Cómo va la guardia» se reinicia con la entrega (Ángel, 4 y 5 dic)", () => {
  // La guardia A (la del día 4) le debe al día 5 su entrega: de las 07:00 del 5 a las 07:00 del 6.
  const debe = {
    corte: "2026-12-05",
    entrega: { id: "a", nombre: "A" },
    desde: m("2026-12-05T07:00"),
    hasta: m("2026-12-06T07:00"),
    limite: m("2026-12-05T09:00"),
    tarde: false,
    con_residentes: true,
  };
  const pasada = (tarde = false) => ({
    muestra: "pasada",
    nota: "sin_entregar",
    guardia: "A",
    tarde,
  });

  it("sin guardia que se deba, la que va", () => {
    expect(cuadroDeLaGuardia({ debe: null }, m("2026-12-05T08:00"))).toEqual({
      muestra: "en_curso",
    });
    expect(cuadroDeLaGuardia({}, m("2026-12-05T08:00"))).toEqual({ muestra: "en_curso" });
  });

  it("pasado el corte sin entrega: la pasada, con la nota roja, todo el día", () => {
    expect(cuadroDeLaGuardia({ debe }, m("2026-12-05T07:00"))).toEqual(pasada());
    expect(cuadroDeLaGuardia({ debe: { ...debe, tarde: true } }, m("2026-12-05T09:01"))).toEqual(
      pasada(true),
    );
    // A las 19:01 y a las 06:59 del día siguiente, sigue en rojo (antes se cerraba sola).
    expect(cuadroDeLaGuardia({ debe: { ...debe, tarde: true } }, m("2026-12-05T19:01"))).toEqual(
      pasada(true),
    );
    expect(cuadroDeLaGuardia({ debe: { ...debe, tarde: true } }, m("2026-12-06T06:59"))).toEqual(
      pasada(true),
    );
  });

  it("a las 07:00 siguientes le toca a la que sigue: nunca dos atrasadas", () => {
    expect(cuadroDeLaGuardia({ debe }, m("2026-12-06T07:00"))).toEqual({ muestra: "en_curso" });
    expect(cuadroDeLaGuardia({ debe }, m("2026-12-05T06:59"))).toEqual({ muestra: "en_curso" });
  });

  it("sin residentes: la pasada sin nota roja (la cierra el jefe)", () => {
    expect(
      cuadroDeLaGuardia({ debe: { ...debe, con_residentes: false } }, m("2026-12-05T09:00")),
    ).toEqual({ muestra: "pasada", nota: "manual", guardia: "A", tarde: false });
  });

  it("sin lectura de la entrega, la que va", () => {
    expect(cuadroDeLaGuardia(null, m("2026-12-05T09:00"))).toEqual({ muestra: "en_curso" });
  });
});
