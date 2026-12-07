import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "./fechas";
import {
  agruparPorAnio,
  diaEnPalabras,
  diasDelMes,
  esFechaDeCenso,
  fechaEnPalabras,
  marcaDeCopia,
  mesEnPalabras,
  rutaDelDia,
  rutaDelImpreso,
  rutaDelMes,
  textoDeToma,
  tomadoTarde,
  vecinos,
} from "./historial-censos";

// Las 07:00 de Mérida (UTC−6) son las 13:00 UTC.
const copia = (fecha: string, tomado: string, zona = ZONA_HORARIA) => ({
  fecha,
  tomadoEn: tomado,
  programadoPara: new Date(`${fecha}T13:00:00Z`).toISOString(),
  zonaHoraria: zona,
  pacientes: 12,
});

describe("historial de censos: fechas en palabras", () => {
  it("dice la fecha, el día y el mes como se leen", () => {
    expect(fechaEnPalabras("2026-12-06")).toBe("6 de diciembre de 2026");
    expect(diaEnPalabras("2026-12-06")).toBe("Domingo 6");
    expect(diaEnPalabras("2026-12-05")).toBe("Sábado 5");
    expect(mesEnPalabras(2027, 1)).toBe("Enero de 2027");
  });

  it("solo acepta una fecha de calendario real", () => {
    expect(esFechaDeCenso("2026-12-06")).toBe(true);
    expect(esFechaDeCenso("2026-02-30")).toBe(false);
    expect(esFechaDeCenso("2026-12-6")).toBe(false);
    expect(esFechaDeCenso("x; drop")).toBe(false);
  });

  it("rutas de mes, día e impreso", () => {
    expect(rutaDelMes(2026, 3)).toBe("/jefatura/censos/2026/03");
    expect(rutaDelDia("2026-03-07")).toBe("/jefatura/censos/2026/03/07");
    expect(rutaDelImpreso("2026-03-07")).toBe("/api/censo/historial/2026-03-07/impreso");
  });
});

describe("historial de censos: cuándo se tomó", () => {
  it("a su hora dice la hora; tarde, lo dice", () => {
    const aTiempo = copia("2026-12-06", "2026-12-06T13:00:20Z");
    expect(tomadoTarde(aTiempo)).toBe(false);
    expect(textoDeToma(aTiempo)).toBe("tomado a las 7:00");
    const tarde = copia("2026-12-06", "2026-12-06T15:14:00Z");
    expect(tomadoTarde(tarde)).toBe(true);
    expect(textoDeToma(tarde)).toBe("tomado tarde, a las 9:14");
    // Pasada la medianoche (aún el mismo día de guardia): dice el día.
    const madrugada = copia("2026-12-06", "2026-12-07T07:05:00Z");
    expect(textoDeToma(madrugada)).toBe("tomado tarde, el 7 de diciembre a la 1:05");
  });

  it("lee la hora en la zona de la unidad que guardó la copia", () => {
    const cdmx = {
      ...copia("2026-12-06", "2026-12-06T13:00:00Z", "America/Mexico_City"),
      programadoPara: "2026-12-06T13:00:00Z",
    };
    expect(textoDeToma(cdmx)).toBe("tomado a las 7:00");
    const tijuana = {
      fecha: "2026-12-06",
      tomadoEn: "2026-12-06T15:00:00Z",
      programadoPara: "2026-12-06T15:00:00Z",
      zonaHoraria: "America/Tijuana",
    };
    expect(textoDeToma(tijuana)).toBe("tomado a las 7:00");
  });

  it("la marca del papel dice que es copia de solo lectura", () => {
    expect(marcaDeCopia(copia("2026-12-06", "2026-12-06T13:00:00Z"))).toBe(
      "Copia del censo del 6 de diciembre de 2026, tomado a las 7:00 · solo lectura",
    );
  });
});

describe("historial de censos: año, mes y día", () => {
  const copias = [
    copia("2027-01-02", "2027-01-02T13:00:00Z"),
    copia("2026-12-31", "2026-12-31T13:00:00Z"),
    copia("2026-12-06", "2026-12-06T13:00:00Z"),
    copia("2026-12-05", "2026-12-05T13:00:00Z"),
  ];

  it("agrupa por año y mes, lo más reciente primero", () => {
    expect(agruparPorAnio(copias)).toEqual([
      { anio: 2027, copias: 1, meses: [{ anio: 2027, mes: 1, copias: 1 }] },
      { anio: 2026, copias: 3, meses: [{ anio: 2026, mes: 12, copias: 3 }] },
    ]);
    expect(agruparPorAnio([])).toEqual([]);
  });

  it("los días del mes, desde que empezó el historial hasta hoy; sin copia, sin enlace", () => {
    const dias = diasDelMes(2026, 12, copias, "2026-12-08", "2026-12-05");
    expect(dias.map((d) => d.fecha)).toEqual([
      "2026-12-05",
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
    ]);
    expect(dias.map((d) => d.copia?.fecha ?? null)).toEqual([
      "2026-12-05",
      "2026-12-06",
      null,
      null,
    ]);
    // Un mes completo ya pasado: hasta su último día.
    expect(diasDelMes(2027, 2, [], "2027-05-01", "2026-12-05")).toHaveLength(28);
  });

  it("el día anterior y el siguiente que sí tienen copia", () => {
    expect(vecinos(copias, "2026-12-06")).toEqual({
      anterior: copias[3],
      siguiente: copias[1],
    });
    expect(vecinos(copias, "2027-01-02")).toEqual({ anterior: copias[1], siguiente: null });
  });
});
