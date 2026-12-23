import { describe, expect, it } from "vitest";
import {
  diaLargo,
  diasOficial,
  estadoImpresion,
  procedimientoOficial,
  semanaCorta,
  turnoOficial,
} from "./oficial";
import type { FilaOficial } from "./tipos";

const fila = (x: Partial<FilaOficial>): FilaOficial => ({
  fecha: "2027-01-11",
  salaId: "s1",
  sala: "Sala 1",
  salaOrden: 1,
  turno: "matutino",
  horario: "08:00–09:59",
  inicio: "2027-01-11T14:00:00Z",
  servicio: "URO",
  servicioHospitalId: "h1",
  paciente: "Paciente Prueba Uno",
  nss: "98000011750",
  codigo: "55.04",
  complemento: "Nefrolitotomía ficticia",
  cirujano: "Dr. Prueba",
  duracionMin: 120,
  porAutorizar: null,
  ...x,
});

describe("programación oficial", () => {
  it("agrupa por día en el orden de la base", () => {
    const d = diasOficial({
      filas: [fila({}), fila({ sala: "Sala 2" }), fila({ fecha: "2027-01-16", turno: "nocturno" })],
    });
    expect(d.map((x) => [x.titulo, x.filas.length])).toEqual([
      ["Lunes 11 de enero", 2],
      ["Sábado 16 de enero", 1],
    ]);
    expect(turnoOficial(d[1].filas[0])).toBe("Noche");
    expect(turnoOficial(d[0].filas[0])).toBe("TM");
  });

  it("código + complemento, nunca el nombre del catálogo", () => {
    expect(procedimientoOficial(fila({}))).toBe("55.04 Nefrolitotomía ficticia");
    expect(procedimientoOficial(fila({ codigo: null, complemento: "" }))).toBe("—");
  });

  it("«Última impresión … · N cambios autorizados desde entonces»", () => {
    expect(estadoImpresion({ ultimaImpresion: null, cambiosDesde: 0 })).toMatchObject({
      titulo: "Sin imprimir",
      nueva: true,
      impresa: false,
    });
    const e = estadoImpresion({
      ultimaImpresion: { id: "i", en: "2027-01-07T20:10:00Z", por: "Dr. Moderador" },
      cambiosDesde: 2,
      zona: "America/Mexico_City",
    });
    expect(e.titulo).toBe("Última impresión: jue 7 ene · 14:10 · Dr. Moderador");
    expect(e.detalle).toBe("2 cambios autorizados desde entonces");
    expect(e.nueva).toBe(true);
    expect(
      estadoImpresion({
        ultimaImpresion: { id: "i", en: "2027-01-07T20:10:00Z", por: null },
        cambiosDesde: 0,
        zona: "America/Mexico_City",
      }),
    ).toMatchObject({ detalle: "Sin cambios desde entonces", nueva: false });
  });

  it("textos de la semana", () => {
    expect(semanaCorta("2027-01-11")).toBe("11–17 ene");
    expect(semanaCorta("2026-12-28")).toBe("28 dic – 3 ene");
    expect(diaLargo("2027-01-13")).toBe("Miércoles 13 de enero");
  });
});
