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
