import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { OpcionesAntecedente, TEXTO_PREGUNTA } from "./OpcionesAntecedente";
import { ALERGIAS, ANTICOAGULANTES, CRONICAS } from "./flujo-ingreso";
import {
  EMBUDO_DE_PENDIENTE,
  ETIQUETA_PENDIENTE,
  PREGUNTA_DE_PENDIENTE,
  PREGUNTAS_ANTECEDENTE,
} from "@/lib/dominio/censo";

/**
 * Defecto D1 (mesa de Piso, 2 dic): «Preguntar alergias», «crónicas» y «anticoagulante» se cerraban
 * con un toque sin respuesta. Ahora son preguntas: se contestan con la misma hoja de opciones del
 * ingreso. Datos ficticios.
 */
describe("las preguntas del ingreso se contestan, no se palomean (D1)", () => {
  it("los tres pendientes «Preguntar …» son pregunta, y ninguno va a un embudo", () => {
    expect(PREGUNTA_DE_PENDIENTE).toEqual({
      preguntar_alergias: "alergias",
      preguntar_cronicas: "cronicas",
      preguntar_anticoagulante: "anticoagulante",
    });
    for (const tipo of Object.keys(PREGUNTA_DE_PENDIENTE))
      expect(EMBUDO_DE_PENDIENTE[tipo as keyof typeof EMBUDO_DE_PENDIENTE]).toBeUndefined();
    expect([...PREGUNTAS_ANTECEDENTE].sort()).toEqual(Object.values(PREGUNTA_DE_PENDIENTE).sort());
    expect(ETIQUETA_PENDIENTE.preguntar_alergias).toBe("Preguntar alergias");
  });

  it("alergias: «Sin alergias conocidas» primero (un toque) y el catálogo del ingreso", () => {
    const html = renderToStaticMarkup(
      <OpcionesAntecedente
        pregunta="alergias"
        valor={null}
        alElegirNinguna={() => {}}
        alCambiar={() => {}}
      />,
    );
    expect(html.indexOf("Sin alergias conocidas")).toBeLessThan(html.indexOf("Penicilina"));
    for (const a of ALERGIAS) expect(html).toContain(a.titulo);
    expect(html).toContain('id="o-alergias-ninguna"');
    // Sin contestar: nada marcado.
    expect(html).not.toContain('aria-pressed="true"');
    expect(TEXTO_PREGUNTA.alergias).toBe("¿Tiene alergias?");
  });

  it("crónicas: «No, ninguna» y las del ingreso", () => {
    const html = renderToStaticMarkup(
      <OpcionesAntecedente
        pregunta="cronicas"
        valor={["diabetes"]}
        alElegirNinguna={() => {}}
        alCambiar={() => {}}
      />,
    );
    expect(html).toContain("No, ninguna");
    for (const c of CRONICAS) expect(html).toContain(c.titulo);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
  });

  it("anticoagulante: «No toma» y cada uno, de un toque", () => {
    const html = renderToStaticMarkup(
      <OpcionesAntecedente pregunta="anticoagulante" valor={null} alElegir={() => {}} />,
    );
    expect(html).toContain('id="o-anticoag-no"');
    for (const a of ANTICOAGULANTES) expect(html).toContain(a);
  });
});
