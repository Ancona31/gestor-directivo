import { describe, expect, it } from "vitest";
import {
  calcularCelda,
  calcularOcupacion,
  claveCelda,
  diasDeSemana,
  diaSemanaIso,
  estimarHorario,
  evaluarCupo,
  lunesDe,
  resumir,
  TURNOS_PREDETERMINADOS,
  type CirugiaRejilla,
  type EntradaOcupacion,
} from "./ocupacion";

const [MATUTINO, VESPERTINO] = TURNOS_PREDETERMINADOS;

let siguiente = 0;
function cirugia(parcial: Partial<CirugiaRejilla> = {}): CirugiaRejilla {
  siguiente++;
  return {
    id: `c${String(siguiente).padStart(3, "0")}`,
    fecha: "2026-12-01",
    quirofanoId: "q1",
    turno: "matutino",
    orden: siguiente,
    paciente: `Paciente Prueba ${siguiente}`,
    procedimiento: "Procedimiento de prueba",
    cirujanoId: "m1",
    cirujano: "Dr. Prueba Uno",
    complejidad: "mayor",
    estado: "programada",
    ...parcial,
  };
}

function entrada(
  cirugias: CirugiaRejilla[],
  extra: Partial<EntradaOcupacion> = {},
): EntradaOcupacion {
  return {
    dias: ["2026-12-01"],
    quirofanos: [{ id: "q1", nombre: "Quirófano 1" }],
    cirugias,
    ...extra,
  };
}

describe("fechas de la semana", () => {
  it("el lunes es 1 y el domingo 7", () => {
    expect(diaSemanaIso("2026-11-30")).toBe(1);
    expect(diaSemanaIso("2026-12-06")).toBe(7);
  });

  it("lunesDe regresa al lunes, también desde domingo y cruzando mes", () => {
    expect(lunesDe("2026-12-06")).toBe("2026-11-30");
    expect(lunesDe("2026-12-02")).toBe("2026-11-30");
    expect(lunesDe("2026-11-30")).toBe("2026-11-30");
  });

  it("diasDeSemana da lunes a viernes por omisión", () => {
    expect(diasDeSemana("2026-12-03")).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ]);
    expect(diasDeSemana("2026-12-03", 7).at(-1)).toBe("2026-12-06");
  });
});

describe("evaluarCupo", () => {
  it("turno vacío: libre con los 2 lugares", () => {
    expect(evaluarCupo([])).toEqual({ nivel: "libre", libres: 2, avisos: [] });
  });

  it("una cirugía: disponible, queda 1 lugar", () => {
    expect(evaluarCupo(["mayor"])).toMatchObject({ nivel: "disponible", libres: 1, avisos: [] });
  });

  it("dos cirugías: completo, sin aviso", () => {
    expect(evaluarCupo(["mayor", "menor"])).toMatchObject({
      nivel: "completo",
      libres: 0,
      avisos: [],
    });
  });

  it("tercera menor con las otras menores: aviso leve", () => {
    const r = evaluarCupo(["menor", "menor", "menor"]);
    expect(r.nivel).toBe("aviso");
    expect(r.avisos.map((a) => a.codigo)).toEqual(["tercera_menor"]);
  });

  it("tercera con alguna no menor: aviso fuerte de sobrecupo", () => {
    const r = evaluarCupo(["mayor", "menor", "menor"]);
    expect(r.nivel).toBe("excedido");
    expect(r.avisos.map((a) => a.codigo)).toEqual(["sobrecupo"]);
  });

  it("cuarta cualquiera: aviso fuerte aunque todas sean menores", () => {
    const r = evaluarCupo(["menor", "menor", "menor", "menor"]);
    expect(r.nivel).toBe("excedido");
    expect(r.avisos.map((a) => a.codigo)).toEqual(["sobrecupo"]);
  });

  it("alta complejidad sola llena el turno sin aviso", () => {
    expect(evaluarCupo(["alta"])).toMatchObject({ nivel: "completo", libres: 0, avisos: [] });
  });

  it("alta complejidad con otra: aviso, aunque sean solo 2", () => {
    const r = evaluarCupo(["alta", "menor"]);
    expect(r.nivel).toBe("excedido");
    expect(r.libres).toBe(0);
    expect(r.avisos.map((a) => a.codigo)).toEqual(["alta_complejidad"]);
  });

  it("respeta reglas configuradas", () => {
    const reglas = { sinAviso: 3, maximoMenores: 4, tiempoMuertoMin: 30 };
    expect(evaluarCupo(["mayor", "mayor", "mayor"], reglas).nivel).toBe("completo");
    expect(evaluarCupo(["mayor", "mayor"], reglas).libres).toBe(1);
  });

  it("nunca bloquea: con 6 cirugías sigue devolviendo resultado", () => {
    const r = evaluarCupo(Array(6).fill("mayor"));
    expect(r.libres).toBe(0);
    expect(r.avisos.length).toBeGreaterThan(0);
  });
});

describe("estimarHorario", () => {
  it("encadena duración y 45 min de tiempo muerto desde las 08:00", () => {
    const r = estimarHorario(
      [cirugia({ complejidad: "mayor" }), cirugia({ duracionMin: 90 })],
      MATUTINO,
    );
    expect(r.horas).toEqual(["08:00", "10:45"]);
    expect(r.fin).toBe("12:15");
    expect(r.excede).toBe(false);
  });

  it("el vespertino arranca a las 14:00", () => {
    expect(estimarHorario([cirugia()], VESPERTINO).horas).toEqual(["14:00"]);
  });

  it("detecta cuando se pasa del fin del turno", () => {
    const cuatro = Array.from({ length: 4 }, () => cirugia({ complejidad: "menor" }));
    const r = estimarHorario(cuatro, MATUTINO);
    expect(r.fin).toBe("14:15");
    expect(r.excede).toBe(true);
  });

  it("sin cirugías no hay fin", () => {
    expect(estimarHorario([], MATUTINO)).toEqual({ horas: [], fin: null, excede: false });
  });
});

describe("calcularCelda", () => {
  it("ordena por `orden` y asigna horas en ese orden", () => {
    const b = cirugia({ orden: 2 });
    const a = cirugia({ orden: 1 });
    const celda = calcularCelda("2026-12-01", "q1", MATUTINO, entrada([b, a]));
    expect(celda.cirugias.map((c) => c.id)).toEqual([a.id, b.id]);
    expect(celda.cirugias.map((c) => c.horaEstimada)).toEqual(["08:00", "10:45"]);
  });

  it("solo toma las cirugías de su fecha, quirófano y turno", () => {
    const celda = calcularCelda(
      "2026-12-01",
      "q1",
      MATUTINO,
      entrada([
        cirugia(),
        cirugia({ quirofanoId: "q2" }),
        cirugia({ turno: "vespertino" }),
        cirugia({ fecha: "2026-12-02" }),
      ]),
    );
    expect(celda.ocupadas).toBe(1);
    expect(celda.libres).toBe(1);
  });

  it("las suspendidas se muestran pero no cuentan ni reciben hora", () => {
    const celda = calcularCelda(
      "2026-12-01",
      "q1",
      MATUTINO,
      entrada([cirugia({ estado: "suspendida" }), cirugia(), cirugia()]),
    );
    expect(celda.cirugias).toHaveLength(3);
    expect(celda.ocupadas).toBe(2);
    expect(celda.nivel).toBe("completo");
    expect(celda.cirugias[0]).toMatchObject({ cuenta: false, horaEstimada: null });
  });

  it("agrega aviso de horario y sube el nivel a excedido", () => {
    const celda = calcularCelda(
      "2026-12-01",
      "q1",
      MATUTINO,
      entrada([cirugia({ duracionMin: 240 }), cirugia({ duracionMin: 180 })]),
    );
    expect(celda.avisos.map((a) => a.codigo)).toEqual(["excede_horario"]);
    expect(celda.nivel).toBe("excedido");
  });

  it("marca al cirujano asignado ausente aunque el turno esté vacío", () => {
    const celda = calcularCelda(
      "2026-12-01", // martes
      "q1",
      MATUTINO,
      entrada([], {
        asignaciones: [
          {
            diaSemana: 2,
            turno: "matutino",
            quirofanoId: "q1",
            cirujanoId: "m1",
            cirujano: "Dr. Prueba Uno",
          },
        ],
        ausencias: [
          {
            personaId: "m1",
            persona: "Dr. Prueba Uno",
            desde: "2026-11-30",
            hasta: "2026-12-04",
            motivo: "Vacaciones",
          },
        ],
      }),
    );
    expect(celda.asignado?.cirujanoId).toBe("m1");
    expect(celda.ausentes).toEqual([
      { personaId: "m1", persona: "Dr. Prueba Uno", motivo: "Vacaciones", esAsignado: true },
    ]);
  });

  it("marca al cirujano de una cirugía puesta si está ausente, sin duplicar", () => {
    const celda = calcularCelda(
      "2026-12-04",
      "q1",
      MATUTINO,
      entrada([cirugia({ fecha: "2026-12-04" }), cirugia({ fecha: "2026-12-04" })], {
        ausencias: [
          {
            personaId: "m1",
            persona: "Dr. Prueba Uno",
            desde: "2026-12-04",
            hasta: "2026-12-04",
            motivo: "Permiso",
          },
        ],
      }),
    );
    expect(celda.ausentes).toHaveLength(1);
    expect(celda.ausentes[0].esAsignado).toBe(false);
  });

  it("la ausencia es inclusiva en sus dos extremos y no toca días fuera", () => {
    const ausencias = [
      {
        personaId: "m1",
        persona: "Dr. Prueba Uno",
        desde: "2026-12-02",
        hasta: "2026-12-03",
        motivo: "Permiso",
      },
    ];
    const en = (fecha: string) =>
      calcularCelda(fecha, "q1", MATUTINO, entrada([cirugia({ fecha })], { ausencias })).ausentes
        .length;
    expect([en("2026-12-01"), en("2026-12-02"), en("2026-12-03"), en("2026-12-04")]).toEqual([
      0, 1, 1, 0,
    ]);
  });
});

describe("calcularOcupacion y resumir", () => {
  it("arma días × quirófanos × turnos y resume huecos", () => {
    const dias = diasDeSemana("2026-11-30");
    const quirofanos = [
      { id: "q1", nombre: "Quirófano 1" },
      { id: "q2", nombre: "Quirófano 2" },
    ];
    const celdas = calcularOcupacion({
      dias,
      quirofanos,
      cirugias: [
        cirugia({ fecha: "2026-11-30" }),
        cirugia({ fecha: "2026-11-30" }),
        cirugia({ fecha: "2026-11-30" }),
      ],
    });
    expect(celdas.size).toBe(5 * 2 * 2);
    expect(celdas.get(claveCelda("2026-11-30", "q1", "matutino"))?.nivel).toBe("excedido");
    const r = resumir(celdas.values());
    expect(r.libres).toBe(19 * 2);
    expect(r.conAviso).toBe(1);
    expect(r.turnosVacios).toBe(19);
  });

  it("acepta número de turnos configurable", () => {
    const celdas = calcularOcupacion({
      dias: ["2026-12-01"],
      quirofanos: [{ id: "q1", nombre: "Q1" }],
      turnos: [MATUTINO],
      cirugias: [],
    });
    expect([...celdas.keys()]).toEqual(["2026-12-01|q1|matutino"]);
  });
});
