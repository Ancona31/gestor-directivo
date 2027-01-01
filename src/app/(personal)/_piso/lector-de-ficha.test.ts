import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PARTES_DE_FICHA,
  type LineaDeFicha,
  type ParteDeFicha,
} from "@/lib/dominio/censo/lectura-ficha";
import { FallaDeLectura } from "@/lib/navegacion/leer-api";
import {
  crearLectorDeFicha,
  ESPERA_AL_CAMBIAR_MS,
  leerFichaPorRed,
  type VivoDeFicha,
} from "./lector-de-ficha";

const linea = (
  estancia: string,
  parte: ParteDeFicha,
  valor: unknown = `${parte} de ${estancia}`,
  huella: string | null = "h1",
) => ({ estancia, parte, ok: true, valor, huella }) as LineaDeFicha;
const caida = (estancia: string, parte: ParteDeFicha) =>
  ({ estancia, parte, ok: false, error: "se cayó" }) as LineaDeFicha;

/** Red de mentira: cada petición queda abierta hasta que la prueba la contesta. */
function red() {
  const viajes: {
    estancia: string;
    partes: ParteDeFicha[] | null;
    senal: AbortSignal;
    llega: (l: LineaDeFicha) => void;
    termina: () => Promise<void>;
    falla: (e: unknown) => Promise<void>;
  }[] = [];
  const lector = crearLectorDeFicha(
    (estancia, partes, senal, llega) =>
      new Promise((listo, mal) => {
        const dejar = async () => void (await vi.advanceTimersByTimeAsync(0));
        viajes.push({
          estancia,
          partes,
          senal,
          llega,
          termina: () => (listo(), dejar()),
          falla: (e) => (mal(e), dejar()),
        });
      }),
  );
  return { viajes, lector };
}
type Lector = ReturnType<typeof red>["lector"];
/** Lo que hace la pantalla al mostrar (o actualizar) a un paciente. */
const mostrar = (lector: Lector, estancia: string, clave = "1") =>
  PARTES_DE_FICHA.forEach((p) => lector.seguir(estancia, p, clave));
const pasar = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("la ficha en una sola lectura", () => {
  it("abrir hace UNA petición y cada parte se ve en cuanto llega", async () => {
    const { viajes, lector } = red();
    mostrar(lector, "a");
    await pasar();
    expect(viajes.map((v) => [v.estancia, v.partes])).toEqual([["a", null]]);
    viajes[0].llega(linea("a", "fotos"));
    expect(lector.leer().partes).toEqual({ fotos: { valor: "fotos de a", error: null } });
  });

  it("una parte caída no tumba a las demás, y «Reintentar» lee solo esa", async () => {
    const { viajes, lector } = red();
    mostrar(lector, "a");
    await pasar();
    for (const p of PARTES_DE_FICHA)
      viajes[0].llega(p === "laboratorios" ? caida("a", p) : linea("a", p));
    await viajes[0].termina();
    const { laboratorios, ...otras } = lector.leer().partes;
    expect(laboratorios).toEqual({ valor: null, error: "se cayó" });
    expect(Object.values(otras).every((p) => p.error === null)).toBe(true);
    lector.releer("a", ["laboratorios"]);
    await pasar();
    expect(viajes[1].partes).toEqual(["laboratorios"]);
    viajes[1].llega(linea("a", "laboratorios"));
    expect(lector.leer().partes.laboratorios?.error).toBeNull();
  });

  it("si la respuesta se corta, lo que no llegó lo dice y lo que llegó se queda", async () => {
    const { viajes, lector } = red();
    mostrar(lector, "a");
    await pasar();
    viajes[0].llega(linea("a", "historial"));
    await viajes[0].falla(new FallaDeLectura("Tu sesión terminó.", true));
    expect(lector.leer().partes.historial).toEqual({ valor: "historial de a", error: null });
    expect(lector.leer().partes.adjuntos).toEqual({ valor: null, error: "Tu sesión terminó." });
  });

  it("lo que cambia se vuelve a leer junto y sin perder lo que ya se veía", async () => {
    const { viajes, lector } = red();
    mostrar(lector, "a");
    await pasar();
    PARTES_DE_FICHA.forEach((p) => viajes[0].llega(linea("a", p)));
    await viajes[0].termina();
    mostrar(lector, "a"); // la misma pantalla otra vez: nada
    await pasar();
    expect(viajes).toHaveLength(1);
    lector.seguir("a", "historial", "2");
    lector.seguir("a", "fotos", "2");
    await pasar();
    expect(viajes).toHaveLength(2);
    expect(viajes[1].partes).toEqual(["historial", "fotos"]);
    await viajes[1].falla(new Error("sin red"));
    expect(lector.leer().partes.historial?.valor).toBe("historial de a");
    expect(lector.leer().partes.historial?.error).toMatch(/No hubo respuesta/);
  });

  it("una respuesta vieja no pisa a una más nueva", async () => {
    const { viajes, lector } = red();
    mostrar(lector, "a");
    await pasar();
    lector.releer("a", ["historial"]);
    await pasar();
    viajes[1].llega(linea("a", "historial", "nuevo"));
    viajes[0].llega(linea("a", "historial", "viejo"));
    await viajes[0].falla(new Error("sin red"));
    expect(lector.leer().partes.historial).toEqual({ valor: "nuevo", error: null });
  });
});

describe("al cambiar de paciente", () => {
  it("nunca queda a la vista nada del anterior, aunque su respuesta llegue tarde", async () => {
    const { viajes, lector } = red();
    mostrar(lector, "a");
    await pasar();
    viajes[0].llega(linea("a", "fotos"));
    mostrar(lector, "b");
    // En el acto, antes de leer nada de «b».
    expect(lector.leer()).toEqual({ estancia: "b", partes: {} });
    expect(viajes[0].senal.aborted).toBe(true);
    viajes[0].llega(linea("a", "historial"));
    await viajes[0].termina();
    await pasar(ESPERA_AL_CAMBIAR_MS);
    // Ni una línea con el internamiento equivocado dentro de la petición buena.
    viajes[1].llega(linea("a", "historial"));
    viajes[1].llega(linea("b", "historial"));
    expect(lector.leer()).toEqual({
      estancia: "b",
      partes: { historial: { valor: "historial de b", error: null } },
    });
  });

  it("hojear rápido solo lee al primero y al último", async () => {
    const { viajes, lector } = red();
    mostrar(lector, "a");
    await pasar();
    for (const e of ["b", "c", "d", "e"]) {
      mostrar(lector, e);
      await pasar(ESPERA_AL_CAMBIAR_MS - 50);
    }
    await pasar(50);
    expect(viajes.map((v) => v.estancia)).toEqual(["a", "e"]);
  });

  it("cerrar la ficha cancela y olvida; volver a abrir empieza de nuevo", async () => {
    const { viajes, lector } = red();
    mostrar(lector, "a");
    await pasar();
    lector.soltar();
    expect(viajes[0].senal.aborted).toBe(true);
    expect(lector.leer()).toEqual({ estancia: null, partes: {} });
    lector.releer("a", ["fotos"]);
    await pasar();
    expect(viajes).toHaveLength(1);
    mostrar(lector, "a");
    await pasar();
    expect(viajes).toHaveLength(2);
  });
});

describe("en vivo", () => {
  /** La pantalla con la versión del paciente; `leidoCon`: lo último fue algo que guardó quien mira. */
  const vivo = (lector: Lector, version: number, leidoCon: VivoDeFicha["leidoCon"]) =>
    PARTES_DE_FICHA.forEach((p) => lector.seguir("a", p, "1", { version, leidoCon }));
  /** Abierta y leída por completo con la huella h1. */
  async function abierta() {
    const r = red();
    vivo(r.lector, 0, null);
    await pasar();
    PARTES_DE_FICHA.forEach((p) => r.viajes[0].llega(linea("a", p)));
    await r.viajes[0].termina();
    return r;
  }

  it("el aviso de otra persona vuelve a leer la ficha, en un viaje", async () => {
    const { viajes, lector } = await abierta();
    vivo(lector, 1, null);
    await pasar();
    expect(viajes).toHaveLength(2);
    expect(viajes[1].partes).toEqual(PARTES_DE_FICHA);
  });

  it("el propio no vuelve a leer lo que ya se leyó con ese cambio", async () => {
    const { viajes, lector } = await abierta();
    // Guardó algo: su hoja volvió a leer los laboratorios, ya con la huella nueva.
    lector.releer("a", ["laboratorios"]);
    await pasar();
    viajes[1].llega(linea("a", "laboratorios", "nuevo", "h2"));
    await viajes[1].termina();
    vivo(lector, 1, "h2");
    await pasar();
    // Solo lo que aún no lo trae, una vez.
    expect(viajes[2].partes).toEqual(PARTES_DE_FICHA.filter((p) => p !== "laboratorios"));
    PARTES_DE_FICHA.forEach((p) => viajes[2].llega(linea("a", p, "nuevo", "h2")));
    await viajes[2].termina();
    vivo(lector, 2, "h2");
    await pasar();
    expect(viajes).toHaveLength(3);
  });

  it("si el propio llega con la lectura en camino, espera a ver si ya lo trae", async () => {
    const { viajes, lector } = await abierta();
    lector.releer("a", PARTES_DE_FICHA);
    await pasar();
    vivo(lector, 1, "h2");
    await pasar();
    expect(viajes).toHaveLength(2);
    PARTES_DE_FICHA.forEach((p) =>
      viajes[1].llega(linea("a", p, "nuevo", p === "fotos" ? "h1" : "h2")),
    );
    await viajes[1].termina();
    expect(viajes).toHaveLength(3);
    expect(viajes[2].partes).toEqual(["fotos"]);
  });

  it("con el registro de cambios: solo se leen las partes que aún no traen ese guardado", async () => {
    const { viajes, lector } = await abierta();
    const en = (tx: number) => `${"a".repeat(16)}.${tx + 1}:${tx + 1}:`;
    // La hoja ya volvió a leer los laboratorios, con el 12 adentro; lo demás es de antes.
    lector.releer("a", ["laboratorios"]);
    await pasar();
    viajes[1].llega(linea("a", "laboratorios", "nuevo", en(12)));
    await viajes[1].termina();
    vivo(lector, 1, { tx: ["12"], cursor: null });
    await pasar();
    expect(viajes[2].partes).toEqual(PARTES_DE_FICHA.filter((p) => p !== "laboratorios"));
    // Venían en camino y llegaron sin el 13: se piden otra vez; la que sí lo trae, no.
    vivo(lector, 2, { tx: ["12", "13"], cursor: null });
    const [primera, ...otras] = viajes[2].partes!;
    viajes[2].llega(linea("a", primera, "nuevo", en(13)));
    otras.forEach((p) => viajes[2].llega(linea("a", p, "nuevo", en(12))));
    await viajes[2].termina();
    await pasar();
    expect(new Set(viajes[3].partes)).toEqual(new Set([...otras, "laboratorios"]));
  });

  it("la lectura que venía en camino falló: lo de otra persona se pide una vez más, sin ciclarse", async () => {
    const { viajes, lector } = await abierta();
    lector.releer("a", ["fotos"]);
    await pasar();
    vivo(lector, 1, { tx: ["12"], cursor: null });
    await pasar();
    viajes[1].llega(caida("a", "fotos"));
    await viajes[1].termina();
    await pasar();
    const conFotos = () => viajes.slice(2).filter((v) => v.partes?.includes("fotos"));
    expect(conFotos()).toHaveLength(1);
    conFotos()[0].llega(caida("a", "fotos"));
    await conFotos()[0].termina();
    await pasar(5_000);
    expect(conFotos()).toHaveLength(1);
  });

  it("guardar una foto sí relee aunque lo último en vivo haya sido propio", async () => {
    const { viajes, lector } = await abierta();
    vivo(lector, 1, "h1");
    lector.seguir("a", "adjuntos", "foto nueva", { version: 1, leidoCon: "h1" });
    await pasar();
    expect(viajes[1].partes).toEqual(["adjuntos"]);
  });

  it("una parte que falló no queda al día: ni con el aviso propio ni si nada cambia", async () => {
    const { viajes, lector } = await abierta();
    vivo(lector, 1, null);
    await pasar();
    PARTES_DE_FICHA.forEach((p) =>
      viajes[1].llega(p === "historial" ? caida("a", p) : linea("a", p, "nuevo", "h2")),
    );
    await viajes[1].termina();
    expect(lector.leer().partes.historial).toEqual({ valor: "historial de a", error: "se cayó" });
    vivo(lector, 2, "h2");
    await pasar();
    expect(viajes[2].partes).toEqual(["historial"]);
    await viajes[2].falla(new Error("sin red"));
    lector.releerFallidas();
    await pasar();
    expect(viajes[3].partes).toEqual(["historial"]);
    viajes[3].llega(linea("a", "historial", "nuevo", "h2"));
    await viajes[3].termina();
    lector.releerFallidas();
    await pasar();
    expect(viajes).toHaveLength(4);
  });
});

describe("la sesión se cierra o cambia de persona", () => {
  it("cancela, vacía y no pide nada sola; al reintentar con sesión, vuelve", async () => {
    const { viajes, lector } = red();
    mostrar(lector, "a");
    await pasar();
    viajes[0].llega(linea("a", "historial"));
    lector.cerrar();
    expect(viajes[0].senal.aborted).toBe(true);
    viajes[0].llega(linea("a", "adjuntos"));
    for (const p of PARTES_DE_FICHA) {
      expect(lector.leer().partes[p]?.valor).toBeNull();
      expect(lector.leer().partes[p]?.error).toMatch(/sesión terminó/);
    }
    mostrar(lector, "a");
    lector.releerFallidas();
    await pasar(1_000);
    expect(viajes).toHaveLength(1);
    lector.releer("a", ["historial"]);
    await pasar();
    viajes[1].llega(linea("a", "historial"));
    expect(lector.leer().partes.historial).toEqual({ valor: "historial de a", error: null });
  });
});

describe("leerFichaPorRed", () => {
  it("entrega cada línea completa aunque la red la parta a media letra", async () => {
    const bytes = new TextEncoder().encode(
      [linea("a", "historial", "Día ñ"), linea("a", "fotos")]
        .map((l) => `${JSON.stringify(l)}\n`)
        .join(""),
    );
    const cuerpo = new ReadableStream({
      start(c) {
        for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7));
        c.close();
      },
    });
    const pedir = vi.fn(async () => new Response(cuerpo));
    vi.stubGlobal("fetch", pedir);
    const llegaron: LineaDeFicha[] = [];
    await leerFichaPorRed("a", ["historial", "fotos"], new AbortController().signal, (l) =>
      llegaron.push(l),
    );
    vi.unstubAllGlobals();
    expect(llegaron).toEqual([linea("a", "historial", "Día ñ"), linea("a", "fotos")]);
    expect(pedir).toHaveBeenCalledWith(
      "/api/censo/ficha?estancia=a&partes=historial,fotos",
      expect.objectContaining({ cache: "no-store" }),
    );
  });
});
