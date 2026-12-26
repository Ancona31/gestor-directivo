import { describe, expect, it } from "vitest";
import { ordenConLoDeOtros, textoAusencia } from "./plantilla";

describe("ordenConLoDeOtros (los mismos casos de app.mezclar_orden)", () => {
  const caso = (visto: string, ahora: string, mio: string) =>
    ordenConLoDeOtros([...visto], [...ahora], [...mio]).join("");

  it("quien agregó otra persona sigue, al final; quien quitó no vuelve", () => {
    expect(caso("123", "1234", "213")).toBe("2134");
    expect(caso("123", "12", "213")).toBe("21");
    expect(caso("123", "2134", "1325")).toBe("13254");
  });

  it("lo que yo agregué o quité se respeta; sin cambios de otros, queda lo mío", () => {
    expect(caso("1234", "2134", "132")).toBe("132");
    expect(caso("123", "123", "3125")).toBe("3125");
  });
});

describe("textoAusencia", () => {
  it("con motivo (jefe, su suplente o la propia persona): su nombre", () => {
    expect(textoAusencia("vacaciones")).toBe("Vacaciones");
    expect(textoAusencia("comision")).toBe("Comisión");
    expect(textoAusencia("otro")).toBe("Otra ausencia");
  });

  it("sin motivo (la base no lo manda a los demás, 0270): «Ausente», sin el porqué", () => {
    expect(textoAusencia(null)).toBe("Ausente");
    expect(textoAusencia(undefined)).toBe("Ausente");
    expect(textoAusencia("")).toBe("Ausente");
  });
});
