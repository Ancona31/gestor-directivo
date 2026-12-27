import { describe, expect, it } from "vitest";
import { escogido, primerElegido, siguienteElegido, type Elegido, type Objetivo } from "./elegido";

/** Un paso de la tanda (tomada a las 10) o una propuesta; cada uno de un paciente. */
const paso = (clave: string, paciente = clave, tomadoEn: string | null = "10"): Objetivo => ({
  clave,
  pacientes: [paciente],
  actos: { [clave]: tomadoEn ? [`tomado:${tomadoEn}`] : [] },
  tomadoEn,
});
const [a, b, c] = [paso("301"), paso("302"), paso("303")];
const [pa, pb] = [paso("p301", "301", null), paso("p302", "302", null)];

/** Lo que consta de quien mira: lo que ya tenía, y lo nuevo que hizo. */
const quien = (hizo: string[] = [], ultimaToma = "10") => ({
  actosDe: (id: string) => [
    ...(id.startsWith("p") ? [] : ["tomado:10"]),
    ...(hizo.includes(id) ? ["hecho"] : []),
  ],
  ultimaToma,
});
const nadie = quien();
const recorrer = (...listas: [readonly Objetivo[], ReturnType<typeof quien>?][]): Elegido =>
  listas
    .slice(1)
    .reduce(
      (e, [lista, q]) => siguienteElegido(e, lista, q ?? nadie),
      primerElegido(listas[0][0], listas[0][1] ?? nadie),
    );
const que = (e: Elegido) => (e.suelto ? "suelto" : e.clave);

/**
 * Cada acción por cada desenlace. En teléfono e iPad la lista es de uno (lo que se ve); en computadora,
 * todos los pasos. Lo que se comprueba: a quién le caería el siguiente toque, Intro o N.
 */
describe("a quién le cae el siguiente toque", () => {
  for (const [aparato, en] of [
    ["computadora", (...xs: Objetivo[]) => xs],
    ["teléfono e iPad", (...xs: Objetivo[]) => xs.slice(0, 1)],
  ] as const)
    describe(aparato, () => {
      // Hecho, capturar, imprimir, prioritario: se va de la vista al tocarlo.
      const hecho = quien(["301"]);
      it.each([
        [
          "se guardó: avanza",
          [
            [en(b, c), hecho],
            [en(b, c), hecho],
          ],
          "302",
        ],
        ["sin red, error 500 o rechazada: vuelve", [[en(b, c), hecho], [en(a, b, c)]], "301"],
        [
          "la resolvió otra persona a la vez",
          [[en(b, c), hecho], [en(a, b, c)], [en(b, c)]],
          "suelto",
        ],
        [
          "deshecha: vuelve, con otro id",
          [
            [en(b, c), hecho],
            [en(paso("301bis", "301"), b, c), hecho],
          ],
          "301bis",
        ],
        [
          "falla la primera de dos; la segunda quedó",
          [
            [en(b, c), hecho],
            [en(c), quien(["301", "302"])],
            [en(a, c), quien(["302"])],
          ],
          "301",
        ],
        ["era la última y falla", [[[], hecho], [en(a)]], "301"],
        [
          "era la última, y luego llega algo",
          [
            [[], hecho],
            [en(pb), hecho],
          ],
          "suelto",
        ],
      ] as [string, [Objetivo[], ReturnType<typeof quien>?][], string][])(
        "Hecho: %s",
        (_, pasos, r) => {
          expect(que(recorrer([en(a, b, c)], ...pasos))).toBe(r);
        },
      );
      // Abre una hoja, o espera a la base sin quitarla de la vista.
      it.each(["No ahora", "No se pudo", "capturar", "Empezar"])(
        "%s: cancelada, sin red o error 500, sigue en el mismo; si otra persona lo resuelve, suelto",
        () => {
          expect(que(recorrer([en(a, b, c)], [en(a, b, c)]))).toBe("301");
          expect(que(recorrer([en(a, b, c)], [en(a, b, c)], [en(b, c)]))).toBe("suelto");
          expect(que(recorrer([[pa]], [[pa]], [[pb]]))).toBe("suelto");
        },
      );
      it("No ahora y No se pudo, guardadas: avanzan", () => {
        expect(que(recorrer([en(a, b, c)], [en(b, c), hecho]))).toBe("302");
      });
      it("Empezar, guardada: pasa a la tanda, también desde «Ver todos»", () => {
        const nueva = paso("305", "305", "11");
        expect(que(recorrer([[pa]], [[nueva], quien([], "11")]))).toBe("305");
        // Si no la tomó ahora, no.
        expect(que(recorrer([[pa]], [[b]]))).toBe("suelto");
      });
      it("suelto, sigue suelto hasta que la persona escoge", () => {
        const s = recorrer([en(a, b, c)], [en(b, c)], [en(c)]);
        expect(que(s)).toBe("suelto");
        expect(que(escogido(s, en(c), 0))).toBe("303");
      });
    });
});

describe("siguienteElegido", () => {
  it("sigue en el suyo aunque cierren uno anterior, y no cambia si nada cambió", () => {
    const e = escogido(primerElegido([a, b, c], nadie), [a, b, c], 1);
    expect(siguienteElegido(e, [b, c], nadie)).toMatchObject({
      clave: "302",
      lugar: 0,
      suelto: false,
    });
    expect(siguienteElegido(e, [a, b, c], nadie)).toBe(e);
    const s = recorrer([[a, b]], [[b]]);
    expect(siguienteElegido(s, [b], nadie)).toBe(s);
    const nada = recorrer([[a]], [[], quien(["301"])]);
    expect(siguienteElegido(nada, [], quien(["301"]))).toBe(nada);
  });
  it("lo que escogió a propósito después no se lo quita uno que vuelve", () => {
    const e = escogido(recorrer([[a, b, c]], [[b, c], quien(["301"])]), [b, c], 1);
    expect(siguienteElegido(e, [a, b, c], nadie).clave).toBe("303");
  });
  it("el que sigue es del mismo paciente: sigue", () => {
    expect(que(recorrer([[a, b]], [[paso("301b", "301"), b]]))).toBe("301b");
  });
  it("otro pendiente nuevo del mismo paciente no pasa por uno que vuelve", () => {
    const e = recorrer(
      [[a, b]],
      [[b], quien(["301"])],
      [[paso("x", "301", null), b], quien(["301"])],
    );
    expect(que(e)).toBe("302");
  });
  it("una tanda a la que entra otro paciente queda suelta; si sale uno, no", () => {
    const t = (...pacientes: string[]): Objetivo => ({ clave: "tanda:t", pacientes, actos: {} });
    expect(que(recorrer([[t("A", "B")]], [[t("A", "C")]]))).toBe("suelto");
    expect(que(recorrer([[t("A", "B")]], [[t("A")]]))).toBe("tanda:t");
  });
});

describe("la misma persona con dos aparatos", () => {
  /** Lo tomó con el mismo enlace, pero no en esta pantalla. */
  const enOtro = (clave: string, en = "11", paciente = clave): Objetivo => ({
    clave,
    pacientes: [paciente],
    actos: { [clave]: [] },
    tomadoEn: en,
  });
  const sinActos = (ultimaToma = "11") => ({ actosDe: () => [], ultimaToma });

  it("empieza la 302 en el otro con la propuesta de la 301 aquí: suelto", () => {
    expect(que(recorrer([[pa]], [[enOtro("302")], sinActos()]))).toBe("suelto");
  });
  it("empieza la misma 301: cambia «Empezar» por «Hecho», así que también", () => {
    expect(que(recorrer([[pa]], [[enOtro("301")], sinActos()]))).toBe("suelto");
    const voyYo = { ...pa, tomadoEn: null };
    expect(que(recorrer([[voyYo]], [[{ ...voyYo, tomadoEn: "11" }], sinActos()]))).toBe("suelto");
  });
  it("hace la 301 en el otro: aquí no pasa sola a la 302", () => {
    const s = recorrer([[a, b]], [[b], nadie]);
    expect(que(s)).toBe("suelto");
    expect(que(escogido(s, [b], 0))).toBe("302");
  });
  it("si aquí ya se hizo la 301 y en el otro empiezan la 302 propuesta: suelto", () => {
    const hecho = quien(["301"]);
    expect(que(recorrer([[a]], [[pb], hecho], [[enOtro("302")], quien(["301"], "11")]))).toBe(
      "suelto",
    );
  });
  it("al entrar con una tanda del otro aparato, se sigue en ella sin escoger", () => {
    const [x, y] = [enOtro("301"), enOtro("302")];
    const hecho = { actosDe: (id: string) => (id === "301" ? ["hecho"] : []), ultimaToma: "11" };
    expect(que(recorrer([[x, y], sinActos()], [[y], hecho]))).toBe("302");
  });
  it("si la lectura llega antes que la respuesta de lo que se tocó aquí, no pide escoger", () => {
    const hecho = quien(["301"]);
    expect(que(recorrer([[a, b]], [[b], nadie]))).toBe("suelto");
    const e = recorrer([[a, b]], [[b], nadie], [[b], hecho]);
    expect(e).toMatchObject({ clave: "302", suelto: false, como: "propio", perdido: null });
    // Y si no se guardó, vuelve.
    expect(que(siguienteElegido(e, [a, b], nadie))).toBe("301");
    // Con otro cambio ajeno en medio, sí.
    expect(que(recorrer([[a, b, c]], [[b, c], nadie], [[c], nadie], [[c], hecho]))).toBe("suelto");
    // Al corriente no hay nada elegido.
    expect(que(recorrer([[a]], [[], nadie], [[], hecho]))).toBe("suelto");
  });
});

describe("«Empezar» abre en otro paciente del que se tocó", () => {
  const propuesta: Objetivo = {
    clave: "tanda:t",
    pacientes: ["301", "302", "303"],
    actos: { "301": [], "302": [], "303": [] },
    tomadoEn: null,
  };
  const abre = (clave: string): Objetivo => ({ ...paso(clave, clave, "11"), abria: "301" });
  const todas = { actosDe: () => ["tomado:11"], ultimaToma: "11" };
  const sinLa301 = {
    actosDe: (id: string) => (id === "301" ? [] : ["tomado:11"]),
    ultimaToma: "11",
  };

  it("cerraron al primero antes o después de tomarla: suelto hasta que escoja", () => {
    for (const q of [sinLa301, todas]) {
      const e = recorrer([[propuesta]], [[abre("302"), abre("303")], q]);
      expect(que(e)).toBe("suelto");
      expect(que(siguienteElegido(e, [abre("302"), abre("303")], q))).toBe("suelto");
      const s = escogido(e, [abre("302"), abre("303")], 0);
      expect(que(siguienteElegido(s, [abre("302"), abre("303")], q))).toBe("302");
    }
  });
  it("abre en el que se tocó: sin toques de más, y después avanza", () => {
    const e = recorrer([[propuesta]], [[abre("301"), abre("302")], todas]);
    expect(que(e)).toBe("301");
    const hecho = {
      actosDe: (id: string) => ["tomado:11", ...(id === "301" ? ["hecho"] : [])],
      ultimaToma: "11",
    };
    expect(que(siguienteElegido(e, [abre("302")], hecho))).toBe("302");
  });
  it("igual si la lectura llega antes de saberse que la tanda era suya", () => {
    const aun = (clave: string): Objetivo => ({
      ...paso(clave, clave, "11"),
      actos: { [clave]: [] },
    });
    const nadaAun = { actosDe: () => [], ultimaToma: "11" };
    expect(que(recorrer([[propuesta]], [[aun("302")], nadaAun], [[abre("302")], todas]))).toBe(
      "suelto",
    );
    expect(que(recorrer([[propuesta]], [[aun("301")], nadaAun], [[abre("301")], todas]))).toBe(
      "301",
    );
  });
});
