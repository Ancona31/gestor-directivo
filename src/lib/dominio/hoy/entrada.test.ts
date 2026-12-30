import { describe, expect, it } from "vitest";
import type { PendienteAbierto } from "../censo";
import { armarPendientesDeHoy, type PedidoDeHoy } from "../pendientes-de-hoy";
import { armarVistaPendientes } from "../pendientes-vista";
import { leerPrioritarios, type Prioritario } from "../prioritarios";
import type { Rol } from "./ahora";
import {
  comoVaElPrioritario,
  entradaDePendientes,
  prioritarioEnUnaLinea,
  quePrioritario,
  textoPacientes,
  textoPrioritarios,
} from "./entrada";

/** Entrada a «Pendientes» del Resumen de piso. Datos ficticios, hora fija. */
const AHORA = "2026-12-30T15:00:00.000Z";
const hace = (min: number) => new Date(Date.parse(AHORA) - min * 60_000).toISOString();

function prioritario(o: Record<string, unknown> = {}): Prioritario {
  return leerPrioritarios({
    generado_en: AHORA,
    yo: "yo",
    soy_residente: true,
    activos: [
      {
        id: "r",
        pendiente_id: "a",
        estancia_id: "e301",
        cama: "301",
        paciente: "Paciente Ceiba",
        tipo: "otro",
        descripcion: "Curación de la herida",
        datos: {},
        del_jefe: true,
        nota: null,
        marcada_en: hace(40),
        marcada_por: null,
        ronda: 0,
        para: null,
        para_mi: false,
        lo_tiene: null,
        lo_tengo: false,
        no_se_pudo: null,
        puedo_actuar: true,
        ...o,
      },
    ],
    avisos: [],
  }).activos[0];
}
const loTiene = { lo_tiene: { id: "x", nombre: "Prueba", grado: "R2", desde: hace(40) } };

type Abierto = Pick<PendienteAbierto, "id" | "prioritario" | "del_jefe">;
const CENSO: { estancia_id: string; pendientes: Abierto[] }[] = [
  {
    estancia_id: "e301",
    pendientes: [{ id: "a", prioritario: prioritario(), del_jefe: true }, { id: "b" }],
  },
  // Lo pidió el jefe sin marcarlo: el filtro «Prioritarios» también lo deja ver.
  { estancia_id: "e302", pendientes: [{ id: "c", del_jefe: true }] },
  { estancia_id: "e303", pendientes: [{ id: "d" }] },
  { estancia_id: "e304", pendientes: [] },
];

const entrada = (rol: Rol, oculto?: (id: string) => boolean) =>
  entradaDePendientes({
    rol,
    pacientes: CENSO,
    prioritarios: { activos: [prioritario()], soyResidente: rol === "residente" },
    oculto,
  });

/** Lo mismo, como lo lee «Pendientes» (con lo cerrado de la guardia y un egresado). */
function lecturaDePendientes(oculto: (id: string) => boolean) {
  const pedido = (estanciaId: string, x: Abierto, o: Partial<PedidoDeHoy> = {}): PedidoDeHoy => ({
    pedidoId: x.id,
    id: x.id,
    estanciaId,
    tipo: "otro",
    descripcion: x.id,
    pedidoEn: hace(60),
    pedidoPor: null,
    delJefe: x.del_jefe === true,
    prioritario: !!x.prioritario,
    estado: oculto(x.id) ? "resuelto" : "abierto",
    decision: oculto(x.id) ? "hecho" : null,
    cerradoEn: null,
    cerradoPor: null,
    nota: null,
    reabierto: false,
    solicitud: null,
    dia: "2026-12-30",
    ...o,
  });
  return {
    fecha: "2026-12-30",
    generadoEn: AHORA,
    zona: null,
    yo: "medico",
    servicio: null,
    guardia: null,
    pacientes: ["e301", "e302", "e303", "e304", "e305"].map((estanciaId) => ({
      estanciaId,
      nombre: `Paciente ${estanciaId}`,
      cama: estanciaId.slice(1),
      espera: null,
      tratanteId: estanciaId === "e303" ? "medico" : null,
      grave: false,
      egresado: estanciaId === "e305",
    })),
    pedidos: [
      ...CENSO.flatMap((p) => p.pendientes.map((x) => pedido(p.estancia_id, x))),
      pedido("e304", { id: "z" }, { estado: "resuelto", decision: "hecho" }),
      pedido("e305", { id: "y", del_jefe: true }, { estado: "cancelado", decision: "no_aplica" }),
    ],
  };
}

describe("el número es el que se ve al entrar", () => {
  for (const [caso, oculto] of [
    ["como llegó", () => false],
    ["con uno recién completado aquí", (id: string) => id === "d" || id === "a"],
    ["con todo completado", () => true],
  ] as const)
    it(caso, () => {
      const l = lecturaDePendientes(oculto);
      const vista = armarVistaPendientes(l, { filtro: "todos" });
      const papel = armarPendientesDeHoy(l, { filtro: "todos" });
      for (const rol of ["residente", "jefe", "medico_base"] as const) {
        const e = entrada(rol, oculto);
        expect(e.pacientes).toBe(vista.grupos.filter((g) => g.abiertos.length).length);
        expect(e.prioritarios).toBe(vista.porFiltro.prioritarios);
        expect(e.prioritarios).toBe(papel.porFiltro.prioritarios);
      }
    });
  it("cuenta pacientes, no pendientes, y lo que pidió el jefe", () => {
    expect(entrada("residente")).toMatchObject({ pacientes: 3, prioritarios: 2 });
  });
});

describe("a dónde lleva y qué enseña", () => {
  it("el médico de base entra con todos; los demás ya abren así", () => {
    expect(entrada("medico_base").hrefTodos).toBe("/pendientes?filtro=todos");
    expect(entrada("residente").hrefTodos).toBe("/pendientes");
    expect(entrada("jefe").hrefTodos).toBe("/pendientes");
    expect(entrada("jefe").hrefPrioritarios).toBe("/pendientes?filtro=prioritarios");
  });
  it("en grande y con botón solo para residentes", () => {
    expect(entrada("residente")).toMatchObject({
      enGrande: true,
      muestra: { boton: "voy_yo", escalon: true },
    });
    for (const rol of ["jefe", "medico_base", null] as const)
      expect(entrada(rol)).toMatchObject({
        enGrande: false,
        muestra: { boton: null, escalon: false },
      });
  });
  it("lo que se acaba de completar deja de enseñarse", () => {
    expect(entrada("residente", (id) => id === "a").muestra).toBeNull();
  });
});

describe("textos", () => {
  it("singular, plural y sin nada", () => {
    expect([0, 1, 9].map(textoPacientes)).toEqual([
      "Ningún paciente con pendientes",
      "1 paciente con pendientes",
      "9 pacientes con pendientes",
    ]);
    expect([0, 1, 2].map(textoPrioritarios)).toEqual([
      "Sin prioritarios",
      "1 prioritario por terminar",
      "2 prioritarios por terminar",
    ]);
  });
  it("qué, dónde, quién y desde cuándo", () => {
    const libre = prioritario({ nota: "antes del pase" });
    expect(quePrioritario(libre)).toBe("Curación de la herida · 301");
    expect(quePrioritario(prioritario({ cama: null }))).toBe(
      "Curación de la herida · Paciente Ceiba",
    );
    expect(comoVaElPrioritario(libre, AHORA)).toBe(
      "A quien lo tome · hace 40 min · «antes del pase»",
    );
    const mio = prioritario({ ...loTiene, lo_tengo: true });
    expect(comoVaElPrioritario(mio, AHORA)).toBe("Lo tienes tú · hace 40 min");
    expect(prioritarioEnUnaLinea(prioritario(loTiene), AHORA)).toBe(
      "Curación de la herida · 301 · R2 Prueba",
    );
    expect(prioritarioEnUnaLinea(libre, AHORA)).toBe(
      "Curación de la herida · 301 · A quien lo tome",
    );
  });
});
