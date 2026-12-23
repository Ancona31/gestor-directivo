import { describe, expect, it } from "vitest";
import {
  filtrar,
  filtrosPuestos,
  opcionesDe,
  porDia,
  porServicio,
  procedenciaCorta,
  procedenciaLarga,
  resumenProcedencia,
  SIN_DATO,
  SIN_FILTROS,
  type CirugiaLista,
} from "./cirugias";

const cx = (x: Partial<CirugiaLista>): CirugiaLista => ({
  programacionId: "p",
  servicioHospitalId: "tyo",
  fecha: "2027-01-11",
  salaId: "s1",
  sala: "Sala 1",
  salaOrden: 1,
  turno: "matutino",
  inicio: "08:00",
  fin: "08:59",
  inicioMin: 480,
  duracionMin: 60,
  turnoCompleto: false,
  paciente: { nombre: null, iniciales: "A.B.", edad: 40, nss: null, agregado: null, sexo: null },
  diagnostico: { codigo: "S72.0", texto: "Garden IV" },
  codigo: "81.52",
  complemento: "Bipolar",
  cirujano: "Dra. Uno",
  procedencia: "piso",
  cama: "302",
  estado: "programada",
  nota: null,
  ...x,
});
const LISTA = [
  cx({ programacionId: "a" }),
  cx({
    programacionId: "b",
    servicioHospitalId: "cg",
    salaId: "s10",
    sala: "Sala 10",
    salaOrden: 10,
    procedencia: null,
    cama: null,
    cirujano: null,
    turno: null,
  }),
  cx({
    programacionId: "c",
    fecha: "2027-01-12",
    salaId: "s2",
    sala: "Sala 2",
    salaOrden: 2,
    turno: "vespertino",
    procedencia: "externa",
    cama: null,
    estado: "suspendida",
  }),
];
const ids = (l: CirugiaLista[]) => l.map((c) => c.programacionId).join("");

describe("todas las cirugías de la semana", () => {
  it("filtra por uno o varios campos, también por lo que no trae el dato", () => {
    expect(ids(filtrar(LISTA, SIN_FILTROS))).toBe("abc");
    expect(ids(filtrar(LISTA, { ...SIN_FILTROS, servicio: "tyo" }))).toBe("ac");
    expect(ids(filtrar(LISTA, { ...SIN_FILTROS, servicio: "tyo", estado: "suspendida" }))).toBe(
      "c",
    );
    expect(ids(filtrar(LISTA, { ...SIN_FILTROS, procedencia: SIN_DATO }))).toBe("b");
    expect(filtrosPuestos({ ...SIN_FILTROS, turno: "matutino", fecha: "2027-01-11" })).toEqual([
      "fecha",
      "turno",
    ]);
  });

  it("las opciones cuentan lo que quedaría con los demás filtros, en su orden", () => {
    const f = { ...SIN_FILTROS, servicio: "tyo", sala: "s1" };
    expect(opcionesDe(LISTA, f, "sala", (x) => x)).toEqual([
      { valor: "s1", etiqueta: "Sala 1", cuantas: 1 },
      { valor: "s2", etiqueta: "Sala 2", cuantas: 1 },
      { valor: "s10", etiqueta: "Sala 10", cuantas: 0 },
    ]);
    expect(opcionesDe(LISTA, SIN_FILTROS, "turno", (x) => x).map((o) => o.etiqueta)).toEqual([
      "Matutino",
      "Vespertino",
      "Fuera de turno",
    ]);
    expect(opcionesDe(LISTA, SIN_FILTROS, "procedencia", (x) => x).at(-1)).toEqual({
      valor: SIN_DATO,
      etiqueta: "Sin dato",
      cuantas: 1,
    });
    expect(opcionesDe(LISTA, SIN_FILTROS, "cirujano", (x) => x).at(-1)?.etiqueta).toBe(
      "Sin asignar",
    );
  });

  it("agrupa por servicio (orden del hospital) o por día, con sus suspendidas", () => {
    expect(
      porServicio(LISTA, [{ id: "cg" }, { id: "gyo" }, { id: "tyo" }]).map((g) => [
        g.clave,
        g.cirugias.length,
        g.suspendidas,
      ]),
    ).toEqual([
      ["cg", 1, 0],
      ["tyo", 2, 1],
    ]);
    expect(porDia(LISTA).map((g) => g.clave)).toEqual(["2027-01-11", "2027-01-12"]);
  });

  it("procedencia: nunca se inventa", () => {
    expect(LISTA.map(procedenciaCorta)).toEqual(["Piso, 302", "Sin dato", "Externa"]);
    expect(procedenciaLarga(LISTA[0])).toBe("De piso, cama 302");
    expect(resumenProcedencia(LISTA)).toBe(
      "1 de piso, 1 de consulta externa, 1 sin dato de procedencia",
    );
  });
});
