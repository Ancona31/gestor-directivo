import { describe, expect, it } from "vitest";
import {
  EGRESO_CAMBIO_SERVICIO,
  OPCIONES_CARGO,
  motivoManejoConjunto,
  opcionesConcluir,
  rutaPasaASuCargo,
  textoEgresoCambioServicio,
  textoManejoConjunto,
  vueltaDeOtroServicio,
} from "./conjunto";

describe("manejo conjunto: la marca", () => {
  it("se lee «Manejo conjunto · servicio»", () => {
    expect(textoManejoConjunto({ servicio: "Medicina Interna" })).toBe(
      "Manejo conjunto · Medicina Interna",
    );
  });

  it("el motivo no repite «manejo conjunto» y vacío es null", () => {
    expect(motivoManejoConjunto({ motivo: "Neumonía" })).toBe("Neumonía");
    expect(motivoManejoConjunto({ motivo: "  Manejo conjunto " })).toBeNull();
    expect(motivoManejoConjunto({ motivo: "   " })).toBeNull();
    expect(motivoManejoConjunto({ motivo: null })).toBeNull();
  });

  it("se concluye de dos formas, con el servicio en la primera", () => {
    const [pasa, sin] = opcionesConcluir("Medicina Interna");
    expect(pasa.valor).toBe("pasa_a_cargo");
    expect(pasa.titulo).toBe("Ortopedia termina: pasa a cargo de Medicina Interna");
    expect(sin.valor).toBe("sin_manejo_conjunto");
    expect(sin.titulo).toBe("Ya no hay manejo conjunto");
  });

  it("«pasa a su cargo» lleva al egreso por cambio de servicio con el servicio elegido", () => {
    expect(rutaPasaASuCargo("e1", "Medicina Interna")).toBe(
      "/censo/e1/egreso?tipo=cambio_servicio&servicio=Medicina+Interna",
    );
    expect(rutaPasaASuCargo("e1", "  ")).toBe("/censo/e1/egreso?tipo=cambio_servicio");
    expect(rutaPasaASuCargo("e1")).toBe("/censo/e1/egreso?tipo=cambio_servicio");
  });
});

describe("egreso por cambio de servicio", () => {
  it("dice a dónde pasa y, si se sabe, la cama", () => {
    expect(textoEgresoCambioServicio("Medicina Interna", "214")).toBe(
      "Pasa a Medicina Interna · cama 214",
    );
    expect(textoEgresoCambioServicio("UCI", null)).toBe("Pasa a UCI");
    expect(textoEgresoCambioServicio(null)).toBe("Pasa a otro servicio");
  });

  it("quien egresó así y vuelve trae servicio y cama para precargar", () => {
    expect(
      vueltaDeOtroServicio({
        egresoTipo: EGRESO_CAMBIO_SERVICIO,
        egresoDestino: " Medicina Interna ",
        egresoCamaDestino: "214",
      }),
    ).toEqual({ servicio: "Medicina Interna", cama: "214" });
    expect(
      vueltaDeOtroServicio({ egresoTipo: EGRESO_CAMBIO_SERVICIO, egresoDestino: "UCI" }),
    ).toEqual({ servicio: "UCI", cama: null });
  });

  it("otro egreso (o sin servicio) no precarga nada", () => {
    expect(vueltaDeOtroServicio({ egresoTipo: "alta", egresoDestino: "Casa" })).toBeNull();
    expect(
      vueltaDeOtroServicio({ egresoTipo: EGRESO_CAMBIO_SERVICIO, egresoDestino: " " }),
    ).toBeNull();
    expect(vueltaDeOtroServicio({})).toBeNull();
  });
});

describe("ingreso de otro servicio: ¿quién lo lleva?", () => {
  it("dos opciones: pasa a cargo de Ortopedia o interconsulta en manejo conjunto", () => {
    expect(OPCIONES_CARGO.map((o) => o.valor)).toEqual(["ortopedia", "conjunto"]);
    expect(OPCIONES_CARGO[0].titulo).toBe("Pasa a cargo de Ortopedia");
  });
});
