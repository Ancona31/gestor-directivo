import { describe, expect, it } from "vitest";
import { siguienteElegido, type Elegido } from "./elegido";

const paso = (clave: string, ...pacientes: string[]) => ({
  clave,
  pacientes,
  actos: { [clave]: [] as string[] },
});
const en = (clave: string, paciente: string, lugar: number): Elegido => ({
  ...paso(clave, paciente),
  lugar,
  suelto: false,
});
const nadie = () => [];
const yo =
  (...claves: string[]) =>
  (id: string) =>
    claves.includes(id) ? ["hecho"] : [];

describe("siguienteElegido: el teclado no cae en otro paciente", () => {
  const [a, b, c] = [paso("1", "A"), paso("2", "B"), paso("3", "C")];
  it("sigue en el suyo aunque cierren uno anterior", () => {
    expect(siguienteElegido(en("2", "B", 1), [b, c], nadie)).toEqual({
      ...b,
      lugar: 0,
      suelto: false,
    });
    const igual = en("2", "B", 1);
    expect(siguienteElegido(igual, [a, b, c], nadie)).toBe(igual);
  });
  it("si lo cerró otra persona, queda suelto hasta escoger", () => {
    const r = siguienteElegido(en("2", "B", 1), [a, c], nadie);
    expect(r).toEqual({ ...c, lugar: 1, suelto: true });
    expect(siguienteElegido(r, [a, c], nadie)).toBe(r);
    expect(siguienteElegido(r, [a], yo("3"))?.suelto).toBe(true);
  });
  it("si lo hizo quien mira, o el que sigue es del mismo paciente, sigue", () => {
    expect(siguienteElegido(en("2", "B", 1), [a, c], yo("2"))?.suelto).toBe(false);
    expect(siguienteElegido(en("2", "B", 0), [paso("9", "B")], nadie)?.suelto).toBe(false);
  });
  it("una tanda a la que entra otro paciente queda suelta; si sale uno, no", () => {
    const t = { ...paso("t", "A", "B"), lugar: 0, suelto: false };
    expect(siguienteElegido(t, [paso("t", "A", "C")], nadie)?.suelto).toBe(true);
    expect(siguienteElegido(t, [paso("t", "A")], nadie)?.suelto).toBe(false);
  });
  it("lo que llega estando al corriente llega solo", () => {
    const nada = siguienteElegido(en("1", "A", 0), [], yo("1"));
    expect(siguienteElegido(nada, [], nadie)).toBe(nada);
    expect(siguienteElegido(nada, [b], nadie)?.suelto).toBe(true);
    expect(siguienteElegido(null, [b], nadie)?.suelto).toBe(true);
  });
});
