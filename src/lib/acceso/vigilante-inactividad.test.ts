import { beforeEach, describe, expect, it } from "vitest";
import { crearVigilante, esUsoReal, EVENTOS_DE_USO, type Respuesta } from "./vigilante-inactividad";

const MIN = 60_000;
const LIMITE = 15 * MIN;

/** Reloj, red y base de mentira. La base bloquea a los `limite` de su último latido recibido. */
function montar({ limite = LIMITE as number | null } = {}) {
  const m = {
    t: 1_000_000,
    ultimoEnBase: 1_000_000,
    red: true,
    latidos: 0,
    lecturas: 0,
    bloqueos: 0,
    tapadas: 0,
  };
  const estado = (): Respuesta =>
    m.t - m.ultimoEnBase > (limite ?? LIMITE) ? "bloqueada" : "vigente";
  const v = crearVigilante({
    limiteMs: limite,
    ahora: () => m.t,
    latir: async () => {
      if (!m.red) return null;
      m.latidos += 1;
      const e = estado();
      if (e === "vigente") m.ultimoEnBase = m.t;
      return e;
    },
    leer: async () => {
      m.lecturas += 1;
      return m.red ? estado() : null;
    },
    alBloquear: () => (m.bloqueos += 1),
    alNoSaber: () => (m.tapadas += 1),
  });
  const asentar = () => new Promise<void>((r) => setImmediate(r));
  return {
    m,
    v,
    usar: async () => {
      v.usar();
      await asentar();
    },
    /** Pasa el tiempo con el reloj del navegador revisando cada 10 s. */
    pasar: async (ms: number, usarCada?: number) => {
      const fin = m.t + ms;
      let siguiente = usarCada ? m.t + usarCada : Infinity;
      while (m.t < fin && m.bloqueos === 0) {
        m.t += 10_000;
        if (m.t >= siguiente) {
          v.usar();
          siguiente += usarCada!;
        }
        v.revisar();
        await asentar();
      }
    },
  };
}

let e: ReturnType<typeof montar>;
beforeEach(() => {
  e = montar();
});

describe("qué cuenta como uso", () => {
  it("tocar, teclear, escribir y desplazarse; nunca `scroll` (programa e inercia)", () => {
    expect([...EVENTOS_DE_USO].sort()).toEqual([
      "input",
      "keydown",
      "pointerdown",
      "touchmove",
      "wheel",
    ]);
  });
  it("no lo que simula el programa ni una tecla que se quedó oprimida", () => {
    expect(esUsoReal({ isTrusted: true })).toBe(true);
    expect(esUsoReal({ isTrusted: false })).toBe(false);
    expect(esUsoReal({ isTrusted: true, repeat: true })).toBe(false);
    expect(esUsoReal(new Event("wheel"))).toBe(false);
  });
});

describe("bloqueo por inactividad en el navegador", () => {
  it("sin uso, bloquea al cumplirse el tiempo y no antes; no manda latidos solo", async () => {
    await e.pasar(LIMITE);
    expect(e.m.bloqueos).toBe(0);
    await e.pasar(20_000);
    expect(e.m.bloqueos).toBe(1);
    expect(e.m.latidos).toBe(0);
  });

  it("la computadora compartida, en su tiempo", async () => {
    e = montar({ limite: 3 * MIN });
    await e.usar();
    await e.pasar(3 * MIN);
    expect(e.m.bloqueos).toBe(0);
    await e.pasar(20_000);
    expect(e.m.bloqueos).toBe(1);
  });

  it("con uso cada poco sigue abierta horas, con un latido cada 30 s como mucho", async () => {
    await e.pasar(3 * 60 * MIN, 10_000);
    expect(e.m.bloqueos).toBe(0);
    expect(e.m.latidos).toBeLessThanOrEqual(3 * 60 * 2 + 1);
    // Y al dejar de usarla, se bloquea.
    await e.pasar(LIMITE + 30_000);
    expect(e.m.bloqueos).toBe(1);
  });

  it("otra pestaña en uso: no saca a nadie; se bloquea cuando la base lo haga", async () => {
    await e.pasar(10 * MIN);
    e.m.ultimoEnBase = e.m.t; // la otra pestaña
    await e.pasar(14 * MIN);
    expect(e.m.bloqueos).toBe(0);
    await e.pasar(2 * MIN);
    expect(e.m.bloqueos).toBe(1);
    // Preguntar no es usar: ninguna de las dos pestañas mantiene viva a la otra.
    expect(e.m.latidos).toBe(0);
  });

  it("al volver del reposo, el toque no revive lo vencido", async () => {
    e.m.t += 40 * MIN;
    await e.usar();
    expect(e.m.latidos).toBe(0);
    expect(e.m.bloqueos).toBe(1);
  });

  it("al volver a una pestaña quieta con otra en uso, el toque sí cuenta", async () => {
    e.m.t += 40 * MIN;
    e.m.ultimoEnBase = e.m.t - MIN;
    await e.usar();
    expect(e.m.bloqueos).toBe(0);
    expect(e.m.latidos).toBe(1);
    await e.pasar(14 * MIN);
    expect(e.m.bloqueos).toBe(0);
  });

  it("latido fallido: se repite en cuanto vuelve la red, sin inundarla", async () => {
    e.m.red = false;
    await e.usar();
    await e.usar();
    await e.pasar(20_000);
    e.m.red = true;
    await e.pasar(10_000);
    expect(e.m.latidos).toBe(1);
    // Quien solo tocó una vez y sigue leyendo no pierde su tiempo.
    await e.pasar(14 * MIN);
    expect(e.m.bloqueos).toBe(0);
  });

  it("latido fallido de hace rato: ya no se manda (no alarga una pantalla sola)", async () => {
    e.m.red = false;
    await e.usar();
    await e.pasar(3 * MIN);
    e.m.red = true;
    await e.pasar(MIN);
    expect(e.m.latidos).toBe(0);
  });

  it("bloqueada en la base mientras alguien la toca: no lo saca (conserva lo que tiene a medias)", async () => {
    e.m.ultimoEnBase = e.m.t - 40 * MIN;
    await e.usar();
    expect(e.m.latidos).toBe(1);
    expect(e.m.bloqueos).toBe(0);
  });

  it("vencida y sin respuesta del servidor: a la segunda se tapa, y al volver la red decide la base", async () => {
    e.m.red = false;
    await e.pasar(LIMITE + 10_000);
    expect(e.m.tapadas).toBe(0);
    await e.pasar(10_000);
    expect(e.m.tapadas).toBe(1);
    expect(e.m.bloqueos).toBe(0);
    e.m.red = true;
    await e.pasar(10_000);
    expect(e.m.bloqueos).toBe(1);
  });

  it("sin límite (primer ingreso): avisa el uso y nunca saca", async () => {
    e = montar({ limite: null });
    await e.usar();
    await e.pasar(60 * MIN);
    expect(e.m.latidos).toBe(1);
    expect(e.m.bloqueos).toBe(0);
  });
});
