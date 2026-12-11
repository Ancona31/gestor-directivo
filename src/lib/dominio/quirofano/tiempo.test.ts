import { describe, expect, it } from "vitest";
import {
  cabeEnTurno,
  diaQuirurgico,
  duracionCorta,
  duracionLarga,
  horaDeMinuto,
  huecosLibres,
  minutoAbsoluto,
  minutoDeHora,
  paredDe,
  primerHueco,
  primeraEncimada,
  revisarLugar,
  textoAviso,
  textoAvisoCorto,
  textoHorario,
  traslapan,
  TURNOS_DE_FABRICA,
  turnoDelMinuto,
  ventanaDeTurno,
  type Intervalo,
} from "./tiempo";

const [MAT, VES, NOC] = TURNOS_DE_FABRICA.map(ventanaDeTurno);
const c = (inicio: string, dur: number, id = inicio): Intervalo & { id: string } => {
  const i = minutoDeHora(inicio);
  return { id, inicio: i, fin: i + dur };
};

describe("horas y duraciones", () => {
  it("convierte hora y minuto", () => {
    expect(minutoDeHora("00:00")).toBe(0);
    expect(minutoDeHora("20:30")).toBe(1230);
    expect(horaDeMinuto(1230)).toBe("20:30");
    expect(horaDeMinuto(1500)).toBe("01:00");
    expect(horaDeMinuto(1860)).toBe("07:00");
    expect(() => minutoDeHora("24:00")).toThrow();
    expect(() => minutoDeHora("8:00")).toThrow();
  });
  it("escribe duraciones", () => {
    expect(duracionLarga(150)).toBe("2 h 30 min");
    expect(duracionLarga(60)).toBe("1 h");
    expect(duracionLarga(45)).toBe("45 min");
    expect(duracionCorta(150)).toBe("2 h 30");
    expect(duracionCorta(240)).toBe("4 h");
  });
});

describe("turnos de fábrica", () => {
  it("matutino 08:00–14:00, vespertino 14:00–20:30, nocturno 20:30–07:00 del día siguiente", () => {
    expect(MAT).toEqual({ inicio: 480, fin: 840 });
    expect(VES).toEqual({ inicio: 840, fin: 1230 });
    expect(NOC).toEqual({ inicio: 1230, fin: 1860 });
    expect(textoHorario(TURNOS_DE_FABRICA[0])).toBe("08:00–14:00");
    expect(textoHorario(TURNOS_DE_FABRICA[2])).toBe("20:30 en adelante");
  });
  it("turnos contiguos: el minuto del cambio es del turno que empieza", () => {
    expect(turnoDelMinuto(839, TURNOS_DE_FABRICA)).toBe("matutino");
    expect(turnoDelMinuto(840, TURNOS_DE_FABRICA)).toBe("vespertino");
    expect(turnoDelMinuto(1229, TURNOS_DE_FABRICA)).toBe("vespertino");
    expect(turnoDelMinuto(1230, TURNOS_DE_FABRICA)).toBe("nocturno");
    expect(turnoDelMinuto(1859, TURNOS_DE_FABRICA)).toBe("nocturno");
  });
  it("de 07:00 a 08:00 no hay turno", () => {
    expect(turnoDelMinuto(1860, TURNOS_DE_FABRICA)).toBeNull();
    expect(turnoDelMinuto(minutoDeHora("07:15"), TURNOS_DE_FABRICA)).toBeNull();
    expect(turnoDelMinuto(479, TURNOS_DE_FABRICA)).toBeNull();
  });
});

describe("día quirúrgico", () => {
  it("la de 01:00 del martes es del nocturno del lunes", () => {
    expect(diaQuirurgico("2026-12-15", 60, TURNOS_DE_FABRICA)).toEqual({
      fecha: "2026-12-14",
      minuto: 1500,
    });
    expect(diaQuirurgico("2026-12-15", minutoDeHora("06:59"), TURNOS_DE_FABRICA).fecha).toBe(
      "2026-12-14",
    );
  });
  it("las 07:15 quedan en su propio día, fuera de turno", () => {
    expect(diaQuirurgico("2026-12-15", minutoDeHora("07:15"), TURNOS_DE_FABRICA)).toEqual({
      fecha: "2026-12-15",
      minuto: 435,
    });
  });
  it("cruza el fin de año", () => {
    expect(diaQuirurgico("2027-01-01", 30, TURNOS_DE_FABRICA).fecha).toBe("2026-12-31");
  });
  it("la hora de pared de un minuto del nocturno es del día siguiente", () => {
    expect(paredDe("2026-12-14", 1500)).toBe("2026-12-15T01:00");
    expect(paredDe("2026-12-31", 1440)).toBe("2027-01-01T00:00");
    expect(paredDe("2026-12-14", 480)).toBe("2026-12-14T08:00");
  });
  it("minuto absoluto respecto a otra medianoche", () => {
    expect(minutoAbsoluto("2026-12-15", "2026-12-14", 1500)).toBe(60);
    expect(minutoAbsoluto("2026-12-14", "2026-12-15", 480)).toBe(1920);
  });
});

describe("traslape [inicio, fin)", () => {
  it("terminar y empezar a la misma hora no choca", () => {
    expect(traslapan({ inicio: 480, fin: 600 }, { inicio: 600, fin: 700 })).toBe(false);
    expect(traslapan({ inicio: 480, fin: 601 }, { inicio: 600, fin: 700 })).toBe(true);
    expect(traslapan({ inicio: 500, fin: 550 }, { inicio: 480, fin: 600 })).toBe(true);
  });
  it("la primera encimada es la que empieza antes", () => {
    const L = [c("10:00", 60, "b"), c("08:00", 120, "a")];
    expect(primeraEncimada(L, { inicio: 540, fin: 660 })?.id).toBe("a");
    expect(primeraEncimada(L, { inicio: 720, fin: 780 })).toBeNull();
  });
});

describe("huecos libres", () => {
  it("turno vacío: todo el turno", () => {
    expect(huecosLibres({ ocupadas: [], ventana: MAT, preparacionMin: 45 })).toEqual([MAT]);
  });
  it("respeta la preparación antes y después de cada cirugía", () => {
    const h = huecosLibres({
      ocupadas: [c("08:00", 150), c("12:00", 60)],
      ventana: MAT,
      preparacionMin: 45,
    });
    // 08:00–10:30 + 45 = 11:15; antes de 12:00 quedan 11:15–11:15 (nada); después 13:45–14:00.
    expect(h).toEqual([{ inicio: 825, fin: 840 }]);
  });
  it("una cirugía que viene del turno anterior empuja el primer hueco", () => {
    const h = huecosLibres({ ocupadas: [c("12:30", 120)], ventana: VES, preparacionMin: 45 });
    expect(h[0].inicio).toBe(minutoDeHora("15:15"));
  });
  it("una cirugía que terminó justo antes del turno aún pide su preparación", () => {
    const h = huecosLibres({ ocupadas: [c("12:00", 120)], ventana: VES, preparacionMin: 45 });
    expect(h[0].inicio).toBe(minutoDeHora("14:45"));
  });
  it("una del turno siguiente recorta el final del hueco por su preparación", () => {
    const h = huecosLibres({ ocupadas: [c("20:30", 60)], ventana: VES, preparacionMin: 45 });
    expect(h).toEqual([{ inicio: 840, fin: minutoDeHora("19:45") }]);
  });
  it("minimoMin descarta los huecos cortos", () => {
    const ocupadas = [c("08:00", 120), c("11:00", 60)];
    expect(huecosLibres({ ocupadas, ventana: MAT, preparacionMin: 0 })).toHaveLength(2);
    expect(huecosLibres({ ocupadas, ventana: MAT, preparacionMin: 0, minimoMin: 90 })).toEqual([
      { inicio: 720, fin: 840 },
    ]);
  });
  it("cirugía del nocturno que cruza la medianoche", () => {
    const ocupadas = [{ inicio: 1320, fin: 1500 }]; // 22:00 a 01:00
    expect(huecosLibres({ ocupadas, ventana: NOC, preparacionMin: 45 })).toEqual([
      { inicio: 1230, fin: 1275 },
      { inicio: 1545, fin: 1860 },
    ]);
  });
  it("el nocturno del día anterior que se alarga ocupa la mañana siguiente", () => {
    // Referencia: medianoche del martes. Nocturno del lunes de 05:00 a 08:30 (martes).
    const lunes = { inicio: minutoAbsoluto("2026-12-15", "2026-12-14", 1740), fin: 510 };
    const h = huecosLibres({ ocupadas: [lunes], ventana: MAT, preparacionMin: 45 });
    expect(h[0].inicio).toBe(555);
  });
});

describe("primer hueco donde cabe una duración", () => {
  it("encuentra el primero que alcanza", () => {
    const ocupadas = [c("08:00", 60), c("10:00", 60)];
    expect(primerHueco({ ocupadas, ventana: MAT, preparacionMin: 0, duracionMin: 60 })).toBe(540);
    expect(primerHueco({ ocupadas, ventana: MAT, preparacionMin: 0, duracionMin: 90 })).toBe(660);
  });
  it("duración que no cabe: null", () => {
    expect(
      primerHueco({
        ocupadas: [c("08:00", 200)],
        ventana: MAT,
        preparacionMin: 45,
        duracionMin: 120,
      }),
    ).toBeNull();
  });
  it("cabe exacto hasta el fin del turno", () => {
    expect(primerHueco({ ocupadas: [], ventana: MAT, preparacionMin: 45, duracionMin: 360 })).toBe(
      480,
    );
    expect(
      primerHueco({ ocupadas: [], ventana: MAT, preparacionMin: 45, duracionMin: 361 }),
    ).toBeNull();
  });
});

describe("revisar un lugar (avisos que no bloquean)", () => {
  const prep = 45;
  it("se encima: bloquea y dice con cuál", () => {
    const r = revisarLugar({
      ocupadas: [c("08:00", 120, "x")],
      lugar: { inicio: 540, fin: 600 },
      ventana: MAT,
      preparacionMin: prep,
    });
    expect(r.encima?.id).toBe("x");
    expect(r.avisos).toEqual([]);
  });
  it("pasarse del turno avisa", () => {
    const r = revisarLugar({
      ocupadas: [],
      lugar: { inicio: 780, fin: 900 },
      ventana: MAT,
      preparacionMin: prep,
    });
    expect(r.encima).toBeNull();
    expect(r.avisos).toEqual([{ tipo: "fin_de_turno", fin: 900, finTurno: 840 }]);
    expect(textoAviso(r.avisos[0], prep, "Matutino")).toBe(
      "Termina a las 15:00, después del fin del turno matutino (14:00).",
    );
  });
  it("06:30–07:30 en el nocturno se pasa del turno", () => {
    const r = revisarLugar({
      ocupadas: [],
      lugar: { inicio: 1830, fin: 1890 },
      ventana: NOC,
      preparacionMin: prep,
    });
    expect(r.avisos.map((a) => a.tipo)).toEqual(["fin_de_turno"]);
    expect(textoAviso(r.avisos[0], prep)).toContain("07:00");
  });
  it("07:15 es fuera de turno: aviso, no bloqueo", () => {
    const r = revisarLugar({
      ocupadas: [],
      lugar: { inicio: 435, fin: 495 },
      ventana: null,
      preparacionMin: prep,
    });
    expect(r.encima).toBeNull();
    expect(r.avisos).toEqual([{ tipo: "fuera_de_turno", inicio: 435 }]);
    expect(textoAviso(r.avisos[0], prep)).toBe(
      "Empieza a las 07:15, fuera de turno: a esa hora no hay turno quirúrgico.",
    );
    expect(textoAvisoCorto(r.avisos[0])).toBe("empieza fuera de turno");
  });
  it("menos preparación de sala antes y después", () => {
    const r = revisarLugar({
      ocupadas: [c("08:00", 60), c("11:00", 60)],
      lugar: { inicio: 560, fin: 650 },
      ventana: MAT,
      preparacionMin: prep,
    });
    expect(r.avisos).toEqual([
      { tipo: "preparacion_antes", minutos: 20, terminaPrevia: 540 },
      { tipo: "preparacion_despues", minutos: 10, iniciaSiguiente: 660 },
    ]);
    expect(textoAvisoCorto(r.avisos[0])).toBe("queda menos preparación de sala");
  });
  it("con preparación 0 no avisa", () => {
    const r = revisarLugar({
      ocupadas: [c("08:00", 60)],
      lugar: { inicio: 540, fin: 600 },
      ventana: MAT,
      preparacionMin: 0,
    });
    expect(r.avisos).toEqual([]);
  });
});

describe("cabe en el turno (soltar)", () => {
  it("primero el hueco que respeta preparación", () => {
    expect(
      cabeEnTurno({
        ocupadas: [c("08:00", 60)],
        ventana: MAT,
        duracionMin: 60,
        preparacionMin: 45,
      }),
    ).toBe(585);
  });
  it("si no, el primer inicio que solo no se encima (aunque se pase del turno)", () => {
    // 08:00–13:00 ocupado: no hay hueco de 90 con preparación; 13:00 no se encima.
    expect(
      cabeEnTurno({
        ocupadas: [c("08:00", 300)],
        ventana: MAT,
        duracionMin: 90,
        preparacionMin: 45,
      }),
    ).toBe(780);
  });
  it("no alcanza: null", () => {
    expect(
      cabeEnTurno({
        ocupadas: [c("08:00", 360), c("14:00", 60)],
        ventana: MAT,
        duracionMin: 30,
        preparacionMin: 45,
      }),
    ).toBeNull();
  });
  it("dos salas no se estorban: cada una se revisa con sus propias cirugías", () => {
    const sala1 = [c("08:00", 360)];
    const sala2: Intervalo[] = [];
    expect(
      cabeEnTurno({ ocupadas: sala1, ventana: MAT, duracionMin: 60, preparacionMin: 45 }),
    ).toBe(null);
    expect(
      cabeEnTurno({ ocupadas: sala2, ventana: MAT, duracionMin: 60, preparacionMin: 45 }),
    ).toBe(480);
  });
});
