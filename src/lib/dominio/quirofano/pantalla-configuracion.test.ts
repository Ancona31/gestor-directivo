import { describe, expect, it } from "vitest";
import {
  buscarServicios,
  casillaVista,
  casillasDelServicio,
  opcionesDeCasilla,
  opcionesDeExcepcion,
  renglonesDeFestivos,
  salasDelServicio,
  semanaIgualAlLunes,
  semanaVista,
  semanaYaIgual,
  valoresEnSemana,
  type CambioFestivoPantalla,
} from "./pantalla-configuracion";
import { semanaDeSalaNueva, type SalaConfig } from "./tramos";
import type { ServicioHospital } from "./servicios-hospital";

const sv = (
  id: string,
  nombre: string,
  abreviatura: string,
  extra: Partial<ServicioHospital> = {},
) =>
  ({
    id,
    nombre,
    abreviatura,
    color: 0,
    opera: true,
    deFabrica: true,
    quitado: false,
    usaPlataforma: false,
    anfitrion: false,
    propio: false,
    version: 1,
    ...extra,
  }) satisfies ServicioHospital;

const SERVICIOS = [
  sv("ort", "Traumatología y Ortopedia", "ORT", { anfitrion: true, usaPlataforma: true }),
  sv("gin", "Ginecología", "GIN"),
  sv("oft", "Oftalmología", "OFT"),
  sv("anes", "Anestesiología", "ANE", { opera: false }),
  sv("uro", "Urología", "URO", { quitado: true }),
];

const sala = (extra: Partial<SalaConfig> = {}): SalaConfig => ({
  id: "s1",
  nombre: "Sala 1",
  orden: 1,
  fija: null,
  admite: "todos",
  permitidos: [],
  ofreceHuecos: true,
  turnos: ["matutino", "vespertino"],
  operaFinDeSemana: true,
  version: 1,
  semana: semanaDeSalaNueva(),
  ...extra,
});

describe("semana tipo en pantalla", () => {
  it("un turno que no opera y el fin de semana sin operar salen apagados", () => {
    const s = sala({ operaFinDeSemana: false });
    expect(casillaVista(s, 1, "nocturno")).toMatchObject({
      apagada: true,
      asignacion: "sin_turno",
    });
    expect(casillaVista(s, 6, "matutino").apagada).toBe(true);
    expect(casillaVista(s, 5, "matutino")).toMatchObject({
      apagada: false,
      asignacion: "colegiada",
    });
    expect(semanaVista(s)).toHaveLength(3);
    expect(semanaVista(s)[0]).toHaveLength(7);
  });

  it("la sala fija es toda de su servicio, también sábado y domingo", () => {
    const s = sala({ fija: "ort" });
    expect(casillaVista(s, 7, "vespertino")).toMatchObject({
      asignacion: "servicio",
      servicioHospitalId: "ort",
    });
  });

  it("«sin turno» en la semana tipo cierra la casilla, también en la sala fija (1187)", () => {
    const semana = semanaDeSalaNueva().map((c) =>
      c.dia === 2 && c.turno === "matutino" ? { ...c, asignacion: "sin_turno" as const } : c,
    );
    expect(casillaVista(sala({ semana }), 2, "matutino")).toMatchObject({ apagada: true });
    expect(casillaVista(sala({ semana, fija: "ort" }), 2, "matutino")).toMatchObject({
      apagada: true,
      asignacion: "sin_turno",
    });
    expect(casillaVista(sala({ semana, fija: "ort" }), 3, "matutino")).toMatchObject({
      apagada: false,
      servicioHospitalId: "ort",
    });
  });

  it("el menú de la casilla solo ofrece los servicios que admite la sala", () => {
    const todos = opcionesDeCasilla(sala(), SERVICIOS);
    // Colegiada y los que operan y siguen marcados (sin Anestesiología ni Urología). Sin «Sin
    // turno»: abrir o cerrar un turno se hace en Colegiada (1187).
    expect(todos.map((o) => ("servicioHospitalId" in o ? o.servicioHospitalId : o.valor))).toEqual([
      "colegiada",
      "ort",
      "gin",
      "oft",
    ]);
    const lista = opcionesDeCasilla(
      sala({ admite: "lista", permitidos: ["oft", "uro", "gin"] }),
      SERVICIOS,
    );
    expect(lista.map((o) => ("servicioHospitalId" in o ? o.servicioHospitalId : o.valor))).toEqual([
      "colegiada",
      "oft",
      "gin",
    ]);
  });

  it("una sala fija se presta un día a cualquier servicio que opera; una de lista, a los suyos", () => {
    const fija = opcionesDeExcepcion(sala({ fija: "ort" }), SERVICIOS);
    expect(fija.map((o) => ("servicioHospitalId" in o ? o.servicioHospitalId : o.valor))).toEqual([
      "cerrada",
      "colegiada",
      "ort",
      "gin",
      "oft",
    ]);
    const lista = opcionesDeExcepcion(sala({ admite: "lista", permitidos: ["gin"] }), SERVICIOS);
    expect(lista.map((o) => ("servicioHospitalId" in o ? o.servicioHospitalId : o.valor))).toEqual([
      "cerrada",
      "colegiada",
      "gin",
    ]);
  });

  it("«Toda la semana igual» copia el lunes a los otros seis días", () => {
    const semana = semanaDeSalaNueva().map((c) =>
      c.dia === 1 && c.turno === "matutino"
        ? { ...c, asignacion: "servicio" as const, servicioHospitalId: "gin" }
        : c,
    );
    const s = sala({ semana });
    expect(semanaYaIgual(s)).toBe(false);
    const copia = semanaIgualAlLunes(s);
    // Matutino y vespertino abiertos: 2 × 6 días (el nocturno, cerrado, ni se abre ni se copia).
    expect(copia).toHaveLength(12);
    expect(
      copia.filter((c) => c.turno === "matutino").every((c) => c.servicioHospitalId === "gin"),
    ).toBe(true);
    expect(copia.some((c) => c.dia === 1)).toBe(false);
    expect(semanaYaIgual(sala())).toBe(true);
    // Lo cerrado ni se abre ni se cierra al copiar.
    const conCerrada = sala({
      semana: semana.map((c) =>
        c.dia === 3 && c.turno === "matutino" ? { ...c, asignacion: "sin_turno" as const } : c,
      ),
    });
    const otra = semanaIgualAlLunes(conCerrada);
    expect(otra).toHaveLength(11);
    expect(otra.some((c) => c.dia === 3 && c.turno === "matutino")).toBe(false);
    expect(otra.every((c) => c.asignacion !== "sin_turno")).toBe(true);
  });

  it("valores, casillas y salas de un servicio", () => {
    const semana = semanaDeSalaNueva().map((c) =>
      c.dia === 2 ? { ...c, asignacion: "servicio" as const, servicioHospitalId: "oft" } : c,
    );
    const s = sala({ semana, admite: "lista", permitidos: ["oft"] });
    expect(valoresEnSemana(s)).toEqual(["colegiada", "oft"]);
    expect(casillasDelServicio(s, "oft")).toHaveLength(3);
    expect(salasDelServicio([s, sala({ id: "s2" })], "oft").map((x) => x.id)).toEqual(["s1"]);
    expect(salasDelServicio([sala({ id: "s3", fija: "ort" })], "ort")).toHaveLength(1);
  });

  it("busca servicios sin acentos, por nombre o abreviatura", () => {
    expect(buscarServicios(SERVICIOS, "oftalmo").map((s) => s.id)).toEqual(["oft"]);
    expect(buscarServicios(SERVICIOS, "gin").map((s) => s.id)).toEqual(["gin"]);
    expect(buscarServicios(SERVICIOS, "TRAUMATOLOGIA orto").map((s) => s.id)).toEqual(["ort"]);
    expect(buscarServicios(SERVICIOS, "  ")).toHaveLength(SERVICIOS.length);
  });
});

describe("festivos en pantalla", () => {
  const cambio = (c: Partial<CambioFestivoPantalla>): CambioFestivoPantalla => ({
    id: "id",
    fecha: "2027-01-01",
    nombre: "",
    cambio: "agregado",
    version: 1,
    deFabrica: false,
    anulado: false,
    ...c,
  });

  it("sin cambios: los trece del contrato de 2027 encendidos, que se apagan con «quitar»", () => {
    const { fabrica, agregados } = renglonesDeFestivos(2027, []);
    expect(fabrica).toHaveLength(12); // 2027 no tiene transmisión del Poder Ejecutivo.
    expect(fabrica.every((r) => r.vigente)).toBe(true);
    expect(fabrica[0]).toMatchObject({
      nombre: "Año nuevo",
      accion: { tipo: "quitar", fecha: "2027-01-01", version: null },
    });
    expect(fabrica.find((r) => r.clave === "constitucion")?.regla).toBe("primer lunes de febrero");
    expect(agregados).toEqual([]);
  });

  it("un festivo de fábrica quitado sale apagado y vuelve anulando el cambio", () => {
    const { fabrica } = renglonesDeFestivos(2027, [
      cambio({ id: "q", fecha: "2027-05-10", cambio: "quitado", version: 3 }),
    ]);
    const madres = fabrica.find((r) => r.fecha === "2027-05-10")!;
    expect(madres.vigente).toBe(false);
    expect(madres.accion).toEqual({ tipo: "anular", id: "q", version: 3 });
  });

  it("la jornada electoral sembrada va con los de fábrica; lo del jefe, aparte", () => {
    const { fabrica, agregados } = renglonesDeFestivos(2027, [
      cambio({
        id: "e",
        fecha: "2027-06-06",
        nombre: "Jornada electoral federal",
        deFabrica: true,
      }),
      cambio({ id: "f1", fecha: "2027-01-06", nombre: "Fumigación", anulado: true, version: 2 }),
      cambio({ id: "f2", fecha: "2027-01-06", nombre: "Fumigación", version: 4 }),
      cambio({ id: "g", fecha: "2027-02-24", nombre: "Pintura", anulado: true, version: 2 }),
      cambio({ id: "x", fecha: "2026-02-24", nombre: "Otro año" }),
    ]);
    expect(fabrica.map((r) => r.fecha)).toContain("2027-06-06");
    expect(fabrica.find((r) => r.fecha === "2027-06-06")?.accion).toEqual({
      tipo: "anular",
      id: "e",
      version: 1,
    });
    expect(agregados.map((r) => [r.fecha, r.vigente])).toEqual([
      ["2027-01-06", true],
      ["2027-02-24", false],
    ]);
    expect(agregados[0].accion).toEqual({ tipo: "anular", id: "f2", version: 4 });
    expect(agregados[1].accion).toEqual({
      tipo: "agregar",
      fecha: "2027-02-24",
      nombre: "Pintura",
    });
  });

  it("2030 trae la transmisión del Poder Ejecutivo", () => {
    expect(renglonesDeFestivos(2030, []).fabrica.some((r) => r.fecha === "2030-10-01")).toBe(true);
  });
});
