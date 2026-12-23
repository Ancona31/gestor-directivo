import { describe, expect, it } from "vitest";
import {
  claveOpcion,
  consultaCie,
  esTeclaResaltado,
  opcionConEnter,
  codigoConTexto,
  complementoConOfrecido,
  escritoParaOfrecer,
  nombreDelCatalogo,
  pareceCodigoCie,
  siguienteResaltado,
  textoParaMostrar,
  trasElegir,
  type OpcionCie,
} from "./cie";

describe("buscador CIE de Quirófano: lógica", () => {
  it("busca texto desde tres letras y código desde dos, sin espacios sobrantes y con tope", () => {
    expect(consultaCie("")).toBeNull();
    expect(consultaCie(" f ")).toBeNull();
    expect(consultaCie(" fx ")).toBeNull();
    expect(consultaCie("fra")).toBe("fra");
    expect(consultaCie(" S7 ")).toBe("S7");
    expect(consultaCie("79")).toBe("79");
    expect(consultaCie("  fx cadera ")).toBe("fx cadera");
    expect(consultaCie("x".repeat(300))).toHaveLength(120);
  });

  it("las flechas recorren y dan la vuelta; Inicio y Fin van a los extremos", () => {
    expect(siguienteResaltado(-1, 3, "ArrowDown")).toBe(0);
    expect(siguienteResaltado(0, 3, "ArrowDown")).toBe(1);
    expect(siguienteResaltado(2, 3, "ArrowDown")).toBe(0);
    expect(siguienteResaltado(-1, 3, "ArrowUp")).toBe(2);
    expect(siguienteResaltado(0, 3, "ArrowUp")).toBe(2);
    expect(siguienteResaltado(2, 3, "ArrowUp")).toBe(1);
    expect(siguienteResaltado(1, 3, "Home")).toBe(0);
    expect(siguienteResaltado(1, 3, "End")).toBe(2);
    expect(siguienteResaltado(1, 0, "ArrowDown")).toBe(-1);
    // Si la lista se acortó, no se queda fuera.
    expect(siguienteResaltado(7, 3, "ArrowUp")).toBe(2);
    expect(siguienteResaltado(7, 3, "ArrowDown")).toBe(0);
    expect(esTeclaResaltado("ArrowDown")).toBe(true);
    expect(esTeclaResaltado("Enter")).toBe(false);
  });

  it("Enter elige la resaltada o, sin resaltar, la primera", () => {
    expect(opcionConEnter(["a", "b"], 1)).toBe("b");
    expect(opcionConEnter(["a", "b"], -1)).toBe("a");
    expect(opcionConEnter(["a", "b"], 5)).toBe("a");
    expect(opcionConEnter([], 0)).toBeNull();
  });

  it("la clave distingue el mismo código del servicio y del catálogo", () => {
    const g = { codigo: "79.35", descripcion: "Reducción abierta…" };
    const s = { ...g, delServicio: true, procedimientoId: "p1" };
    expect(claveOpcion(g)).not.toBe(claveOpcion(s));
  });
});

describe("código y complemento (decisión de Ángel, 18-dic)", () => {
  const rafiRadio: OpcionCie = {
    codigo: "79.32",
    descripcion: "Reducción abierta de fractura con fijación interna, radio y cúbito",
  };
  const rafiFemur: OpcionCie = {
    codigo: "79.35",
    descripcion: "Reducción abierta de fractura con fijación interna, fémur",
  };
  const estenosis: OpcionCie = { codigo: "M48.0", descripcion: "Estenosis espinal" };

  it("elegir deja el código con su nombre del catálogo y el complemento VACÍO", () => {
    const r = trasElegir({ codigo: null, texto: "" }, rafiRadio);
    expect(r.codigo).toBe(rafiRadio);
    expect(r.texto).toBe("");
    expect(nombreDelCatalogo(r.codigo!)).toBe(rafiRadio.descripcion);
  });

  it("lo tecleado en la búsqueda se OFRECE, nunca se escribe solo", () => {
    expect(escritoParaOfrecer(rafiRadio, "RAFI de radio", "")).toBe("RAFI de radio");
    expect(escritoParaOfrecer(rafiRadio, "  RAFI   de radio ", "")).toBe("RAFI de radio");
    // Un código tecleado no es complemento.
    expect(escritoParaOfrecer(rafiRadio, "79.32", "")).toBe("");
    expect(escritoParaOfrecer(rafiRadio, "7932", "")).toBe("");
    expect(escritoParaOfrecer(estenosis, "M48.0", "")).toBe("");
    expect(escritoParaOfrecer(estenosis, "m480", "")).toBe("");
    // Lo mismo que el nombre del catálogo (sin acentos ni mayúsculas) tampoco.
    expect(escritoParaOfrecer(estenosis, "estenosis ESPINAL", "")).toBe("");
    // 1136: el nombre común de la lista del servicio SÍ se ofrece (solo el oficial no).
    const deLista: OpcionCie = {
      codigo: "81.54",
      descripcion: "Artroplastia total de rodilla",
      nombreCatalogo: "Reemplazo total de rodilla",
      delServicio: true,
    };
    expect(escritoParaOfrecer(deLista, "artroplastia total de rodilla", "")).toBe(
      "artroplastia total de rodilla",
    );
    expect(escritoParaOfrecer(deLista, "reemplazo total de rodilla", "")).toBe("");
    // Lo que ya está en el complemento no se vuelve a ofrecer.
    expect(escritoParaOfrecer(rafiRadio, "rafi de radio", "RAFI de radio distal izquierdo")).toBe(
      "",
    );
  });

  it("añadir lo ofrecido: con un toque, una sola vez y sin pasar del tope", () => {
    expect(complementoConOfrecido("", "RAFI de radio", 300)).toBe("RAFI de radio");
    expect(complementoConOfrecido("Placa volar", "RAFI de radio", 300)).toBe(
      "Placa volar; RAFI de radio",
    );
    expect(complementoConOfrecido("RAFI de radio", "rafi de radio", 300)).toBe("RAFI de radio");
    expect(complementoConOfrecido("", "x".repeat(400), 300)).toHaveLength(300);
  });

  it("cambiar de código: el código y su nombre se reemplazan; el complemento del médico se queda", () => {
    const antes = { codigo: rafiRadio, texto: "Placa volar bloqueada, lado izquierdo" };
    const despues = trasElegir(antes, rafiFemur);
    expect(despues.codigo?.codigo).toBe("79.35");
    expect(nombreDelCatalogo(despues.codigo!)).toBe(rafiFemur.descripcion);
    expect(despues.texto).toBe("Placa volar bloqueada, lado izquierdo");
  });

  it("lo añadido de una búsqueda anterior es texto del médico: se conserva al cambiar", () => {
    // Elige 79.32 escribiendo «RAFI de radio» y añade lo ofrecido con un toque…
    let f = trasElegir({ codigo: null, texto: "" }, rafiRadio);
    f = {
      ...f,
      texto: complementoConOfrecido(
        f.texto,
        escritoParaOfrecer(rafiRadio, "RAFI de radio", f.texto),
        300,
      ),
    };
    expect(f.texto).toBe("RAFI de radio");
    // …y luego cambia a 79.35: el complemento no se toca (lo puede borrar él).
    f = trasElegir(f, rafiFemur);
    expect(f.codigo?.codigo).toBe("79.35");
    expect(f.texto).toBe("RAFI de radio");
  });

  it("nunca queda un código nuevo con el nombre del catálogo del viejo", () => {
    // Un complemento que era el nombre del código anterior (dato viejo) se vacía al cambiar.
    const viejo = { codigo: rafiRadio, texto: rafiRadio.descripcion.toUpperCase() };
    expect(trasElegir(viejo, rafiFemur).texto).toBe("");
    // El nombre del servicio del código anterior, igual.
    const delServicio: OpcionCie = {
      codigo: "79.32",
      descripcion: "RAFI de antebrazo con placa",
      nombreCatalogo: rafiRadio.descripcion,
      delServicio: true,
    };
    expect(
      trasElegir({ codigo: delServicio, texto: "RAFI de antebrazo con placa" }, rafiFemur).texto,
    ).toBe("");
    // Volver a elegir el MISMO código no toca nada.
    expect(trasElegir(viejo, rafiRadio).texto).toBe(viejo.texto);
  });

  it("borrar el código y volver a elegir: queda solo lo nuevo", () => {
    const borrado = { codigo: null, texto: "" };
    const r = trasElegir(borrado, estenosis);
    expect(r).toEqual({ codigo: estenosis, texto: "" });
  });

  it("al elegir se ve el nombre OFICIAL aunque el renglón traiga el del servicio", () => {
    expect(
      nombreDelCatalogo({
        descripcion: "RAFI de antebrazo con placa",
        nombreCatalogo: "Reducción abierta…",
      }),
    ).toBe("Reducción abierta…");
    expect(nombreDelCatalogo(estenosis)).toBe("Estenosis espinal");
  });

  it("lo que se muestra: código + complemento; sin complemento, código + nombre del catálogo", () => {
    expect(textoParaMostrar("Estenosis L4-L5 Schizas C", "Estenosis espinal")).toBe(
      "Estenosis L4-L5 Schizas C",
    );
    expect(textoParaMostrar("", "Estenosis espinal")).toBe("Estenosis espinal");
    expect(textoParaMostrar(null, "Estenosis espinal")).toBe("Estenosis espinal");
    expect(codigoConTexto("M48.0", "  ", "Estenosis espinal")).toBe("M48.0 · Estenosis espinal");
    expect(codigoConTexto("M48.0", "Estenosis L4-L5", "Estenosis espinal")).toBe(
      "M48.0 · Estenosis L4-L5",
    );
    expect(codigoConTexto(null, "Lavado quirúrgico", null)).toBe("Lavado quirúrgico");
  });

  it("reconoce códigos CIE-10 y CIE-9, no palabras", () => {
    for (const c of ["S72.0", "s720", "M48", "79.35", "7935", "81.05", " 81 "]) {
      expect(pareceCodigoCie(c)).toBe(true);
    }
    for (const t of ["RAFI", "rafi radio", "LCA", "OTB 2"]) expect(pareceCodigoCie(t)).toBe(false);
  });
});
