import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "./fechas";
import {
  agruparPorAnio,
  archivoDelDia,
  archivoDelMes,
  candadoDelPeriodo,
  leerAlmacenamiento,
  leerMesesDelArchivo,
  mesDePeriodo,
  nivelAlmacenamiento,
  rangoDelMes,
  rutaDeDescarga,
  rutaDelZipDelMes,
  textoExportado,
  textoMotivoDepuracion,
  textoTamano,
  ultimoMesDepurable,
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

describe("exportar, depurar y límite (m1)", () => {
  it("nombra los archivos con el servicio y la fecha, sin acentos ni espacios", () => {
    expect(archivoDelDia("Ortopedia Pediátrica", "2026-12-06")).toBe(
      "censo-ortopedia-pediatrica-2026-12-06.pdf",
    );
    expect(archivoDelMes("Traumatología · Torre B", 2026, 3)).toBe(
      "censos-traumatologia-torre-b-2026-03.zip",
    );
    expect(archivoDelDia("¿?", "2026-12-06")).toBe("censo-servicio-2026-12-06.pdf");
  });

  it("rutas y periodos", () => {
    expect(rutaDelZipDelMes(2024, 3)).toBe("/api/censo/historial/mes/2024-03/zip");
    expect(rutaDeDescarga("2024-03-05")).toBe(
      "/api/censo/historial/2024-03-05/impreso?descargar=1",
    );
    expect(mesDePeriodo("2024-02")).toEqual({ anio: 2024, mes: 2 });
    expect(mesDePeriodo("2024-13")).toBeNull();
    expect(mesDePeriodo("24-02")).toBeNull();
    expect(rangoDelMes(2024, 2)).toEqual({ desde: "2024-02-01", hasta: "2024-02-29" });
    expect(rangoDelMes(2025, 12)).toEqual({ desde: "2025-12-01", hasta: "2025-12-31" });
  });

  it("tamaños legibles", () => {
    expect(textoTamano(0)).toBe("0 KB");
    expect(textoTamano(850 * 1024)).toBe("850 KB");
    expect(textoTamano(12.4 * 1024 ** 2)).toBe("12.4 MB");
    expect(textoTamano(1.25 * 1024 ** 3)).toBe("1.3 GB");
  });

  it("avisa desde el 80 % y marca lleno desde el 100 %", () => {
    const mb = 1024 * 1024;
    expect(nivelAlmacenamiento({ usadoBytes: 0, limiteMb: 500 })).toEqual({
      porcentaje: 0,
      nivel: "normal",
    });
    expect(nivelAlmacenamiento({ usadoBytes: 1000, limiteMb: 500 }).porcentaje).toBe(1);
    expect(nivelAlmacenamiento({ usadoBytes: 399 * mb, limiteMb: 500 }).nivel).toBe("normal");
    expect(nivelAlmacenamiento({ usadoBytes: 400 * mb, limiteMb: 500 })).toEqual({
      porcentaje: 80,
      nivel: "aviso",
    });
    expect(nivelAlmacenamiento({ usadoBytes: 600 * mb, limiteMb: 500 })).toEqual({
      porcentaje: 120,
      nivel: "lleno",
    });
  });

  it("lee el almacenamiento y los meses con cuidado", () => {
    expect(leerAlmacenamiento(null)).toBeNull();
    expect(leerAlmacenamiento({ usado_bytes: "x" })).toBeNull();
    expect(
      leerAlmacenamiento({
        usado_bytes: "2048",
        limite_mb: 500,
        copias: 2,
        desde: "2024-03-01",
        hasta: "no",
        corte: "2025-12-08",
        titular: true,
        tiene_pin: false,
      }),
    ).toEqual({
      usadoBytes: 2048,
      limiteMb: 500,
      copias: 2,
      desde: "2024-03-01",
      hasta: null,
      corte: "2025-12-08",
      titular: true,
      tienePin: false,
    });
    expect(
      leerMesesDelArchivo([
        { anio: 2024, mes: 3, copias: 3, exportadas: 3, bytes: 10 },
        { anio: 2024, mes: 13, copias: 1, exportadas: 0, bytes: 1 },
        "basura",
      ]),
    ).toEqual([
      { anio: 2024, mes: 3, copias: 3, exportadas: 3, bytes: 10, ultimaExportacion: null },
    ]);
    expect(leerMesesDelArchivo("no")).toEqual([]);
  });

  it("dice qué tanto está exportado", () => {
    expect(textoExportado({ copias: 3, exportadas: 3 })).toBe("Exportado");
    expect(textoExportado({ copias: 31, exportadas: 3 })).toBe("3 de 31 exportados");
    expect(textoExportado({ copias: 3, exportadas: 0 })).toBe("Sin exportar");
  });

  it("nunca depura los últimos 12 meses", () => {
    expect(ultimoMesDepurable("2025-12-08")).toEqual({ anio: 2025, mes: 11 });
    expect(ultimoMesDepurable("2026-01-31")).toEqual({ anio: 2025, mes: 12 });
    const meses = [
      { anio: 2024, mes: 3, copias: 3, exportadas: 3, bytes: 30, ultimaExportacion: null },
      { anio: 2024, mes: 4, copias: 2, exportadas: 1, bytes: 20, ultimaExportacion: null },
      { anio: 2025, mes: 11, copias: 1, exportadas: 1, bytes: 10, ultimaExportacion: null },
    ];
    const corte = "2025-12-08";
    expect(candadoDelPeriodo(meses, corte, 2024, 3)).toEqual({
      motivo: null,
      copias: 3,
      exportadas: 3,
      bytes: 30,
    });
    expect(candadoDelPeriodo(meses, corte, 2024, 4).motivo).toBe("sin_exportar");
    expect(candadoDelPeriodo(meses, corte, 2024, null)).toMatchObject({
      motivo: "sin_exportar",
      copias: 5,
      exportadas: 4,
    });
    expect(candadoDelPeriodo(meses, corte, 2024, 5).motivo).toBe("vacio");
    expect(candadoDelPeriodo(meses, corte, 2025, 11).motivo).toBeNull();
    expect(candadoDelPeriodo(meses, corte, 2025, 12).motivo).toBe("reciente");
    expect(candadoDelPeriodo(meses, corte, 2025, null).motivo).toBe("reciente");
    expect(candadoDelPeriodo(meses, null, 2024, 3).motivo).toBe("reciente");
  });

  it("explica cada candado en palabras", () => {
    expect(textoMotivoDepuracion("reciente", { corte: "2025-12-08" })).toContain(
      "hasta noviembre de 2025",
    );
    expect(textoMotivoDepuracion("sin_exportar", { copias: 5, exportadas: 4 })).toContain(
      "falta 1 censo",
    );
    expect(textoMotivoDepuracion("pin_incorrecto", { restantes: 4 })).toContain(
      "quedan 4 intentos",
    );
    expect(textoMotivoDepuracion("pin_incorrecto")).toBe("PIN incorrecto.");
    expect(textoMotivoDepuracion("palabra")).toBe("Escribe DEPURAR para confirmar.");
  });
});
