import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearPuestaAlDia } from "@/lib/en-vivo/al-dia";
import { clienteConCookies } from "./cookies";
import { HUELLA_INCOMPLETA, huellaDeLoLeido } from "./en-vivo";
import { cargarMesa } from "./quirofano/mesa/carga";

/**
 * Una pantalla a la que le faltó una parte nunca queda «al día», aunque la parte tenga su respaldo y
 * nadie lo diga: se prueba con el cliente de verdad y una red simulada.
 */
vi.mock("./entorno", () => ({
  entornoPublicoSupabase: () => ({ url: "http://bd.prueba", clavePublica: "publica" }),
}));

const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "content-type": "application/json" },
  });
/** La red: por nombre de función, su respuesta (o un error). */
const red = (rutas: Record<string, () => Response>) =>
  vi.stubGlobal("fetch", async (u: RequestInfo | URL) => {
    const nombre = new URL(u instanceof Request ? u.url : u).pathname.split("/").pop()!;
    return (rutas[nombre] ?? (() => json(null)))();
  });
const nuevo = () => clienteConCookies({ leer: () => [], escribir: () => undefined });
/** Una lectura con respaldo, como las de las pantallas. */
const leer = (c: ReturnType<typeof nuevo>, nombre: string) =>
  Promise.resolve(c.schema("app").rpc(nombre as never))
    .then((r) => {
      if (r.error) throw new Error(r.error.message);
      return r.data;
    })
    .catch(() => null);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("la huella de lo leído", () => {
  it("todo bien: la huella tal cual (también null)", async () => {
    red({ censo: () => json({}) });
    const c = nuevo();
    await leer(c, "censo");
    expect(huellaDeLoLeido(c, "h1")).toBe("h1");
    expect(huellaDeLoLeido(c, null)).toBeNull();
  });

  it.each([
    ["el servidor falló", () => json({ code: "57014", message: "statement timeout" }, 500)],
    ["sin conexiones", () => json({ message: "x" }, 503)],
    ["la sesión venció", () => json({ message: "JWT expired" }, 401)],
    ["límite de peticiones", () => json({ message: "x" }, 429)],
    ["la función aún no está", () => json({ code: "PGRST202", message: "x" }, 404)],
    [
      "sin red",
      () => {
        throw new TypeError("fetch failed");
      },
    ],
  ])("una parte cayó en su respaldo (%s): incompleta", async (_, respuesta) => {
    red({ censo: () => json({}), modo: respuesta });
    const c = nuevo();
    expect(await Promise.all([leer(c, "censo"), leer(c, "modo")])).toEqual([{}, null]);
    expect(huellaDeLoLeido(c, "h1")).toBe(HUELLA_INCOMPLETA);
    expect(huellaDeLoLeido(c, null)).toBe(HUELLA_INCOMPLETA);
  });

  it("lo que daría lo mismo al repetir (sin permiso, no válido) no cuenta", async () => {
    red({
      cola: () => json({ code: "42501", message: "Solo el jefe" }, 403),
      mes: () => json({ code: "22023", message: "Elige el mes" }, 400),
    });
    const c = nuevo();
    await Promise.all([leer(c, "cola"), leer(c, "mes")]);
    expect(huellaDeLoLeido(c, "h1")).toBe("h1");
  });

  it("cada petición lleva la suya: la falla de una no mancha a otra", async () => {
    red({ modo: () => json({}, 500) });
    const [a, b] = [nuevo(), nuevo()];
    await leer(a, "modo");
    expect(huellaDeLoLeido(a, "h1")).toBe(HUELLA_INCOMPLETA);
    expect(huellaDeLoLeido(b, "h1")).toBe("h1");
  });

  it("de punta a punta en la mesa: si falla la bandeja, se ve igual pero no queda al día", async () => {
    const bien = {
      colegiada_estado: () => json(null),
      huella_de_quirofano: () => json("h1"),
      mesa_semana: () => json({ lunes: "2026-12-07", turnos: [], salas: [] }),
      mesa_cola: () => json([]),
      mesa_bandeja: () => json({ porAutorizar: [], mePiden: [], propuestas: [] }),
      mesa_avisos: () => json([]),
    };
    const colegiada = await import("./quirofano/colegiada");
    vi.spyOn(colegiada, "leerEstadoColegiada").mockResolvedValue({
      estrenado: true,
      hoy: "2026-12-08",
      vigente: null,
      zona: "UTC",
    } as never);
    red(bien);
    expect((await cargarMesa(nuevo(), {}))?.huella).toBe("h1");
    red({ ...bien, mesa_bandeja: () => json({ message: "x" }, 500) });
    const carga = await cargarMesa(nuevo(), {});
    expect(carga?.lectura.lunes).toBe("2026-12-07");
    expect(carga?.huella).toBe(HUELLA_INCOMPLETA);
  });
});

describe("una pantalla incompleta en vivo", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  function pantalla(sigueFallando: () => boolean) {
    const e = { pintada: HUELLA_INCOMPLETA as string, lecturas: 0 };
    const al = crearPuestaAlDia({
      visible: () => true,
      seguro: () => true,
      pintada: () => e.pintada,
      leerHuella: async () => "h1",
      aplicar: () => {
        e.lecturas += 1;
        setTimeout(() => {
          e.pintada = sigueFallando() ? HUELLA_INCOMPLETA : "h1";
          al.pintadaNueva();
          al.refrescoTermino();
        }, 100);
      },
    });
    return { e, al };
  }
  const pasar = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  it("su propio aviso y el regreso a la pestaña la releen aunque nada haya cambiado", async () => {
    const { e, al } = pantalla(() => false);
    al.estado(true);
    await pasar(1_000);
    expect([e.lecturas, e.pintada]).toEqual([1, "h1"]);
    e.pintada = HUELLA_INCOMPLETA;
    al.aviso("p1", true);
    await pasar(5_000);
    expect([e.lecturas, e.pintada]).toEqual([2, "h1"]);
    e.pintada = HUELLA_INCOMPLETA;
    al.revisar();
    await pasar(5_000);
    expect([e.lecturas, e.pintada]).toEqual([3, "h1"]);
    al.aviso("p1", true);
    al.revisar();
    await pasar(5_000);
    expect(e.lecturas).toBe(3);
  });

  it("si la parte sigue fallando no se cicla: una lectura por aviso, y sin canal, al ritmo del sondeo", async () => {
    const { e, al } = pantalla(() => true);
    al.estado(true);
    await pasar(60_000);
    expect(e.lecturas).toBe(1);
    al.aviso("p1", true);
    await pasar(60_000);
    expect(e.lecturas).toBe(2);
    al.estado(false);
    await pasar(1_000);
    const antes = e.lecturas;
    await pasar(60_000);
    expect(e.lecturas - antes).toBeLessThanOrEqual(10);
    expect(e.lecturas - antes).toBeGreaterThan(5);
    al.cancelar();
  });
});
