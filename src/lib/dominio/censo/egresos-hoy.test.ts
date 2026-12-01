import { describe, expect, it } from "vitest";
import {
  diaYHora,
  egresoSobrio,
  horaEgresoReal,
  marcaEgreso,
  textoMedioEgreso,
  textoTipoEgreso,
} from "./egresos-hoy";

const ahora = new Date("2026-12-01T15:09:00Z"); // 09:09 en Mérida

describe("egresos de hoy (0221)", () => {
  it("hora real y tipo; la defunción sin medio y sobria", () => {
    expect(horaEgresoReal({ egreso_en: "2026-12-01T12:09:00Z" })).toBe("06:09");
    expect(textoTipoEgreso({ egreso_tipo: "traslado", egreso_destino: " HGR 1 " })).toBe(
      "Traslado a otra unidad · HGR 1",
    );
    expect(textoTipoEgreso({ egreso_tipo: "alta_voluntaria" })).toBe("Alta voluntaria");
    expect(textoMedioEgreso({ egreso_medio: null })).toBeNull();
    expect(egresoSobrio({ egreso_tipo: "defuncion" })).toBe(true);
    expect(egresoSobrio({ egreso_tipo: "alta" })).toBe(false);
  });

  it("la marca: registrado después, o registrado hoy con hora real de otro día (hallazgo 7)", () => {
    const base = { egreso_en: "2026-12-01T12:09:00Z" };
    expect(marcaEgreso({ ...base, registrado_despues: false }, ahora)).toBeNull();
    expect(marcaEgreso({ ...base, registrado_despues: true }, ahora)).toBe("registrado después");
    expect(
      marcaEgreso(
        { egreso_en: "2026-12-01T05:10:00Z", registrado_despues: true, salio_antes: true },
        ahora,
      ),
    ).toBe("registrado hoy · salió ayer 23:10");
    // En la entrega: salió antes de las 07:00 de hoy y se registró en la guardia.
    expect(
      marcaEgreso({ ...base, registrado_despues: true, salio_antes: true }, ahora, "en la guardia"),
    ).toBe("registrado en la guardia · salió hoy 06:09");
  });

  it("día y hora: hoy, ayer, antier o la fecha (Mérida)", () => {
    expect(diaYHora("2026-12-01T06:30:00Z", ahora)).toBe("hoy 00:30");
    expect(diaYHora("2026-11-30T05:59:00Z", ahora)).toBe("antier 23:59");
    expect(diaYHora("2026-11-29T05:00:00Z", ahora)).toBe("28/11 23:00");
  });
});
