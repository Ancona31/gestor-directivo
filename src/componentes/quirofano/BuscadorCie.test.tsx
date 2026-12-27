import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { OpcionCie } from "@/lib/dominio/quirofano/cie";
import { opcionesConSugerencias } from "@/lib/dominio/quirofano/procedimientos-quirurgicos";
import { BuscadorCie, ListaOpcionesCie } from "./BuscadorCie";
import { EXPLICACION_COMPLEMENTO } from "@/lib/dominio/complemento";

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
    // Hasta elegir el código no se pide el complemento.
    expect(html).not.toContain("Complemento");
  });

  it("1138: la búsqueda inicial ya va escrita (solo búsqueda: el código se elige)", () => {
    const html = renderToStaticMarkup(
      <BuscadorCie
        catalogo="cie9"
        buscar={buscar}
        codigo={null}
        texto=""
        busquedaInicial="  Hemiartroplastia   de cadera "
        alCambiar={nada}
      />,
    );
    expect(html).toContain('value="Hemiartroplastia de cadera"');
    expect(html).not.toContain("Complemento");
  });

  it("con código: queda a la vista con su nombre del catálogo, «Cambiar» y el complemento aparte", () => {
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
    expect(html).toMatch(
      /data-nombre-catalogo="">Reducción abierta de fractura con fijación interna, fémur</,
    );
    expect(html).toContain("Cambiar");
    // 1136: obligatorio, con su paréntesis de qué es y por qué, y la nota bajo el código.
    expect(html).toContain("Complemento");
    expect(html).toContain(EXPLICACION_COMPLEMENTO.cie9);
    expect(html).not.toContain("Opcional");
    expect(html).toContain("El código es para la estadística.");
    expect(html).toMatch(
      /<textarea[^>]*aria-required="true"[^>]*>RAFI de fémur con placa<\/textarea>/,
    );
    expect(html).not.toContain('role="combobox"');
  });

  it("sin complemento todavía: usa el mismo campo obligatorio", () => {
    const html = renderToStaticMarkup(
      <BuscadorCie
        catalogo="cie9"
        buscar={buscar}
        codigo={{
          codigo: "79.35",
          descripcion: "Reducción abierta de fractura con fijación interna, fémur",
        }}
        texto=""
        alCambiar={nada}
      />,
    );
    expect(html).not.toContain("Opcional");
    expect(html).toContain(EXPLICACION_COMPLEMENTO.cie9);
    expect(html).toContain("El código es para la estadística.");
  });

  it("CIE-10 y CIE-9 igual: código, nombre del catálogo y complemento obligatorio", () => {
    const html = renderToStaticMarkup(
      <BuscadorCie
        catalogo="cie10"
        buscar={buscar}
        codigo={{ codigo: "M48.0", descripcion: "Estenosis espinal" }}
        texto=""
        alCambiar={nada}
      />,
    );
    expect(html).toContain("M48.0");
    expect(html).toMatch(/data-nombre-catalogo="">Estenosis espinal</);
    expect(html).toContain("Complemento");
    expect(html).toMatch(/<textarea[^>]*><\/textarea>/);
  });

  it("del servicio: al elegir se ve el nombre OFICIAL del catálogo, no el del renglón", () => {
    const html = renderToStaticMarkup(
      <BuscadorCie
        catalogo="cie9"
        buscar={buscar}
        codigo={{
          codigo: "79.32",
          descripcion: "RAFI de antebrazo con placa",
          nombreCatalogo: "Reducción abierta de fractura con fijación interna, radio y cúbito",
          delServicio: true,
        }}
        texto=""
        alCambiar={nada}
      />,
    );
    expect(html).toMatch(
      /data-nombre-catalogo="">Reducción abierta de fractura con fijación interna, radio y cúbito</,
    );
    expect(html).not.toContain("RAFI de antebrazo con placa");
  });

  describe("el lado (Ángel, 26-dic): nunca se pregunta ni detiene", () => {
    const con = (diagnostico: { codigo: string; texto: string } | undefined, texto: string) =>
      renderToStaticMarkup(
        <BuscadorCie
          catalogo="cie9"
          buscar={buscar}
          codigo={{ codigo: "81.51", descripcion: "Sustitución total de cadera" }}
          texto={texto}
          diagnostico={diagnostico}
          alCambiar={nada}
        />,
      );

    it("si nadie lo dice y el código lo amerita, avisa con Derecha, Izquierda y Ambos", () => {
      const html = con({ codigo: "M16.1", texto: "Coxartrosis grado 4" }, "ATC no cementada");
      expect(html).toContain("No dice de qué lado.");
      for (const b of ["Derecha", "Izquierda", "Ambos"]) expect(html).toContain(`>${b}</button>`);
      expect(html).not.toContain("¿De qué lado?");
      expect(html).not.toContain('role="alert"');
    });

    it("si el lado ya no cabe, lo dice en vez de cortar lo escrito", () => {
      const html = con({ codigo: "M16.1", texto: "Coxartrosis grado 4" }, "ATC ".repeat(74));
      expect(html).toContain("No dice de qué lado. Ya no cabe: acorta el texto para agregarlo.");
      expect(html).not.toContain(">Derecha</button>");
    });

    it("si lo dice el diagnóstico o la operación, o el código no lo amerita, no avisa", () => {
      expect(con({ codigo: "M16.1", texto: "Coxartrosis derecha" }, "ATC")).not.toContain(
        "data-aviso-lado",
      );
      expect(con({ codigo: "M16.1", texto: "Coxartrosis" }, "ATC izquierda")).not.toContain(
        "data-aviso-lado",
      );
      expect(con({ codigo: "K35.8", texto: "Apendicitis" }, "Apendicectomía")).not.toContain(
        "data-aviso-lado",
      );
      expect(con(undefined, "ATC")).not.toContain("data-aviso-lado");
    });

    it("lados distintos: pide revisarlo", () => {
      expect(con({ codigo: "M16.1", texto: "Coxartrosis derecha" }, "ATC izquierda")).toContain(
        "El diagnóstico y la operación dicen lados distintos. Revísalo.",
      );
    });

    it("solo falta el diagnóstico: el aviso va bajo el diagnóstico", () => {
      const html = renderToStaticMarkup(
        <BuscadorCie
          catalogo="cie10"
          buscar={buscar}
          codigo={{ codigo: "S72.0", descripcion: "Fractura del cuello del fémur" }}
          texto="Fractura Garden IV"
          operacionEscrita="Hemiartroplastia"
          alCambiar={nada}
        />,
      );
      expect(html).toContain("No dice de qué lado.");
    });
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

    function lista(opciones: OpcionCie[], conGrupos = true, esperando = false) {
      return renderToStaticMarkup(
        <ListaOpcionesCie
          id="l"
          catalogo="cie9"
          opciones={opciones}
          grupos={conGrupos ? grupos : undefined}
          abierta={opciones.length > 0}
          esperandoSugerencias={esperando}
          resaltado={-1}
          alElegir={nada}
          alResaltar={nada}
        />,
      );
    }

    it("varios procedimientos: un grupo por procedimiento ARRIBA y el catálogo debajo", () => {
      const html = lista(opcionesConSugerencias([local], [cole, abierta, umbilical], grupos));
      expect(html.match(/role="group"/g)).toHaveLength(3);
      expect(html).toMatch(/id="l-g0"[^>]*>Colecistectomía laparoscópica</);
      expect(html).toMatch(/id="l-g1"[^>]*>Plastia umbilical</);
      expect(html).toMatch(/id="l-g2"[^>]*>Otras coincidencias</);
      // El lector sabe que el grupo de un procedimiento es de sugerencias; el de «Otras», no.
      expect(html.match(/<span class="sr-only">: sugeridas<\/span>/g)).toHaveLength(2);
      // Ningún renglón repite «sugerida»: lo dice su encabezado.
      expect(html).not.toMatch(/>sugerida</);
      // Lo del catálogo va al final; cada opción conserva su índice (su lugar) para el teclado.
      expect(html.indexOf("Plastia umbilical")).toBeLessThan(html.indexOf("54.11"));
      expect(html).toMatch(/id="l-3"[^>]*data-codigo="54.11"/);
      expect(html.match(/role="option"/g)).toHaveLength(4);
    });

    it("sin sugerencias: la lista de siempre (la de Piso), sin encabezados", () => {
      const html = lista([local, { ...local, codigo: "54.12" }], false);
      expect(html).not.toContain('role="group"');
      expect(html).not.toContain("Sugeridas");
      expect(html.match(/role="option"/g)).toHaveLength(2);
    });

    it("«SAFENECTOMIA»: lo sugerido primero, lo que solo se parece debajo, sin repetir", () => {
      const parecidas: OpcionCie[] = [
        { codigo: "77.59", descripcion: "Otra bunionectomía", origen: "catalogo", completa: false },
        { codigo: "83.42", descripcion: "Otra tendonectomía", origen: "catalogo", completa: false },
        { codigo: "38.59", descripcion: "Ligadura y extirpación de venas", origen: "catalogo" },
      ];
      const safena: OpcionCie = {
        codigo: "38.59",
        descripcion: "Ligadura y extirpación de venas varicosas, venas de miembros inferiores",
        origen: "sugerida",
        motivo: "Safenectomía",
        confianza: "alta",
      };
      const r = opcionesConSugerencias(parecidas, [safena], undefined);
      expect(r.map((o) => o.codigo)).toEqual(["38.59", "77.59", "83.42"]);
      expect(r[0]!.origen).toBe("sugerida");
      const html = lista(r, false);
      expect(html).toMatch(/id="l-g0"[^>]*>Sugeridas</);
      expect(html).toMatch(/id="l-g1"[^>]*>Otras coincidencias</);
      // Bajo «Sugeridas» el renglón no repite la palabra ni la marca de lector de procedimiento.
      expect(html).not.toMatch(/>sugerida</);
      expect(html).not.toContain(": sugeridas");
      expect(html.indexOf('data-codigo="38.59"')).toBeLessThan(html.indexOf('data-codigo="77.59"'));
      expect(html.match(/data-codigo="38.59"/g)).toHaveLength(1);
      expect(html).toMatch(/id="l-0"[^>]*data-codigo="38.59"/);
    });

    it("mientras llegan: «Buscando sugerencias…» arriba de la lista, en el lugar del encabezado", () => {
      const html = lista([local], false, true);
      expect(html).toContain('data-sugerencias="cargando"');
      expect(html.indexOf("Buscando sugerencias…")).toBeLessThan(html.indexOf('role="listbox"'));
      // Sin nada del catálogo todavía, el aviso se ve igual (en el mismo lugar).
      const vacia = lista([], false, true);
      expect(vacia).toMatch(/<div[^>]*>\s*<div[^>]*data-sugerencias="cargando"/);
      expect(vacia).not.toMatch(/^<div[^>]*hidden/);
      expect(lista([], false, false)).toMatch(/^<div[^>]*hidden/);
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
        [umbilical, abierta, cole],
        grupos,
      );
      // En el orden de los grupos, y lo del catálogo al final.
      expect(r.map((o) => o.codigo)).toEqual(["51.23", "51.22", "53.49", "54.11"]);
      expect(r[0]!.origen).toBe("sugerida");
      // Sin grupos: lo sugerido primero.
      expect(opcionesConSugerencias([local], [cole], undefined).map((o) => o.codigo)).toEqual([
        "51.23",
        "54.11",
      ]);
      // Sin sugerencias: lo del catálogo tal cual.
      expect(opcionesConSugerencias([local], [], undefined)).toEqual([local]);
    });

    it("lo sugerido que es del servicio conserva su renglón y el motivo", () => {
      const delServicio: OpcionCie = {
        codigo: "51.23",
        descripcion: "Colecistectomía laparoscópica (del servicio)",
        delServicio: true,
        procedimientoId: "p-1",
        origen: "catalogo",
      };
      const [primera] = opcionesConSugerencias([local, delServicio], [cole], undefined);
      expect(primera).toMatchObject({
        codigo: "51.23",
        delServicio: true,
        procedimientoId: "p-1",
        origen: "sugerida",
        motivo: cole.motivo,
        confianza: "alta",
      });
    });
  });
});
