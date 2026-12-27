import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leerPacientesEnQuirofano } from "@/lib/datos/quirofano/en-vivo";
import {
  crearFiltroQuirofano,
  idsDe,
  mostrarAhora,
  seguirIds,
  type PacienteEnQuirofano,
} from "./filtro-quirofano";

const id = (n: number) => `0b0e0a0c-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [EN_COLA, DE_PISO, CIRUGIA, PROGRAMACION] = [1, 2, 3, 4].map(id);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function armar(r: PacienteEnQuirofano[] | null = []) {
  const s = {
    carga: { cola: [{ ref: { tipo: "estancia", id: EN_COLA } }] } as object,
    visible: true,
    pasados: [] as [string | null, boolean][],
  };
  const preguntar = vi.fn(async () => r);
  const f = crearFiltroQuirofano({
    enPantalla: () => idsDe(s.carga),
    visible: () => s.visible,
    preguntar,
    pasar: (e, propio) => s.pasados.push([e, propio]),
  });
  return { s, f, preguntar };
}
const pasar = () => vi.advanceTimersByTimeAsync(1_000);
const piso = (o: Partial<PacienteEnQuirofano> = {}): PacienteEnQuirofano[] => [
  { estancia: DE_PISO, puedeSalir: false, ids: [], ...o },
];

describe("avisos de Piso en una pantalla de Quirófano", () => {
  it("el paciente que se ve relee en el acto, sin preguntar", () => {
    const { s, f, preguntar } = armar();
    f.aviso(EN_COLA, true);
    expect(s.pasados).toEqual([[EN_COLA, true]]);
    expect(preguntar).not.toHaveBeenCalled();
  });

  it("el que no se ve ni puede salir no relee; varios avisos, una pregunta", async () => {
    const { s, f, preguntar } = armar(piso());
    f.aviso(DE_PISO, false);
    f.aviso(DE_PISO, false);
    await pasar();
    expect(preguntar).toHaveBeenCalledTimes(1);
    expect(s.pasados).toEqual([]);
  });

  it("el que ahora puede salir (acaba de quedar en protocolo) relee", async () => {
    const { s, f } = armar(piso({ puedeSalir: true }));
    f.aviso(DE_PISO, false);
    await pasar();
    expect(s.pasados).toEqual([[DE_PISO, false]]);
  });

  it("el operado cuya cirugía o programación sigue a la vista relee", async () => {
    const { s, f } = armar(piso({ ids: [CIRUGIA, PROGRAMACION] }));
    s.carga = { franjaColegiada: [{ programacionId: PROGRAMACION.toUpperCase() }] };
    f.aviso(DE_PISO, false);
    await pasar();
    expect(s.pasados).toHaveLength(1);
  });

  it("ante la duda relee: sin paciente, sin respuesta, paciente que la base no devolvió, oculta", async () => {
    const a = armar(null);
    a.f.aviso(null, false);
    a.f.aviso(DE_PISO, false);
    await pasar();
    expect(a.s.pasados).toEqual([
      [null, false],
      [DE_PISO, false],
    ]);
    const b = armar([]);
    b.f.aviso(DE_PISO, false);
    await pasar();
    expect(b.s.pasados).toHaveLength(1);
    const c = armar(piso());
    c.s.visible = false;
    c.f.aviso(DE_PISO, false);
    expect(c.s.pasados).toHaveLength(1);
  });

  it("si una lectura que venía en camino lo pinta después, se relee; pasado un rato, ya no", async () => {
    const { s, f } = armar(piso());
    f.aviso(DE_PISO, false);
    await pasar();
    f.pintado();
    expect(s.pasados).toEqual([]);
    s.carga = { cola: [{ ref: { id: DE_PISO } }] };
    f.pintado();
    f.pintado();
    expect(s.pasados).toEqual([[DE_PISO, false]]);

    const tarde = armar(piso());
    tarde.f.aviso(DE_PISO, false);
    await vi.advanceTimersByTimeAsync(20_000);
    tarde.s.carga = { cola: [{ ref: { id: DE_PISO } }] };
    tarde.f.pintado();
    expect(tarde.s.pasados).toEqual([]);
  });

  it("propio solo si todos sus avisos lo son", async () => {
    const { s, f } = armar(piso({ puedeSalir: true }));
    f.aviso(DE_PISO, true);
    f.aviso(DE_PISO, false);
    f.aviso(DE_PISO, true);
    await pasar();
    expect(s.pasados).toEqual([[DE_PISO, false]]);
  });

  it("al cancelar no pregunta ni relee", async () => {
    const { s, f, preguntar } = armar(piso({ puedeSalir: true }));
    f.aviso(DE_PISO, false);
    f.cancelar();
    await pasar();
    expect(preguntar).not.toHaveBeenCalled();
    expect(s.pasados).toEqual([]);
  });
});

describe("la pantalla pasó a otra semana sin volver a cargar la página", () => {
  it("manda lo que enseña ahora, no la carga con que se abrió; al irse, otra vez la carga", async () => {
    const { s, f } = armar(piso({ ids: [CIRUGIA] }));
    const quitar = mostrarAhora({ carga: { semana: [CIRUGIA] } });
    f.aviso(DE_PISO, false);
    await pasar();
    expect(s.pasados).toEqual([[DE_PISO, false]]);
    // El que salía en la semana de antes ya no cuenta solo por eso.
    f.aviso(EN_COLA, false);
    expect(s.pasados).toHaveLength(1);
    quitar();
    f.aviso(EN_COLA, false);
    expect(s.pasados).toHaveLength(2);
    f.cancelar();
  });

  it("mientras no se sabe quién está en ella, todo aviso relee; lo descartado antes se revisa al llegar", async () => {
    const { s, f, preguntar } = armar(piso({ ids: [PROGRAMACION] }));
    f.aviso(DE_PISO, false);
    await pasar();
    expect(s.pasados).toEqual([]);
    const leyendo = mostrarAhora({ carga: null });
    expect(s.pasados).toEqual([]);
    f.aviso(id(9), false);
    expect(s.pasados).toEqual([[id(9), false]]);
    expect(preguntar).toHaveBeenCalledTimes(1);
    leyendo();
    const quitar = mostrarAhora({ carga: [PROGRAMACION] });
    expect(s.pasados.at(-1)).toEqual([DE_PISO, false]);
    quitar();
    f.cancelar();
  });

  it("lo que se descarta se dice, para tirar lo adelantado", async () => {
    const { s, f } = armar(piso({ ids: [CIRUGIA] }));
    const alDescartar = vi.fn();
    const quitar = mostrarAhora({ carga: [EN_COLA], alDescartar });
    f.aviso(DE_PISO, false);
    await pasar();
    expect(s.pasados).toEqual([]);
    expect(alDescartar).toHaveBeenCalledWith([DE_PISO, CIRUGIA]);
    quitar();
    f.cancelar();
  });
});

describe("los ids de una carga con partes que llegan detrás", () => {
  it("sin partes tardías, se saben en el acto", () => {
    let ids: (() => ReadonlySet<string>) | null = null;
    seguirIds({ cola: [{ id: EN_COLA }] }, (x) => (ids = x));
    expect(ids!()).toEqual(new Set([EN_COLA]));
  });

  it("mientras falta la lista todo aviso relee; al llegar, sus ids cuentan", async () => {
    let soltar: (v: unknown) => void = () => undefined;
    let ids: (() => ReadonlySet<string>) | null = null;
    seguirIds({ cola: [{ id: EN_COLA }], cirugias: new Promise((r) => (soltar = r)) }, (x) => {
      ids = x;
    });
    const pasados: (string | null)[] = [];
    const f = crearFiltroQuirofano({
      enPantalla: () => ids?.() ?? null,
      visible: () => true,
      preguntar: async () => piso({ ids: [PROGRAMACION] }),
      pasar: (e) => pasados.push(e),
    });
    f.aviso(DE_PISO, false);
    expect(pasados).toEqual([DE_PISO]);
    soltar({ cirugias: [{ programacionId: PROGRAMACION }] });
    await pasar();
    expect(ids!()).toEqual(new Set([EN_COLA, PROGRAMACION]));
    f.aviso(DE_PISO, false);
    await pasar();
    expect(pasados).toEqual([DE_PISO, DE_PISO]);
  });

  it("si la parte falla, valen las demás; si se pintó otra carga, la vieja ya no cuenta", async () => {
    const vistos: unknown[] = [];
    seguirIds({ a: EN_COLA, b: Promise.reject(new Error("x")) }, (x) => vistos.push(x?.() ?? null));
    const dejar = seguirIds({ b: Promise.resolve(CIRUGIA) }, (x) => vistos.push(x?.() ?? null));
    dejar();
    await pasar();
    expect(vistos).toEqual([null, null, new Set([EN_COLA])]);
  });
});

describe("qué pacientes pueden salir en Quirófano", () => {
  type Fila = Record<string, unknown>;
  const cliente = (estancias: Fila[] | null) =>
    ({
      from: () => ({
        select: () => ({
          in: async (_: string, ids: string[]) =>
            estancias
              ? { data: estancias.filter((x) => ids.includes(x.id as string)), error: null }
              : { data: null, error: { message: "falla" } },
        }),
      }),
    }) as never;
  /** `cirugias`: las del paciente en el servicio, ligadas o no a este internamiento. */
  const estancia = (o: Fila = {}, cirugias: Fila[] = []): Fila => ({
    id: DE_PISO,
    estado: "en_evolucion",
    requiere_protocolo: false,
    egreso_en: null,
    pacientes: { cirugias },
    ...o,
  });
  const leer = async (e: Fila) => (await leerPacientesEnQuirofano(cliente([e]), [DE_PISO]))?.[0];
  const cirugia = (estado: string) => ({
    id: CIRUGIA,
    estado,
    programaciones_quirofano: [{ id: PROGRAMACION }],
  });

  it("sin protocolo ni cirugía: no", async () => {
    expect(await leer(estancia())).toEqual({ estancia: DE_PISO, puedeSalir: false, ids: [] });
  });
  it("en protocolo, recién ingresado o listo: sí; egresado: no", async () => {
    for (const estado of ["recien_ingresado", "listo_para_programar"])
      expect((await leer(estancia({ estado, requiere_protocolo: true })))?.puedeSalir).toBe(true);
    const fuera = { estado: "recien_ingresado", requiere_protocolo: true, egreso_en: "2026-12-01" };
    expect((await leer(estancia(fuera)))?.puedeSalir).toBe(false);
  });
  it("con cirugía sin cerrar: sí; ya operado: solo por sus ids", async () => {
    for (const estado of ["en_cola", "programada", "suspendida"])
      expect((await leer(estancia({}, [cirugia(estado)])))?.puedeSalir).toBe(true);
    expect(await leer(estancia({}, [cirugia("realizada")]))).toEqual({
      estancia: DE_PISO,
      puedeSalir: false,
      ids: [CIRUGIA, PROGRAMACION],
    });
  });
  it("sin poder leer al paciente: no vuelve, y quien pregunta lo trata como duda", async () => {
    expect(
      await leerPacientesEnQuirofano(cliente([estancia({ pacientes: null })]), [DE_PISO]),
    ).toEqual([]);
  });
  it("si algo falla o el pedido no es válido: null", async () => {
    expect(await leerPacientesEnQuirofano(cliente(null), [DE_PISO])).toBeNull();
    const c = cliente([estancia()]);
    expect(await leerPacientesEnQuirofano(c, ["otra cosa"])).toBeNull();
    expect(await leerPacientesEnQuirofano(c, [])).toBeNull();
  });
});
