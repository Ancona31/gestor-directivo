import { describe, expect, it } from "vitest";
import {
  alSoltarOcupacion,
  avisarSoltado,
  campoAMedioEscribir,
  esMomentoSeguro,
  motivosNoSeguro,
  ocupacionesEnCurso,
  ocupar,
  type SenalesPantalla,
} from "./momento-seguro";

const QUIETO: SenalesPantalla = {
  dialogosAbiertos: 0,
  camposAMedioEscribir: 0,
  enviosEnCurso: 0,
  capturasEnCurso: 0,
  arrastresEnCurso: 0,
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
      }),
    ).toEqual(["dialogo", "texto", "envio", "captura", "arrastre"]);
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
