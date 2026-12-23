import { describe, expect, it } from "vitest";
import {
  armarTira,
  eventosDeHoy,
  juntarEventos,
  TIPOS_SIN_FUENTE,
  type EventoCalendario,
} from "./evento";
import {
  avisosDeChoque,
  eventosDeAusencias,
  eventosDeCirugias,
  eventosDeSuspensiones,
  nombreProcedimiento,
  SIN_PROCEDIMIENTO,
  type CirugiaFuente,
} from "./fuentes";

// Datos ficticios. Hoy = jueves 17 de diciembre de 2026.
const HOY = "2026-12-17";

function evento(p: Partial<EventoCalendario> & Pick<EventoCalendario, "id">): EventoCalendario {
  return {
    tipo: "aviso",
    origen: "quirofano",
    dia: HOY,
    hasta: p.dia ?? HOY,
    hora: null,
    estado: "alerta",
    etiqueta: p.id,
    rotulo: p.id,
    burbuja: { rotulo: "", lugar: "", titulo: "", lineas: [] },
    enlace: null,
    ...p,
  };
}

function cirugia(p: Partial<CirugiaFuente> & Pick<CirugiaFuente, "id">): CirugiaFuente {
  return {
    cirugia_id: `c-${p.id}`,
    sala: "Sala 3",
    sala_propia: true,
    fecha: HOY,
    inicio_min: 8 * 60,
    duracion_min: 90,
    estado: "programada",
    origen: "piso",
    paciente: "Paciente Prueba",
    procedimiento: "Artroplastia de cadera",
    cirujano_id: "dr-1",
    cirujano: "Dr. Ficticio",
    cama: "12",
    material: null,
    ...p,
  };
}

describe("juntarEventos", () => {
  it("ordena por día, todo el día antes que con hora, y por hora", () => {
    const l = juntarEventos(
      [
        evento({ id: "b", dia: "2026-12-18", hora: { inicio: 600, fin: 660 }, tipo: "cirugia" }),
        evento({ id: "c", hora: { inicio: 540, fin: 600 }, tipo: "cirugia" }),
        evento({ id: "a", hora: { inicio: 480, fin: 540 }, tipo: "cirugia" }),
      ],
      [evento({ id: "guardia", tipo: "guardia" }), evento({ id: "aviso" })],
    );
    expect(l.map((e) => e.id)).toEqual(["guardia", "aviso", "a", "c", "b"]);
  });

  it("de varios días: la barra más larga primero en su día", () => {
    const l = juntarEventos([
      evento({ id: "corta", tipo: "ausencia", dia: HOY, hasta: "2026-12-18" }),
      evento({ id: "larga", tipo: "ausencia", dia: HOY, hasta: "2026-12-24" }),
    ]);
    expect(l.map((e) => e.id)).toEqual(["larga", "corta"]);
  });

  it("un id repetido se queda con el primero; descarta fechas malas", () => {
    const l = juntarEventos(
      [evento({ id: "x", etiqueta: "primero" })],
      [evento({ id: "x", etiqueta: "segundo" }), evento({ id: "mal", dia: "17/12/2026" })],
      null,
      [evento({ id: "al-reves", dia: "2026-12-20", hasta: "2026-12-19" })],
    );
    expect(l).toHaveLength(1);
    expect(l[0].etiqueta).toBe("primero");
  });

  it("los tipos sin fuente (agenda) no los produce ninguna fuente de hoy", () => {
    const l = juntarEventos(
      eventosDeCirugias({ cirugias: [cirugia({ id: "1" })], hoy: HOY, publicados: new Set() }),
      eventosDeAusencias({
        personas: [
          {
            id: "dr-1",
            nombre: "Dr. Ficticio",
            tipo: "medico",
            ausencias: [{ id: "a1", tipo: "vacaciones", desde: HOY, hasta: HOY }],
          },
        ],
        hoy: HOY,
      }),
    );
    expect(l.some((e) => TIPOS_SIN_FUENTE.includes(e.tipo))).toBe(false);
  });
});

describe("eventosDeHoy", () => {
  it("separa lo de todo el día de lo que tiene hora y pone cada cirugía en su sala", () => {
    const eventos = juntarEventos(
      eventosDeCirugias({
        cirugias: [
          cirugia({ id: "1" }),
          cirugia({ id: "2", sala: "Sala 9", sala_propia: false, inicio_min: 600 }),
        ],
        hoy: HOY,
        publicados: new Set([HOY]),
      }),
      [evento({ id: "guardia", tipo: "guardia", carril: "todo_el_dia", estado: "guardia" })],
    );
    const h = eventosDeHoy(eventos, HOY, ["Sala 3", "Sala 4"]);
    expect(h.todoElDia.map((e) => e.id)).toEqual(["guardia"]);
    const porClave = Object.fromEntries(
      h.carriles.map((c) => [c.clave, c.eventos.map((e) => e.id)]),
    );
    expect(porClave["sala:Sala 3"]).toEqual(["cx:1"]);
    expect(porClave["sala:Sala 4"]).toEqual([]);
    expect(porClave["colegiada:Sala 9"]).toEqual(["cx:2"]);
    expect(h.carriles[0].clave).toBe("servicio");
    expect(h.carriles.map((c) => c.clave)).not.toContain("urgencias");
    expect(eventos.find((e) => e.id === "cx:1")?.estado).toBe("programada");
  });
});

describe("eventosDeCirugias, próximos días", () => {
  it("mañana sin liberar, liberada o tentativa, un resumen por día", () => {
    const l = eventosDeCirugias({
      cirugias: [
        cirugia({ id: "m1", fecha: "2026-12-18" }),
        cirugia({ id: "m2", fecha: "2026-12-18" }),
        cirugia({ id: "l1", fecha: "2026-12-21" }),
        cirugia({ id: "x1", fecha: "2026-12-22" }),
      ],
      hoy: HOY,
      publicados: new Set(["2026-12-21"]),
    });
    const dia = (f: string) => l.find((e) => e.id === `cxdia:${f}`);
    expect(dia("2026-12-18")?.estado).toBe("sin_publicar");
    expect(dia("2026-12-18")?.etiqueta).toBe("2 cx");
    expect(dia("2026-12-21")?.estado).toBe("publicada");
    expect(dia("2026-12-22")?.estado).toBe("tentativa");
    // Lo que se lee: «liberada», nunca «publicada»; sin mandar a nadie a publicar.
    expect(dia("2026-12-18")?.rotulo).toBe("Mañana: 2 cirugías, sin liberar");
    expect(dia("2026-12-18")?.burbuja.rotulo).toBe("Sin liberar");
    expect(dia("2026-12-18")?.burbuja.lineas).toHaveLength(2);
    expect(dia("2026-12-21")?.rotulo).toBe("Lunes 21: 1 cirugía, liberada");
    expect(dia("2026-12-21")?.burbuja.rotulo).toBe("Liberada");
    expect(dia("2026-12-22")?.burbuja.lineas.at(-1)).toBe("Se libera el día hábil anterior");
  });

  it("la burbuja del día dice qué se opera, en orden de hora", () => {
    const l = eventosDeCirugias({
      cirugias: [
        cirugia({ id: "b", fecha: "2026-12-18", inicio_min: 600, procedimiento: "Apendicectomía" }),
        cirugia({ id: "a", fecha: "2026-12-18", procedimiento: "RAFI de radio distal" }),
        cirugia({ id: "c", fecha: "2026-12-18", inicio_min: 720, procedimiento: "" }),
      ],
      hoy: HOY,
      publicados: new Set(["2026-12-18"]),
    });
    expect(l[0].burbuja.lineas).toEqual([
      "08:00 · RAFI de radio distal · Cama 12 · Paciente Prueba",
      "10:00 · Apendicectomía · Cama 12 · Paciente Prueba",
      `12:00 · ${SIN_PROCEDIMIENTO} · Cama 12 · Paciente Prueba`,
    ]);
  });
});

describe("qué cirugía es", () => {
  it("la de hoy lleva su procedimiento de título; sin ninguno, lo dice", () => {
    const [con, sin] = eventosDeCirugias({
      cirugias: [cirugia({ id: "1" }), cirugia({ id: "2", inicio_min: 600, procedimiento: "" })],
      hoy: HOY,
      publicados: new Set([HOY]),
    });
    expect(con.burbuja.titulo).toBe("Artroplastia de cadera");
    expect(con.rotulo).toContain("Artroplastia de cadera");
    expect(sin.burbuja.titulo).toBe(SIN_PROCEDIMIENTO);
  });

  it("texto, luego el nombre oficial del código; la lista del servicio solo como último recurso", () => {
    expect(nombreProcedimiento({ texto: " RAFI de tibia ", catalogo: "X", cie9: "Y" })).toBe(
      "RAFI de tibia",
    );
    // Con código, el oficial: nunca el nombre de la lista del servicio.
    expect(
      nombreProcedimiento({ texto: "  ", catalogo: "ATR", cie9: "Reemplazo total de rodilla" }),
    ).toBe("Reemplazo total de rodilla");
    // Solo la entrada de la lista: el oficial del código de esa entrada.
    expect(nombreProcedimiento({ catalogo: "ATR", cie9Lista: "Reemplazo total de rodilla" })).toBe(
      "Reemplazo total de rodilla",
    );
    // La entrada sin código: su nombre, como último recurso.
    expect(nombreProcedimiento({ catalogo: "Artroscopia de rodilla" })).toBe(
      "Artroscopia de rodilla",
    );
    expect(nombreProcedimiento({})).toBe("");
  });
});

describe("armarTira", () => {
  it("14 días desde mañana, con fin de semana y la letra de guardia", () => {
    const t = armarTira([], HOY, { "2026-12-18": "C" });
    expect(t.dias).toHaveLength(14);
    expect(t.dias[0]).toEqual({ fecha: "2026-12-18", finDeSemana: false, guardia: "C" });
    expect(t.dias[1].finDeSemana).toBe(true);
    expect(t.dias[2].finDeSemana).toBe(true);
    expect(t.renglonesEventos).toBe(1);
  });

  it("una ausencia de varios días es una pieza recortada a la tira; las que se enciman van en renglones distintos", () => {
    const t = armarTira(
      juntarEventos([
        evento({
          id: "a",
          tipo: "ausencia",
          fila: "eventos",
          dia: "2026-12-15",
          hasta: "2026-12-20",
        }),
        evento({
          id: "b",
          tipo: "ausencia",
          fila: "eventos",
          dia: "2026-12-19",
          hasta: "2026-12-22",
        }),
        evento({
          id: "c",
          tipo: "ausencia",
          fila: "eventos",
          dia: "2026-12-21",
          hasta: "2027-01-15",
        }),
        evento({ id: "sin-fila", dia: "2026-12-19" }),
      ]),
      HOY,
    );
    const p = Object.fromEntries(t.piezas.map((x) => [x.evento.id, x]));
    expect(p.a).toMatchObject({ desde: 1, hasta: 3, renglon: 0 });
    expect(p.b).toMatchObject({ desde: 2, hasta: 5, renglon: 1 });
    expect(p.c).toMatchObject({ desde: 4, hasta: 14, renglon: 0 });
    expect(p["sin-fila"]).toBeUndefined();
    expect(t.renglonesEventos).toBe(2);
  });
});

describe("avisosDeChoque", () => {
  it("un cirujano ausente con cirugía ese día da un aviso por día", () => {
    const l = avisosDeChoque({
      cirugias: [
        cirugia({ id: "1", fecha: "2026-12-21" }),
        cirugia({ id: "2", fecha: "2026-12-21", inicio_min: 600 }),
        cirugia({ id: "3", fecha: "2026-12-23" }),
        cirugia({ id: "otro", fecha: "2026-12-21", cirujano_id: "dr-2" }),
      ],
      ausencias: [
        { personal_id: "dr-1", desde: "2026-12-21", hasta: "2026-12-22", tipo: "vacaciones" },
      ],
      hoy: HOY,
    });
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({
      id: "aviso-ausente:2026-12-21",
      fila: "avisos",
      estado: "alerta",
    });
    expect(l[0].burbuja.lineas).toHaveLength(2);
    expect(l[0].burbuja.titulo).toContain("Dr. Ficticio");
  });

  it("hoy el aviso va en la banda de todo el día; una realizada no choca", () => {
    const l = avisosDeChoque({
      cirugias: [
        cirugia({ id: "1" }),
        cirugia({ id: "2", estado: "realizada", fecha: "2026-12-18" }),
      ],
      ausencias: [{ personal_id: "dr-1", desde: HOY, hasta: "2026-12-18", tipo: "incapacidad" }],
      hoy: HOY,
    });
    expect(l.map((e) => e.id)).toEqual([`aviso-ausente:${HOY}`]);
    expect(l[0].carril).toBe("todo_el_dia");
  });
});

describe("eventosDeSuspensiones", () => {
  const base = {
    cirugia_id: "c-1",
    causa: "Falta de material",
    detalle: "Prótesis sin existencia",
    inicio: "08:00",
    fin: "10:00",
    sala: "Sala 3",
    paciente: "Paciente Prueba",
    procedimiento: "Artroplastia de cadera",
    cama: "12",
    registrada_en: "2026-12-17T13:00:00Z",
  };

  it("la suspendida sale tachada en su sala y a su hora, con el motivo en la burbuja", () => {
    const [e] = eventosDeSuspensiones([{ ...base, id: "s1", tipo: "suspendida", fecha: HOY }], HOY);
    expect(e).toMatchObject({
      tachado: true,
      estado: "suspendida",
      carril: "sala",
      sala: "Sala 3",
      hora: { inicio: 480, fin: 600 },
    });
    expect(e.burbuja.nota?.texto).toBe("Falta de material · Prótesis sin existencia");
  });

  it("las de días pasados no se pintan; una cancelada sin hora va en todo el día", () => {
    const l = eventosDeSuspensiones(
      [
        { ...base, id: "vieja", tipo: "suspendida", fecha: "2026-12-16" },
        { ...base, id: "c", tipo: "cancelada", fecha: HOY, inicio: null, fin: null },
      ],
      HOY,
    );
    expect(l.map((e) => e.id)).toEqual(["susp:c"]);
    expect(l[0]).toMatchObject({
      estado: "cancelada",
      carril: "todo_el_dia",
      hora: null,
      tachado: true,
    });
  });
});
