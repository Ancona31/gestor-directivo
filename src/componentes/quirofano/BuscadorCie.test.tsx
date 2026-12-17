import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { OpcionCie } from "@/lib/dominio/quirofano/cie";
import {
  BuscadorCie,
  ListaOpcionesCie,
  opcionesConSugerencias,
  RestoParaComplemento,
} from "./BuscadorCie";

const buscar = async () => [];
const nada = () => {};

describe("BuscadorCie", () => {
  it("sin código: un campo de búsqueda con lista accesible por teclado", () => {
    const html = renderToStaticMarkup(
      <BuscadorCie catalogo="cie10" buscar={buscar} codigo={null} texto="" alCambiar={nada} />,
    );
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('role="listbox"');
    expect(html).toContain("CIE-10");
    expect(html).toContain("fractura húmero");
    // Hasta elegir el código no se pide el texto.
    expect(html).not.toContain("como quieres que aparezca");
  });

  it("con código: queda a la vista con «Cambiar» y el texto libre para escribir", () => {
    const html = renderToStaticMarkup(
      <BuscadorCie
        catalogo="cie9"
        buscar={buscar}
        codigo={{
          codigo: "79.35",
          descripcion: "Reducción abierta de fractura con fijación interna, fémur",
        }}
        texto="RAFI de fémur con placa"
        alCambiar={nada}
      />,
    );
    expect(html).toContain("79.35");
    expect(html).toContain("Cambiar");
    expect(html).toContain("Operación como quieres que aparezca");
    expect(html).toMatch(/<textarea[^>]*>RAFI de fémur con placa<\/textarea>/);
    expect(html).not.toContain('role="combobox"');
  });

  it("procedimientos de Quirófano: el texto libre es el «Complemento»", () => {
    const html = renderToStaticMarkup(
      <BuscadorCie
        catalogo="cie9"
        buscar={buscar}
        sugerir={async () => ({ estado: "no_disponible" })}
        codigo={{ codigo: "81.05", descripcion: "Fusión dorsal y dorsolumbar, técnica posterior" }}
        texto="Instrumentación transpedicular de T9 a T11"
        alCambiar={nada}
      />,
    );
    expect(html).toContain("Complemento");
    expect(html).not.toContain("como quieres que aparezca");
    expect(html).toMatch(/<textarea[^>]*>Instrumentación transpedicular de T9 a T11<\/textarea>/);
  });

  describe("sugerencias de la capa 2", () => {
    const cole: OpcionCie = {
      codigo: "51.23",
      descripcion: "COLECISTECTOMÍA LAPAROSCÓPICA",
      origen: "sugerida",
      motivo: "Colecistectomía por laparoscopia",
      confianza: "alta",
    };
    const abierta: OpcionCie = {
      codigo: "51.22",
      descripcion: "COLECISTECTOMÍA",
      origen: "sugerida",
      motivo: "Si fue abierta",
      confianza: "baja",
    };
    const umbilical: OpcionCie = {
      codigo: "53.49",
      descripcion: "OTRA HERNIORRAFIA UMBILICAL ABIERTA",
      origen: "sugerida",
      motivo: "Hernia umbilical abierta",
      confianza: "media",
    };
    const local: OpcionCie = {
      codigo: "54.11",
      descripcion: "LAPAROTOMÍA EXPLORADORA",
      origen: "catalogo",
    };
    const grupos = [
      { interpretacion: "Colecistectomía laparoscópica", codigos: ["51.23", "51.22"] },
      { interpretacion: "Plastia umbilical", codigos: ["53.49"] },
    ];

    function lista(opciones: OpcionCie[], conGrupos = true) {
      return renderToStaticMarkup(
        <ListaOpcionesCie
          id="l"
          catalogo="cie9"
          opciones={opciones}
          grupos={conGrupos ? grupos : undefined}
          abierta
          resaltado={-1}
          alElegir={nada}
          alResaltar={nada}
        />,
      );
    }

    it("varios procedimientos: un grupo por procedimiento con su nombre de encabezado", () => {
      const html = lista([local, cole, abierta, umbilical]);
      expect(html.match(/role="group"/g)).toHaveLength(2);
      expect(html).toContain('aria-labelledby="l-g1"');
      expect(html).toMatch(/id="l-g1"[^>]*>Colecistectomía laparoscópica</);
      expect(html).toMatch(/id="l-g2"[^>]*>Plastia umbilical</);
      // Lo local va suelto, antes de los grupos; cada opción conserva su índice para el teclado.
      expect(html.indexOf("54.11")).toBeLessThan(html.indexOf("Colecistectomía laparoscópica"));
      expect(html).toContain('id="l-3"');
      expect(html.match(/role="option"/g)).toHaveLength(4);
    });

    it("sin grupos: la lista de siempre, sin encabezados", () => {
      const html = lista([cole], false);
      expect(html).not.toContain('role="group"');
      expect(html.match(/role="option"/g)).toHaveLength(1);
    });

    it("motivo al tocar (burbuja) y una marca discreta en la confianza baja", () => {
      const html = lista([cole, abierta, local], false);
      // Toda sugerida con motivo trae su disparador de burbuja (el toque no elige la opción).
      expect(html).toContain('data-motivo="51.23"');
      expect(html).toContain('data-motivo="51.22"');
      expect(html).not.toContain('data-motivo="54.11"');
      // El motivo lo lee el lector de pantalla; en pantalla, poco texto.
      expect(html).toContain("Colecistectomía por laparoscopia");
      // Solo la baja lleva la marca «Por confirmar».
      expect(html).toContain('data-confianza="baja"');
      expect(html.match(/Por confirmar/g)).toHaveLength(2); // burbuja + lector de pantalla
      expect(html).toContain('data-confianza="alta"');
    });

    it("lo local que también se sugirió se muestra en su grupo, una sola vez", () => {
      const r = opcionesConSugerencias(
        [{ ...cole, origen: "catalogo" }, local],
        [cole, abierta, umbilical],
        grupos,
      );
      expect(r.map((o) => o.codigo)).toEqual(["54.11", "51.23", "51.22", "53.49"]);
      expect(r[1]!.origen).toBe("sugerida");
      // Sin grupos, como siempre: lo local primero.
      expect(opcionesConSugerencias([local], [cole], undefined).map((o) => o.codigo)).toEqual([
        "54.11",
        "51.23",
      ]);
    });

    it("pasar lo demás al complemento: a un toque, sin escribir nada solo", () => {
      const html = renderToStaticMarkup(
        <RestoParaComplemento resto="Plastia umbilical (53.49)" alAnadir={nada} />,
      );
      expect(html).toContain("También escribiste: Plastia umbilical (53.49)");
      expect(html).toContain("Añadir al complemento");
    });
  });
});
