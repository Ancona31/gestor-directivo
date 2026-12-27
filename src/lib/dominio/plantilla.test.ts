import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "./fechas";
import {
  cuandoCierra,
  empiezaEl,
  ordenConLoDeOtros,
  terminoRotacion,
  textoAusencia,
  textoPeriodo,
} from "./plantilla";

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

describe("fin de la rotación", () => {
  const zona = ZONA_HORARIA;
  const p = { rotante: true, inicioRotacion: "2026-12-01", finRotacion: "2026-12-30" };

  it("termina al pasar su último día; sin fecha, nunca", () => {
    expect(terminoRotacion(p, "2026-12-30")).toBe(false);
    expect(terminoRotacion(p, "2026-12-31")).toBe(true);
    expect(terminoRotacion({ finRotacion: null }, "2026-12-31")).toBe(false);
  });

  it("antes de su primer día dice cuándo empieza, salvo que su guardia ya lo diga", () => {
    const sin = { ...p, proximaGuardia: null };
    expect(empiezaEl(sin, "2026-11-30")).toBe("empieza el 1 dic");
    expect(empiezaEl(sin, "2026-12-01")).toBeNull();
    expect(empiezaEl({ ...p, proximaGuardia: { nombre: "A" } }, "2026-11-30")).toBeNull();
  });

  it("dice el periodo con lo que se sabe de él", () => {
    expect(textoPeriodo(p, 2026)).toBe("Rotante del 1 al 30 dic");
    expect(textoPeriodo({ ...p, inicioRotacion: null }, 2026)).toBe("Rotante hasta el 30 dic");
    expect(textoPeriodo({ ...p, inicioRotacion: null, finRotacion: null }, 2026)).toBe(
      "Rotante sin fecha",
    );
    expect(textoPeriodo({ rotante: false, inicioRotacion: null, finRotacion: null }, 2026)).toBe(
      "De planta",
    );
  });

  it("de guardia su último día, entra hasta la hora de corte del siguiente", () => {
    const cierre = { en: "2026-12-31T15:00:00Z", deGuardia: true };
    expect(cuandoCierra({ finRotacion: p.finRotacion, cierre }, 2026, zona)).toBe(
      "el 31 dic a las 09:00",
    );
    expect(
      cuandoCierra(
        { finRotacion: p.finRotacion, cierre: { ...cierre, deGuardia: false } },
        2026,
        zona,
      ),
    ).toBe("al terminar el 30 dic");
  });
});
