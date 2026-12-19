import { describe, expect, it } from "vitest";
import { HORARIO_DE_FABRICA, aMinutos } from "@/lib/dominio/quirofano/mesa/horario";
import type { ItemCola, LecturaMesa, TurnoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { horasCortas, puedePonerEn, rangoSemana, revisarLugar } from "./util";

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
