import { describe, expect, it } from "vitest";
import type { DatoCambiado } from "@/lib/dominio/guardado";
import { textosDeFestivo, vistoDelFestivo } from "../choque-festivo";
import {
  casillasAbiertas,
  casillasConLoMio,
  reabrir,
  serviciosDeSala,
  serviciosTrasChoque,
  textoMotivo,
  textosDeCierre,
  textosDeOfrecer,
  textosDeQuitarCierre,
  textosDeServicios,
  textosDeTurno,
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

describe("repetir lo que otra persona ya regresó", () => {
  it("un turno: se dice al revés y se manda solo ese, sobre lo de ahora", () => {
    expect(textosDeTurno(false, "Sábado matutino", "Sala 1")).toMatchObject({
      ahora: "Abierto",
      tuyo: "Cerrarlo",
      textoDejar: "Dejarlo abierto",
      descripcion: "Sábado matutino · Sala 1",
    });
    expect(textosDeOfrecer(true, "Sala 1")).toMatchObject({ ahora: "No", textoPoner: "Poner Sí" });
    const c = (dia: number) => ({ dia, turno: "matutino" as const });
    expect(casillasConLoMio([c(1), c(6)], [c(1)], [c(1), c(6), c(7)])).toEqual([c(1), c(7)]);
  });
  it("los servicios de la sala: solo el que quité; con «Todos», mi lista completa", () => {
    const lista = (...servicios: string[]) => ({ todos: false, servicios });
    const todos = { todos: true, servicios: [] };
    // La primera vez, lo visto es lo de abrir.
    expect(serviciosTrasChoque(lista("cg", "uro"), lista("uro"), lista("cg", "uro"))).toEqual({
      visto: lista("cg", "uro"),
      mio: lista("uro"),
    });
    expect(
      serviciosTrasChoque(lista("cg", "uro"), lista("uro"), {
        servicios: lista("cg", "uro", "gyo"),
      }),
    ).toEqual({ visto: lista("cg", "uro", "gyo"), mio: lista("uro", "gyo") });
    expect(serviciosTrasChoque(lista("cg", "uro"), lista("uro"), { servicios: todos })).toEqual({
      visto: todos,
      mio: lista("uro"),
    });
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
    expect(textosDeCierre(cambio("cierre", null), "", "Sala 1")).toMatchObject({
      titulo: "Alguien ya quitó el cierre",
      ahora: "Ya no está cerrada",
      tuyo: "Cerrada, sin motivo",
      textoDejar: "Dejarla abierta",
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
