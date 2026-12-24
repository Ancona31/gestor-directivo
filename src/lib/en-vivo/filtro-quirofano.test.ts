import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leerPacientesEnQuirofano } from "@/lib/datos/quirofano/en-vivo";
import { crearFiltroQuirofano, idsDe, type PacienteEnQuirofano } from "./filtro-quirofano";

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

describe("qué pacientes pueden salir en Quirófano", () => {
  type Fila = Record<string, unknown>;
  const cliente = (tablas: Record<string, Fila[] | null>) =>
    ({
      from: (t: string) => ({
        select: () => ({
          in: async (columna: string, ids: string[]) =>
            tablas[t]
              ? {
                  data: tablas[t]!.filter((x) => ids.includes(x[columna] as string)),
                  error: null,
                }
              : { data: null, error: { message: "falla" } },
        }),
      }),
    }) as never;
  const estancia = (o: Fila = {}): Fila => ({
    id: DE_PISO,
    estado: "en_evolucion",
    requiere_protocolo: false,
    egreso_en: null,
    ...o,
  });
  const leer = async (e: Fila[], c: Fila[] = []) =>
    (
      await leerPacientesEnQuirofano(
        cliente({
          estancias: e,
          cirugias: c,
          programaciones_quirofano: [{ id: PROGRAMACION, cirugia_id: CIRUGIA }],
        }),
        [DE_PISO],
      )
    )?.[0];
  const cirugia = (estado: string) => ({ id: CIRUGIA, estancia_id: DE_PISO, estado });

  it("sin protocolo ni cirugía: no", async () => {
    expect(await leer([estancia()])).toEqual({ estancia: DE_PISO, puedeSalir: false, ids: [] });
  });
  it("en protocolo, recién ingresado o listo: sí; egresado: no", async () => {
    for (const estado of ["recien_ingresado", "listo_para_programar"])
      expect((await leer([estancia({ estado, requiere_protocolo: true })]))?.puedeSalir).toBe(true);
    const fuera = { estado: "recien_ingresado", requiere_protocolo: true, egreso_en: "2026-12-01" };
    expect((await leer([estancia(fuera)]))?.puedeSalir).toBe(false);
  });
  it("con cirugía sin cerrar: sí; ya operado: solo por sus ids", async () => {
    for (const estado of ["en_cola", "programada", "suspendida"])
      expect((await leer([estancia()], [cirugia(estado)]))?.puedeSalir).toBe(true);
    expect(await leer([estancia()], [cirugia("realizada")])).toEqual({
      estancia: DE_PISO,
      puedeSalir: false,
      ids: [CIRUGIA, PROGRAMACION],
    });
  });
  it("si algo falla o el pedido no es válido: null", async () => {
    const c = cliente({ estancias: [estancia()], cirugias: null });
    expect(await leerPacientesEnQuirofano(c, [DE_PISO])).toBeNull();
    expect(await leerPacientesEnQuirofano(c, ["otra cosa"])).toBeNull();
    expect(await leerPacientesEnQuirofano(c, [])).toBeNull();
  });
});
