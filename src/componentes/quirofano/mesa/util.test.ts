import { libresEnLaMesa } from "@/lib/dominio/quirofano/mesa/contadores";
import { describe, expect, it } from "vitest";
import { HORARIO_DE_FABRICA, aMinutos } from "@/lib/dominio/quirofano/mesa/horario";
import type {
  CirugiaMesa,
  ItemCola,
  LecturaMesa,
  TurnoMesa,
} from "@/lib/dominio/quirofano/mesa/tipos";
import {
  anchoDeTurno,
  evaluarSoltar,
  horasCortas,
  MOTIVO_JUNTA,
  MOTIVO_SALA_PROPIA,
  porQueNoAparta,
  puedeMover,
  puedePonerEn,
  rangoSemana,
  revisarLugar,
} from "./util";

const h = aMinutos(HORARIO_DE_FABRICA.matutino);
const turno = (espacios: TurnoMesa["espacios"] = []): TurnoMesa => ({
  salaId: "s1",
  fecha: "2027-01-11",
  turno: "matutino",
  jornada: "entre_semana",
  abierto: true,
  soloServicioHospitalId: null,
  permitidos: null,
  horario: h,
  espacios,
  extraLibre: null,
  turnoCompleto: false,
  quedanMin: h.L,
});
const lectura = (rol: LecturaMesa["rol"], fase: LecturaMesa["fase"] = "carga"): LecturaMesa =>
  ({
    lunes: "2027-01-11",
    dias: [],
    fase,
    ciclo: {
      id: "c",
      version: 1,
      juntaEn: "",
      limiteEn: "",
      cerradaEn: null,
      desde: "2027-01-11",
      hasta: "2027-01-17",
    },
    rol,
    miServicioHospitalId: "uro",
    reglas: { espaciosPorTurno: 2, extraSiSobranMin: 180 },
    salas: [],
    turnos: [],
    servicios: [],
    fueraDeTurno: [],
    peticiones: [],
    porAutorizar: 0,
    presentes: 0,
    generadoEn: "",
  }) as LecturaMesa;
const item = { servicioHospitalId: "uro" } as ItemCola;

describe("revisarLugar (la suma y el espacio, como la base)", () => {
  it("caso 2: 120 en el espacio 2 de un matutino vacío → 10:00–11:59", () => {
    const r = revisarLugar(lectura("jefe"), turno(), 2, {
      tipo: "cola",
      item,
      duracionMin: 120,
      completo: false,
    });
    expect(r).toMatchObject({ valido: true, cabe: true, inicioMin: 600, terminaMin: 720 });
  });
  it("no cabe: terminaría después del fin aprovechable", () => {
    const r = revisarLugar(lectura("jefe"), turno(), 1, {
      tipo: "cola",
      item,
      duracionMin: 360,
      completo: false,
    });
    expect(r.cabe).toBe(false);
    expect(r.terminaMin).toBe(480 + 360);
  });
  it("la sala que no admite al servicio no es lugar válido", () => {
    const t = { ...turno(), permitidos: ["cg"] };
    expect(
      revisarLugar(lectura("jefe"), t, 1, { tipo: "cola", item, duracionMin: 60, completo: false })
        .valido,
    ).toBe(false);
  });
});

describe("turno completo (correcciones de Ángel, 19-dic)", () => {
  const cg = {
    espacio: 1,
    extra: false,
    cirugia: {
      programacionId: "p1",
      servicioHospitalId: "cg",
      duracionMin: 60,
      inicioMin: 480,
      finMin: 540,
      turnoCompleto: false,
      espacio: 1,
    },
    bloqueo: null,
    inicioMin: 480,
    finMin: 540,
  } as unknown as TurnoMesa["espacios"][number];
  it("en un turno vacío ocupa todo el turno desde la primera cirugía", () => {
    const r = revisarLugar(lectura("jefe"), turno(), 2, {
      tipo: "cola",
      item,
      duracionMin: 210,
      completo: true,
    });
    expect(r).toMatchObject({ valido: true, cabe: true, inicioMin: 480, terminaMin: 690 });
  });
  it("con otra cirugía en el turno no se ofrece y dice por qué", () => {
    const r = revisarLugar(lectura("moderador"), turno([cg]), 2, {
      tipo: "cola",
      item,
      duracionMin: 210,
      completo: true,
    });
    expect(r).toMatchObject({ valido: false, motivo: "Turno completo: solo con el turno vacío" });
  });
  it("1186: la sala fija de otro servicio con chips en «Todos» sí admite el turno completo", () => {
    const t = { ...turno(), soloServicioHospitalId: "tyo" };
    expect(
      revisarLugar(lectura("jefe"), t, 1, { tipo: "cola", item, duracionMin: 210, completo: true })
        .valido,
    ).toBe(true);
    expect(puedePonerEn(lectura("jefe"), t, "2027-01-01").ok).toBe(true);
  });
  it("convertir la ya colocada: ella misma no cuenta como «otra del turno»", () => {
    const suya = { ...cg, cirugia: { ...cg.cirugia!, servicioHospitalId: "uro" } };
    const r = revisarLugar(lectura("jefe"), turno([suya]), 1, {
      tipo: "mover",
      cirugia: suya.cirugia!,
      completo: true,
    });
    expect(r.valido).toBe(true);
  });
});

describe("puedePonerEn", () => {
  it("el jefe aparta en la carga; durante la junta acomoda el moderador", () => {
    expect(puedePonerEn(lectura("jefe"), turno(), "2027-01-01").ok).toBe(true);
    expect(puedePonerEn(lectura("jefe", "en_sesion"), turno(), "2027-01-01").ok).toBe(false);
    expect(puedePonerEn(lectura("moderador", "en_sesion"), turno(), "2027-01-01").ok).toBe(true);
  });
  it("lo que ya pasó no se aparta", () => {
    expect(puedePonerEn(lectura("moderador"), turno(), "2027-01-12").ok).toBe(false);
  });
});

describe("S4 · sala propia, prestado, ofrecido y junta (puedePonerEn por espacio)", () => {
  const prestado = (espacio: number) =>
    ({
      espacio,
      extra: false,
      cirugia: null,
      bloqueo: null,
      inicioMin: null,
      finMin: null,
      prestamo: {
        id: "k",
        servicioHospitalId: "tyo",
        completo: false,
        tomado: false,
        reservaMin: 120,
      },
    }) as unknown as TurnoMesa["espacios"][number];
  const propia = (extra: Partial<TurnoMesa> = {}) =>
    ({
      ...turno(),
      permitidos: ["tyo"],
      propiaDe: "tyo",
      espacios: [
        { espacio: 1, extra: false, cirugia: null, bloqueo: null, inicioMin: null, finMin: null },
        prestado(2),
      ],
      ...extra,
    }) as TurnoMesa;
  const conServicios = (l: ReturnType<typeof lectura>, mi: string | null = "cg") => ({
    ...l,
    miServicioHospitalId: mi,
    servicios: [
      {
        id: "tyo",
        abreviatura: "TyO",
        nombre: "Ortopedia",
        color: 1,
        icono: null,
        opera: true,
        respondeCompromisos: false,
      },
    ],
  });
  it("lo prestado: «+» para cualquier servicio; lo no prestado, candado de su dueño", () => {
    const l = conServicios(lectura("jefe"));
    expect(puedePonerEn(l, propia(), "2027-01-01", 2)).toMatchObject({
      ok: true,
      clase: "prestado",
    });
    expect(puedePonerEn(l, propia(), "2027-01-01", 1)).toMatchObject({
      ok: false,
      clase: "propia",
      motivo: "Sala propia de TyO: solo la usa TyO",
    });
  });
  it("el dueño no aparta ahí: va a Mi servicio", () => {
    const l = conServicios(lectura("jefe"), "tyo");
    expect(puedePonerEn(l, propia(), "2027-01-01", 2).motivo).toBe(MOTIVO_SALA_PROPIA);
  });
  it("ofrecido: candado antes de la junta; en la junta, solo el moderador", () => {
    const antes = propia({ ofrecido: true, ofrecidoAbierto: false });
    expect(puedePonerEn(conServicios(lectura("jefe")), antes, "2027-01-01", 1).motivo).toBe(
      "TyO lo ofrece: aparece con «+» al iniciar la junta",
    );
    const junta = propia({ ofrecido: true, ofrecidoAbierto: true });
    const jefe = conServicios(lectura("jefe", "en_sesion"));
    const r = puedePonerEn(jefe, junta, "2027-01-01", 1);
    expect(r.ok).toBe(false);
    expect(porQueNoAparta(jefe, r.motivo)).toBe(MOTIVO_JUNTA);
    expect(
      puedePonerEn(conServicios(lectura("moderador", "en_sesion")), junta, "2027-01-01", 1).ok,
    ).toBe(true);
  });
  it("lo prestado de otro espacio reserva su tiempo de sala en la suma", () => {
    const t = propia({ ofrecidoAbierto: true });
    const r = revisarLugar(conServicios(lectura("jefe")), t, 1, {
      tipo: "cola",
      item,
      duracionMin: 240,
      completo: false,
    });
    // 240 + 120 reservados = 360 > 330 aprovechables.
    expect(r.cabe).toBe(false);
  });
});

describe("textos", () => {
  it("horas cortas y rango de la semana", () => {
    expect(horasCortas(h)).toBe("08–13:30");
    // En un solo renglón: con espacios y guion que no cortan.
    expect(rangoSemana("2026-12-28", "2027-01-03")).toBe("28\u00a0dic\u2060–\u20603\u00a0ene");
    expect(rangoSemana("2027-01-11", "2027-01-17")).toBe("11\u2060–\u206017\u00a0ene");
  });
});

describe("anchoDeTurno: días enteros en Semana", () => {
  const medidas = { g: 8, sw: 108, dg: 10, min: 94, max: 170 };
  const dias = (visible: number) => {
    const tw = anchoDeTurno(visible, 7, medidas);
    const d = 3 * tw + medidas.dg;
    return { tw, n: Math.floor((visible - medidas.g - medidas.sw - 2) / d), d };
  };
  it("reparte el ancho en días enteros con la misma medida", () => {
    for (const visible of [600, 729, 1000, 1150, 1290, 1460, 1800]) {
      const { tw, n, d } = dias(visible);
      expect(tw).toBeGreaterThanOrEqual(medidas.min);
      // Los n días llenan lo visible: el siguiente no asoma (sobra menos que el hueco entre días).
      const sobra = visible - medidas.g - medidas.sw - n * d;
      if (n < 7) expect(sobra).toBeLessThan(medidas.dg + 3);
      expect(sobra).toBeGreaterThanOrEqual(0);
    }
  });
  it("laptop ≈ 3 días, plegable ≈ 2, proyector ≈ 5", () => {
    expect(dias(1277).n).toBe(3);
    expect(dias(729).n).toBe(2);
    expect(dias(1585).n).toBe(5);
  });
  it("nunca menos del mínimo legible ni más del máximo", () => {
    expect(anchoDeTurno(300, 7, medidas)).toBe(94);
    expect(anchoDeTurno(5000, 7, medidas)).toBe(170);
  });
});

describe("arrastrar en la mesa: las reglas de siempre", () => {
  const c = {
    programacionId: "p1",
    servicioHospitalId: "uro",
    salaId: "s1",
    fecha: "2027-01-11",
    turno: "matutino",
    espacio: 1,
    duracionMin: 120,
    estado: "apartado",
    porAutorizar: null,
    turnoCompleto: false,
    protocolo: { completo: true },
  } as unknown as CirugiaMesa;
  const hoy = "2027-01-04";
  const con = (x: CirugiaMesa, espacio = 1): TurnoMesa["espacios"][number] => ({
    espacio,
    extra: false,
    cirugia: x,
    bloqueo: null,
    inicioMin: null,
    finMin: null,
  });
  const libre = (espacio: number) => ({ ...con(c, espacio), cirugia: null });

  it("solo se agarra lo que esa persona puede mover", () => {
    expect(puedeMover(lectura("jefe"), c, turno(), hoy)).toBe(true);
    expect(puedeMover(lectura("moderador"), c, turno(), hoy)).toBe(true);
    expect(puedeMover(lectura("jefe"), { ...c, servicioHospitalId: "cg" }, turno(), hoy)).toBe(
      false,
    );
    expect(puedeMover(lectura("lector"), c, turno(), hoy)).toBe(false);
    expect(puedeMover(lectura("jefe", "en_sesion"), c, turno(), hoy)).toBe(false);
    expect(puedeMover(lectura("moderador", "en_sesion"), c, turno(), hoy)).toBe(true);
    expect(puedeMover(lectura("jefe", "cerrada"), c, turno(), hoy)).toBe(true);
    expect(puedeMover(lectura("jefe"), c, turno(), "2027-01-12")).toBe(false);
    expect(puedeMover(lectura("jefe"), { ...c, porAutorizar: "mover" }, turno(), hoy)).toBe(false);
    expect(puedeMover(lectura("moderador"), c, { propiaDe: "uro" }, hoy)).toBe(false);
    // Ya operada, tampoco: la base no la mueve.
    expect(puedeMover(lectura("moderador"), { ...c, operada: true }, turno(), hoy)).toBe(false);
  });

  it("dice si cabe o por qué no", () => {
    const x = { tipo: "mover" as const, cirugia: c, completo: false };
    const otra = { ...c, programacionId: "p2", duracionMin: 270 } as CirugiaMesa;
    const lleno = turno([con(otra), libre(2)]);
    const ev = (l: LecturaMesa, t: TurnoMesa | undefined, e: number) =>
      evaluarSoltar(l, t, e, x, hoy);
    expect(ev(lectura("jefe"), turno([libre(1), libre(2)]), 1)).toEqual({
      ok: true,
      mensaje: "Cabe · 08:00–09:59",
    });
    expect(ev(lectura("jefe", "cerrada"), turno([libre(1), libre(2)]), 1).mensaje).toContain(
      "quedará por autorizar",
    );
    expect(ev(lectura("moderador", "cerrada"), turno([libre(1), libre(2)]), 1).mensaje).toBe(
      "Cabe · 08:00–09:59",
    );
    expect(ev(lectura("jefe"), lleno, 1).mensaje).toBe("Ese espacio ya está ocupado");
    expect(ev(lectura("jefe"), lleno, 2)).toMatchObject({ ok: false });
    expect(ev(lectura("jefe"), lleno, 2).mensaje).toMatch(/^No cabe: terminaría/);
    expect(ev(lectura("moderador"), lleno, 2)).toMatchObject({ ok: true });
    expect(ev(lectura("jefe"), turno([con(c), libre(2)]), 1).mensaje).toBe("Aquí está ahora");
    expect(ev(lectura("jefe"), undefined, 1).mensaje).toBe("La sala no abre ese turno");
  });

  it("sin minutos no quedan libres", () => {
    const t = { ...turno([con(c), libre(2)]), quedanMin: 0 };
    expect(libresEnLaMesa(t, 2)).toBe(0);
    expect(libresEnLaMesa({ ...t, quedanMin: 30 }, 2)).toBe(1);
  });
});
