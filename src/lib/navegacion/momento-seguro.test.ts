import { describe, expect, it } from "vitest";
import {
  alSoltarOcupacion,
  avisarSoltado,
  campoAMedioEscribir,
  esMomentoSeguro,
  leerSenales,
  motivosNoSeguro,
  ocupacionesEnCurso,
  ocupar,
  OPCIONES_EN_VIVO,
  type SenalesPantalla,
} from "./momento-seguro";

const QUIETO: SenalesPantalla = {
  dialogosAbiertos: 0,
  camposAMedioEscribir: 0,
  enviosEnCurso: 0,
  capturasEnCurso: 0,
  arrastresEnCurso: 0,
  impresionesEnCurso: 0,
};

describe("momento seguro para recargar sola", () => {
  it("sin nada abierto, escrito, enviándose ni capturándose: sí", () => {
    expect(esMomentoSeguro(QUIETO)).toBe(true);
    expect(motivosNoSeguro(QUIETO)).toEqual([]);
  });

  it("cualquier hoja o diálogo abierto: no", () => {
    expect(esMomentoSeguro({ ...QUIETO, dialogosAbiertos: 1 })).toBe(false);
    expect(motivosNoSeguro({ ...QUIETO, dialogosAbiertos: 2 })).toEqual(["dialogo"]);
  });

  it("texto a medio escribir, envío o captura en curso: no", () => {
    expect(motivosNoSeguro({ ...QUIETO, camposAMedioEscribir: 1 })).toEqual(["texto"]);
    expect(motivosNoSeguro({ ...QUIETO, enviosEnCurso: 1 })).toEqual(["envio"]);
    expect(motivosNoSeguro({ ...QUIETO, capturasEnCurso: 1 })).toEqual(["captura"]);
  });

  it("dice todos los motivos a la vez", () => {
    expect(
      motivosNoSeguro({
        dialogosAbiertos: 1,
        camposAMedioEscribir: 1,
        enviosEnCurso: 1,
        capturasEnCurso: 1,
        arrastresEnCurso: 1,
        impresionesEnCurso: 1,
      }),
    ).toEqual(["dialogo", "texto", "envio", "captura", "arrastre", "impresion"]);
  });

  it("una cirugía levantada: no, y al soltarla se avisa a quien esperaba", () => {
    expect(motivosNoSeguro({ ...QUIETO, arrastresEnCurso: 1 })).toEqual(["arrastre"]);
    let avisos = 0;
    const dejar = alSoltarOcupacion(() => avisos++);
    avisarSoltado();
    dejar();
    avisarSoltado();
    expect(avisos).toBe(1);
  });
});

describe("campoAMedioEscribir", () => {
  const escrito = {
    tipo: "text",
    valor: "Dolor en rodilla",
    escritoPorPersona: true,
    ignorado: false,
  };

  it("lo que la persona tecleó y sigue ahí cuenta", () => {
    expect(campoAMedioEscribir(escrito)).toBe(true);
    expect(campoAMedioEscribir({ ...escrito, tipo: "textarea" })).toBe(true);
    expect(campoAMedioEscribir({ ...escrito, tipo: "contenteditable" })).toBe(true);
    expect(campoAMedioEscribir({ ...escrito, tipo: "TEL" })).toBe(true);
  });

  it("vacío o solo espacios no cuenta", () => {
    expect(campoAMedioEscribir({ ...escrito, valor: "" })).toBe(false);
    expect(campoAMedioEscribir({ ...escrito, valor: "   \n" })).toBe(false);
  });

  it("lo que puso la app (no la persona) no cuenta", () => {
    expect(campoAMedioEscribir({ ...escrito, escritoPorPersona: false })).toBe(false);
  });

  it("buscadores, casillas, archivos e ignorados no cuentan", () => {
    for (const tipo of ["search", "checkbox", "radio", "file", "range", "hidden", "submit"])
      expect(campoAMedioEscribir({ ...escrito, tipo })).toBe(false);
    expect(campoAMedioEscribir({ ...escrito, ignorado: true })).toBe(false);
  });
});

describe("ocupaciones (envíos y capturas fuera del DOM)", () => {
  it("cuenta y suelta; soltar dos veces no descuenta de más", () => {
    const antes = ocupacionesEnCurso();
    let avisos = 0;
    const dejar = alSoltarOcupacion(() => (avisos += 1));
    const a = ocupar("envio");
    const b = ocupar("captura");
    expect(ocupacionesEnCurso()).toEqual({
      ...antes,
      envio: antes.envio + 1,
      captura: antes.captura + 1,
    });
    a();
    a();
    expect(ocupacionesEnCurso().envio).toBe(antes.envio);
    b();
    expect(ocupacionesEnCurso()).toEqual(antes);
    expect(avisos).toBe(2);
    dejar();
  });
});

describe("un botón «cargando» que se quedó en una hoja cerrada", () => {
  /** Una página con un botón «cargando» en cada lugar: suelto, en una hoja abierta o en una cerrada. */
  const pagina = (...donde: ("suelto" | "abierta" | "cerrada")[]) =>
    ({
      querySelectorAll: (selector: string) =>
        selector === 'button[aria-busy="true"]'
          ? donde.map((d) => ({
              closest: (s: string) => (s === "dialog:not([open])" && d === "cerrada" ? {} : null),
            }))
          : [],
    }) as unknown as Document;
  const envios = (doc: Document, enVivo: boolean) =>
    leerSenales(doc, enVivo ? OPCIONES_EN_VIVO : {}).enviosEnCurso;

  it("no detiene lo que llega en vivo; los demás botones sí", () => {
    expect(envios(pagina("cerrada"), true)).toBe(0);
    expect(envios(pagina("abierta"), true)).toBe(1);
    expect(envios(pagina("suelto", "cerrada"), true)).toBe(1);
  });

  it("un envío registrado cuenta aunque su hoja ya se haya cerrado", () => {
    const soltar = ocupar("envio");
    expect(envios(pagina("cerrada"), true)).toBe(1);
    soltar();
    expect(envios(pagina("cerrada"), true)).toBe(0);
  });

  it("para recargar la app sí cuenta: puede ser un guardado en camino", () => {
    expect(envios(pagina("cerrada"), false)).toBe(1);
  });
});

it("el papel que sigue en la página detiene la recarga de la app, no lo que llega en vivo", () => {
  const doc = {
    querySelectorAll: (s: string) => (s === "div[data-impresion-argus]" ? [{}] : []),
  } as unknown as Document;
  expect(motivosNoSeguro(leerSenales(doc))).toEqual(["impresion"]);
  expect(esMomentoSeguro(leerSenales(doc, OPCIONES_EN_VIVO))).toBe(true);
});
