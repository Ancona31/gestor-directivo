import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearPuestaAlDia } from "./al-dia";
import { unirLotes, type Lote } from "./aplicador";
import { esPropioDeQuirofano } from "./propio";
import { vigilarToques } from "./toques";

/**
 * Lo que guarda quien mira se lee UNA vez: la lectura de su acción. Se simula el servicio entero
 * (la base con su huella, el equipo que guarda, el canal) y se cuentan las lecturas de la pantalla.
 */
const X = "0b0e0a0c-0000-4000-8000-00000000000a";
const Y = "0b0e0a0c-0000-4000-8000-00000000000b";
const RED = 100;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** La base: cada cambio mueve la huella. */
const base = () => {
  let n = 1;
  return { cambiar: () => void n++, huella: () => `h${n}` };
};

async function equipo(bd: ReturnType<typeof base>, o: { enUso?: boolean } = {}) {
  const e = {
    pintada: bd.huella() as string | null,
    /** Lecturas de toda la pantalla: las de la acción y las del en vivo. */
    lecturas: 0,
    partes: [] as Lote[],
    lotes: [] as Lote[],
    releer: async () => {},
    enviando: 0,
    visible: true,
    sinHuella: false,
    sinRed: false,
  };
  /** El servidor lee la huella, luego los datos, y el pintado llega un rato después. */
  const leerPantalla = async (tarda = 300) => {
    e.lecturas += 1;
    const huella = bd.huella();
    await new Promise((r) => setTimeout(r, tarda));
    e.pintada = huella;
    al.pintadaNueva();
  };
  e.releer = leerPantalla;
  const leerHuella = vi.fn(async () => {
    await new Promise((r) => setTimeout(r, RED));
    if (e.sinRed) return undefined;
    return e.sinHuella ? null : bd.huella();
  });
  const al = crearPuestaAlDia({
    visible: () => e.visible,
    seguro: () => true,
    guardando: () => e.enviando > 0,
    pudoSerAqui: () => o.enUso ?? true,
    pintada: () => e.pintada,
    leerHuella,
    aplicar: (lote) => {
      e.lotes.push(lote);
      void leerPantalla().then(al.refrescoTermino);
    },
    sinCambios: (lote) => e.partes.push(lote),
  });
  /** Una acción que guarda: escribe, y su respuesta trae la pantalla leída (o se pierde). */
  const guardar = async (g: { respuesta?: "llega" | "se pierde"; tarda?: number } = {}) => {
    e.enviando += 1;
    await new Promise((r) => setTimeout(r, RED));
    bd.cambiar();
    if (g.respuesta !== "se pierde") await leerPantalla(g.tarda);
    else await new Promise((r) => setTimeout(r, RED));
    e.enviando -= 1;
    al.yaMismo();
  };
  // Con el canal arriba (y su primera comparación ya hecha) no hay sondeo que se mezcle.
  al.estado(true);
  await pasar(RED);
  leerHuella.mockClear();
  return { e, al, guardar, leerHuella };
}
const pasarSolo = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const pasar = (ms = 10_000) => vi.advanceTimersByTimeAsync(ms);

describe("el aviso de lo que guardó quien mira", () => {
  it("con la huella igual no relee: una lectura por guardado (antes, dos)", async () => {
    const bd = base();
    const ahora = await equipo(bd);
    void ahora.guardar();
    await pasar(RED + 50);
    ahora.al.aviso(X, true);
    await pasar();
    expect(ahora.e.lecturas).toBe(1);
    // Lo que la ficha lee aparte sí se entera, solo de su paciente.
    expect(ahora.e.partes.map((l) => [...l])).toEqual([[X]]);

    // El mismo guardado sin reconocer a quien mira, como hasta ahora.
    const antes = await equipo(bd);
    void antes.guardar();
    await pasar(RED + 50);
    antes.al.aviso(X);
    await pasar();
    expect(antes.e.lecturas).toBe(2);
  });

  it("si en medio entró el cambio de otra persona, relee aunque su aviso no haya llegado", async () => {
    const bd = base();
    const { e, al, guardar } = await equipo(bd);
    await Promise.all([guardar(), pasar(RED + 300)]);
    bd.cambiar();
    al.aviso(X, true);
    await pasar();
    expect(e.lecturas).toBe(2);
    expect(e.pintada).toBe(bd.huella());
  });

  it("llega antes de que termine la acción: espera, y no compara a medias", async () => {
    const { e, al, guardar, leerHuella } = await equipo(base());
    void guardar({ tarda: 5_000 });
    await pasar(RED + 10);
    al.aviso(X, true);
    await pasar(4_000);
    expect(leerHuella).not.toHaveBeenCalled();
    await pasar();
    expect(leerHuella).toHaveBeenCalledTimes(1);
    expect(e.lecturas).toBe(1);
  });

  it("si la lectura de la acción aterriza después de comparar, la espera en vez de leer otra vez", async () => {
    const bd = base();
    const { e, al } = await equipo(bd);
    bd.cambiar();
    al.aviso(X, true);
    await pasar(800);
    // Aterriza lo que pidió la pantalla por su cuenta (router.refresh tras guardar).
    e.pintada = bd.huella();
    al.pintadaNueva();
    await pasar();
    expect(e.lotes).toEqual([]);
    expect(e.partes).toHaveLength(1);
  });

  it("si lo que aterriza es más nuevo que lo comparado, compara de nuevo y no relee", async () => {
    const bd = base();
    const { e, al, leerHuella } = await equipo(bd);
    bd.cambiar();
    al.aviso(X, true);
    await pasar(800);
    bd.cambiar();
    e.pintada = bd.huella();
    al.pintadaNueva();
    await pasar();
    expect(leerHuella).toHaveBeenCalledTimes(2);
    expect(e.lotes).toEqual([]);
  });

  it("varios guardados seguidos: una lectura cada uno, ninguna de más", async () => {
    const bd = base();
    const { e, al, guardar } = await equipo(bd);
    for (const p of [X, Y, X]) {
      void guardar();
      await pasar(RED + 100);
      al.aviso(p, true);
      await pasar(400);
    }
    await pasar();
    expect(e.lecturas).toBe(3);
    expect(e.pintada).toBe(bd.huella());
  });

  it("si se perdió la respuesta de la acción, relee", async () => {
    const bd = base();
    const { e, al, guardar } = await equipo(bd);
    void guardar({ respuesta: "se pierde" });
    await pasar(RED + 10);
    al.aviso(X, true);
    await pasar();
    expect(e.lecturas).toBe(1);
    expect(e.pintada).toBe(bd.huella());
  });

  it("respuesta perdida: con la comprobación y su relectura en camino, una sola lectura", async () => {
    const bd = base();
    const { e, al, guardar } = await equipo(bd);
    // Como `conComprobacion`: mira si quedó (no toca lo pintado) y luego la pantalla relee.
    void guardar({ respuesta: "se pierde" })
      .then(() => pasarSolo(200))
      .then(() => e.releer());
    await pasar(RED + 10);
    al.aviso(X, true);
    await pasar();
    expect(e.lecturas).toBe(1);
    expect(e.pintada).toBe(bd.huella());
  });

  it("sin red no relee la página ni da lo propio por leído; al volver, se pone al día una vez", async () => {
    const bd = base();
    const { e, al, guardar } = await equipo(bd);
    void guardar({ respuesta: "se pierde" });
    await pasar(RED + 10);
    e.sinRed = true;
    al.aviso(X, true);
    await pasar(30_000);
    expect([e.lecturas, e.partes.length]).toEqual([0, 0]);
    expect(e.pintada).not.toBe(bd.huella());
    e.sinRed = false;
    await pasar();
    expect(e.pintada).toBe(bd.huella());
    await pasar(30_000);
    expect(e.lecturas).toBe(1);
  });

  it("una acción que falla no avisa ni relee", async () => {
    const { e, al } = await equipo(base());
    al.yaMismo();
    await pasar();
    expect(e.lecturas).toBe(0);
  });

  it("sin huella (la de ahora o la pintada) no decide: relee", async () => {
    const bd = base();
    const a = await equipo(bd);
    a.e.sinHuella = true;
    a.al.aviso(X, true);
    await pasar();
    expect(a.e.lotes).toHaveLength(1);
    const b = await equipo(bd);
    b.e.pintada = null;
    b.al.aviso(X, true);
    await pasar();
    expect(b.e.lotes).toHaveLength(1);
  });

  it("dos equipos de la misma persona: el que guardó lee una vez; el otro se pone al día en el acto", async () => {
    const bd = base();
    const este = await equipo(bd);
    const otro = await equipo(bd, { enUso: false });
    void este.guardar();
    await pasar(RED + 50);
    este.al.aviso(X, true);
    otro.al.aviso(X, true);
    await pasar(1_000);
    expect(otro.e.pintada).toBe(bd.huella());
    await pasar();
    expect(este.e.lecturas).toBe(1);
    expect(otro.e.lecturas).toBe(1);
  });

  it("el otro equipo, aunque también se esté usando, se pone al día", async () => {
    const bd = base();
    const otro = await equipo(bd);
    bd.cambiar();
    otro.al.aviso(X, true);
    await pasar(2_500);
    expect(otro.e.lecturas).toBe(1);
    expect(otro.e.pintada).toBe(bd.huella());
  });

  it("junto con el aviso de otra persona: una sola lectura, con los dos pacientes", async () => {
    const bd = base();
    const { e, al } = await equipo(bd);
    bd.cambiar();
    bd.cambiar();
    al.aviso(X, true);
    al.aviso(Y);
    await pasar();
    expect(e.lotes.map((l) => [...l].sort())).toEqual([[X, Y]]);
    expect(e.partes).toEqual([]);
  });

  it("el de otra persona mientras se espera la propia lectura no espera", async () => {
    const bd = base();
    const { e, al } = await equipo(bd);
    bd.cambiar();
    al.aviso(X, true);
    await pasar(600);
    al.aviso(Y);
    await pasar(450);
    expect(e.lotes.map((l) => [...l].sort())).toEqual([[X, Y]]);
    await pasar();
    expect(e.lecturas).toBe(1);
  });

  it("el de otra persona que llega durante la comparación propia no se pierde", async () => {
    const { e, al } = await equipo(base());
    al.aviso(Y);
    al.aviso(X, true);
    al.revisar();
    await pasar();
    expect(e.lecturas).toBe(1);
  });

  it("con la pestaña oculta no compara; al volver, sí", async () => {
    const bd = base();
    const { e, al, leerHuella } = await equipo(bd);
    e.visible = false;
    bd.cambiar();
    al.aviso(X, true);
    await pasar();
    expect(leerHuella).not.toHaveBeenCalled();
    e.visible = true;
    al.yaMismo();
    await pasar();
    expect(e.pintada).toBe(bd.huella());
  });

  it("sin canal no hay avisos: el sondeo de respaldo sigue igual", async () => {
    const bd = base();
    const { e, al, guardar } = await equipo(bd);
    al.estado(false);
    await pasar(RED);
    void guardar();
    await pasar(20_000);
    expect(e.lecturas).toBe(1);
    bd.cambiar();
    await pasar(7_000);
    expect(e.lecturas).toBe(2);
    al.cancelar();
  });

  it("al cancelar no queda nada pendiente", async () => {
    const bd = base();
    const { e, al } = await equipo(bd);
    bd.cambiar();
    al.aviso(X, true);
    await pasar(700);
    al.cancelar();
    await pasar();
    expect(e.lecturas).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("de quién es el aviso de Quirófano", () => {
  const YO = X;
  const aviso = (fecha: string | null, por: string | null = YO) => ({
    sala: null,
    fecha,
    servicioHospital: null,
    por,
  });
  const propio = (a: ReturnType<typeof aviso>, yo: string | null = YO) =>
    esPropioDeQuirofano(a, yo, "2026-12-07", "2026-12-13");

  it("propio: sin fecha (material) o con fecha en el rango de la huella", () => {
    expect(propio(aviso(null))).toBe(true);
    expect(propio(aviso("2026-12-07"))).toBe(true);
    expect(propio(aviso("2026-12-13"))).toBe(true);
  });
  it("con fecha fuera del rango la huella no lo ve: se relee", () => {
    expect(propio(aviso("2026-12-06"))).toBe(false);
    expect(propio(aviso("2026-12-14"))).toBe(false);
  });
  it("de otra persona, del sistema o sin saber quién mira: se relee", () => {
    expect(propio(aviso(null, Y))).toBe(false);
    expect(propio(aviso(null, null))).toBe(false);
    expect(propio(aviso(null, null), null)).toBe(false);
  });
});

it("vigilarToques: solo cuenta lo reciente, y se puede quitar", () => {
  const doc = new EventTarget();
  const t = vigilarToques(doc);
  expect(t.recientes()).toBe(false);
  doc.dispatchEvent(new Event("pointerdown"));
  expect(t.recientes()).toBe(true);
  vi.advanceTimersByTime(30_000);
  expect(t.recientes()).toBe(false);
  t.quitar();
  doc.dispatchEvent(new Event("keydown"));
  expect(t.recientes()).toBe(false);
});

it("unirLotes: «todos» gana; si no, los pacientes de los dos", () => {
  expect(unirLotes(new Set([X]), null)).toEqual(new Set([X]));
  expect(unirLotes(new Set([X]), new Set([Y]))).toEqual(new Set([X, Y]));
  expect(unirLotes(new Set([X]), "todos")).toBe("todos");
});
