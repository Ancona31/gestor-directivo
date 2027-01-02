import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CargaMiServicio } from "@/lib/datos/quirofano/mi-servicio/carga";
import type { Cambio } from "@/lib/en-vivo/cursor";
import type { OpcionesPagina } from "@/lib/en-vivo/pantalla-por-cambios";

/**
 * Una lectura completa y una de unos cuantos que llegan casi a la vez: la segunda, antes de que React pinte la
 * primera. Lo que se pinta al final es lo de la completa. React va simulado para decidir aquí cuándo se pinta.
 */
const { r, red } = vi.hoisted(() => {
  const casillas: unknown[] = [];
  let i = 0;
  let cola: (() => void)[] = [];
  let efectos: (() => void)[] = [];
  const casilla = <T>(inicial: () => T): { v: T } =>
    (casillas[i++] ??= { v: inicial() }) as { v: T };
  const cambio = (a: unknown[] | undefined, b: unknown[] | undefined) =>
    !a || !b || a.some((x, k) => !Object.is(x, b[k]));
  const recordar = <T>(f: () => T, deps?: unknown[]): T => {
    const c = casilla<{ deps?: unknown[]; de?: T }>(() => ({}));
    if (cambio(c.v.deps, deps)) c.v = { deps, de: f() };
    return c.v.de as T;
  };
  const efecto = (f: () => unknown, deps?: unknown[]) => {
    const c = casilla<{ deps?: unknown[] }>(() => ({}));
    if (!cambio(c.v.deps, deps)) return;
    c.v = { deps };
    efectos.push(f);
  };
  return {
    r: {
      react: {
        useState<T>(x: T | (() => T)) {
          const c = casilla(() => (typeof x === "function" ? (x as () => T)() : x));
          const poner = (y: T | ((v: T) => T)) =>
            void cola.push(() => (c.v = typeof y === "function" ? (y as (v: T) => T)(c.v) : y));
          return [c.v, recordar(() => poner, [])];
        },
        useRef: <T>(x: T) => casilla(() => ({ current: x })).v,
        useCallback: <T>(f: T, deps: unknown[]) => recordar(() => f, deps),
        useMemo: recordar,
        useEffect: efecto,
        useLayoutEffect: efecto,
      },
      /** Aplica lo que se guardó en el estado y vuelve a pintar. */
      pintar<T>(pantalla: () => T): T {
        let sale: T;
        do {
          const pendientes = cola;
          cola = [];
          for (const f of pendientes) f();
          i = 0;
          efectos = [];
          sale = pantalla();
          for (const f of efectos) f();
        } while (cola.length);
        return sale;
      },
      empezar() {
        casillas.length = 0;
        cola = [];
      },
    },
    /** Las lecturas que van en camino, por su nombre. */
    red: new Map<string, (x: unknown) => void>(),
  };
});
const enCamino = (nombre: string) => new Promise((listo) => red.set(nombre, listo));
let telefono: OpcionesPagina;

vi.mock("react", () => r.react);
vi.mock("next/navigation", () => ({
  usePathname: () => "/quirofano",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/navegacion/fila", () => ({
  leerAparte: (nombre: string) => enCamino(nombre),
  soloLeer: (f: string) => enCamino(f),
}));
vi.mock("@/lib/servidor/quirofano/mi-servicio/acciones", () => ({
  leerPeriodoMsAccion: "otra semana",
  leerMiServicioSemanaAccion: "otra semana",
  releerMsAccion: "completa",
}));
vi.mock("@/lib/navegacion/acciones", () => ({
  fallaDeAccionCallada: () => null,
  sinConexionCallada: () => null,
  siFallaLaAccion: (f: () => unknown) => f,
}));
vi.mock("./useVecinas", () => ({ useVecinas: () => VECINAS }));
vi.mock("./useEnCurso", () => ({ useEnCurso: () => EN_CURSO }));
vi.mock("@/lib/en-vivo/filtro-quirofano", () => ({ mostrarAhora: () => undefined }));
vi.mock("@/app/(personal)/_piso/AlInstante", () => ({ useLlegando: () => false }));
vi.mock("@/app/(personal)/quirofano/_mi-servicio/enVivo", () => ({ filtrarPacientes: () => null }));
vi.mock("@/lib/en-vivo/useLeePorCambios", () => ({ useLeePorCambios: () => true }));
vi.mock("@/lib/en-vivo/vigia-de-la-pestana", () => ({ mirarCambios: null }));
vi.mock("@/lib/en-vivo/conexion", () => ({}));
vi.mock("@/lib/en-vivo/pantalla-por-cambios", () => ({
  mirarQuirofano: (o: OpcionesPagina) => {
    telefono = o;
    return { refrescoTermino() {}, pintadaNueva() {}, revisar() {}, cancelar() {} };
  },
}));
const VECINAS = { tomar: () => null, tirarSi: () => undefined };
const EN_CURSO = [false, (f: () => unknown) => void f()];

const { useCargaMs } = await import("./useCargaMs");
const { useDatosMs } = await import("./telefono/useDatosMs");

vi.stubGlobal("window", { addEventListener() {}, history: { pushState() {}, replaceState() {} } });
vi.stubGlobal("document", { addEventListener() {}, visibilityState: "visible" });
afterAll(() => void vi.unstubAllGlobals());

const en = (n: number) => `${"a".repeat(16)}.${n}:${n}:`;
const LUNES = "2027-01-04";
const OTRO_LUNES = "2027-01-11";
const P = "0b0e0a0c-0000-4000-8000-0000000000a1";
const semana = (lunes: string, generadoEn: string) => ({
  ...{ lunes, dias: [lunes], hoy: LUNES, generadoEn, puedeProgramar: true },
  ...{ turnos: [], salas: [], franjaColegiada: [], fueraDeTurno: [] },
});
const cola = (...ids: string[]) => ({
  piso: ids.map((id) => ({
    ...{ ref: { tipo: "estancia", id }, posicion: null, detenido: null, diasEstancia: 1 },
    paciente: { edad: 40 },
  })),
  ...{ externa: [], suspendidas: [] },
});
const AVISOS = { sinCierre: [], sinCodigo: [], faltaUsado: null };
const OPERADAS = { sinComoSale: [], sinIngresar: [], hojasImpresas: [] };
const CARGA = {
  ...{ vista: "semana", dia: LUNES, hoy: LUNES, huella: en(10), cola: cola("antes") },
  ...{ lectura: semana(LUNES, "1"), urgencias: null, ...AVISOS, ...OPERADAS },
} as unknown as CargaMiServicio;
/** De unos cuantos: solo P, que entró a la cola. */
const UNOS = {
  ...{ hoy: LUNES, ids: [P], cola: cola(P), orden: { externa: [], suspendidas: [] } },
  ...{ relojes: {}, semana: null, avisos: AVISOS, huella: en(12) },
};
const CAMBIO: Cambio[] = [{ clase: "paciente", sujeto: P, dia: null }];
const hasta = (tx: string) => ({ tx: [tx], cursor: null });
const llega = async (nombre: string, x: unknown) => {
  red.get(nombre)!(x);
  for (let k = 0; k < 20; k++) await Promise.resolve();
};
const ids = (c: { piso: { ref: { id: string } }[] }) => c.piso.map((i) => i.ref.id).sort();

beforeEach(() => {
  r.empezar();
  red.clear();
});

describe("en computadora", () => {
  const usePantalla = () => useCargaMs(CARGA, () => undefined);
  const completa = {
    ...{ semana: { lectura: semana(LUNES, "2"), ...OPERADAS }, cola: cola("antes", "nuevo") },
    ...{ avisos: AVISOS, huella: en(11) },
  };

  it("sola, se une a lo que se ve", async () => {
    const unos = r.pintar(usePantalla).releerUnos(CAMBIO, hasta("11"), null);
    await llega("miServicioDeUnos", UNOS);
    expect(await unos).toBe(true);
    expect(ids(r.pintar(usePantalla).carga.cola)).toEqual([P, "antes"]);
  });

  it("la completa llegó y no se ha pintado: no la pisa; si no trae este cambio, se lee completa", async () => {
    const v = r.pintar(usePantalla);
    const unos = v.releerUnos(CAMBIO, hasta("11"), null);
    void v.releer();
    await llega("completa", completa);
    await llega("miServicioDeUnos", UNOS);
    expect(await unos).toBe(false);
    const { carga, vigilado } = r.pintar(usePantalla);
    expect(ids(carga.cola)).toEqual(["antes", "nuevo"]);
    expect(vigilado.huella).toBe(en(11));
  });

  it("la otra semana llegó y no se ha pintado: se queda esa", async () => {
    const v = r.pintar(usePantalla);
    const unos = v.releerUnos(CAMBIO, hasta("11"), null);
    v.ir({ vista: "semana", dia: OTRO_LUNES });
    await llega("otra semana", {
      semana: { lectura: semana(OTRO_LUNES, "2"), ...OPERADAS },
      huella: en(11),
    });
    await llega("miServicioDeUnos", UNOS);
    expect(await unos).toBe(false);
    expect(r.pintar(usePantalla).carga.lectura?.lunes).toBe(OTRO_LUNES);
  });

  describe("con el mes ya leído", () => {
    const MES = [{ fecha: "2027-01-01" }];
    const conMes = { ...CARGA, mes: MES } as unknown as CargaMiServicio;
    const useConMes = () => useCargaMs(conMes, () => undefined);
    const alMes = { vista: "mes", dia: LUNES } as const;

    for (const pintado of [true, false])
      it(`se pasa al Mes mientras va${pintado ? "" : ", sin pintarse aún"}: no lo borra y se lee completa`, async () => {
        const v = r.pintar(useConMes);
        const unos = v.releerUnos(CAMBIO, hasta("11"), null);
        v.ir(alMes);
        if (pintado) r.pintar(useConMes);
        await llega("miServicioDeUnos", UNOS);
        expect(await unos).toBe(false);
        const { carga } = r.pintar(useConMes);
        expect([carga.vista, carga.mes]).toEqual(["mes", MES]);
      });

    it("se pasa al Mes cuando ya llegó y no se ha pintado: se lee, porque ya no se tiene", async () => {
      const v = r.pintar(useConMes);
      const unos = v.releerUnos(CAMBIO, hasta("11"), null);
      await llega("miServicioDeUnos", UNOS);
      expect(await unos).toBe(true);
      v.ir(alMes);
      expect(r.pintar(useConMes).camino?.vista).toBe("mes");
      await llega("otra semana", { mes: MES, huella: en(12) });
      const { carga } = r.pintar(useConMes);
      expect([carga.vista, carga.mes]).toEqual(["mes", MES]);
    });
  });
});

describe("en teléfono", () => {
  const usePantalla = () => useDatosMs(CARGA);
  const completa = {
    ...{ semana: semana(LUNES, "2"), cola: cola("antes", "nuevo"), avisos: AVISOS },
    ...{ resto: OPERADAS, huella: en(11) },
  };

  it("sola, se une a lo que se ve", async () => {
    r.pintar(usePantalla);
    const unos = telefono.releerUnos!(CAMBIO, hasta("11"), null);
    await llega("miServicioDeUnos", UNOS);
    expect(await unos).toBe(true);
    expect(ids(r.pintar(usePantalla).cola)).toEqual([P, "antes"]);
  });

  it("la completa llegó y no se ha pintado: no la pisa", async () => {
    const v = r.pintar(usePantalla);
    void v.recargar();
    await llega("miServicio", completa);
    // Sale justo entonces: lo que se ve aún es lo de antes, así que no se une a eso.
    expect(telefono.releerUnos!(CAMBIO, hasta("11"), null)).toBeNull();
    expect(ids(r.pintar(usePantalla).cola)).toEqual(["antes", "nuevo"]);
  });

  it("si la completa salió después y llegó antes, la de unos cuantos no la pisa", async () => {
    const v = r.pintar(usePantalla);
    const unos = telefono.releerUnos!(CAMBIO, hasta("11"), null);
    void v.recargar();
    await llega("miServicio", completa);
    await llega("miServicioDeUnos", UNOS);
    expect(await unos).toBe(false);
    expect(ids(r.pintar(usePantalla).cola)).toEqual(["antes", "nuevo"]);
  });

  it("la otra semana llegó y no se ha pintado: se queda esa", async () => {
    const v = r.pintar(usePantalla);
    const unos = telefono.releerUnos!(CAMBIO, hasta("11"), null);
    v.irASemana(OTRO_LUNES);
    await llega("otra semana", semana(OTRO_LUNES, "2"));
    await llega("miServicioDeUnos", UNOS);
    expect(await unos).toBe(false);
    expect(r.pintar(usePantalla).lectura?.lunes).toBe(OTRO_LUNES);
  });

  it("con una completa en camino no sale: la descartaría", async () => {
    const v = r.pintar(usePantalla);
    void v.recargar();
    expect(telefono.releerUnos!(CAMBIO, hasta("11"), null)).toBeNull();
    expect(red.has("miServicioDeUnos")).toBe(false);
    await llega("miServicio", completa);
    expect(ids(r.pintar(usePantalla).cola)).toEqual(["antes", "nuevo"]);
  });
});
