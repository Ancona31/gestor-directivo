import { describe, expect, it } from "vitest";
import { congelar, type ClaveDeGuardado } from "@/lib/dominio/guardado";
import { guardarSinPisar, type Paso, type Respuesta, type Resultado } from "./guardar-sin-pisar";

type Codigos = Record<string, string | null>;

/** Una base con la regla de 1309 y la de 1380: la misma clave no vuelve a guardar; si ya no está lo que dejó, choca. */
function base(hay: Codigos) {
  const claves = new Set<string>();
  const usadas: string[] = [];
  return {
    hay,
    usadas,
    guardar(nuevo: Codigos, visto: Codigos, clave: string): Resultado {
      usadas.push(clave);
      const repetido = claves.has(clave);
      const datos = Object.keys(nuevo)
        .filter((k) => (repetido || hay[k] !== (visto[k] ?? null)) && hay[k] !== nuevo[k])
        .map((dato) => ({ dato, ahora: hay[dato], por: null, en: null }));
      if (datos.length) return { ok: false, choque: { tipo: "cambio", datos } };
      if (repetido) return { ok: true };
      claves.add(clave);
      Object.assign(hay, nuevo);
      return { ok: true };
    },
  };
}
function persona(b: ReturnType<typeof base>, respuestas: Respuesta[] = []) {
  const clave: { current: ClaveDeGuardado | null } = { current: null };
  const preguntas: string[] = [];
  return {
    preguntas,
    poner(nuevo: Codigos, visto: Codigos, { sePierde = false } = {}) {
      let queda = nuevo;
      const paso = (): Paso<Codigos, Resultado, string> => {
        const d = queda;
        return {
          envio: d,
          lanzar: async (v, k) => {
            const r = b.guardar(d, v, k);
            return sePierde ? null : r;
          },
          textos: (x) => x.dato,
        };
      };
      return guardarSinPisar({
        ...paso(),
        clave,
        visto: congelar(visto),
        preguntar: async (_c, dato) => {
          preguntas.push(dato);
          return respuestas.shift()!;
        },
        alDejar: (d) => {
          queda = Object.fromEntries(Object.entries(queda).filter(([k]) => k !== d.dato));
          return Object.keys(queda).length ? paso() : null;
        },
      });
    },
  };
}

describe("la clave de cada guardado", () => {
  it("reintentar lo mismo, visto igual: la misma clave y un solo guardado", async () => {
    const b = base({ donadores: "0" });
    const beto = persona(b);
    expect(await beto.poner({ donadores: "2" }, { donadores: "0" }, { sePierde: true })).toBeNull();
    expect(await beto.poner({ donadores: "2" }, { donadores: "0" })).toEqual({ ok: true });
    expect(new Set(b.usadas).size).toBe(1);
  });
  it("se perdió la respuesta, otra persona lo cambió y se vuelve a poner lo mismo: sí se guarda", async () => {
    const b = base({ donadores: "0" });
    const beto = persona(b);
    await beto.poner({ donadores: "2" }, { donadores: "0" }, { sePierde: true });
    b.hay.donadores = "1";
    expect(await beto.poner({ donadores: "2" }, { donadores: "1" })).toEqual({ ok: true });
    expect(b.hay.donadores).toBe("2");
    expect(new Set(b.usadas).size).toBe(2);
  });
  it("la base dijo «conflicto» sin decir qué (apagado): volver a poner lo mismo es otro guardado", async () => {
    const clave: { current: ClaveDeGuardado | null } = { current: null };
    const usadas: string[] = [];
    const intento = (r: Resultado) =>
      guardarSinPisar<Codigos, Resultado, string>({
        clave,
        visto: congelar({ donadores: "0" } as Codigos),
        envio: { donadores: "2" },
        lanzar: async (_v, k) => {
          usadas.push(k);
          return r;
        },
        textos: (x) => x.dato,
        preguntar: async () => "cerrar",
      });
    await intento(null);
    await intento({ ok: false, codigo: "conflicto" });
    await intento({ ok: true });
    expect(usadas[1]).toBe(usadas[0]);
    expect(usadas[2]).not.toBe(usadas[1]);
  });
});

describe("se perdió la respuesta, otra persona lo cambió y se repite sin haberlo visto", () => {
  const perdido = async (respuestas: Respuesta[], deBeto: string) => {
    const b = base({ notas: "0" });
    const ana = persona(b, respuestas);
    await ana.poner({ notas: "Ana" }, { notas: "0" }, { sePierde: true });
    b.hay.notas = deBeto;
    return { b, ana, repetir: () => ana.poner({ notas: "Ana" }, { notas: "0" }) };
  };
  it("se pregunta; «Poner» guarda y la X vuelve a preguntar", async () => {
    const { b, ana, repetir } = await perdido(["cerrar", "poner"], "Beto");
    expect(await repetir()).toMatchObject({ ok: false, dejo: false });
    expect(b.hay.notas).toBe("Beto");
    expect(await repetir()).toEqual({ ok: true });
    expect(b.hay.notas).toBe("Ana");
    expect(ana.preguntas).toEqual(["notas", "notas"]);
  });
  it("también si la otra persona lo regresó a como estaba al abrir: «Poner» no da vueltas", async () => {
    const { b, ana, repetir } = await perdido(["poner"], "0");
    expect(await repetir()).toEqual({ ok: true });
    expect(b.hay.notas).toBe("Ana");
    expect(ana.preguntas).toEqual(["notas"]);
  });
  it("apagado, el rechazo por versión se dice una vez; volver a guardar es otra clave", async () => {
    const usadas: string[] = [];
    const clave: { current: ClaveDeGuardado | null } = { current: null };
    const guardar = () =>
      guardarSinPisar<Codigos, Resultado, string>({
        clave,
        envio: "x",
        visto: congelar<Codigos>({ notas: null }),
        lanzar: async (_v, k) => {
          usadas.push(k);
          return usadas.length === 1 ? null : { ok: false, codigo: "conflicto" };
        },
        textos: () => "",
        preguntar: async () => "cerrar",
      });
    for (let i = 0; i < 3; i++) await guardar();
    expect(usadas[1]).toBe(usadas[0]);
    expect(usadas[2]).not.toBe(usadas[1]);
  });
  it("tras «Dejar», ponerlo otra vez habiéndolo visto es otro guardado", async () => {
    const { b, ana, repetir } = await perdido(["dejar"], "0");
    expect(await repetir()).toMatchObject({ ok: false, dejo: true });
    expect(await repetir()).toEqual({ ok: true });
    expect(b.hay.notas).toBe("Ana");
    expect(ana.preguntas).toEqual(["notas"]);
  });
});

describe("lo que se elige en la tarjeta", () => {
  const deAna = () => base({ operacion: "Ana", diagnostico: "Ana" });
  const nada = { operacion: null, diagnostico: null };
  const deBeto = { operacion: "Beto", diagnostico: "Beto" };

  it("«Poner» en uno y «Dejar» en el otro: se guarda el que se puso", async () => {
    const b = deAna();
    const beto = persona(b, ["dejar", "poner"]);
    expect(await beto.poner(deBeto, nada)).toEqual({ ok: true });
    expect(b.hay).toEqual({ operacion: "Ana", diagnostico: "Beto" });
    // En el otro orden, lo ya contestado no se vuelve a preguntar.
    const c = deAna();
    const otra = persona(c, ["poner", "dejar"]);
    expect(await otra.poner(deBeto, nada)).toEqual({ ok: true });
    expect(c.hay).toEqual({ operacion: "Beto", diagnostico: "Ana" });
    expect(otra.preguntas).toEqual(["operacion", "diagnostico"]);
  });
  it("«Dejar» en el único que chocó: lo demás se guarda", async () => {
    const b = base({ operacion: "Ana", diagnostico: null });
    expect(await persona(b, ["dejar"]).poner(deBeto, nada)).toEqual({ ok: true });
    expect(b.hay).toEqual({ operacion: "Ana", diagnostico: "Beto" });
  });
  it("«Dejar» sin nada más que guardar, y la X: no se guarda y se sabe cuál fue", async () => {
    const b = deAna();
    expect(await persona(b, ["dejar"]).poner({ operacion: "Beto" }, nada)).toMatchObject({
      ok: false,
      dejo: true,
    });
    expect(await persona(b, ["cerrar"]).poner(deBeto, nada)).toMatchObject({
      ok: false,
      dejo: false,
    });
    expect(b.hay).toEqual({ operacion: "Ana", diagnostico: "Ana" });
  });
});
