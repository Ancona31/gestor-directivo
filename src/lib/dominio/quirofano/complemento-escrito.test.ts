import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { OpcionCie } from "./cie";
import { ameritaLado, GRUPOS_CON_LADO } from "./codigos-con-lado";
import {
  avisoDeLado,
  complementoAlElegir,
  complementoDeLoEscrito,
  conLadoAlFinal,
  ponerSolo,
  seguirAlDiagnostico,
  type DiagnosticoDeLaOperacion,
} from "./complemento-escrito";

const op = (codigo: string, descripcion: string, mas?: Partial<OpcionCie>): OpcionCie => ({
  codigo,
  descripcion,
  ...mas,
});
const APENDICECTOMIA = op("47.09", "Otra apendicectomía");
const LAPAROSCOPICA = op("47.01", "Apendicectomía laparoscópica");
const CADERA = op("81.51", "Sustitución total de cadera");
const RADIO = op("79.32", "Reducción abierta de fractura con fijación interna, radio y cúbito");
const COXARTROSIS = op("M16.1", "Otras coxartrosis primarias");
const FEMUR = op("S72.0", "Fractura del cuello del fémur");

describe("lo escrito queda listo en el complemento (Ángel, 26-dic)", () => {
  it.each([
    // La palabra a medias se completa con la del nombre del código.
    ["apend", APENDICECTOMIA, "Apendicectomía"],
    ["coxart", COXARTROSIS, "Coxartrosis"],
    ["frac cuello fem", FEMUR, "Fractura cuello fémur"],
    ["apend lap", LAPAROSCOPICA, "Apendicectomía laparoscópica"],
    // La misma palabra recupera sus acentos; lo que no está en el nombre se queda como se escribió.
    ["fractura  de   femur garden", FEMUR, "Fractura de fémur garden"],
    // Una palabra ya completa no se cambia por otra más larga.
    ["hernia inguinal", op("53.04", "Herniorrafia inguinal indirecta"), "Hernia inguinal"],
    ["hueso", op("77.60", "Escisión de lesión de huesos"), "Hueso"],
    // El lado abreviado es del médico.
    ["coxart der", op("M16.1", "Dermatosis, coxartrosis"), "Coxartrosis der"],
    // Siglas: con mayúsculas; lo que ya va en mayúsculas no se toca.
    ["rafi de radio y cubito", RADIO, "RAFI de radio y cúbito"],
    ["atc", CADERA, "ATC"],
    ["CADERA", CADERA, "CADERA"],
    ["fusión L4-L5", op("81.06", "Fusión lumbar"), "Fusión L4-L5"],
    // Igual al nombre del código: así se queda.
    ["apendicectomia laparoscopica", LAPAROSCOPICA, "Apendicectomía laparoscópica"],
  ])("«%s» con %o", (escrito, opcion, queda) => {
    expect(complementoDeLoEscrito(escrito, opcion)).toBe(queda);
  });

  it("un código no se copia, y no pasa del tope", () => {
    for (const q of ["S72.0", "s72", "7932", "79.32", "   ", "·"])
      expect(complementoDeLoEscrito(q, FEMUR)).toBe("");
    expect(complementoDeLoEscrito("x".repeat(400), FEMUR)).toHaveLength(300);
  });

  it("de la lista del servicio: se completa con el nombre oficial, no con el del renglón", () => {
    const o = op("81.51", "Artroplastia de prueba", {
      nombreCatalogo: "Sustitución total de cadera",
      delServicio: true,
    });
    expect(complementoDeLoEscrito("sustit cad", o)).toBe("Sustitución cadera");
  });
});

describe("elegir y cambiar de código", () => {
  const elegir = (x: Partial<Parameters<typeof complementoAlElegir>[0]>) =>
    complementoAlElegir({
      catalogo: "cie9",
      opcion: APENDICECTOMIA,
      escrito: "apend",
      anterior: null,
      texto: "",
      solo: null,
      ...x,
    });

  it("sin tocar el texto, otro código pone lo nuevo (por código, vacío)", () => {
    const uno = elegir({});
    expect(uno.texto).toBe("Apendicectomía");
    const dos = elegir({
      opcion: LAPAROSCOPICA,
      escrito: "apend lap",
      anterior: APENDICECTOMIA,
      texto: uno.texto,
      solo: uno.solo,
    });
    expect(dos).toMatchObject({ texto: "Apendicectomía laparoscópica", cambioSoloCodigo: false });
    const tres = elegir({ escrito: "47.09", texto: dos.texto, solo: dos.solo });
    expect(tres.texto).toBe("");
  });

  it("lo editado nunca se pisa: cambia solo el código, y se dice", () => {
    const uno = elegir({});
    const editado = `${uno.texto} abierta`;
    const r = elegir({
      opcion: LAPAROSCOPICA,
      escrito: "otra cosa",
      anterior: APENDICECTOMIA,
      texto: editado,
      solo: uno.solo,
    });
    expect(r).toEqual({ texto: editado, solo: null, cambioSoloCodigo: true });
    // El mismo código otra vez: ni se toca ni se avisa.
    expect(elegir({ anterior: APENDICECTOMIA, texto: editado })).toMatchObject({
      texto: editado,
      cambioSoloCodigo: false,
    });
    // Un texto que ya venía de antes (guardado) también es del médico.
    expect(elegir({ anterior: LAPAROSCOPICA, texto: "De antes" }).texto).toBe("De antes");
  });
});

describe("el lado", () => {
  const alElegir = (
    opcion: OpcionCie,
    escrito: string,
    diagnostico?: DiagnosticoDeLaOperacion,
    catalogo: "cie9" | "cie10" = "cie9",
  ) =>
    complementoAlElegir({
      catalogo,
      opcion,
      escrito,
      anterior: null,
      texto: "",
      solo: null,
      diagnostico,
    });
  const dx = (texto: string, codigo = "M16.1") => ({ codigo, texto });

  it("si lo dice el diagnóstico, la operación lo trae puesto y se dice cuál se puso", () => {
    expect(alElegir(CADERA, "atc", dx("Coxartrosis derecha"))).toMatchObject({
      texto: "ATC derecha",
      solo: { base: "ATC", lado: "derecha" },
    });
    expect(alElegir(RADIO, "rafi radio", dx("Fractura de radio izq", "S52.3")).texto).toBe(
      "RAFI radio izquierdo",
    );
    // Lo que ya se contestó aparte (el ingreso de Piso).
    expect(alElegir(CADERA, "atc", { ...dx("Coxartrosis"), lado: "izquierdo" }).texto).toBe(
      "ATC izquierda",
    );
  });

  it("no se agrega si lo escrito ya lo dice, si son los dos, si no lo amerita o si se buscó por código", () => {
    expect(alElegir(CADERA, "atc izquierda", dx("Coxartrosis derecha")).texto).toBe(
      "ATC izquierda",
    );
    expect(alElegir(CADERA, "atc", dx("Coxartrosis bilateral")).texto).toBe("ATC");
    expect(alElegir(APENDICECTOMIA, "apend", dx("Dolor derecho", "K35.8")).texto).toBe(
      "Apendicectomía",
    );
    expect(alElegir(CADERA, "81.51", dx("Coxartrosis derecha")).texto).toBe("");
  });

  it("«bilateral» en el diagnóstico, si lo dice el nombre del código", () => {
    const ambas = op("M16.0", "Coxartrosis primaria, bilateral");
    expect(alElegir(ambas, "coxart", undefined, "cie10").texto).toBe("Coxartrosis bilateral");
    expect(alElegir(ambas, "coxart derecha", undefined, "cie10").texto).toBe("Coxartrosis derecha");
  });

  it("la operación sigue al diagnóstico mientras nadie la toque", () => {
    const { solo } = alElegir(CADERA, "atc", dx("Coxartrosis"));
    const derecha = seguirAlDiagnostico(CADERA, "ATC", solo, dx("Coxartrosis derecha"));
    expect(derecha?.texto).toBe("ATC derecha");
    const izquierda = seguirAlDiagnostico(CADERA, "ATC derecha", derecha, dx("Coxartrosis izq"));
    expect(izquierda?.texto).toBe("ATC izquierda");
    expect(seguirAlDiagnostico(CADERA, "ATC izquierda", izquierda, dx("Coxartrosis"))?.texto).toBe(
      "ATC",
    );
    // El médico borró el lado o escribió algo: ya no se toca.
    expect(seguirAlDiagnostico(CADERA, "ATC", derecha, dx("Coxartrosis izq"))).toBeNull();
    expect(seguirAlDiagnostico(CADERA, "ATC", null, dx("Coxartrosis izq"))).toBeNull();
    // Nada cambió.
    expect(seguirAlDiagnostico(CADERA, "ATC", solo, dx("Coxartrosis grado 4"))).toBeNull();
  });

  it("avisa solo si falta y el código lo amerita, o si dicen lados distintos", () => {
    expect(avisoDeLado(dx("Coxartrosis"), "ATC")).toBe("falta");
    expect(avisoDeLado(dx("Coxartrosis derecha"), "ATC")).toBeNull();
    expect(avisoDeLado(dx("Coxartrosis"), "ATC izq.")).toBeNull();
    expect(avisoDeLado(dx("Coxartrosis derecha"), "ATC izquierda")).toBe("distintos");
    expect(avisoDeLado(dx("Coxartrosis bilateral"), "ATC izquierda")).toBeNull();
    expect(avisoDeLado(dx("Apendicitis", "K35.8"), "Apendicectomía")).toBeNull();
    // Piso contestó que no aplica.
    expect(avisoDeLado({ ...dx("Coxartrosis"), lado: "no_aplica" }, "ATC")).toBeNull();
    // Todavía sin los dos textos no hay nada que avisar.
    expect(avisoDeLado(dx(""), "ATC")).toBeNull();
    expect(avisoDeLado(dx("Coxartrosis"), " ")).toBeNull();
    expect(avisoDeLado(undefined, "ATC")).toBeNull();
  });

  it("los botones lo ponen al final, concordando con lo que se opera", () => {
    expect(conLadoAlFinal("ATC no cementada ", "derecho")).toBe("ATC no cementada derecha");
    expect(conLadoAlFinal("RAFI de fémur", "izquierdo")).toBe("RAFI de fémur izquierdo");
    // Sin parte del cuerpo manda la cosa; con ella, la parte.
    expect(conLadoAlFinal("Fijador externo", "derecho")).toBe("Fijador externo derecho");
    expect(conLadoAlFinal("Fijador externo de tibia", "derecho")).toBe(
      "Fijador externo de tibia derecha",
    );
    expect(conLadoAlFinal("ATR", "bilateral")).toBe("ATR bilateral");
  });

  it("si el lado no cabe, no corta lo escrito", () => {
    const justo = `${"x".repeat(285)} T9-T11`;
    expect(conLadoAlFinal(justo, "derecho")).toBe(`${justo} derecha`);
    expect(conLadoAlFinal(`x${justo}`, "derecho")).toBeNull();
    // Lo mismo cuando se pone solo: se queda lo escrito, sin el lado.
    const base = "x".repeat(300);
    expect(
      ponerSolo("cie9", CADERA, base, { codigo: "M16.1", texto: "Coxartrosis derecha" }),
    ).toEqual({ base, lado: null, texto: base });
  });
});

describe("la lista de los que avisan (Ángel, 26-dic: «Aprobar la lista»)", () => {
  it.each([
    "S72.0 M16.1 M17.1 S52.3 G56.0", // los del principio
    "K40.9 H25.1 H66.9 N20.1 C50.9 N83.2 N44.X M23.2 Q65.0 M18.1 L60.0 M25.5",
    "D17.2 I83.9 T22.2 J93.9 C07.X", // los 17 grupos
    "Z47.0 S06.4 S06.5 I62.0 I62.1 P10.0 M80.0 M80.9",
  ])("avisan: %s", (codigos) => {
    for (const c of codigos.split(" ")) expect(ameritaLado(c), c).toBe(true);
  });

  it("no avisan apendicitis, diverticulosis, vesícula ni lo que Ángel dejó fuera", () => {
    for (const c of [
      "K35.8 K37.X K57.3 K80.2 K81.0",
      "M51.1 M54.3 M54.4 E04.1 C73.X J32.0 J01.0 H50.0 H49.0 N62.X",
      "M16.0 M16.2 M16.4 M16.6 M17.0 M17.2 M17.4 K40.2 S06.0 M81.0",
    ].flatMap((x) => x.split(" ")))
      expect(ameritaLado(c), c).toBe(false);
    expect(ameritaLado(null)).toBe(false);
  });

  it("la especificación dice los mismos códigos, grupo por grupo", () => {
    const doc = readFileSync("docs/especificacion/quirofano-codigos-con-lado.md", "utf8");
    const delDoc = doc
      .split("\n## ")
      .slice(1)
      .map((parte) => ({
        grupo: parte.slice(0, parte.indexOf("\n")),
        codigos: [...parte.matchAll(/^- `([^`]+)`/gm)].map((m) => m[1]).join(" "),
      }));
    expect(delDoc).toEqual(
      GRUPOS_CON_LADO.map((g) => ({
        grupo: `${g.grupo} (${g.codigos.split(" ").length})`,
        codigos: g.codigos,
      })),
    );
  });
});
