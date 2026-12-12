import { describe, expect, it } from "vitest";
import { minutoDeHora, NO_ALCANZA, TURNOS_DE_FABRICA } from "../tiempo";
import { VIGENCIAS_DE_FABRICA } from "../vigencias";
import {
  elementosDelTurno,
  estadisticasDia,
  DIA_PASADO,
  evaluarSoltar,
  HOY_NO_CAMBIA_DE_DIA,
  sePuedeDesprogramar,
  nombreDeCirugia,
  proponerLugares,
  revisarProgramacion,
  sePuedeMover,
  tramosDelDia,
  turnoParaMostrar,
} from "./ocupacion";
import type { CirugiaTablero, ContextoTablero, SalaTablero } from "./tipos";

const ctx: ContextoTablero = {
  hoy: "2026-12-10",
  turnos: TURNOS_DE_FABRICA,
  preparacionMin: 45,
  festivos: { "2026-12-25": "Navidad" },
  vigencias: VIGENCIAS_DE_FABRICA,
  esperaDiasHabiles: 20,
  prolongadaDias: 100,
  puedeProgramar: true,
  cirujanos: [],
  desde: "2026-12-01",
  hasta: "2027-01-31",
  servicio: "Ortopedia",
};
const S1: SalaTablero = {
  id: "s1",
  nombre: "Sala 1",
  turnos: ["matutino", "vespertino", "nocturno"],
  finDeSemana: true,
};
const S2: SalaTablero = {
  id: "s2",
  nombre: "Sala 2",
  turnos: ["matutino", "vespertino"],
  finDeSemana: false,
};

let n = 0;
const cir = (
  fecha: string,
  sala: string | null,
  hora: string,
  dur: number,
  extra: Partial<CirugiaTablero> = {},
): CirugiaTablero => ({
  id: `c${++n}`,
  salaId: sala,
  fecha,
  inicioMin: minutoDeHora(hora),
  duracionMin: dur,
  estado: "programada",
  origen: "externa",
  paciente: `Paciente ${n}`,
  edad: 40,
  nss: "4100000000",
  agregado: "1M1986OR",
  diagnostico: "Dx",
  diagnosticoCie10: "S72.0",
  procedimiento: "Op",
  procedimientoCie9: "79.35",
  cirujano: "Dr. Uno",
  version: 1,
  ...extra,
});

const lugarTxt = (l: { fecha: string; inicioMin: number }) => `${l.fecha} ${l.inicioMin}`;

describe("tramos del día", () => {
  it("dos salas: la 2 sin nocturno ni fin de semana", () => {
    expect(tramosDelDia(ctx, [S1, S2], "2026-12-14")).toHaveLength(5);
    expect(tramosDelDia(ctx, [S1, S2], "2026-12-19").map((t) => t.salaId)).toEqual([
      "s1",
      "s1",
      "s1",
    ]);
  });
  it("un festivo opera (no bloquea); un día sin quirófano, no", () => {
    expect(tramosDelDia(ctx, [S1, S2], "2026-12-25")).toHaveLength(5);
    const cerrado = { ...ctx, sinQuirofano: { "2026-12-22": "Fumigación" } };
    expect(tramosDelDia(cerrado, [S1, S2], "2026-12-22")).toEqual([]);
  });
});

describe("celdas y estadísticas", () => {
  it("cirugías y huecos por hora; la de madrugada en el nocturno de su día", () => {
    const L = [
      cir("2026-12-14", "s1", "08:00", 150),
      cir("2026-12-14", "s1", "21:00", 120),
      cir("2026-12-14", "s1", "20:30", 60, { inicioMin: 1500 }),
    ];
    const mat = elementosDelTurno(ctx, S1, L, "2026-12-14", "matutino");
    expect(mat.map((e) => e.tipo)).toEqual(["cirugia", "hueco"]);
    expect(mat[1]).toMatchObject({ inicio: minutoDeHora("11:15"), fin: 840 });
    const noc = elementosDelTurno(ctx, S1, L, "2026-12-14", "nocturno");
    expect(noc.filter((e) => e.tipo === "cirugia")).toHaveLength(2);
    const st = estadisticasDia(ctx, [S1], L, "2026-12-14");
    expect(st.cirugias).toBe(3);
    expect(st.total).toBe(360 + 390 + 630);
  });
  it("una cirugía fuera de turno (07:15) se muestra en el matutino", () => {
    expect(turnoParaMostrar(ctx, minutoDeHora("07:15"))).toBe("matutino");
    expect(turnoParaMostrar(ctx, 1500)).toBe("nocturno");
  });
});

describe("proponer lugares", () => {
  it("de mañana en adelante, dos por día como mucho", () => {
    const L = proponerLugares(ctx, [S1], [], { cuantos: 3 });
    expect(L.map((l) => [l.fecha, l.turno])).toEqual([
      ["2026-12-11", "matutino"],
      ["2026-12-11", "vespertino"],
      ["2026-12-12", "matutino"],
    ]);
  });
  it("con la duración de la cirugía que no cabe en un turno lleno", () => {
    const lleno = [cir("2026-12-11", "s1", "08:00", 360)];
    const L = proponerLugares(ctx, [S1], lleno, { duracionMin: 120, cuantos: 1 });
    expect(L[0]).toMatchObject({ fecha: "2026-12-11", turno: "vespertino", inicioMin: 885 });
  });
  it("un día del mes", () => {
    // El festivo no se propone solo, pero si se elige ese día sí tiene lugares.
    expect(proponerLugares(ctx, [S1], [], { soloFecha: "2026-12-25", cuantos: 6 })).toHaveLength(3);
    expect(proponerLugares({ ...ctx, hoy: "2026-12-24" }, [S1], [], { cuantos: 1 })[0].fecha).toBe(
      "2026-12-26",
    );
    expect(proponerLugares(ctx, [S1], [], { soloFecha: "2026-12-21", cuantos: 6 })).toHaveLength(3);
  });
});

describe("revisar en la hoja de programar", () => {
  const L = [cir("2026-12-15", "s1", "08:00", 120, { paciente: "Rodolfo" })];
  it("se encima: bloquea", () => {
    const r = revisarProgramacion(ctx, S1, L, {
      fecha: "2026-12-15",
      inicioMin: 540,
      duracionMin: 60,
    });
    expect(r.bloqueo).toBe(NO_ALCANZA);
    expect(r.encima?.paciente).toBe("Rodolfo");
  });
  it("menos preparación y pasarse del turno: solo avisos", () => {
    const r = revisarProgramacion(ctx, S1, L, {
      fecha: "2026-12-15",
      inicioMin: 600,
      duracionMin: 270,
    });
    expect(r.bloqueo).toBeNull();
    expect(r.avisos.map((a) => a.tipo)).toEqual(["preparacion_antes", "fin_de_turno"]);
    expect(r.textos[1]).toBe("Termina a las 14:30, después del fin del turno matutino (14:00).");
  });
  it("sala sin ese turno o sin fin de semana: bloquea", () => {
    expect(
      revisarProgramacion(ctx, S2, [], { fecha: "2026-12-15", inicioMin: 1300, duracionMin: 60 })
        .bloqueo,
    ).toContain("no tiene turno nocturno");
    expect(
      revisarProgramacion(ctx, S2, [], { fecha: "2026-12-19", inicioMin: 480, duracionMin: 60 })
        .bloqueo,
    ).toContain("sábado");
  });
  it("festivo: no bloquea, pide confirmación; día sin quirófano: bloquea", () => {
    const r = revisarProgramacion(ctx, S1, [], {
      fecha: "2026-12-25",
      inicioMin: 480,
      duracionMin: 60,
    });
    expect(r.bloqueo).toBeNull();
    expect(r.festivo).toBe("Navidad");
    const n = revisarProgramacion(ctx, S1, [], {
      fecha: "2026-12-24",
      inicioMin: 480,
      duracionMin: 60,
    });
    expect(n.festivo).toBeNull();
    const c = revisarProgramacion(
      { ...ctx, sinQuirofano: { "2026-12-22": "Fumigación" } },
      S1,
      [],
      {
        fecha: "2026-12-22",
        inicioMin: 480,
        duracionMin: 60,
      },
    );
    expect(c.bloqueo).toBe("Ese día no hay quirófano: Fumigación.");
  });
  it("07:15 fuera de turno: avisa", () => {
    const r = revisarProgramacion(ctx, S1, [], {
      fecha: "2026-12-15",
      inicioMin: 435,
      duracionMin: 30,
    });
    expect(r.bloqueo).toBeNull();
    expect(r.avisos[0].tipo).toBe("fuera_de_turno");
  });
  it("el nocturno que se alarga choca con la primera de la mañana siguiente", () => {
    const noche = [cir("2026-12-15", "s1", "20:30", 120, { inicioMin: 1830 })]; // 06:30–08:30
    const r = revisarProgramacion(ctx, S1, noche, {
      fecha: "2026-12-16",
      inicioMin: 480,
      duracionMin: 60,
    });
    expect(r.bloqueo).toBe(NO_ALCANZA);
  });
});

describe("soltar", () => {
  const cx = cir("2026-12-14", "s1", "08:00", 120);
  const L = [cx, cir("2026-12-15", "s1", "08:00", 300)];
  it("mover: cabe en otro turno con su duración", () => {
    const r = evaluarSoltar(
      ctx,
      [S1],
      L,
      { tipo: "turno", fecha: "2026-12-15", salaId: "s1", turno: "vespertino" },
      { tipo: "cirugia", cirugia: cx },
      lugarTxt,
    );
    expect(r).toMatchObject({ ok: true, inicioMin: 840 });
  });
  it("mover: no alcanza", () => {
    const largo = cir("2026-12-14", "s1", "14:00", 420);
    const tarde = cir("2026-12-15", "s1", "14:00", 300);
    const r = evaluarSoltar(
      ctx,
      [S1],
      [...L, largo, tarde],
      { tipo: "turno", fecha: "2026-12-15", salaId: "s1", turno: "matutino" },
      { tipo: "cirugia", cirugia: largo },
      lugarTxt,
    );
    expect(r).toEqual({ ok: false, noAlcanza: true, mensaje: NO_ALCANZA });
  });
  it("mover dentro de su propio turno no choca consigo misma", () => {
    const r = evaluarSoltar(
      ctx,
      [S1],
      L,
      { tipo: "turno", fecha: "2026-12-14", salaId: "s1", turno: "matutino" },
      { tipo: "cirugia", cirugia: cx },
      lugarTxt,
    );
    expect(r).toMatchObject({ ok: true, inicioMin: 480 });
  });
  it("paciente de la cola: cualquier turno con 30 min libres; hoy sí, un día pasado no", () => {
    expect(
      evaluarSoltar(
        ctx,
        [S1],
        L,
        { tipo: "turno", fecha: "2026-12-15", salaId: "s1", turno: "matutino" },
        { tipo: "paciente" },
        lugarTxt,
      ).ok,
    ).toBe(false); // 15 min libres
    expect(
      evaluarSoltar(
        ctx,
        [S1],
        L,
        { tipo: "turno", fecha: "2026-12-15", salaId: "s1", turno: "vespertino" },
        { tipo: "paciente" },
        lugarTxt,
      ).ok,
    ).toBe(true);
    // Hoy se programa (decisión del jefe, 11 dic): «modificaciones de última hora».
    expect(
      evaluarSoltar(
        ctx,
        [S1],
        L,
        { tipo: "turno", fecha: "2026-12-10", salaId: "s1", turno: "matutino" },
        { tipo: "paciente" },
        lugarTxt,
      ),
    ).toMatchObject({ ok: true, inicioMin: 480 });
    // Un día que ya pasó, no; y el texto no dice «de mañana en adelante».
    expect(
      evaluarSoltar(
        ctx,
        [S1],
        L,
        { tipo: "turno", fecha: "2026-12-09", salaId: "s1", turno: "matutino" },
        { tipo: "paciente" },
        lugarTxt,
      ),
    ).toEqual({ ok: false, noAlcanza: false, mensaje: DIA_PASADO });
    expect(DIA_PASADO).toBe("Ese día ya pasó");
    expect(
      evaluarSoltar(
        ctx,
        [S1],
        L,
        { tipo: "dia", fecha: "2026-12-25" },
        { tipo: "paciente" },
        lugarTxt,
      ),
    ).toMatchObject({ ok: true, festivo: "Navidad" });
  });
  it("festivo: se suelta con confirmación; día sin quirófano: no se suelta", () => {
    const r = evaluarSoltar(
      ctx,
      [S1],
      L,
      { tipo: "turno", fecha: "2026-12-25", salaId: "s1", turno: "matutino" },
      { tipo: "cirugia", cirugia: cx },
      lugarTxt,
    );
    expect(r).toMatchObject({ ok: true, festivo: "Navidad", inicioMin: 480 });
    if (r.ok) expect(r.mensaje.startsWith("Festivo · ")).toBe(true);
    const cerrado = { ...ctx, sinQuirofano: { "2026-12-22": "Fumigación" } };
    expect(
      evaluarSoltar(
        cerrado,
        [S1],
        L,
        { tipo: "turno", fecha: "2026-12-22", salaId: "s1", turno: "matutino" },
        { tipo: "paciente" },
        lugarTxt,
      ),
    ).toMatchObject({ ok: false, mensaje: "Sin quirófano: Fumigación" });
  });
  it("soltar en un hueco respeta su hora", () => {
    const r = evaluarSoltar(
      ctx,
      [S1],
      L,
      { tipo: "hueco", fecha: "2026-12-16", salaId: "s1", turno: "matutino", inicioMin: 600 },
      { tipo: "cirugia", cirugia: cx },
      lugarTxt,
    );
    expect(r).toMatchObject({ ok: true, inicioMin: 600 });
  });
  it("soltar una cirugía en un día del mes: el primer lugar donde cabe", () => {
    const r = evaluarSoltar(
      ctx,
      [S1],
      L,
      { tipo: "dia", fecha: "2026-12-15" },
      { tipo: "cirugia", cirugia: cx },
      lugarTxt,
    );
    expect(r).toMatchObject({ ok: true, inicioMin: 840 });
  });
});

describe("nombre y permisos", () => {
  it("nombre con orden y hora", () => {
    const a = cir("2026-12-14", "s1", "08:00", 150);
    const b = cir("2026-12-14", "s1", "11:15", 120);
    expect(nombreDeCirugia(ctx, [a, b], a)).toBe(
      "lunes 14 de diciembre, turno matutino, primera hora",
    );
    expect(nombreDeCirugia(ctx, [a, b], b, false)).toBe(
      "14 de diciembre, turno matutino, segunda cirugía, 11:15",
    );
    const col = cir("2026-12-14", null, "09:00", 120, { salaColegiada: "Sala 5" });
    expect(nombreDeCirugia(ctx, [col], col)).toBe(
      "lunes 14 de diciembre, Sala 5 (colegiada), 09:00",
    );
  });
  it("se mueve de hoy en adelante y en sala propia; se desprograma solo de mañana en adelante", () => {
    expect(sePuedeMover(cir("2026-12-11", "s1", "08:00", 60), "2026-12-10")).toBe(true);
    expect(sePuedeMover(cir("2026-12-10", "s1", "08:00", 60), "2026-12-10")).toBe(true);
    expect(sePuedeMover(cir("2026-12-09", "s1", "08:00", 60), "2026-12-10")).toBe(false);
    expect(sePuedeMover(cir("2026-12-11", null, "08:00", 60), "2026-12-10")).toBe(false);
    expect(sePuedeDesprogramar(cir("2026-12-11", "s1", "08:00", 60), "2026-12-10")).toBe(true);
    expect(sePuedeDesprogramar(cir("2026-12-10", "s1", "08:00", 60), "2026-12-10")).toBe(false);
  });
  it("una cirugía de hoy cambia de hora, pero no de día", () => {
    const deHoy = cir("2026-12-10", "s1", "08:00", 60);
    expect(
      evaluarSoltar(
        ctx,
        [S1],
        [deHoy],
        { tipo: "turno", fecha: "2026-12-10", salaId: "s1", turno: "vespertino" },
        { tipo: "cirugia", cirugia: deHoy },
        lugarTxt,
      ),
    ).toMatchObject({ ok: true, inicioMin: 840 });
    expect(
      evaluarSoltar(
        ctx,
        [S1],
        [deHoy],
        { tipo: "turno", fecha: "2026-12-11", salaId: "s1", turno: "matutino" },
        { tipo: "cirugia", cirugia: deHoy },
        lugarTxt,
      ),
    ).toEqual({ ok: false, noAlcanza: false, mensaje: HOY_NO_CAMBIA_DE_DIA });
  });
});
