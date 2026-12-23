import { describe, expect, it } from "vitest";
import { aMinutos, HORARIO_DE_FABRICA } from "@/lib/dominio/quirofano/mesa/horario";
import type {
  CirugiaMesa,
  EspacioMesa,
  LecturaMesa,
  ProtocoloMesa,
  TurnoMesa,
} from "@/lib/dominio/quirofano/mesa/tipos";
import { destinoEnTurno, lugaresLibres, piezasDeTurno, salasEnOrden } from "./calendario";

const PROTOCOLO: ProtocoloMesa = {
  completo: true,
  falta: [],
  vpo: true,
  vpa: true,
  labs: true,
  editable: true,
  donadores: 0,
  material: "no_requiere",
};

function cirugia(sh: string, dur: number, espacio: number, inicio: number): CirugiaMesa {
  return {
    programacionId: `p-${sh}-${espacio}`,
    version: 1,
    ref: { tipo: "pendiente", id: `r-${espacio}` },
    servicioHospitalId: sh,
    paciente: { nombre: null, iniciales: "AB", edad: 30, nss: null },
    codigo: null,
    complemento: "",
    cirujano: null,
    duracionMin: dur,
    inicio: "",
    fin: "",
    inicioMin: inicio,
    finMin: inicio + dur,
    estado: "apartado",
    origen: "apartado",
    aceptacion: null,
    porAutorizar: null,
    forzada: false,
    horaFija: false,
    turnoCompleto: false,
    protocolo: PROTOCOLO,
    pediatrico: false,
    avisos: [],
    cedidaA: null,
    salaId: "s2",
    fecha: "2027-01-11",
    turno: "matutino",
    espacio,
  };
}

const vacio = (espacio: number, extra = false): EspacioMesa => ({
  espacio,
  extra,
  cirugia: null,
  bloqueo: null,
  inicioMin: null,
  finMin: null,
});

function turno(espacios: EspacioMesa[], extra: Partial<TurnoMesa> = {}): TurnoMesa {
  return {
    salaId: "s2",
    fecha: "2027-01-11",
    turno: "matutino",
    jornada: "entre_semana",
    abierto: true,
    soloServicioHospitalId: null,
    permitidos: null,
    horario: aMinutos(HORARIO_DE_FABRICA.matutino),
    espacios,
    extraLibre: null,
    turnoCompleto: false,
    quedanMin: 330,
    ...extra,
  };
}

function lectura(turnos: TurnoMesa[], extra: Partial<LecturaMesa> = {}): LecturaMesa {
  return {
    lunes: "2027-01-11",
    dias: [
      "2027-01-11",
      "2027-01-12",
      "2027-01-13",
      "2027-01-14",
      "2027-01-15",
      "2027-01-16",
      "2027-01-17",
    ],
    fase: "carga",
    ciclo: {
      id: "c",
      version: 1,
      juntaEn: "2027-01-07T18:00:00Z",
      limiteEn: "2027-01-07T21:00:00Z",
      cerradaEn: null,
      desde: "2027-01-11",
      hasta: "2027-01-17",
    },
    rol: "jefe",
    miServicioHospitalId: "uro",
    reglas: { espaciosPorTurno: 2, extraSiSobranMin: 180 },
    salas: [{ id: "s2", nombre: "Sala 2", orden: 2 }],
    turnos,
    servicios: [],
    fueraDeTurno: [],
    peticiones: [],
    porAutorizar: 0,
    presentes: 0,
    generadoEn: "2027-01-05T15:00:00Z",
    ...extra,
  };
}

const HOY = "2027-01-05";
const mover = (c: CirugiaMesa) => ({ tipo: "mover" as const, cirugia: c, completo: false });

describe("calendario de la colegiada en el teléfono", () => {
  it("lo libre seguido es un solo «+»; un turno lleno no trae ninguno", () => {
    const t = turno([vacio(1), vacio(2)]);
    expect(piezasDeTurno(lectura([t]), t, HOY)).toEqual([
      expect.objectContaining({ tipo: "libre", espacios: [1, 2], puede: true }),
    ]);
    const lleno = turno([{ ...vacio(1), cirugia: cirugia("cg", 330, 1, 480) }, vacio(2)], {
      quedanMin: 0,
    });
    expect(piezasDeTurno(lectura([lleno]), lleno, HOY).map((p) => p.tipo)).toEqual(["ocupado"]);
    expect(lugaresLibres(lectura([t, lleno]), [t, lleno, null], HOY)).toBe(1);
    expect(lugaresLibres(lectura([t]), [t], "2027-01-12")).toBe(0);
  });
  it("de la sala de otro servicio solo se ofrece lo prestado, aparte de lo suyo", () => {
    const prestado = {
      ...vacio(2),
      prestamo: { id: "k", servicioHospitalId: "cg", completo: false, tomado: false },
    };
    const t = turno([vacio(1), prestado], {
      permitidos: ["cg"],
      propiaDe: "cg",
      prestados: [{ espacio: 2, completo: false, tomado: false }],
    });
    const p = piezasDeTurno(lectura([t]), t, HOY);
    expect(p).toEqual([
      expect.objectContaining({ espacios: [1], clase: "propia", puede: false }),
      expect.objectContaining({ espacios: [2], clase: "prestado", puede: true }),
    ]);
    expect(lugaresLibres(lectura([t]), [t], HOY)).toBe(1);
  });
  it("durante la junta el jefe lo ve libre pero no lo toma; apoyo tampoco", () => {
    const t = turno([vacio(1), vacio(2)]);
    for (const x of [{ fase: "en_sesion" as const }, { rol: "apoyo" as const }])
      expect(piezasDeTurno(lectura([t], x), t, HOY)).toEqual([
        expect.objectContaining({ tipo: "libre", puede: false }),
      ]);
  });
  it("soltarla en su mismo turno no la mueve; en otro, cae en el primer lugar donde cabe", () => {
    const c = cirugia("uro", 120, 1, 480);
    const suyo = turno([{ ...vacio(1), cirugia: c }, vacio(2)], { quedanMin: 210 });
    const otro = turno([vacio(1), vacio(2)], { salaId: "s3" });
    const l = lectura([suyo, otro]);
    expect(destinoEnTurno(l, suyo, mover(c), HOY)).toMatchObject({
      ok: false,
      motivo: "Aquí está ahora",
    });
    expect(destinoEnTurno(l, otro, mover(c), HOY)).toMatchObject({ ok: true, espacio: 1 });
    // Ya hay algo en el 1: cae en el 2.
    const conUno = turno([{ ...vacio(1), cirugia: cirugia("cg", 60, 1, 480) }, vacio(2)], {
      salaId: "s3",
      quedanMin: 270,
    });
    expect(destinoEnTurno(lectura([suyo, conUno]), conUno, mover(c), HOY)).toMatchObject({
      ok: true,
      espacio: 2,
    });
  });
  it("la sala de un solo servicio va al final", () => {
    const l = lectura(
      [
        turno([vacio(1)], { salaId: "s1", permitidos: ["cg"], propiaDe: "cg" }),
        turno([vacio(1)], { salaId: "s2" }),
      ],
      {
        salas: [
          { id: "s1", nombre: "Sala 1", orden: 1 },
          { id: "s2", nombre: "Sala 2", orden: 2 },
        ],
      },
    );
    expect(salasEnOrden(l).map((s) => [s.id, s.solo])).toEqual([
      ["s2", null],
      ["s1", "cg"],
    ]);
  });
});
