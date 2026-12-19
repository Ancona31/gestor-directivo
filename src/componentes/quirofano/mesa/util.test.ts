import { describe, expect, it } from "vitest";
import { HORARIO_DE_FABRICA, aMinutos } from "@/lib/dominio/quirofano/mesa/horario";
import type { ItemCola, LecturaMesa, TurnoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { anchoDeTurno, horasCortas, puedePonerEn, rangoSemana, revisarLugar } from "./util";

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

describe("textos", () => {
  it("horas cortas y rango de la semana", () => {
    expect(horasCortas(h)).toBe("08–13:30");
    expect(rangoSemana("2026-12-28", "2027-01-03")).toBe("28 dic–3 ene");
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
