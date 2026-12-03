import { describe, expect, it } from "vitest";
import {
  esCardiologia,
  loQueVaAPasar,
  pasosValoracion,
  pedidosDe,
  planContesto,
  planNoApto,
  textoPedido,
  type ContextoValoracion,
} from "./flujo-valoracion";
import { OTRA, type Respuestas } from "./flujo-salidas";

const interna: ContextoValoracion = {
  modo: "no_apto",
  tipo: "vpo",
  dueno: "Medicina interna",
  quien: "Medicina interna",
};
const anestesia: ContextoValoracion = {
  modo: "no_apto",
  tipo: "vpa",
  dueno: "Anestesiología",
  quien: "Anestesiología",
};
const ids = (a: Respuestas, c: ContextoValoracion) => pasosValoracion(a, c).map((p) => p.id);

describe("embudo «No apto» (entrega 3)", () => {
  it("una pregunta por pantalla: por qué → qué sigue → qué pidió → el detalle", () => {
    expect(ids({}, interna)).toEqual(["motivo", "sigue"]);
    expect(ids({ motivo: "Glucosa descontrolada", sigue: "revalora" }, interna)).toEqual([
      "motivo",
      "sigue",
      "que",
    ]);
    expect(
      ids(
        { motivo: OTRA, sigue: "revalora", que: "laboratorios,estudio", est: "especial" },
        interna,
      ),
    ).toEqual(["motivo", "motivo_txt", "sigue", "que", "lab", "est", "est_txt", "est_fmt"]);
  });

  it("la VPA no se pasa a otro servicio: siempre la revalora Anestesiología", () => {
    const sigue = pasosValoracion({}, anestesia).find((p) => p.id === "sigue")!;
    expect(sigue.opciones!.map((o) => o.valor)).toEqual(["revalora", "no_candidato"]);
  });

  it("recorrido A: interna pide corregir la glucosa (5 toques hasta «Guardar»)", () => {
    const a: Respuestas = {
      motivo: "Glucosa descontrolada",
      sigue: "revalora",
      que: "laboratorios,indicaciones",
      lab: "Glucosa central",
      ind: "Esquema de insulina",
    };
    expect(planNoApto(a)).toEqual({
      motivo: "Glucosa descontrolada",
      siguiente: "revalora",
      pasaA: undefined,
      pedidos: [
        { que: "laboratorios", texto: "Glucosa central" },
        { que: "indicaciones", texto: "Esquema de insulina" },
      ],
    });
    const t = loQueVaAPasar(a, interna);
    expect(t[0]).toBe("La VPO sigue abierta, en espera de lo que pidió.");
    expect(t).toContain(
      "Con todo lo pedido: «Solicitar revaloración a Medicina interna», con su 4-30-200 redactada.",
    );
    expect(t.at(-1)).toBe(
      "El paciente queda «En evolución · no apto (VPO)» hasta que lo revaloren apto.",
    );
  });

  it("recorrido B: interna pasa la VPO a Cardiología y ya no regresa", () => {
    const a: Respuestas = {
      motivo: "Cardiopatía por estudiar",
      sigue: "pasa_a_otro_servicio",
      serv: "Cardiología",
    };
    // Con Cardiología no se pregunta «¿pidió algo más?»: la valoración ya no es de interna.
    expect(ids(a, interna)).toEqual(["motivo", "sigue", "serv"]);
    expect(planNoApto(a)).toMatchObject({
      siguiente: "pasa_a_otro_servicio",
      pasaA: "Cardiología",
    });
    expect(planNoApto(a).pedidos).toEqual([]);
    expect(loQueVaAPasar(a, interna)[0]).toBe(
      "La VPO pasa a Cardiología y ya no regresa a Medicina interna.",
    );
  });

  it("otro servicio: deja recomendaciones y la VPO regresa a su dueño", () => {
    const a: Respuestas = {
      motivo: "Infección de vías respiratorias",
      sigue: "pasa_a_otro_servicio",
      serv: "Neumología",
      mas: "si",
      que: "estudio",
      est: "rx",
      est_rx: "Tele de tórax",
    };
    expect(ids(a, interna)).toEqual(["motivo", "sigue", "serv", "mas", "que", "est", "est_rx"]);
    expect(planNoApto(a).pedidos).toEqual([
      { que: "estudio", estudio: "rx", texto: "Tele de tórax" },
    ]);
    expect(loQueVaAPasar(a, interna)).toContain("Nace: Interconsulta a Neumología · 4-30-200");
  });

  it("el ecocardiograma va con 4-30-200 a electrodiagnóstico; otro estudio elige su formato", () => {
    expect(pedidosDe({ que: "estudio", est: "eco" })).toEqual([{ que: "estudio", estudio: "eco" }]);
    expect(textoPedido({ que: "estudio", estudio: "eco" })).toBe(
      "Ecocardiograma · 4-30-200 a electrodiagnóstico",
    );
    expect(
      pedidosDe({ que: "estudio", est: "especial", est_txt: "Gammagrama", est_fmt: "referencia" }),
    ).toEqual([
      { que: "estudio", estudio: "especial", texto: "Gammagrama", formato: "referencia" },
    ]);
  });

  it("no es candidato: mínimo, a la jefatura, sin pedidos", () => {
    const a: Respuestas = {
      motivo: "Riesgo prohibitivo",
      sigue: "no_candidato",
      que: "laboratorios",
    };
    expect(planNoApto(a).pedidos).toEqual([]);
    expect(loQueVaAPasar(a, interna)[0]).toBe(
      "La VPO queda: «No es candidato a cirugía · decisión de jefatura».",
    );
  });

  it("reconoce Cardiología con o sin acento", () => {
    expect(esCardiologia("Cardiología")).toBe(true);
    expect(esCardiologia("cardiologia")).toBe(true);
    expect(esCardiologia("Neumología")).toBe(false);
  });
});

describe("«¿Qué contestó …?» (entrega 4)", () => {
  const neumo: ContextoValoracion = {
    modo: "contesto",
    tipo: "vpo",
    dueno: "Medicina interna",
    quien: "Neumología",
  };
  it("por su parte se puede operar: guarda sus recomendaciones", () => {
    const a: Respuestas = { resp: "sin_pendientes", recs: "Nebulizaciones previas" };
    expect(ids(a, neumo)).toEqual(["resp", "recs"]);
    expect(planContesto(a)).toEqual({
      respuesta: "sin_pendientes",
      texto: "Nebulizaciones previas",
      pedidos: [],
    });
    expect(loQueVaAPasar(a, neumo)).toContain(
      "Cuando no quede nada pendiente: «Solicitar revaloración a Medicina interna».",
    );
  });
  it("pidió algo (nietos) y vuelve a valorar", () => {
    const a: Respuestas = {
      resp: "pidio_y_vuelve",
      que: "laboratorios",
      lab: "Biometría hemática",
    };
    expect(ids(a, neumo)).toEqual(["resp", "que", "lab"]);
    expect(planContesto(a).pedidos).toEqual([{ que: "laboratorios", texto: "Biometría hemática" }]);
    expect(loQueVaAPasar(a, neumo).at(-1)).toBe(
      "Cuando esté: «Solicitar revaloración a Neumología», con su 4-30-200 redactada.",
    );
  });
});

describe("«Agregar algo que pidieron»", () => {
  it("solo pregunta qué pidió y su detalle", () => {
    const c: ContextoValoracion = { ...interna, modo: "agregar" };
    expect(ids({}, c)).toEqual(["que"]);
    expect(loQueVaAPasar({ que: "esperar" }, c)).toEqual([
      "Nace: Revisar si ya está en condiciones",
      "La VPO espera también esto antes de la revaloración.",
    ]);
  });
});
