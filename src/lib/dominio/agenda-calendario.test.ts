import { describe, expect, it } from "vitest";
import type { Agenda, AusenciaAgenda } from "./agenda";
import {
  acomodarPorHora,
  barrasDeLaSemana,
  columnasDelDia,
  cuentaDeGuardia,
  diaDelCalendario,
  diaVacio,
  duracionesDesde,
  entroALaGuardia,
  estadoCirugia,
  fechaValida,
  habilesDe,
  horarioEvento,
  horasDeRejilla,
  itemsDelDia,
  motivoAusencia,
  moverFecha,
  nombreBreve,
  nombreEvento,
  periodoDeLectura,
  periodoDeVista,
  renglonesDeCelda,
  sinSuplente,
  textoDelAl,
  textoDuracion,
  textoFaltan,
  textoMinuto,
  tituloPeriodo,
  TODAS_LAS_CAPAS,
  vistaValida,
  type Calendario,
  type CirugiaCalendario,
} from "./agenda-calendario";
import { DIAS_MAXIMOS_AGENDA } from "./agenda";
import { diasEntre, sumarDias } from "./quirofano/dia";

const HOY = "2026-12-26";
const JEFE = { esJefe: true, hoy: HOY, minuto: 600 };
const OTRO = { esJefe: false, hoy: HOY, minuto: 600 };

const ausencia = (
  id: string,
  desde: string,
  hasta: string,
  extra: Partial<AusenciaAgenda> = {},
): AusenciaAgenda => ({
  id,
  persona: { id: `p-${id}`, nombre: "Dra. Nora Ficción Rey", tipo: "medico_base" },
  desde,
  hasta,
  tipo: "vacaciones",
  suplente: null,
  ...extra,
});
const residente = { id: "r1", nombre: "Mar Ficticio Sol", tipo: "residente" as const };

const cirugia = (id: string, extra: Partial<CirugiaCalendario> = {}): CirugiaCalendario => ({
  id,
  cirugiaId: `c-${id}`,
  dia: "2026-12-28",
  inicio: 480,
  duracion: 120,
  sala: "Sala 1",
  salaPropia: true,
  estado: "programada",
  cirujanoId: "p-a",
  cirujano: "Dra. Nora Ficción Rey",
  procedimiento: "Clavo de fémur",
  referencia: "Cama 302",
  ...extra,
});

const calendario = (
  agenda: Partial<Agenda> = {},
  quirofano: Partial<NonNullable<Calendario["quirofano"]>> | null = {},
): Calendario => ({
  agenda: {
    desde: "2026-11-30",
    hasta: "2027-01-03",
    hoy: HOY,
    ausencias: [],
    eventos: [],
    guardias: [],
    sin_vacaciones: [],
    ...agenda,
  },
  quirofano: quirofano && { cirugias: [], festivos: {}, salas: ["Sala 1"], ...quirofano },
});

describe("periodos", () => {
  it("un mes se lee en semanas completas y siempre cabe en una lectura", () => {
    expect(periodoDeLectura("2026-12-26")).toEqual({ desde: "2026-11-30", hasta: "2027-01-03" });
    for (let f = "2026-01-15"; f < "2029-01-01"; f = sumarDias(f, 28)) {
      const p = periodoDeLectura(f);
      expect(diasEntre(p.desde, p.hasta)).toBeLessThanOrEqual(DIAS_MAXIMOS_AGENDA);
      const semana = periodoDeVista("semana", f);
      expect(semana.desde >= p.desde && semana.hasta <= p.hasta).toBe(true);
    }
  });

  it("‹ y › mueven un día, una semana o un mes, sin saltarse los meses cortos", () => {
    expect(moverFecha("dia", "2026-12-31", 1)).toBe("2027-01-01");
    expect(moverFecha("semana", "2027-01-01", -1)).toBe("2026-12-25");
    expect(moverFecha("mes", "2027-01-31", 1)).toBe("2027-02-01");
    expect(moverFecha("mes", "2027-01-31", -1)).toBe("2026-12-01");
  });

  it("los títulos y los rangos dicen el mes una vez si es el mismo", () => {
    expect(tituloPeriodo("mes", HOY)).toBe("Diciembre 2026");
    expect(tituloPeriodo("semana", HOY)).toBe("21 al 27 dic 2026");
    expect(tituloPeriodo("semana", "2026-12-30")).toBe("28 dic al 3 ene 2027");
    expect(tituloPeriodo("dia", HOY)).toBe("Sáb 26 dic 2026");
    expect(textoDelAl(HOY, HOY)).toBe("solo el 26 dic");
    expect(textoDelAl("2026-12-21", "2026-12-31")).toBe("del 21 al 31 dic");
    expect(textoDelAl("2026-12-21", "2027-01-04")).toBe("del 21 dic al 4 ene");
  });

  it("de la dirección solo se acepta una vista y un día de verdad", () => {
    expect(vistaValida("semana")).toBe("semana");
    expect(vistaValida("año")).toBeNull();
    expect(fechaValida("2027-02-29")).toBeNull();
    expect(fechaValida(["2027-02-28"])).toBeNull();
    expect(fechaValida("2027-02-28")).toBe("2027-02-28");
  });
});

describe("lo de cada día", () => {
  const c = calendario(
    {
      ausencias: [ausencia("a", "2026-12-28", "2026-12-31")],
      eventos: [
        {
          id: "e",
          serie: "2026-12-07",
          tipo: "sesion",
          nombre: null,
          dia: "2026-12-28",
          hora: "07:00",
          duracion: 60,
          semanal: true,
        },
      ],
    },
    {
      cirugias: [
        cirugia("1"),
        cirugia("2", { cirujanoId: "p-otro", inicio: 600 }),
        cirugia("3", { estado: "realizada" }),
      ],
      festivos: { "2026-12-25": "Navidad" },
    },
  );

  it("solo al jefe se le aparta la cirugía de un médico ausente; una ya hecha, no", () => {
    const jefe = diaDelCalendario(c, TODAS_LAS_CAPAS, JEFE, "2026-12-28");
    expect(jefe.alertas.map((x) => x.id)).toEqual(["1"]);
    expect(jefe.cirugias.map((x) => x.id)).toEqual(["3", "2"]);
    const otro = diaDelCalendario(c, TODAS_LAS_CAPAS, OTRO, "2026-12-28");
    expect(otro.alertas).toEqual([]);
    expect(otro.cirugias).toHaveLength(3);
  });

  it("una capa apagada no deja nada suyo", () => {
    const sin = diaDelCalendario(
      c,
      { ...TODAS_LAS_CAPAS, cirugias: false, ausencias: false, eventos: false },
      JEFE,
      "2026-12-28",
    );
    expect(diaVacio(sin)).toBe(true);
    expect(diaDelCalendario(c, TODAS_LAS_CAPAS, JEFE, "2026-12-25").festivo).toBe("Navidad");
    expect(
      diaDelCalendario(c, { ...TODAS_LAS_CAPAS, festivos: false }, JEFE, "2026-12-25").festivo,
    ).toBeNull();
  });

  it("sin la lectura de Quirófano, lo demás se ve igual", () => {
    const d = diaDelCalendario(calendario(c.agenda, null), TODAS_LAS_CAPAS, JEFE, "2026-12-28");
    expect(d.eventos).toHaveLength(1);
    expect(d.ausencias).toHaveLength(1);
    expect(habilesDe(calendario({}, null), { desde: HOY, hasta: HOY })).toBeNull();
  });

  it("«sin suplente»: solo el jefe, solo médicos de base y mientras no termine", () => {
    const a = ausencia("a", "2026-12-21", HOY);
    expect(sinSuplente(a, JEFE)).toBe(true);
    expect(sinSuplente(a, OTRO)).toBe(false);
    expect(sinSuplente({ ...a, hasta: "2026-12-25" }, JEFE)).toBe(false);
    expect(sinSuplente({ ...a, persona: residente }, JEFE)).toBe(false);
    expect(sinSuplente({ ...a, suplente: { id: "x", nombre: "Dr. X" } }, JEFE)).toBe(false);
  });

  it("sin tipo, la ausencia dice «Ausente»", () => {
    expect(motivoAusencia({ tipo: null })).toBe("Ausente");
    expect(motivoAusencia({ tipo: "vacaciones" })).toBe("Vacaciones");
  });

  it("la guardia cuenta al suplente entre los que están", () => {
    const r = (nombre: string) => ({ id: nombre, nombre, grado: "R3" });
    const g = {
      dia: HOY,
      guardia: { id: "g", nombre: "A" },
      cubren: [r("Mar Uno"), r("Sol Dos")],
      faltan: [{ ...r("Luz Tres"), hasta: HOY }],
      suplente: null,
    };
    expect(cuentaDeGuardia(g)).toEqual({ estan: 2, total: 3 });
    expect(textoFaltan(g)).toBe("Falta: Luz Tres");
    const con = { ...g, suplente: r("Río Cuatro") };
    expect(cuentaDeGuardia(con)).toEqual({ estan: 3, total: 3 });
    expect(textoFaltan(con)).toBe("Falta: Luz Tres · suple Río Cuatro");
  });

  it("los días hábiles se cuentan solo si se leyeron todos los festivos del tramo", () => {
    const f = calendario({}, { festivos: { "2026-12-25": "Navidad" } });
    expect(habilesDe(f, { desde: "2026-12-21", hasta: "2026-12-31" })).toBe(8);
    expect(habilesDe(f, { desde: "2026-12-21", hasta: "2027-01-04" })).toBeNull();
  });

  it("una cirugía pasada que nadie cerró no sale como realizada", () => {
    const texto = (extra: Partial<CirugiaCalendario>, mirada = JEFE) =>
      estadoCirugia(cirugia("x", extra), mirada).texto;
    expect(texto({ dia: "2026-12-24" })).toBe("Sin cerrar");
    expect(texto({ dia: HOY })).toBe("Por operar");
    expect(texto({ dia: HOY, estado: "propuesta" })).toBe("Tentativa");
    expect(texto({ dia: "2026-12-24", estado: "propuesta" })).toBe("Tentativa");
    expect(texto({ dia: HOY, estado: "realizada" })).toBe("Realizada");
  });

  it("de madrugada, la cirugía del día anterior sigue viva hasta que termina", () => {
    const ayer = sumarDias(HOY, -1);
    const deLaUna = cirugia("x", { dia: ayer, inicio: 1500, duracion: 60 });
    const enSala = cirugia("y", { dia: ayer, inicio: 1380, duracion: 90 });
    const c = calendario(
      { ausencias: [ausencia("a", ayer, ayer)] },
      { cirugias: [deLaUna, enSala] },
    );
    const alertas = (minuto: number | null) =>
      diaDelCalendario(c, TODAS_LAS_CAPAS, { ...JEFE, minuto }, ayer).alertas.map((x) => x.id);
    for (const minuto of [null, 10])
      for (const x of [deLaUna, enSala])
        expect(estadoCirugia(x, { hoy: HOY, minuto }).texto).toBe("Por operar");
    expect(alertas(10).sort()).toEqual(["x", "y"]);
    expect(alertas(30)).toEqual(["x"]);
    expect(estadoCirugia(deLaUna, { hoy: HOY, minuto: 120 }).texto).toBe("Sin cerrar");
    expect(alertas(120)).toEqual([]);
  });

  it("nombres cortos y de eventos", () => {
    expect(nombreBreve("Dra. Nora Ficción Rey")).toBe("Dra. Ficción");
    expect(nombreBreve("Mar Ficticio Sol")).toBe("Mar Ficticio");
    expect(nombreBreve("José Luis Ficticio Sol")).toBe("José Ficticio");
    expect(nombreBreve("Uno")).toBe("Uno");
    expect(nombreEvento({ tipo: "clase", nombre: null })).toBe("Clase de residentes");
    expect(nombreEvento({ tipo: "clase", nombre: null }, true)).toBe("Clase");
    expect(nombreEvento({ tipo: "otro", nombre: "Visita" }, true)).toBe("Visita");
  });
});

describe("barras de varios días", () => {
  const LUNES = "2026-12-21";

  it("se recortan a la semana, dicen si siguen y no se enciman", () => {
    const c = calendario({
      ausencias: [
        ausencia("larga", "2026-12-14", "2027-01-08"),
        ausencia("corta", "2026-12-22", "2026-12-23"),
        ausencia("fuera", "2026-12-28", "2026-12-30"),
        ausencia("luego", "2026-12-24", "2026-12-24"),
        ausencia("res", "2026-12-21", "2026-12-21", { persona: residente }),
      ],
      sin_vacaciones: [{ id: "f", desde: "2026-12-25", hasta: "2026-12-27", motivo: null }],
    });
    const b = barrasDeLaSemana(c, TODAS_LAS_CAPAS, LUNES).map((x) => ({
      id: x.barra.tipo === "ausencia" ? x.barra.ausencia.id : x.barra.fechas.id,
      ...x,
    }));
    expect(b.map((x) => [x.id, x.de, x.a, x.carril, x.viene, x.sigue])).toEqual([
      ["f", 4, 6, 0, false, false],
      ["larga", 0, 6, 1, true, true],
      ["corta", 1, 2, 0, false, false],
      ["luego", 3, 3, 0, false, false],
      ["res", 0, 0, 0, false, false],
    ]);
    expect(barrasDeLaSemana(c, { ...TODAS_LAS_CAPAS, ausencias: false }, LUNES)).toEqual([]);
  });

  it("en una celda, lo que no cabe se cuenta en «+n» y nada desaparece", () => {
    const n = (k: number) =>
      barrasDeLaSemana(
        calendario({
          ausencias: Array.from({ length: k }, (_, i) => ausencia(`${i}`, LUNES, LUNES)),
        }),
        TODAS_LAS_CAPAS,
        LUNES,
      );
    expect(renglonesDeCelda(n(1), 0, 4)).toEqual({
      renglones: [1, 2, 3, 4],
      ocultas: 0,
      renglonMas: null,
    });
    expect(renglonesDeCelda(n(1), 0, 5)).toEqual({
      renglones: [1, 2, 3],
      ocultas: 2,
      renglonMas: 4,
    });
    for (let barras = 0; barras < 8; barras++)
      for (let pastillas = 0; pastillas < 8; pastillas++) {
        const r = renglonesDeCelda(n(barras), 0, pastillas);
        expect(Math.min(barras, 3) + r.renglones.length + r.ocultas).toBe(barras + pastillas);
        const usados = [...r.renglones, ...(r.renglonMas === null ? [] : [r.renglonMas])];
        expect(new Set(usados).size).toBe(usados.length);
        expect(usados.every((x) => x >= Math.min(barras, 3) && x < 5)).toBe(true);
        expect(r.ocultas > 0).toBe(r.renglonMas !== null);
      }
  });
});

describe("por hora", () => {
  const c = calendario(
    {
      eventos: [
        {
          id: "e",
          serie: HOY,
          tipo: "junta",
          nombre: null,
          dia: "2026-12-28",
          hora: "09:00",
          duracion: 60,
          semanal: false,
        },
      ],
    },
    {
      cirugias: [
        cirugia("1"),
        cirugia("2", { sala: "Colegiada 4", inicio: 540, duracion: 60 }),
        cirugia("3", { inicio: 600 }),
        cirugia("4", { inicio: 1500, duracion: 60 }),
      ],
    },
  );
  const d = diaDelCalendario(c, TODAS_LAS_CAPAS, OTRO, "2026-12-28");

  it("los que se enciman se reparten el ancho; el siguiente vuelve a tenerlo todo", () => {
    const b = acomodarPorHora(itemsDelDia(d));
    expect(b.map((x) => [x.inicio, x.fin, x.columna, x.columnas])).toEqual([
      [480, 600, 0, 3],
      [540, 600, 1, 3],
      [540, 600, 2, 3],
      [600, 720, 0, 1],
      [1500, 1560, 0, 1],
    ]);
    // La de la madrugada es de este día quirúrgico: la rejilla se alarga hasta alcanzarla.
    expect(horasDeRejilla(b)).toEqual({ de: 7, a: 26 });
    expect(horasDeRejilla([])).toEqual({ de: 7, a: 20 });
    expect(textoMinuto(1500)).toBe("01:00");
  });

  it("Día tiene las salas del servicio, las otras donde opera y los eventos", () => {
    expect(columnasDelDia(c, TODAS_LAS_CAPAS, d).map((x) => [x.titulo, x.items.length])).toEqual([
      ["Sala 1", 3],
      ["Colegiada 4", 1],
      ["Eventos", 1],
    ]);
    const sin = { ...TODAS_LAS_CAPAS, cirugias: false, eventos: false };
    expect(columnasDelDia(c, sin, diaDelCalendario(c, sin, OTRO, "2026-12-28"))).toEqual([
      { titulo: "Eventos", items: [] },
    ]);
  });
});

describe("el detalle de una guardia que ya pasó", () => {
  it("dice quién llegó después y desde cuándo", () => {
    expect(entroALaGuardia("2026-12-26")).toBe("Entró a la guardia el 26 dic");
  });
});

describe("cuánto dura un evento", () => {
  it("se dice con palabras y con su horario", () => {
    expect([30, 60, 90, 150].map(textoDuracion)).toEqual([
      "30 min",
      "1 h",
      "1 h 30 min",
      "2 h 30 min",
    ]);
    expect(horarioEvento({ hora: "23:00", duracion: 60 })).toBe("23:00 a 00:00");
  });

  it("no pasa de medianoche, y conserva la que ya tenía", () => {
    expect(duracionesDesde("22:30", 60)).toEqual([30, 60, 90]);
    expect(duracionesDesde("08:00", 45).slice(0, 3)).toEqual([30, 45, 60]);
    expect(duracionesDesde("08:00", 60).at(-1)).toBe(720);
  });

  it("su nombre; sin él, el de su tipo", () => {
    expect(nombreEvento({ tipo: "junta", nombre: "Presupuesto" })).toBe("Presupuesto");
    expect(nombreEvento({ tipo: "junta", nombre: null })).toBe("Junta");
    expect(nombreEvento({ tipo: "otro", nombre: null })).toBe("Otro");
  });

  it("en la rejilla ocupa lo que dura", () => {
    const evento = (id: string, hora: string, duracion: number) => ({
      tipo: "evento" as const,
      evento: {
        id,
        serie: "2026-12-28",
        tipo: "junta" as const,
        nombre: null,
        dia: "2026-12-28",
        hora,
        duracion,
        semanal: false,
      },
    });
    const [larga, corta] = acomodarPorHora([evento("1", "08:00", 180), evento("2", "11:00", 30)]);
    expect([larga.fin, corta.inicio, corta.fin]).toEqual([660, 660, 690]);
    expect([larga.columnas, corta.columnas]).toEqual([1, 1]);
  });
});
