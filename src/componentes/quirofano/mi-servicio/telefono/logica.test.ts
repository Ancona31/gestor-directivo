import { describe, expect, it } from "vitest";
import { sinPartir } from "@/lib/dominio/quirofano/dia";
import type {
  CirugiaMs,
  ColaMs,
  ItemColaMs,
  LecturaMiServicio,
  TurnoMs,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
import {
  colaVisible,
  cirugiaPorId,
  editable,
  FILTRO_INICIAL,
  libresDelDia,
  libresDeTurno,
  marcasDeItem,
  ordenAlSubirBajar,
  salaAbreElDia,
  tituloPeriodo,
  turnosDeSalaDia,
  unicaDelTurno,
} from "./logica";

const H = { papel0: 450, papel1: 840, P: 480, F: 810, S: 600, L: 330 };

const cx = (id: string, espacio: number, extra: Partial<CirugiaMs> = {}) =>
  ({
    programacionId: id,
    cirugiaId: `c-${id}`,
    version: 1,
    ref: { tipo: "cirugia", id: `c-${id}` },
    estadoChip: "programada",
    fecha: "2026-12-23",
    espacio,
    duracionMin: 120,
    paciente: { nombre: `Paciente ${id}`, iniciales: "P", edad: 40, nss: null },
    ...extra,
  }) as unknown as CirugiaMs;

function turno(
  fecha: string,
  t: TurnoMs["turno"],
  espacios: { espacio: number; extra?: boolean; cirugia?: CirugiaMs; prestamo?: boolean }[],
  abierto = true,
): TurnoMs {
  return {
    salaId: "s1",
    fecha,
    turno: t,
    jornada: "entre_semana",
    abierto,
    soloServicioHospitalId: null,
    permitidos: null,
    horario: H,
    espacios: espacios.map((e) => ({
      espacio: e.espacio,
      extra: !!e.extra,
      cirugia: e.cirugia ?? null,
      bloqueo: null,
      prestamo: e.prestamo
        ? ({
            id: "p",
            tomado: null,
            turnoCompleto: false,
          } as unknown as TurnoMs["espacios"][number]["prestamo"])
        : null,
      inicioMin: null,
      finMin: null,
    })),
    extraLibre: null,
    turnoCompleto: false,
    quedanMin: 330,
    noRealizadas: [],
    ofrece: false,
  } as TurnoMs;
}

const lectura = (turnos: TurnoMs[], extra: Partial<LecturaMiServicio> = {}) =>
  ({
    lunes: "2026-12-21",
    dias: [
      "2026-12-21",
      "2026-12-22",
      "2026-12-23",
      "2026-12-24",
      "2026-12-25",
      "2026-12-26",
      "2026-12-27",
    ],
    hoy: "2026-12-23",
    zona: "",
    salas: [{ id: "s1", nombre: "Sala 1", orden: 1, ofreceLibres: false }],
    turnos,
    franjaColegiada: [],
    fueraDeTurno: [],
    festivos: {},
    publicados: {},
    faseJunta: "sin_ciclo",
    puedeProgramar: true,
    generadoEn: "",
    reglas: { espaciosPorTurno: 2, extraSiSobranMin: 180, tiempoSalaMin: 120 },
    ...extra,
  }) as unknown as LecturaMiServicio;

const item = (id: string, x: Partial<ItemColaMs> = {}) =>
  ({
    ref: { tipo: "estancia", id },
    cola: "piso",
    paciente: { nombre: id, iniciales: id, edad: 30, nss: null },
    diasEstancia: 1,
    esperaDias: null,
    incapacidad: null,
    protocolo: { completo: true, falta: [] },
    sinCodigo: false,
    material: "no_requiere",
    labsAlterados: false,
    urgente: false,
    detenido: null,
    ...x,
  }) as unknown as ItemColaMs;

describe("Mi servicio en el teléfono: lógica", () => {
  it("cuenta libres por turno y por día (sin préstamos; nada en el pasado ni en un turno cerrado)", () => {
    const a = cx("a", 1);
    const m = turno("2026-12-23", "matutino", [{ espacio: 1, cirugia: a }, { espacio: 2 }]);
    const v = turno("2026-12-23", "vespertino", [{ espacio: 1 }, { espacio: 2, prestamo: true }]);
    const ayer = turno("2026-12-22", "matutino", [{ espacio: 1 }, { espacio: 2 }]);
    const cerrado = turno("2026-12-24", "matutino", [{ espacio: 1 }], false);
    const l = lectura([v, m, ayer, cerrado]);
    expect(libresDeTurno(m, l.hoy)).toBe(1);
    expect(libresDeTurno(v, l.hoy)).toBe(1);
    expect(libresDeTurno(ayer, l.hoy)).toBe(0);
    expect(libresDelDia(l, "2026-12-23")).toBe(2);
    expect(libresDelDia(l, "2026-12-24")).toBe(0);
    expect(turnosDeSalaDia(l, "s1", "2026-12-23").map((t) => t.turno)).toEqual([
      "matutino",
      "vespertino",
    ]);
    expect(salaAbreElDia(l, "s1", "2026-12-24")).toBe(false);
    expect(cirugiaPorId(l, "a")?.programacionId).toBe("a");
  });

  it("sube y baja una cirugía un lugar entre las del servicio (y no pasa de los bordes)", () => {
    const t = turno("2026-12-23", "matutino", [
      { espacio: 1, cirugia: cx("a", 1) },
      { espacio: 2, cirugia: cx("b", 2) },
      { espacio: 3, extra: true, cirugia: cx("c", 3) },
    ]);
    expect(ordenAlSubirBajar(t, "b", -1)).toEqual({
      antes: ["a", "b", "c"],
      orden: ["b", "a", "c"],
    });
    expect(ordenAlSubirBajar(t, "b", 1)).toEqual({
      antes: ["a", "b", "c"],
      orden: ["a", "c", "b"],
    });
    expect(ordenAlSubirBajar(t, "a", -1)).toBeNull();
    expect(ordenAlSubirBajar(t, "c", 1)).toBeNull();
    expect(unicaDelTurno(t, "a")).toBe(false);
    expect(
      unicaDelTurno(
        turno("2026-12-23", "matutino", [{ espacio: 1, cirugia: cx("a", 1) }, { espacio: 2 }]),
        "a",
      ),
    ).toBe(true);
  });

  it("ordena y filtra la cola como hoy (Piso por estancia; Externa por espera e incapacidad RT/EG)", () => {
    const cola: ColaMs = {
      piso: [item("p1", { diasEstancia: 2 }), item("p2", { diasEstancia: 9 })],
      externa: [
        item("e1", { cola: "externa", incapacidad: "EG", esperaDias: 3 }),
        item("e2", { cola: "externa", incapacidad: "RT", esperaDias: 1 }),
        item("e3", { cola: "externa", incapacidad: "EG", esperaDias: 8 }),
      ],
      suspendidas: [],
    };
    const ids = (l: ItemColaMs[]) => l.map((i) => i.ref.id);
    expect(ids(colaVisible(cola, "piso", FILTRO_INICIAL))).toEqual(["p1", "p2"]);
    expect(ids(colaVisible(cola, "piso", { ...FILTRO_INICIAL, piso: "estancia" }))).toEqual([
      "p2",
      "p1",
    ]);
    expect(ids(colaVisible(cola, "externa", { ...FILTRO_INICIAL, externa: "espera" }))).toEqual([
      "e3",
      "e1",
      "e2",
    ]);
    expect(
      ids(colaVisible(cola, "externa", { ...FILTRO_INICIAL, externa: "incapacidad" }))[0],
    ).toBe("e2");
    expect(ids(colaVisible(cola, "externa", { ...FILTRO_INICIAL, rt: false }))).toEqual([
      "e1",
      "e3",
    ]);
  });

  it("marca lo que le falta a una de la cola y dice el periodo en corto", () => {
    const i = item("x", {
      sinCodigo: true,
      material: "falta_pedir",
      protocolo: { completo: false, falta: ["VPA"] } as unknown as ItemColaMs["protocolo"],
    });
    expect(marcasDeItem(i).map((m) => m.clave)).toEqual(["codigo", "material", "protocolo"]);
    expect(tituloPeriodo("dia", "2026-12-23", "2026-12-21")).toBe("Mié 23 dic");
    expect(tituloPeriodo("semana", "2026-12-23", "2026-12-21")).toBe(sinPartir("21–27 dic"));
    expect(tituloPeriodo("semana", "2026-12-30", "2026-12-28")).toBe(sinPartir("28 dic – 3 ene"));
    expect(tituloPeriodo("mes", "2026-12-23", "2026-12-21")).toBe("Diciembre 2026");
  });

  it("solo se cambia lo programado de hoy en adelante y por quien programa", () => {
    const l = lectura([]);
    expect(editable(l, cx("a", 1))).toBe(true);
    expect(editable(l, cx("a", 1, { fecha: "2026-12-22" }))).toBe(false);
    expect(editable(l, cx("a", 1, { estadoChip: "operada" }))).toBe(false);
    expect(editable(lectura([], { puedeProgramar: false }), cx("a", 1))).toBe(false);
  });
});
