import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Cambio, Clase, Desde } from "./cursor";
import { crearVigia, TIEMPOS, type LoQueCambio } from "./desde";

const YO = "0b0e0a0c-0000-4000-8000-000000000001";
const OTRO = "0b0e0a0c-0000-4000-8000-000000000002";
const P1 = "0b0e0a0c-0000-4000-8000-0000000000a1";
const P2 = "0b0e0a0c-0000-4000-8000-0000000000a2";

/** Lo leído cuando ya habían terminado todos los guardados hasta `tx`, menos los abiertos. */
const en = (tx: number, abiertas: number[] = [], sello = "a".repeat(16)) =>
  `${sello}.${Math.min(tx + 1, ...abiertas)}:${tx + 1}:${abiertas.join(",")}`;
const cambio = (clase: Clase, sujeto: string | null = P1): Cambio => ({ clase, sujeto, dia: null });
const aviso = (tx: number, cambios: Cambio[] | "todo", por: string | null = OTRO) => ({
  tx: `${tx}`,
  por,
  cambios,
});

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const pasa = (ms: number) => vi.advanceTimersByTimeAsync(ms);

function armar({ vivo = true as boolean | null } = {}) {
  const estado = { visible: true, seguro: true, guardando: false };
  /** La base: los cambios por guardado. */
  const libreta: { tx: number; cambio: Cambio }[] = [];
  let ahora = 10;
  let falla = false;
  let acceso = true;
  const sinAcceso = vi.fn();
  const preguntar = vi.fn(async (cursor: string | null): Promise<Desde | null> => {
    if (falla) throw new Error("sin red");
    if (!acceso) return { acceso: false };
    const nuevo = en(ahora);
    if (cursor === null) return { acceso: true, cursor: nuevo, cambios: "todo" };
    const [, , hasta, abiertas] = /^(.*)\.\d+:(\d+):(.*)$/.exec(cursor)!.map(String);
    const sin = abiertas ? abiertas.split(",").map(Number) : [];
    return {
      acceso: true,
      cursor: nuevo,
      cambios: libreta
        .filter((l) => l.tx >= Number(hasta) || sin.includes(l.tx))
        .map((l) => l.cambio),
    };
  });
  const vigia = crearVigia({
    visible: () => estado.visible,
    preguntar,
    sinAcceso,
    azar: () => 0.5,
  });
  const mirar = (clases: Clase[], cursor: string | null = en(10)) => {
    const lecturas: LoQueCambio[] = [];
    const yaPintado: LoQueCambio[] = [];
    const mirando = vigia.mirar({
      cursor,
      interesa: (c) => clases.includes(c.clase),
      seguro: () => estado.seguro && !estado.guardando,
      guardando: () => estado.guardando,
      yo: YO,
      aplicar: (c) => lecturas.push(c),
      yaPintado: (c) => yaPintado.push(c),
    });
    return {
      lecturas,
      yaPintado,
      ...mirando,
      /** La lectura pedida llega, con lo que la base tiene en ese momento. */
      aterriza(leido: string | null = en(ahora)) {
        mirando.pintado(leido);
        mirando.termino();
      },
    };
  };
  if (vivo !== null) vigia.estado(vivo);
  return {
    vigia,
    estado,
    preguntar,
    sinAcceso,
    mirar,
    guarda(tx: number, ...cambios: Cambio[]) {
      ahora = Math.max(ahora, tx);
      libreta.push(...cambios.map((c) => ({ tx, cambio: c })));
    },
    fallar: (v: boolean) => void (falla = v),
    entrar: (v: boolean) => void (acceso = v),
  };
}

/** Conectada, al día y sin nada en camino. */
async function quieta(clases: Clase[] = ["paciente"]) {
  const a = armar();
  const censo = a.mirar(clases);
  await pasa(0);
  a.preguntar.mockClear();
  return { ...a, censo };
}

describe("un aviso", () => {
  it("de lo que no le importa: ni pregunta ni relee", async () => {
    const { vigia, guarda, preguntar, censo } = await quieta();
    guarda(11, cambio("material"));
    vigia.aviso(aviso(11, [cambio("material")]));
    await pasa(30_000);
    expect(preguntar).not.toHaveBeenCalled();
    expect(censo.lecturas).toEqual([]);
  });

  it("de lo que le importa: relee eso, una vez y sin preguntar", async () => {
    const { vigia, guarda, preguntar, censo } = await quieta();
    guarda(11, cambio("paciente"));
    vigia.aviso(aviso(11, [cambio("paciente"), cambio("material")]));
    await pasa(400);
    expect(censo.lecturas).toEqual([[cambio("paciente")]]);
    censo.aterriza();
    await pasa(30_000);
    expect(censo.lecturas).toHaveLength(1);
    expect(preguntar).not.toHaveBeenCalled();
  });

  it("espera 150 ms por si llega otro, y los que llegan juntos salen en una lectura", async () => {
    const { vigia, guarda, censo } = await quieta(["paciente", "pendiente"]);
    guarda(11, cambio("paciente"));
    vigia.aviso(aviso(11, [cambio("paciente")]));
    await pasa(100);
    guarda(12, cambio("pendiente"));
    vigia.aviso(aviso(12, [cambio("pendiente")]));
    await pasa(149);
    expect(censo.lecturas).toEqual([]);
    await pasa(1);
    expect(censo.lecturas).toEqual([[cambio("paciente"), cambio("pendiente")]]);
  });

  it("repetido (dos canales, o el mismo otra vez tras leer): una sola lectura", async () => {
    const { vigia, guarda, censo } = await quieta();
    guarda(11, cambio("paciente"));
    vigia.aviso(aviso(11, [cambio("paciente")]));
    vigia.aviso(aviso(11, [cambio("paciente")]));
    await pasa(400);
    censo.aterriza();
    vigia.aviso(aviso(11, [cambio("paciente")]));
    await pasa(10_000);
    expect(censo.lecturas).toHaveLength(1);
  });

  it("perdido: lo halla la pregunta de cada minuto aunque el canal parezca vivo", async () => {
    const { guarda, censo } = await quieta();
    guarda(11, cambio("paciente", P2));
    await pasa(TIEMPOS.conCanal * 1.2);
    expect(censo.lecturas).toEqual([[cambio("paciente", P2)]]);
  });

  it("en desorden: el 12 llega y se lee antes de que el 11 termine; el 11 no se pierde", async () => {
    const { vigia, guarda, censo } = await quieta();
    guarda(12, cambio("paciente", P2));
    vigia.aviso(aviso(12, [cambio("paciente", P2)]));
    await pasa(400);
    censo.aterriza(en(12, [11]));
    guarda(11, cambio("paciente", P1));
    vigia.aviso(aviso(11, [cambio("paciente", P1)]));
    await pasa(400);
    expect(censo.lecturas).toEqual([[cambio("paciente", P2)], [cambio("paciente", P1)]]);
  });

  it("en desorden y perdido: lo halla la pregunta", async () => {
    const { vigia, guarda, censo } = await quieta();
    guarda(12, cambio("paciente", P2));
    vigia.aviso(aviso(12, [cambio("paciente", P2)]));
    await pasa(400);
    censo.aterriza(en(12, [11]));
    guarda(11, cambio("paciente", P1));
    await pasa(TIEMPOS.conCanal * 1.2);
    expect(censo.lecturas[1]).toEqual([cambio("paciente", P1)]);
  });

  it("que llega mientras se lee otro: al aterrizar, se lee lo que faltó", async () => {
    const { vigia, guarda, censo } = await quieta();
    guarda(11, cambio("paciente", P1));
    vigia.aviso(aviso(11, [cambio("paciente", P1)]));
    await pasa(400);
    guarda(12, cambio("paciente", P2));
    vigia.aviso(aviso(12, [cambio("paciente", P2)]));
    await pasa(1_000);
    expect(censo.lecturas).toHaveLength(1);
    censo.aterriza(en(11));
    expect(censo.lecturas).toEqual([[cambio("paciente", P1)], [cambio("paciente", P2)]]);
  });

  it("lo que hay que averiguar se entrega aparte y solo se lee si al final importa", async () => {
    const { vigia, estado } = await quieta();
    const porVer = vi.fn();
    const lecturas: LoQueCambio[] = [];
    const mesa = vigia.mirar({
      cursor: en(10),
      interesa: (c) => c.clase === "cirugia",
      porVer,
      seguro: () => estado.seguro,
      aplicar: (c) => lecturas.push(c),
    });
    await pasa(0);
    vigia.aviso(aviso(11, [cambio("paciente"), cambio("paciente", P2)]));
    await pasa(1_000);
    expect(porVer.mock.calls).toEqual([
      [cambio("paciente"), "11", false],
      [cambio("paciente", P2), "11", false],
    ]);
    expect(lecturas).toEqual([]);
    mesa.anotar(cambio("paciente"), "11", false);
    await pasa(400);
    expect(lecturas).toEqual([[cambio("paciente")]]);
    mesa.pintado(en(11));
    mesa.termino();
    // Se averiguó tarde: ya se pintó con eso.
    mesa.anotar(cambio("paciente", P2), "11", false);
    await pasa(400);
    expect(lecturas).toHaveLength(1);
  });

  it("muchos seguidos salen juntos; «todo» vale por todos", async () => {
    const { vigia, censo } = await quieta();
    vigia.aviso(aviso(11, [cambio("paciente", P1)]));
    vigia.aviso(aviso(12, [cambio("paciente", P2)]));
    vigia.aviso(aviso(13, [cambio("paciente", P1)]));
    await pasa(400);
    expect(censo.lecturas).toEqual([[cambio("paciente", P1), cambio("paciente", P2)]]);
    censo.aterriza(en(13));
    vigia.aviso(aviso(14, [cambio("paciente", P1)]));
    vigia.aviso(aviso(15, "todo"));
    await pasa(400);
    expect(censo.lecturas[1]).toBe("todo");
  });

  it("que no se entiende: se pregunta", async () => {
    const { vigia, guarda, preguntar, censo } = await quieta();
    guarda(11, cambio("paciente"));
    vigia.aviso({ tx: null, por: null, cambios: "todo" });
    await pasa(0);
    expect(preguntar).toHaveBeenCalledTimes(1);
    expect(censo.lecturas).toEqual([[cambio("paciente")]]);
  });
});

describe("lo que guarda la misma persona", () => {
  it("la respuesta de su acción ya lo trae: no se relee, llegue el aviso antes o después", async () => {
    const { vigia, estado, guarda, censo } = await quieta();
    estado.guardando = true;
    guarda(11, cambio("paciente"));
    vigia.aviso(aviso(11, [cambio("paciente")], YO));
    await pasa(3_000);
    estado.guardando = false;
    await pasa(1_200);
    censo.pintado(en(11));
    expect(censo.yaPintado).toEqual([[cambio("paciente")]]);
    vigia.aviso(aviso(11, [cambio("paciente")], YO));
    await pasa(10_000);
    expect(censo.lecturas).toEqual([]);
    // Lo leído aparte sí se entera, sin releer la pantalla.
    expect(censo.yaPintado).toHaveLength(2);
  });

  it("si lo guardó en otro equipo, se relee tras un momento", async () => {
    const { vigia, guarda, censo } = await quieta();
    guarda(11, cambio("paciente"));
    vigia.aviso(aviso(11, [cambio("paciente")], YO));
    await pasa(TIEMPOS.esperaPropia - 1);
    expect(censo.lecturas).toEqual([]);
    await pasa(1);
    expect(censo.lecturas).toHaveLength(1);
  });

  it("si en medio guardó otra persona, no espera", async () => {
    const { vigia, censo } = await quieta();
    vigia.aviso(aviso(11, [cambio("paciente")], YO));
    vigia.aviso(aviso(12, [cambio("paciente")], OTRO));
    await pasa(400);
    expect(censo.lecturas).toHaveLength(1);
  });
});

describe("cuándo se relee", () => {
  it("nunca a media captura: espera y sale todo junto", async () => {
    const { vigia, estado, censo } = await quieta();
    estado.seguro = false;
    vigia.aviso(aviso(11, [cambio("paciente", P1)]));
    await pasa(5_000);
    vigia.aviso(aviso(12, [cambio("paciente", P2)]));
    await pasa(5_000);
    expect(censo.lecturas).toEqual([]);
    estado.seguro = true;
    censo.yaMismo();
    expect(censo.lecturas).toEqual([[cambio("paciente", P1), cambio("paciente", P2)]]);
  });

  it("oculta no pregunta ni lee; al volver, sí", async () => {
    const { vigia, estado, guarda, preguntar, censo } = await quieta();
    estado.visible = false;
    guarda(11, cambio("paciente", P1));
    vigia.aviso(aviso(11, [cambio("paciente", P1)]));
    guarda(12, cambio("paciente", P2));
    await pasa(600_000);
    expect(preguntar).not.toHaveBeenCalled();
    expect(censo.lecturas).toEqual([]);
    estado.visible = true;
    vigia.revisar();
    await pasa(0);
    expect(censo.lecturas).toEqual([[cambio("paciente", P1), cambio("paciente", P2)]]);
  });

  it("una lectura que falla no borra lo que falta: se repite sin prisa", async () => {
    const { vigia, censo } = await quieta();
    vigia.aviso(aviso(11, [cambio("paciente")]));
    await pasa(400);
    censo.aterriza(null);
    await pasa(TIEMPOS.sinCanal - 1);
    expect(censo.lecturas).toHaveLength(1);
    await pasa(1);
    expect(censo.lecturas).toHaveLength(2);
    censo.aterriza(en(11));
    await pasa(20_000);
    expect(censo.lecturas).toHaveLength(2);
  });

  it("lo que llega incompleto sin haberlo pedido (la respuesta de una acción) se vuelve a leer, cada vez con menos prisa", async () => {
    const { censo } = await quieta();
    censo.pintado(null);
    await pasa(TIEMPOS.sinCanal - 1);
    expect(censo.lecturas).toEqual([]);
    await pasa(1);
    expect(censo.lecturas).toEqual(["todo"]);
    censo.aterriza(null);
    await pasa(TIEMPOS.sinCanal * 2 - 1);
    expect(censo.lecturas).toHaveLength(1);
    await pasa(1);
    expect(censo.lecturas).toHaveLength(2);
    censo.aterriza();
    await pasa(TIEMPOS.conCanal * 2);
    expect(censo.lecturas).toHaveLength(2);
  });

  it("la respuesta se perdió y se vuelve a pintar lo mismo: no lo da por leído ni insiste sin parar", async () => {
    const { guarda, vigia, censo } = await quieta();
    guarda(11, cambio("paciente"));
    vigia.revisar();
    await pasa(0);
    expect(censo.lecturas).toHaveLength(1);
    censo.aterriza(en(10));
    await pasa(TIEMPOS.sinCanal - 1);
    expect(censo.lecturas).toHaveLength(1);
    await pasa(1);
    expect(censo.lecturas).toHaveLength(2);
  });

  it("una que nunca avisa que terminó no la deja sorda", async () => {
    const { vigia, censo } = await quieta();
    vigia.aviso(aviso(11, [cambio("paciente")]));
    await pasa(400 + TIEMPOS.lecturaMaxima + TIEMPOS.sinCanal);
    expect(censo.lecturas).toHaveLength(2);
  });

  it("si se pinta algo más viejo que lo ya sabido, pregunta desde ahí", async () => {
    const { guarda, preguntar, censo, vigia } = await quieta();
    guarda(11, cambio("material"));
    guarda(12, cambio("paciente", P2));
    vigia.revisar();
    await pasa(0);
    censo.aterriza(en(12));
    preguntar.mockClear();
    censo.pintado(en(10));
    await pasa(0);
    expect(preguntar).toHaveBeenCalledWith(en(10));
    expect(censo.lecturas).toEqual([[cambio("paciente", P2)], [cambio("paciente", P2)]]);
  });

  it("una pestaña oculta con cientos de avisos lee todo al volver", async () => {
    const { vigia, estado, censo } = await quieta();
    estado.visible = false;
    for (let tx = 11; tx < 311; tx++) vigia.aviso(aviso(tx, [cambio("paciente")]));
    estado.visible = true;
    vigia.revisar();
    await pasa(0);
    expect(censo.lecturas).toEqual(["todo"]);
  });
});

describe("comparar: ¿lo que se ve está al día?", () => {
  it("igual, cambió, o ya viene", async () => {
    const { guarda, censo } = await quieta();
    expect(await censo.comparar()).toBe("igual");
    guarda(11, cambio("material"));
    expect(await censo.comparar()).toBe("igual");
    guarda(12, cambio("paciente"));
    expect(await censo.comparar()).toBe("cambio");
    expect(censo.lecturas).toHaveLength(1);
    expect(await censo.comparar()).toBe("cambio");
    censo.aterriza();
    expect(await censo.comparar()).toBe("igual");
    expect(censo.lecturas).toHaveLength(1);
    expect(censo.yaPintado).toEqual([]);
  });

  it("sin canal, oculta, con la red caída, sin acceso o al irse: no se pudo", async () => {
    const { vigia, estado, fallar, entrar, censo } = await quieta();
    estado.visible = false;
    expect(await censo.comparar()).toBe("no-se-pudo");
    estado.visible = true;
    fallar(true);
    expect(await censo.comparar()).toBe("no-se-pudo");
    fallar(false);
    entrar(false);
    expect(await censo.comparar()).toBe("no-se-pudo");
    entrar(true);
    vigia.estado(false);
    expect(await censo.comparar()).toBe("no-se-pudo");
    vigia.estado(true);
    const r = censo.comparar();
    vigia.cancelar();
    expect(await r).toBe("no-se-pudo");
  });
});

describe("la pregunta", () => {
  it("al mirar con el canal abierto: lo que cambió entre leer y mirar", async () => {
    const { guarda, mirar } = armar();
    guarda(11, cambio("paciente"));
    const censo = mirar(["paciente"]);
    await pasa(0);
    expect(censo.lecturas).toEqual([[cambio("paciente")]]);
  });

  it("una por cursor, no una por parte de la pantalla", async () => {
    const { mirar, preguntar } = armar();
    mirar(["paciente"]);
    mirar(["pendiente"]);
    mirar(["guardia"], en(9));
    await pasa(0);
    expect(preguntar).toHaveBeenCalledTimes(2);
    await pasa(TIEMPOS.conCanal);
    expect(preguntar).toHaveBeenCalledTimes(3);
  });

  it("si falla se repite, cada vez más espaciada, y no se pierde nada", async () => {
    const { vigia, guarda, fallar, preguntar, censo } = await quieta();
    fallar(true);
    guarda(11, cambio("paciente"));
    vigia.revisar();
    await pasa(2_000);
    expect(preguntar).toHaveBeenCalledTimes(2);
    await pasa(4_000);
    expect(preguntar).toHaveBeenCalledTimes(3);
    await pasa(300_000);
    expect(preguntar.mock.calls.length).toBeLessThan(15);
    fallar(false);
    vigia.revisar();
    await pasa(0);
    expect(censo.lecturas).toEqual([[cambio("paciente")]]);
  });

  it("sin canal, cada 6 s; al volver el canal pregunta tras una espera al azar", async () => {
    const { vigia, preguntar } = await quieta();
    vigia.estado(false);
    await pasa(TIEMPOS.reconexion / 2);
    expect(preguntar).toHaveBeenCalledTimes(1);
    await pasa(TIEMPOS.sinCanal * 3);
    expect(preguntar).toHaveBeenCalledTimes(4);
    vigia.estado(true);
    await pasa(TIEMPOS.reconexion / 2 - 1);
    expect(preguntar).toHaveBeenCalledTimes(4);
    await pasa(1);
    expect(preguntar).toHaveBeenCalledTimes(5);
  });

  it("si el canal nunca conecta, pregunta tras la gracia", async () => {
    const { mirar, preguntar } = armar({ vivo: null });
    mirar(["paciente"]);
    await pasa(TIEMPOS.gracia - 1);
    expect(preguntar).not.toHaveBeenCalled();
    await pasa(1);
    expect(preguntar).toHaveBeenCalledTimes(1);
  });

  it("sin cursor (no se pudo leer) o de otra época: todo, una vez", async () => {
    const { mirar } = armar();
    const censo = mirar(["paciente"], null);
    await pasa(0);
    expect(censo.lecturas).toEqual(["todo"]);
    censo.aterriza();
    await pasa(TIEMPOS.conCanal * 2);
    expect(censo.lecturas).toHaveLength(1);
  });

  it("sin acceso lo dice y calla hasta que se lo piden", async () => {
    const { vigia, entrar, sinAcceso, preguntar, guarda, censo } = await quieta();
    entrar(false);
    vigia.revisar();
    await pasa(600_000);
    expect(sinAcceso).toHaveBeenCalledTimes(1);
    expect(preguntar).toHaveBeenCalledTimes(1);
    entrar(true);
    guarda(11, cambio("paciente"));
    vigia.revisar();
    await pasa(0);
    expect(censo.lecturas).toEqual([[cambio("paciente")]]);
  });

  it("sin acceso: si el servidor vuelve a pintar la pantalla, se vuelve a preguntar", async () => {
    const { vigia, censo, entrar, guarda, preguntar } = await quieta();
    entrar(false);
    vigia.revisar();
    await pasa(TIEMPOS.conCanal * 3);
    expect(preguntar).toHaveBeenCalledTimes(1);
    entrar(true);
    censo.pintado(en(10));
    guarda(11, cambio("paciente"));
    await pasa(TIEMPOS.conCanal);
    expect(censo.lecturas).toHaveLength(1);
  });

  it("al irse, nada queda andando", async () => {
    const { vigia, preguntar, censo } = await quieta();
    vigia.aviso(aviso(11, [cambio("paciente")]));
    censo.dejar();
    await pasa(600_000);
    expect(censo.lecturas).toEqual([]);
    expect(preguntar).not.toHaveBeenCalled();
    vigia.cancelar();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("cuántas veces pregunta", () => {
  it("si la base se mueve entre dos preguntas, las partes vuelven a preguntar juntas", async () => {
    const a = armar();
    a.mirar(["paciente"], en(10));
    a.mirar(["pendiente"], en(9));
    // La base se mueve entre una respuesta y la otra.
    const de = a.preguntar.getMockImplementation()!;
    let tx = 20;
    a.preguntar.mockImplementation(async (c) => {
      a.guarda(++tx, cambio("aviso"));
      return de(c);
    });
    await pasa(0);
    expect(a.preguntar).toHaveBeenCalledTimes(2);
    for (let i = 3; i < 8; i++) {
      await pasa(TIEMPOS.conCanal);
      expect(a.preguntar).toHaveBeenCalledTimes(i);
    }
  });

  it("lo de en medio no se pierde al quedarse con el cursor más viejo", async () => {
    const a = armar();
    const censo = a.mirar(["paciente"], en(10));
    const ficha = a.mirar(["pendiente"], en(9));
    const de = a.preguntar.getMockImplementation()!;
    let tx = 20;
    a.preguntar.mockImplementation(async (c) => {
      const r = await de(c);
      a.guarda(++tx, cambio("paciente"), cambio("pendiente"));
      return r;
    });
    await pasa(0);
    await pasa(TIEMPOS.conCanal);
    expect([censo.lecturas.length, ficha.lecturas.length]).toEqual([1, 1]);
  });

  it("al volver a la pestaña, quien revisa y quien compara esperan la misma respuesta", async () => {
    const { vigia, preguntar, censo } = await quieta();
    vigia.revisar();
    expect(await censo.comparar()).toBe("igual");
    expect(preguntar).toHaveBeenCalledTimes(1);
  });
});
