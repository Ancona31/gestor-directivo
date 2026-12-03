import { describe, expect, it } from "vitest";
import {
  detalleHilo,
  enEsperaDelHilo,
  hilosDeValoracion,
  leyendaHilo,
  lineaDelHilo,
  puedeDeshacerVuelta,
  redaccionDelHilo,
  redaccionRevaloracion,
  textoHilo,
  textoPelota,
  textoVuelta,
  type NodoHilo,
} from "./hilo";
import { recomendacionesDe } from "./recomendaciones";
import { estadoDelPaciente, motivoDelEstado, noAptoVigente } from "./reglas";

const AHORA = "2026-12-03T18:00:00Z";
const noApto = {
  vuelta_id: "v1",
  quien: "Medicina interna",
  respuesta: "no_apto",
  motivo: "Glucosa descontrolada",
  siguiente: "revalora",
  en: "2026-12-03T12:00:00Z",
  por_id: "r1",
};
const crudo = {
  nodos: [
    {
      pendiente_id: "m",
      estancia_id: "e",
      tipo: "vpo",
      madre: true,
      madre_id: "m",
      madre_tipo: "vpo",
      nivel: 0,
      fase: "espera",
      quien: "Medicina interna",
      dueno: "Medicina interna",
      pelota: { pelota: "estudio", quien: "Glucosa central", desde: "2026-12-03T12:00:00Z" },
      ultima: noApto,
      espera: [
        { pendiente_id: "h", tipo: "lab_especial", descripcion: "Glucosa central", nivel: 1 },
      ],
      vueltas: [noApto],
    },
    {
      pendiente_id: "h",
      estancia_id: "e",
      tipo: "lab_especial",
      madre: false,
      madre_id: "m",
      madre_tipo: "vpo",
      nivel: 1,
      padre_id: "m",
      quien: "Medicina interna",
      pedido_por: "Medicina interna",
    },
    { pendiente_id: "roto" },
  ],
  recomendaciones: [
    {
      estancia_id: "e",
      tipo: "vpo",
      quien: "Neumología",
      texto: "Nebulizar antes",
      en: "2026-12-02T10:00:00Z",
      vuelta_id: "v0",
    },
    { estancia_id: "e", tipo: "vpo", quien: "Neumología", texto: "" },
  ],
};

describe("hilo de la valoración (entregas 3 y 4)", () => {
  const h = hilosDeValoracion(crudo);
  const madre = h.nodos.get("m")!;
  const hijo = h.nodos.get("h")!;

  it("lee los nodos y descarta lo malformado; nunca falla", () => {
    expect(h.nodos.size).toBe(2);
    expect(h.recomendaciones.get("e")).toHaveLength(1);
    expect(hilosDeValoracion(null).nodos.size).toBe(0);
    expect(hilosDeValoracion("x").recomendaciones.size).toBe(0);
  });

  it("la madre dice dónde está, quién tiene la pelota y desde cuándo", () => {
    expect(textoHilo(madre)).toBe("VPO en espera de: Glucosa central");
    expect(detalleHilo(madre)).toBe("No apto: Glucosa descontrolada · Medicina interna");
    expect(textoPelota(madre, AHORA)).toMatch(/^En espera de: Glucosa central · desde /);
    expect(enEsperaDelHilo(madre)).toBe(true);
    expect(lineaDelHilo(madre, AHORA)).toContain("No apto: Glucosa descontrolada");
  });

  it("cada vuelta, en una línea", () => {
    expect(textoVuelta(madre.vueltas[0]!)).toBe(
      "Medicina interna · no apto · Glucosa descontrolada",
    );
    expect(
      textoVuelta({
        ...madre.vueltas[0]!,
        siguiente: "pasa_a_otro_servicio",
        pasaA: "Cardiología",
      }),
    ).toBe("Medicina interna · pasó a Cardiología · Glucosa descontrolada");
  });

  it("lo que cuelga dice para quién es y se lee con su tiempo", () => {
    expect(leyendaHilo(hijo)).toBe("Para la VPO");
    expect(leyendaHilo(madre)).toBeNull();
    expect(textoHilo(hijo)).toBeNull();
    expect(lineaDelHilo(hijo)).toBeNull();
  });

  it("con todo lo pedido vuelve sola a «Solicitar revaloración», ya redactada", () => {
    const r: NodoHilo = { ...madre, fase: "revalorar", espera: [] };
    expect(textoHilo(r)).toBe("Solicitar revaloración a Medicina interna (VPO)");
    expect(detalleHilo(r)).toBe("Con todo lo pedido · a la espera de revaloración");
    expect(enEsperaDelHilo(r)).toBe(false);
    expect(redaccionRevaloracion(r).motivo).toBe(
      "En VPO previa se consideró no apto por: Glucosa descontrolada. Se cumplió con lo solicitado. Se solicita revaloración preoperatoria.",
    );
    expect(redaccionDelHilo({ tipo: "vpo", descripcion: null }, r)?.para).toBe(
      "Medicina Interna · valoración preoperatoria",
    );
  });

  it("cuando pasa a Cardiología la 4-30-200 va para Cardiología", () => {
    const c: NodoHilo = {
      ...madre,
      fase: "pedir",
      quien: "Cardiología",
      dueno: "Cardiología",
      ultima: { ...madre.ultima!, siguiente: "pasa_a_otro_servicio", pasaA: "Cardiología" },
    };
    expect(textoHilo(c)).toBe("Pedir valoración preoperatoria a Cardiología");
    expect(detalleHilo(c)).toBe("La VPO ahora es de Cardiología");
    expect(redaccionDelHilo({ tipo: "vpo", descripcion: null }, c)).toEqual({
      para: "Cardiología",
      motivo:
        "Medicina interna: no apto por Glucosa descontrolada; solicita valoración preoperatoria por Cardiología.",
    });
  });

  it("el ecocardiograma se pide a Electrodiagnóstico", () => {
    expect(
      redaccionDelHilo(
        {
          tipo: "estudio_gabinete",
          descripcion: "Ecocardiograma",
          datos: { servicio: "Electrodiagnóstico" },
        },
        hijo,
      ),
    ).toEqual({
      para: "Electrodiagnóstico · ecocardiograma",
      motivo: "Se solicita ecocardiograma para la VPO.",
    });
  });

  it("deshacer: 10 minutos, quien la capturó o el jefe", () => {
    const u = madre.ultima!;
    const a5 = new Date(Date.parse(u.en) + 5 * 60_000);
    const a11 = new Date(Date.parse(u.en) + 11 * 60_000);
    expect(puedeDeshacerVuelta(u, { personalId: "r1", esJefe: false }, a5)).toBe(true);
    expect(puedeDeshacerVuelta(u, { personalId: "r2", esJefe: false }, a5)).toBe(false);
    expect(puedeDeshacerVuelta(u, { personalId: null, esJefe: true }, a5)).toBe(true);
    expect(puedeDeshacerVuelta(u, { personalId: "r1", esJefe: false }, a11)).toBe(false);
  });

  it("las recomendaciones de otros servicios se ven con las de la valoración", () => {
    const r = recomendacionesDe(
      {
        vpo: {
          valoracion_id: "v",
          resultado: "apto_con_recomendaciones",
          fecha: "2026-12-03",
          riesgo: null,
          nota: "Suspender metformina",
          valoro: "Cardiología",
        },
        vpa: null,
      },
      h.recomendaciones.get("e"),
    );
    expect(r.map((x) => [x.tipo, x.titulo, x.texto])).toEqual([
      ["vpo", "VPO · Cardiología", "Suspender metformina"],
      ["servicio", "Neumología", "Nebulizar antes"],
    ]);
  });
});

describe("no apto: «En evolución · no apto» derivado al leer", () => {
  const vNoApto = {
    vpo: {
      valoracion_id: "v",
      resultado: "no_apto" as const,
      fecha: "2026-12-03",
      riesgo: null,
      nota: "Glucosa",
    },
    vpa: null,
  };
  const fila = {
    estado: "listo_para_programar" as const,
    prealta_hasta: null,
    ingreso_en: "2026-11-20T10:00:00Z",
    estado_desde: "2026-11-25T10:00:00Z",
    valoraciones: vNoApto,
  };
  it("lo detecta y lo nombra", () => {
    expect(noAptoVigente(vNoApto)).toBe("VPO");
    expect(noAptoVigente({ vpo: null, vpa: null })).toBeNull();
  });
  it("regresa solo cuando lo revaloran apto", () => {
    const e = estadoDelPaciente(fila, new Date(AHORA));
    expect(e).toBe("en_evolucion");
    expect(motivoDelEstado({ ...fila, estadoEfectivo: e })).toBe("no apto (VPO)");
    const apto = {
      ...fila,
      valoraciones: { vpo: { ...vNoApto.vpo, resultado: "apto" as const }, vpa: null },
    };
    expect(estadoDelPaciente(apto, new Date(AHORA))).toBe("listo_para_programar");
  });
});
