import { describe, expect, it } from "vitest";
import type { DatoCambiado } from "@/lib/dominio/guardado";
import { textosDeFestivo, vistoDelFestivo } from "../choque-festivo";
import {
  casillasAbiertas,
  reabrir,
  serviciosDeSala,
  textoMotivo,
  textosDeCierre,
  textosDeQuitarCierre,
  textosDeServicios,
  vistoDelCierre,
} from "./choque-sala";
import type { CeldaSala } from "./configuracion";

const cambio = (dato: string, ahora: unknown): DatoCambiado => ({
  dato,
  ahora,
  por: null,
  en: null,
});

describe("días y turnos", () => {
  it("se ven los abiertos; deshacer agrega lo cerrado, con el servicio que tenía en la base", () => {
    const celda = (dia: number, abierto: boolean): CeldaSala => ({
      dia,
      turno: "matutino",
      abierto,
      servicioHospitalId: "x",
      cirugias: 0,
    });
    expect(casillasAbiertas([celda(1, true), celda(2, false)])).toEqual([
      { dia: 1, turno: "matutino" },
    ]);
    const cerrada = { dia: 6, turno: "matutino" as const, servicio: "cg" };
    expect(reabrir([{ dia: 1, turno: "matutino" }], [cerrada])).toEqual([
      { dia: 1, turno: "matutino" },
      cerrada,
    ]);
    // Si ya estaba en la lista, manda el servicio de la base.
    expect(reabrir([{ ...cerrada, servicio: null }], [cerrada])).toEqual([cerrada]);
  });
});

describe("servicios que pueden usarla", () => {
  const siglas = (id: string) => ({ cg: "CG", uro: "URO" })[id];
  it("con «Todos» la lista no cuenta", () => {
    expect(serviciosDeSala({ admite: "todos", permitidos: ["cg"] })).toEqual({
      todos: true,
      servicios: [],
    });
    expect(serviciosDeSala({ admite: "lista", permitidos: ["cg"] }).servicios).toEqual(["cg"]);
  });
  it("lo que dice la tarjeta", () => {
    expect(
      textosDeServicios(
        cambio("servicios", { todos: false, servicios: ["cg", "uro", "otro"] }),
        { todos: false, servicios: ["uro"] },
        { todos: true, servicios: [] },
        siglas,
        "Sala 1",
      ),
    ).toMatchObject({
      ahora: "CG, URO, Otro",
      tuyo: "URO",
      alAbrir: "Al abrir decía Todos",
      descripcion: "Servicios que pueden usarla · Sala 1",
    });
  });
});

describe("cierres por fecha", () => {
  it("con su motivo, sin él, o ya sin cerrar", () => {
    expect(vistoDelCierre({ motivo: "Fumigación" })).toEqual({ cierre: { motivo: "Fumigación" } });
    expect(vistoDelCierre(undefined)).toEqual({ cierre: null });
    expect(textoMotivo(null)).toBe("Ya no está cerrada");
    expect(textoMotivo({ motivo: null })).toBe("Cerrada, sin motivo");
    const ahora = cambio("cierre", { motivo: "Fumigación" });
    expect(textosDeCierre(ahora, "Falla del aire", "Sala 1")).toMatchObject({
      ahora: "Fumigación",
      tuyo: "Falla del aire",
    });
    expect(textosDeQuitarCierre(ahora, "Junta", "Sala 1").alAbrir).toBe("Al abrir decía Junta");
  });
});

describe("festivos", () => {
  const c = (d: object) => ({
    fecha: "2027-03-15",
    nombre: "Fumigación",
    cambio: "agregado" as const,
    anulado: false,
    ...d,
  });
  it("cómo se veía ese día", () => {
    expect(vistoDelFestivo([], "2027-03-15")).toEqual({ festivo: null });
    expect(vistoDelFestivo([c({ anulado: true })], "2027-03-15")).toEqual({ festivo: null });
    expect(vistoDelFestivo([c({})], "2027-03-15")).toEqual({
      festivo: { cambio: "agregado", nombre: "Fumigación" },
    });
    expect(vistoDelFestivo([c({ cambio: "quitado" })], "2027-03-15")).toEqual({
      festivo: { cambio: "quitado" },
    });
  });
  it("lo que dice la tarjeta", () => {
    expect(
      textosDeFestivo(
        cambio("festivo", { cambio: "agregado", nombre: "Fumigación" }),
        { cambio: "quitado" },
        { festivo: null },
        "2027-03-15",
      ),
    ).toMatchObject({
      ahora: "Festivo: Fumigación",
      tuyo: "No es festivo",
      alAbrir: undefined,
    });
  });
});
