import { describe, expect, it } from "vitest";
import { minutoDeHora, TURNOS_DE_FABRICA } from "../tiempo";
import { VIGENCIAS_DE_FABRICA } from "../vigencias";
import { noRealizadasDeLaBase, type NoRealizadaFilaBd } from "./adaptador";
import { disposicionDia } from "./disposicion-dia";
import {
  franjasDeLaPieza,
  noRealizadasDelTurno,
  piezasDeLaCelda,
  tipoDeLaFranja,
} from "./no-realizadas";
import { adaptarTablero, type TableroBd } from "./adaptador";
import { elementosDelTurno, evaluarSoltar, huecosDelTurno, revisarProgramacion } from "./ocupacion";
import type { CirugiaTablero, ContextoTablero, SalaTablero } from "./tipos";

const ctx: ContextoTablero = {
  hoy: "2026-12-18",
  turnos: TURNOS_DE_FABRICA,
  preparacionMin: 45,
  festivos: {},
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

let n = 0;
const cir = (
  fecha: string,
  hora: string,
  dur: number,
  estado: CirugiaTablero["estado"] = "programada",
): CirugiaTablero => ({
  id: `c${++n}`,
  salaId: "s1",
  fecha,
  inicioMin: minutoDeHora(hora),
  duracionMin: dur,
  estado,
  origen: "externa",
  paciente: `Paciente ${n}`,
  edad: 40,
  nss: "",
  agregado: "",
  diagnostico: "Dx",
  diagnosticoCie10: "",
  procedimiento: "Op",
  procedimientoCie9: "79.32",
  cirujano: "",
  version: 1,
  ...(estado === "suspendida" || estado === "cancelada"
    ? {
        noRealizada: {
          tipo: estado,
          causa: "Material · falta de insumos",
          detalle: null,
          queFalta: null,
          quien: "Jefe",
          cuando: "18 dic 09:40",
          cirugiaId: `q${n}`,
          reprogramable: estado === "suspendida",
          delServicio: true,
        },
      }
    : {}),
});

const HOY = "2026-12-18";
const AYER = "2026-12-17";

describe("1141 · dónde se dibujan las suspendidas y canceladas", () => {
  it("con una cirugía real en su lugar: van en su borde; la real manda y no cambia nada", () => {
    const real = cir(HOY, "08:00", 120);
    const susp = cir(HOY, "08:00", 120, "suspendida");
    const el = elementosDelTurno(ctx, S1, [real], HOY, "matutino");
    const piezas = piezasDeLaCelda(el, [susp]);
    expect(piezas.map((p) => p.tipo)).toEqual(el.map((e) => e.tipo));
    const p = piezas.find((x) => x.tipo === "cirugia")!;
    expect(p.tipo === "cirugia" && p.cirugia.id).toBe(real.id);
    expect(p.noRealizadas.map((x) => x.id)).toEqual([susp.id]);
  });

  it("con su lugar libre (hoy): van en el borde del hueco «Libre», que sigue ahí", () => {
    const susp = cir(HOY, "09:00", 60, "suspendida");
    const canc = cir(HOY, "11:00", 60, "cancelada");
    const el = elementosDelTurno(ctx, S1, [], HOY, "matutino");
    expect(el).toHaveLength(1);
    const piezas = piezasDeLaCelda(el, [canc, susp]);
    expect(piezas).toHaveLength(1);
    expect(piezas[0].tipo).toBe("hueco");
    // En orden de hora.
    expect(piezas[0].noRealizadas.map((x) => x.id)).toEqual([susp.id, canc.id]);
    expect(tipoDeLaFranja(piezas[0].noRealizadas)).toBe("mixta");
    // En el hueco, cada una en su franja (no se cruzan); en una real, juntas.
    expect(franjasDeLaPieza(piezas[0]).map((l) => l.map((x) => x.id))).toEqual([
      [susp.id],
      [canc.id],
    ]);
  });

  it("un día que ya pasó (sin huecos a la vista): solas en su hora; las que se cruzan, juntas", () => {
    const a = cir(AYER, "08:00", 120, "suspendida");
    const b = cir(AYER, "09:00", 60, "cancelada");
    const c = cir(AYER, "12:00", 60, "cancelada");
    const real = cir(AYER, "15:00", 60);
    const el = elementosDelTurno(ctx, S1, [real], AYER, "matutino").filter(
      (e) => e.tipo === "cirugia",
    );
    const piezas = piezasDeLaCelda(el, [a, b, c]);
    expect(piezas.map((p) => [p.tipo, p.inicio, p.fin, p.noRealizadas.length])).toEqual([
      ["no_realizada", 480, 600, 2],
      ["no_realizada", 720, 780, 1],
    ]);
    expect(tipoDeLaFranja(piezas[1].noRealizadas)).toBe("cancelada");
  });

  it("cada una en su turno, sala y día (la misma regla de turno que las cirugías)", () => {
    const m = cir(HOY, "08:00", 60, "suspendida");
    const v = cir(HOY, "15:00", 60, "suspendida");
    const otraSala = { ...cir(HOY, "08:00", 60, "suspendida"), salaId: "s2" };
    expect(noRealizadasDelTurno(ctx, [m, v, otraSala], "s1", HOY, "matutino")).toEqual([m]);
    expect(noRealizadasDelTurno(ctx, [m, v, otraSala], "s1", HOY, "vespertino")).toEqual([v]);
    expect(noRealizadasDelTurno(ctx, undefined, "s1", HOY, "matutino")).toEqual([]);
  });

  it("vista Día: en el grupo de su lugar, sin mover cortes de lo real; solas, en su hora", () => {
    const real = cir(HOY, "08:00", 120);
    const susp = cir(HOY, "08:00", 120, "suspendida");
    const sin = disposicionDia(ctx, [S1], [real], HOY);
    const con = disposicionDia(ctx, [S1], [real], HOY, [susp]);
    expect(con[0].cortes).toEqual(sin[0].cortes);
    const g = con[0].salas[0].grupos.find((x) => x.elementos.some((e) => e.tipo === "cirugia"))!;
    expect(g.elementos[0].noRealizadas.map((x) => x.id)).toEqual([susp.id]);
    const ayer = cir(AYER, "10:00", 60, "cancelada");
    const pasado = disposicionDia(ctx, [S1], [], AYER, [ayer]);
    const sola = pasado[0].salas[0].grupos.flatMap((x) => x.elementos);
    expect(sola.map((e) => e.tipo)).toEqual(["no_realizada"]);
    expect(pasado[0].cortes).toContain(minutoDeHora("10:00"));
    expect(pasado[0].cortes).toContain(minutoDeHora("11:00"));
  });
});

function filaBase(o: Partial<NoRealizadaFilaBd> = {}): NoRealizadaFilaBd {
  return {
    id: "p1",
    cirugia_id: "c1",
    version: 2,
    sala_id: "s1",
    sala: "Sala 1",
    sala_propia: true,
    fecha: HOY,
    turno: "matutino",
    inicio: "2026-12-18T14:00:00Z",
    fin: "2026-12-18T16:00:00Z",
    inicio_min: 480,
    duracion_min: 120,
    estado: "suspendida",
    origen: "externa",
    estancia_id: null,
    paciente: "Paciente Suspendida",
    nss: "1",
    agregado: "1M1990OR",
    edad: 40,
    diagnostico: "Dx",
    diagnostico_cie10: "S52.3",
    procedimiento: "RAFI",
    procedimiento_cie9: "79.32",
    cirujano_id: null,
    cirujano: "Dr. Prueba",
    cama: null,
    dias_estancia: null,
    mandada_por: null,
    material: null,
    sangre: null,
    notas: null,
    nombre: null,
    ultimo_lote: null,
    no_realizada: {
      tipo: "suspendida",
      causa: "falta_insumos",
      causa_texto: "Material · falta de insumos",
      detalle: "Sin gasas",
      que_falta: "Gasas",
      quien: "Jefe Ortopedia",
      cuando: "2026-12-18T15:40:00Z",
      cirugia_id: "c1",
      reprogramable: true,
    },
    ...o,
  };
}

describe("1141 · lectura de la base", () => {
  const fila = filaBase;

  it("trae su estado, su causa, quién y cuándo (en la zona de la unidad)", () => {
    const [c] = noRealizadasDeLaBase([fila({})], "America/Mexico_City");
    expect(c).toMatchObject({
      id: "p1",
      salaId: "s1",
      fecha: HOY,
      inicioMin: 480,
      duracionMin: 120,
      estado: "suspendida",
      noRealizada: {
        tipo: "suspendida",
        causa: "Material · falta de insumos",
        detalle: "Sin gasas",
        queFalta: "Gasas",
        quien: "Jefe Ortopedia",
        cirugiaId: "c1",
        reprogramable: true,
        delServicio: true,
      },
    });
    expect(c.noRealizada!.cuando).toMatch(/18 dic.*09:40/);
  });

  it("la cancelada nunca se reprograma; sin causa no se muestra; sin campo, ninguna", () => {
    const [c] = noRealizadasDeLaBase(
      [
        fila({
          estado: "cancelada",
          no_realizada: { ...fila({}).no_realizada!, tipo: "cancelada", reprogramable: true },
        }),
      ],
      "UTC",
    );
    expect(c.estado).toBe("cancelada");
    expect(c.noRealizada!.reprogramable).toBe(false);
    expect(noRealizadasDeLaBase([fila({ no_realizada: null })], "UTC")).toEqual([]);
    expect(noRealizadasDeLaBase(undefined, "UTC")).toEqual([]);
  });
});

describe("1141 · regla de oro intacta: no ocupan el hueco", () => {
  it("el adaptador las deja fuera de las cirugías; su lugar sigue libre para programar y soltar", () => {
    const t: TableroBd = {
      hoy: HOY,
      zona: "UTC",
      desde: "2026-12-14",
      hasta: "2026-12-20",
      servicio: "Ortopedia",
      servicio_hospital: null,
      estrenado: true,
      puede_programar: true,
      preparacion_min: 45,
      turnos: [...TURNOS_DE_FABRICA],
      salas: [
        { id: "s1", nombre: "Sala 1", orden: 1, turnos: S1.turnos.slice(), fin_de_semana: true },
      ],
      tramos: [],
      cerrados: {},
      festivos: {},
      cirugias: [],
      no_realizadas: [filaBase()],
      cirujanos: [],
      ausencias: [],
    };
    const d = adaptarTablero(t, [], []);
    expect(d.cirugias).toEqual([]);
    expect(d.noRealizadas.map((c) => [c.id, c.estado])).toEqual([["p1", "suspendida"]]);
    const sala: SalaTablero = { ...S1 };
    expect(huecosDelTurno(ctx, sala, d.cirugias, HOY, "matutino")[0].inicio).toBe(480);
    expect(
      revisarProgramacion(ctx, sala, d.cirugias, { fecha: HOY, inicioMin: 480, duracionMin: 120 })
        .bloqueo,
    ).toBeNull();
    const r = evaluarSoltar(
      ctx,
      [sala],
      d.cirugias,
      { tipo: "hueco", fecha: HOY, salaId: "s1", turno: "matutino", inicioMin: 480 },
      { tipo: "paciente" },
      () => "",
    );
    expect(r.ok).toBe(true);
  });
});
