import { describe, expect, it } from "vitest";
import type { GuardiaAgenda, ResidenteAgenda } from "./agenda";
import type { Calendario } from "./agenda-calendario";
import {
  candidatosDeGuardia,
  contarHabiles,
  datosDelBorrador,
  finDePeriodo,
  guardiaCon,
  guardiasPegadas,
  guardiasSuyas,
  juntarLeido,
  lugarLibre,
  mesesDe,
  operaAEsaHora,
  cirugiasPorOperar,
  periodoDelAnio,
  personasParaElegir,
  seEncima,
  suplentesQueSeSueltan,
  type BorradorAusencia,
  type PersonaCaptura,
} from "./agenda-captura";
import { sumarDias } from "./quirofano/dia";
import type { Turno } from "./quirofano/mesa/tipos";
import type { LecturaMiServicio } from "./quirofano/mi-servicio/tipos";

const HOY = "2026-12-26";
const persona = (id: string, grado: string | null, nombre = `Persona ${id}`): PersonaCaptura => ({
  id,
  nombre,
  grado,
  tipo: grado ? "residente" : "medico_base",
});
const PERSONAS = [
  persona("r4", "R4"),
  persona("r1", "R1"),
  persona("s3", "R3"),
  persona("s2", "R2"),
  persona("b1", null, "Dra. Nora Ficción Rey"),
  persona("b2", null, "Dr. Íñigo Prueba Sol"),
];
const residente = (id: string): ResidenteAgenda => {
  const { nombre, grado } = PERSONAS.find((p) => p.id === id)!;
  return { id, nombre, grado };
};
const EQUIPOS = [
  ["r4", "r1"],
  ["s3", "s2"],
];

/** Guardias A y B alternadas: el 28 de diciembre toca A. */
function lectura(
  desde: string,
  hasta: string,
  extra: Partial<Calendario["agenda"]> = {},
  guardias: Record<string, Partial<GuardiaAgenda>> = {},
): Calendario {
  const dias: GuardiaAgenda[] = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) {
    const n = Number(d.slice(8)) % 2;
    dias.push({
      dia: d,
      guardia: { id: `g${n}`, nombre: n ? "B" : "A" },
      cubren: EQUIPOS[n].map(residente),
      faltan: [],
      suplente: null,
      ...guardias[d],
    });
  }
  return {
    agenda: {
      desde,
      hasta,
      hoy: HOY,
      ausencias: [],
      eventos: [],
      guardias: dias,
      sin_vacaciones: [],
      ...extra,
    },
    quirofano: {
      cirugias: [],
      festivos: { "2026-12-25": "Navidad", "2027-01-01": "Año Nuevo" },
      salas: [],
    },
  };
}
const borrador = (extra: Partial<BorradorAusencia> = {}): BorradorAusencia => ({
  edita: null,
  persona: PERSONAS[0],
  tipo: "vacaciones",
  desde: "2026-12-28",
  hasta: "2026-12-30",
  suplente: null,
  cubre: [],
  guardias: {},
  ...extra,
});
const DICIEMBRE = lectura("2026-11-30", "2027-01-03");

describe("días hábiles", () => {
  it("no cuenta fines de semana ni festivos; los de meses sin leer son los de fábrica", () => {
    const l = juntarLeido([DICIEMBRE]);
    expect(contarHabiles(l, "2026-12-21", "2026-12-27")).toBe(4);
    // Diez hábiles desde el lunes 21: sin el 25 ni el 1 de enero (fuera de lo leído, de fábrica).
    expect(finDePeriodo(juntarLeido([lectura("2026-12-01", "2026-12-31")]), "2026-12-21", 10)).toBe(
      "2027-01-05",
    );
    expect(finDePeriodo(l, "2026-12-26", 1)).toBe("2026-12-28");
  });

  it("sabe qué meses ya leyó completos y cuáles faltan", () => {
    expect([...juntarLeido([DICIEMBRE]).meses]).toEqual(["2026-12-01"]);
    expect(mesesDe("2026-12-28", "2027-02-01")).toEqual(["2026-12-01", "2027-01-01", "2027-02-01"]);
    expect(mesesDe("2026-01-01", "2030-01-01")).toHaveLength(13);
  });
});

describe("a quién elegir", () => {
  const para = {
    personas: PERSONAS,
    recientes: ["b2", "ya-no-esta"],
    vacaciones: [],
    quirofano: {},
  };
  it("por grupos, los residentes del grado más alto al menor; al escribir, sin acentos", () => {
    const g = personasParaElegir(para, "");
    expect(g.map((x) => x.titulo)).toEqual(["Recientes", "Médicos de base", "Residentes"]);
    expect(g[0].personas.map((p) => p.id)).toEqual(["b2"]);
    expect(g[2].personas.map((p) => p.id)).toEqual(["r4", "s3", "s2", "r1"]);
    expect(personasParaElegir(para, "inigo")[0].personas.map((p) => p.id)).toEqual(["b2"]);
  });
  it("cuenta los periodos del año, sin el que se está cambiando", () => {
    const vacaciones = ["2027-01-04", "2027-03-01", "2026-12-01"].map((desde, i) => ({
      id: `v${i}`,
      persona: "b1",
      desde,
    }));
    expect(periodoDelAnio({ ...para, vacaciones }, "b1", "2027-05-03")).toBe(3);
    expect(periodoDelAnio({ ...para, vacaciones }, "b1", "2027-05-03", "v0")).toBe(2);
  });
});

describe("guardias de quien se ausenta", () => {
  const l = juntarLeido([DICIEMBRE]);

  it("falta en las suyas y quedan cortas; «la cubre» y el suplente lo arreglan", () => {
    const b = borrador();
    expect(guardiasSuyas(l, b)).toEqual(["2026-12-28", "2026-12-30"]);
    const g = guardiaCon(l, PERSONAS, "2026-12-28", b)!;
    expect(g.faltan.map((r) => r.id)).toEqual(["r4"]);
    expect(g.corta).toBe(true);
    expect(guardiaCon(l, PERSONAS, "2026-12-28", { ...b, cubre: ["2026-12-28"] })!.corta).toBe(
      false,
    );
    const conSuplente = { ...b, guardias: { "2026-12-28": "s3" } };
    expect(guardiaCon(l, PERSONAS, "2026-12-28", conSuplente)!.corta).toBe(false);
    // Con un R2 son dos, pero nadie de grado alto.
    expect(
      guardiaCon(l, PERSONAS, "2026-12-28", { ...b, guardias: { "2026-12-28": "s2" } })!.corta,
    ).toBe(true);
    expect(guardiaCon(l, PERSONAS, "2026-12-29", b)!.corta).toBe(false);
  });

  it("al cambiar las fechas de una que ya existe, los días que salen vuelven a contar con él", () => {
    const ya = {
      id: "a",
      persona: { ...PERSONAS[0], tipo: "residente" as const },
      desde: "2026-12-28",
      hasta: "2026-12-30",
      tipo: "vacaciones" as const,
      suplente: null,
    };
    const falta = {
      cubren: [residente("r1")],
      faltan: [{ ...residente("r4"), hasta: "2026-12-30" }],
      suplente: residente("s3"),
    };
    const leido = juntarLeido([
      lectura("2026-11-30", "2027-01-03", { ausencias: [ya] }, { "2026-12-28": falta }),
    ]);
    const b = borrador({ edita: "a", desde: "2026-12-29" });
    expect(guardiaCon(leido, PERSONAS, "2026-12-28", b)).toMatchObject({
      faltan: [],
      suplente: null,
      corta: false,
    });
    expect(suplentesQueSeSueltan(leido, PERSONAS, b, ya)).toEqual({ "2026-12-28": "s3" });
    expect(seEncima(leido, b)).toBeUndefined();
    expect(seEncima(leido, borrador())?.id).toBe("a");
  });

  it("puede suplir quien no es de esa guardia ni está ausente; dice si sale o entra ese día", () => {
    const c = candidatosDeGuardia(l, PERSONAS, "2026-12-28", borrador());
    expect(c.map((p) => [p.id, p.nota])).toEqual([
      ["s3", "Sale de guardia ese día"],
      ["s2", "Sale de guardia ese día"],
    ]);
  });

  it("quien ese día no está en su rotación no se ofrece", () => {
    const con = (mas: Partial<PersonaCaptura>) =>
      candidatosDeGuardia(
        l,
        PERSONAS.map((p) => (p.id === "s3" ? { ...p, ...mas } : p)),
        "2026-12-28",
        borrador(),
      ).map((p) => p.id);
    expect(con({ hasta: "2026-12-27" })).toEqual(["s2"]);
    expect(con({ desde: "2026-12-29" })).toEqual(["s2"]);
    expect(con({ desde: "2026-12-28", hasta: "2026-12-28" })).toEqual(["s3", "s2"]);
  });

  it("las guardias pegadas a las vacaciones, en fin de semana o festivo, las cubre", () => {
    // Del lunes 28 al jueves 31: antes, el sábado 26; después, el sábado 2.
    expect(guardiasPegadas(l, borrador({ hasta: "2026-12-31" }))).toEqual([
      "2026-12-26",
      "2027-01-02",
    ]);
  });

  it("solo se guarda lo que sigue dentro de la ausencia y de su guardia", () => {
    const b = borrador({
      suplente: "b1",
      cubre: ["2026-12-30", "2027-02-01"],
      guardias: { "2026-12-28": "s3", "2026-12-29": "s2", "2026-12-30": "s3" },
    });
    expect(datosDelBorrador(l, PERSONAS, b)).toEqual({
      datos: {
        tipo: "vacaciones",
        desde: "2026-12-28",
        hasta: "2026-12-30",
        suplente: null,
        cubre: ["2026-12-30"],
      },
      guardias: { "2026-12-28": "s3" },
    });
  });
});

describe("cirugías del ausente", () => {
  const cx = (
    id: string,
    dia: string,
    inicio: number,
    cirujanoId: string,
    estado = "programada",
  ) => ({
    id,
    cirugiaId: `c${id}`,
    dia,
    inicio,
    duracion: 120,
    sala: "Sala 1",
    salaPropia: true,
    estado: estado as "programada",
    cirujanoId,
    cirujano: "",
    procedimiento: "",
    referencia: "",
  });
  const base = lectura("2026-11-30", "2027-01-03");
  const l = juntarLeido([
    {
      ...base,
      quirofano: {
        ...base.quirofano!,
        cirugias: [
          cx("2", "2026-12-28", 630, "b1"),
          cx("1", "2026-12-28", 480, "b1"),
          cx("3", "2026-12-28", 540, "b2"),
          cx("4", "2026-12-26", 480, "b1", "realizada"),
          cx("5", "2026-12-24", 480, "b1"),
        ],
      },
    },
  ]);
  it("las que faltan por operar, en orden, y quién ya opera a esa hora", () => {
    const suyas = cirugiasPorOperar(l, "b1", { desde: "2026-12-20", hasta: "2026-12-31" });
    expect(suyas.map((c) => c.id)).toEqual(["1", "2"]);
    expect(operaAEsaHora(l, "b2", suyas[0])).toBe(true);
    expect(operaAEsaHora(l, "b2", { ...suyas[0], dia: "2026-12-29" })).toBe(false);
  });
});

describe("cambiar una cirugía de día", () => {
  const turno = (fecha: string, turno: Turno, P: number) =>
    ({
      salaId: "s1",
      fecha,
      turno,
      abierto: true,
      permitidos: null,
      horario: { papel0: P - 30, papel1: P + 390, P, F: P + 360, S: P + 180, L: 360 },
      espacios: [1, 2].map((espacio) => ({
        espacio,
        extra: false,
        cirugia: null,
        prestamo: null,
        bloqueo: null,
        inicioMin: null,
        finMin: null,
      })),
    }) as unknown as LecturaMiServicio["turnos"][number];
  const semana = {
    hoy: "2026-12-28",
    reglas: { espaciosPorTurno: 2, extraSiSobranMin: 90, tiempoSalaMin: 120 },
    turnos: ["2026-12-28", "2026-12-29"].flatMap((d) => [
      turno(d, "matutino", 480),
      turno(d, "vespertino", 900),
    ]),
  } as unknown as LecturaMiServicio;
  const a = (fecha: string, minuto: number) => {
    const r = lugarLibre(semana, fecha, {
      programacionId: "p1",
      salaId: "s1",
      turno: "matutino",
      completo: false,
      duracionMin: 120,
      minuto,
    });
    return "lugar" in r ? r.lugar.turno : r.motivo;
  };
  it("hoy no se pone en un turno que ya empezó", () => {
    expect(a("2026-12-28", 420)).toBe("matutino");
    expect(a("2026-12-28", 780)).toBe("vespertino");
    expect(a("2026-12-28", 1000)).toBe("Los turnos de hoy ya empezaron. Elige otro día.");
    expect(a("2026-12-29", 1000)).toBe("matutino");
  });
});
