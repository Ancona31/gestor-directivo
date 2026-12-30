import { describe, expect, it } from "vitest";
import type { RenglonHistorial } from "./historial";
import {
  desdeElUltimoPase,
  esperaResultado,
  leerResultado,
  notaDelCierre,
  resumenResultado,
  SIN_RESULTADO,
  textoResultado,
  textoValor,
  TIPOS_QUE_ESPERAN_RESULTADO,
} from "./resultado";

const base: RenglonHistorial = {
  id: "p1",
  tipo: "hb_posquirurgica",
  descripcion: null,
  estado: "resuelto",
  origen: "manual",
  cierre_decision: "hecho",
  cierre_nota: "Resultados capturados",
  creado_en: "2026-12-06T12:00:00Z",
  cerrado_en: "2026-12-06T17:00:00Z",
  cerrado_por: { id: "c1", nombre: "Res Uno" },
  fotos: [],
};

const bateria = (valores: unknown[], otros: unknown[] = []) => ({
  bateria_id: "b1",
  tomado_en: "2026-12-06T16:30:00Z",
  con_hora: true,
  contexto: "posquirurgico",
  valores,
  otros,
});

describe("texto de un valor", () => {
  it("con su unidad", () => {
    expect(textoValor({ clave: "hb", valor: 10.2 })).toBe("Hb 10.2 g/dL");
    expect(textoValor({ clave: "plaquetas", valor: 120000 })).toBe("Plaq 120,000 /µL");
    expect(textoValor({ clave: "tp", valor: 13 })).toBe("TP 13 s");
    expect(textoValor({ clave: "tsh", valor: 4.125 })).toBe("TSH 4.125 mUI/L");
  });
});

describe("el material elegido (1295)", () => {
  const hecho = (cierre_nota: string | null, resultado: unknown): RenglonHistorial => ({
    ...base,
    tipo: "material_osteosintesis",
    cierre_nota,
    resultado,
  });
  const nota = "Material solicitado · vale M-000005";
  it("sin imprimir dice «Material guardado»; impreso, su folio", () => {
    expect(textoResultado(hecho(nota, { material: { folio: 5 } }))).toBe("Material guardado");
    expect(
      textoResultado(
        hecho(`${nota}, impreso`, { material: { folio: 5, impreso_en: "2026-12-23T12:00:00Z" } }),
      ),
    ).toBe("Vale impreso · M-000005");
  });
  it("trae la impresión que quien mira puede quitar, si la base la da", () => {
    const de = (material: object) => leerResultado({ material })?.material?.impresion;
    expect(de({ folio: 5, impreso_en: "2026-12-23T12:00:00Z", impresion: "i-1" })).toBe("i-1");
    expect(de({ folio: 5, impreso_en: "2026-12-23T12:00:00Z" })).toBeNull();
  });
  it("el vale de antes conserva su nota, y lo que escribió alguien no se esconde", () => {
    expect(textoResultado(hecho("Material solicitado", {}))).toBe("Material solicitado");
    expect(notaDelCierre("Lo trae el proveedor", { material: { folio: 5 } })).toBe(
      "Lo trae el proveedor",
    );
    expect(notaDelCierre(nota, { material: { folio: 5 } })).toBeNull();
  });
});

describe("lectura defensiva", () => {
  it("lo mal formado se descarta", () => {
    expect(leerResultado(null)).toBeNull();
    const r = leerResultado({
      ligado: "otro",
      labs: [{ bateria_id: "b", tomado_en: "x", valores: [{ clave: "nope", valor: 1 }] }, {}],
      valoraciones: [{ tipo: "vpo", resultado: "quizas" }],
    });
    expect(r?.ligado).toBeNull();
    expect(r?.labs).toHaveLength(1);
    expect(r?.labs[0].valores).toEqual([]);
    expect(r?.valoraciones).toEqual([]);
  });
});

describe("resumen del renglón", () => {
  it("Hb posquirúrgica: solo la Hb, en rojo si baja según el servicio", () => {
    const r = resumenResultado({
      ...base,
      resultado: {
        ligado: "id",
        labs: [
          bateria([
            { clave: "hb", valor: 9.1, fuera: true, anulado: false },
            { clave: "plaquetas", valor: 200000, fuera: false, anulado: false },
          ]),
        ],
      },
    });
    expect(r.clase).toBe("resultado");
    expect(r.piezas).toEqual([{ texto: "Hb 9.1 g/dL", rojo: true }]);
    expect(
      textoResultado({
        ...base,
        resultado: { labs: [bateria([{ clave: "hb", valor: 11, fuera: false }])] },
      }),
    ).toBe("Hb 11 g/dL");
  });

  it("laboratorios: todos los valores y los agregados; lo anulado no cuenta", () => {
    const r = resumenResultado({
      ...base,
      tipo: "actualizar_labs",
      resultado: {
        labs: [
          bateria(
            [
              { clave: "hb", valor: 12, fuera: false, anulado: true },
              { clave: "plaquetas", valor: 120000, fuera: true, anulado: false },
            ],
            [{ nombre: "Creatinina", valor: "0.9", unidad: "mg/dL", anulado: false }],
          ),
        ],
      },
    });
    expect(r.piezas.map((p) => p.texto)).toEqual(["Plaq 120,000 /µL", "Creatinina 0.9 mg/dL"]);
    expect(r.piezas[0].rojo).toBe(true);
  });

  it("glucosa en alerta (0711): amarilla, no roja; la base la calcula", () => {
    const r = resumenResultado({
      ...base,
      tipo: "actualizar_labs",
      resultado: {
        labs: [
          bateria([
            { clave: "glucosa", valor: 150, fuera: false, alerta: true, anulado: false },
            { clave: "hb", valor: 11, fuera: false, alerta: false, anulado: false },
          ]),
        ],
      },
    });
    expect(r.piezas).toEqual([
      { texto: "Glu 150 mg/dL", rojo: false, alerta: true },
      { texto: "Hb 11 g/dL", rojo: false },
    ]);
    // Lo fuera manda sobre la alerta (no debería venir juntos).
    const l = leerResultado({
      labs: [bateria([{ clave: "glucosa", valor: 195, fuera: true, alerta: true }])],
    });
    expect(l?.labs[0].valores[0]).toEqual({
      clave: "glucosa",
      valor: 195,
      fuera: true,
      anulado: false,
    });
  });

  it("si todo lo capturado se anuló, lo dice", () => {
    const r = resumenResultado({
      ...base,
      resultado: { labs: [bateria([{ clave: "hb", valor: 9, fuera: true, anulado: true }])] },
    });
    expect(r.piezas.map((p) => p.texto)).toEqual(["El resultado capturado se anuló"]);
  });

  it("pendiente simple: la nota con que se cerró", () => {
    expect(
      textoResultado({
        ...base,
        tipo: "otro",
        cierre_nota: "Folio del cultivo de herida es el 1025",
      }),
    ).toBe("Folio del cultivo de herida es el 1025");
  });

  it("valoración: resultado y riesgo, sin repetir la nota de la base", () => {
    expect(
      textoResultado({
        ...base,
        tipo: "vpa",
        cierre_nota: "Valoración capturada: apto",
        resultado: { valoraciones: [{ tipo: "vpa", resultado: "apto", riesgo: "ASA II" }] },
      }),
    ).toBe("VPA: Apto · ASA II");
  });

  it("fotos: cuántas (la miniatura la pone la pantalla)", () => {
    const foto = { id: "a", anulado_en: null } as RenglonHistorial["fotos"][number];
    const r = resumenResultado({ ...base, tipo: "curacion", cierre_nota: null, fotos: [foto] });
    expect(r).toMatchObject({ clase: "resultado", fotos: 1, piezas: [] });
    expect(textoResultado({ ...base, tipo: "curacion", cierre_nota: null, fotos: [foto] })).toBe(
      "1 foto",
    );
  });

  it("cerrado sin resultado: lo dice, solo en los tipos que lo esperan", () => {
    expect(resumenResultado({ ...base, resultado: {} }).clase).toBe("sin_resultado");
    expect(textoResultado({ ...base, tipo: "ecg", cierre_nota: null })).toBe(SIN_RESULTADO);
    // La hoja quirúrgica se cumple con el cierre: nada de más.
    expect(resumenResultado({ ...base, tipo: "hoja_quirurgica", cierre_nota: null }).clase).toBe(
      "ninguno",
    );
  });

  it("anulado y no aplica ya dicen su motivo", () => {
    expect(
      resumenResultado({ ...base, cierre_decision: "anulado", estado: "cancelado" }).clase,
    ).toBe("ninguno");
    expect(
      resumenResultado({ ...base, cierre_decision: "no_aplica", estado: "cancelado" }).clase,
    ).toBe("ninguno");
  });

  it("lo anterior a 0630 ligado por cercanía se marca", () => {
    const r = resumenResultado({
      ...base,
      resultado: {
        ligado: "aproximado",
        labs: [bateria([{ clave: "hb", valor: 10.6, fuera: false }])],
      },
    });
    expect(r.aproximado).toBe(true);
  });
});

// u1 (0650): el laboratorio especial se cierra con su resultado escrito o la foto del reporte, y la
// curación suelta con foto opcional. Lo ya cerrado sin nada sigue diciendo «sin resultado».
describe("laboratorio especial y curación suelta", () => {
  const especial = { ...base, tipo: "lab_especial" as const, cierre_nota: null };
  it("el texto del resultado va en el renglón, en el pase y en Pendientes de hoy", () => {
    const r = { ...especial, cierre_nota: "Ferritina 480 ng/mL" };
    expect(resumenResultado(r)).toMatchObject({
      clase: "resultado",
      piezas: [{ texto: "Ferritina 480 ng/mL" }],
    });
    // Las listas que no traen la nota la leen de `resultado.nota` (0630).
    expect(
      textoResultado({
        ...especial,
        cierre_nota: undefined,
        resultado: { nota: "Ferritina 480 ng/mL" },
      }),
    ).toBe("Ferritina 480 ng/mL");
  });
  it("con solo la foto del reporte: «1 foto»", () => {
    expect(
      textoResultado({
        ...especial,
        cierre_nota: undefined,
        fotos: undefined,
        resultado: { fotos: 1 },
      }),
    ).toBe("1 foto");
  });
  it("lo cerrado antes sin nada sigue diciendo «sin resultado capturado»", () => {
    expect(textoResultado({ ...especial, resultado: {} })).toBe(SIN_RESULTADO);
  });
  it("curación suelta con foto: «1 foto»", () => {
    expect(
      textoResultado({
        ...base,
        tipo: "curacion",
        cierre_nota: null,
        fotos: undefined,
        resultado: { fotos: 1 },
      }),
    ).toBe("1 foto");
  });
});

// g1 (decisión del jefe, 6 dic, noche): la curación cerrada sin foto dice solo «Hecho»; el naranja
// queda para lo que sí debía traer dato. Y al laboratorio especial cerrado se le agrega el resultado
// después (0671), sin reescribir el cierre.
describe("curación sin foto y resultado agregado después", () => {
  it("curación (suelta o vuelta de serie) sin foto: nada de «sin resultado capturado»", () => {
    const r = { ...base, tipo: "curacion" as const, cierre_nota: null, resultado: {} };
    expect(resumenResultado(r).clase).toBe("ninguno");
    expect(textoResultado(r)).toBeNull();
    expect(TIPOS_QUE_ESPERAN_RESULTADO.has("curacion")).toBe(false);
  });
  it("lo que sí debía traer dato sigue en naranja", () => {
    for (const tipo of [
      "hb_posquirurgica",
      "vpa",
      "vpo",
      "lab_especial",
      "labs_prequirurgicos",
    ] as const)
      expect(textoResultado({ ...base, tipo, cierre_nota: null, resultado: {} })).toBe(
        SIN_RESULTADO,
      );
  });
  it("laboratorio especial: lo agregado después sale tras la nota del cierre y quita el naranja", () => {
    const agregado = {
      texto: "Ferritina 480 ng/mL",
      en: "2026-12-07T16:00:00Z",
      por: { id: "p", nombre: "R2 Prueba" },
    };
    expect(
      textoResultado({
        ...base,
        tipo: "lab_especial",
        cierre_nota: null,
        resultado: { agregados: [agregado] },
      }),
    ).toBe("Ferritina 480 ng/mL");
    expect(
      textoResultado({
        ...base,
        tipo: "lab_especial",
        cierre_nota: "Al egreso: ya se resolvieron",
        resultado: { agregados: [agregado, { ...agregado, texto: "Corregido: 470", por: null }] },
      }),
    ).toBe("Al egreso: ya se resolvieron · Ferritina 480 ng/mL · Corregido: 470");
    expect(leerResultado({ agregados: [agregado, { texto: "" }, null] })?.agregados).toEqual([
      agregado,
    ]);
  });
});

// h1 (decisión del jefe, 6 dic): la vuelta de una serie de «otro» o «transfundir» cerrada sin foto
// ni nota dice solo «Hecho»; el pendiente suelto de esos tipos conserva el aviso.
describe("vueltas de una serie: solo «Hecho»", () => {
  const vacio = { ...base, cierre_nota: null };
  it("«otro» y «transfundir» en serie, sin foto ni nota: nada de «sin resultado capturado»", () => {
    for (const tipo of ["otro", "transfundir"] as const) {
      const r = { ...vacio, tipo, resultado: { serie: true } };
      expect(resumenResultado(r).clase).toBe("ninguno");
      expect(textoResultado(r)).toBeNull();
      expect(esperaResultado(tipo, true)).toBe(false);
    }
  });
  it("los sueltos de esos tipos conservan el aviso", () => {
    for (const tipo of ["otro", "transfundir"] as const) {
      expect(textoResultado({ ...vacio, tipo, resultado: {} })).toBe(SIN_RESULTADO);
      expect(textoResultado({ ...vacio, tipo, resultado: { serie: false } })).toBe(SIN_RESULTADO);
      expect(esperaResultado(tipo, false)).toBe(true);
    }
  });
  it("las demás series sí esperan dato", () => {
    for (const tipo of ["hb_posquirurgica", "rx_control", "lab_especial", "interconsulta"] as const)
      expect(textoResultado({ ...vacio, tipo, resultado: { serie: true } })).toBe(SIN_RESULTADO);
  });
  it("con nota o foto, la vuelta dice lo suyo", () => {
    expect(
      textoResultado({
        ...vacio,
        tipo: "transfundir",
        cierre_nota: "Ya se transfundió · 1 paquete",
        resultado: { serie: true },
      }),
    ).toBe("Ya se transfundió · 1 paquete");
    expect(
      textoResultado({
        ...vacio,
        tipo: "otro",
        fotos: undefined,
        resultado: { serie: true, fotos: 1 },
      }),
    ).toBe("1 foto");
  });
  it("la lectura solo acepta el booleano", () => {
    expect(leerResultado({ serie: true })?.serie).toBe(true);
    expect(leerResultado({ serie: "si" })?.serie).toBe(false);
    expect(leerResultado({})?.serie).toBe(false);
  });
});

// m1 (decisión del jefe, 8 dic: «el aviso naranja quitalo»): el «otro» suelto que nació de lo que
// pidió una valoración («Actualizar indicaciones: …» o el texto libre «Otro») cerrado sin nada dice
// solo «Hecho»; los demás «otro» sueltos conservan el aviso.
describe("lo que pidió una valoración: solo «Hecho»", () => {
  const vacio = { ...base, cierre_nota: null };
  it("«otro» que nació de una valoración, sin nota ni foto: nada de «sin resultado capturado»", () => {
    const r = { ...vacio, tipo: "otro" as const, resultado: { de_valoracion: true } };
    expect(resumenResultado(r).clase).toBe("ninguno");
    expect(textoResultado(r)).toBeNull();
    expect(esperaResultado("otro", false, true)).toBe(false);
  });
  it("los demás «otro» sueltos conservan el aviso", () => {
    expect(textoResultado({ ...vacio, tipo: "otro", resultado: {} })).toBe(SIN_RESULTADO);
    expect(textoResultado({ ...vacio, tipo: "otro", resultado: { de_valoracion: false } })).toBe(
      SIN_RESULTADO,
    );
    expect(esperaResultado("otro", false)).toBe(true);
  });
  it("solo vale para «otro»: lo demás que pide una valoración sí espera dato", () => {
    for (const tipo of [
      "lab_especial",
      "interconsulta",
      "estudio_gabinete",
      "otra_unidad",
    ] as const)
      expect(textoResultado({ ...vacio, tipo, resultado: { de_valoracion: true } })).toBe(
        SIN_RESULTADO,
      );
  });
  it("con nota, dice la nota", () => {
    expect(
      textoResultado({
        ...vacio,
        tipo: "otro",
        cierre_nota: "Se ajustó la dosis",
        resultado: { de_valoracion: true },
      }),
    ).toBe("Se ajustó la dosis");
  });
  it("la lectura solo acepta el booleano", () => {
    expect(leerResultado({ de_valoracion: true })?.deValoracion).toBe(true);
    expect(leerResultado({ de_valoracion: "si" })?.deValoracion).toBe(false);
    expect(leerResultado({})?.deValoracion).toBe(false);
  });
});

describe("desde el último pase", () => {
  it("lo cerrado desde entonces, sin anulados, del más reciente al más antiguo", () => {
    const viejo = { ...base, id: "v", cerrado_en: "2026-12-05T12:00:00Z" };
    const nuevo = { ...base, id: "n", cerrado_en: "2026-12-06T17:00:00Z" };
    const medio = { ...base, id: "m", tipo: "vpa" as const, cerrado_en: "2026-12-06T14:00:00Z" };
    const anulado = { ...base, id: "a", cierre_decision: "anulado" as const };
    const abierto = { ...base, id: "x", estado: "abierto" as const, cerrado_en: null };
    const d = desdeElUltimoPase({
      protocolo: [medio, abierto],
      otros: [viejo, nuevo, anulado],
      ultimo_pase: {
        desde: "2026-12-06T14:00:00Z",
        de_pase: true,
        dia: "2026-12-05",
        por: "Dr. X",
      },
    });
    expect(d?.pase.por).toBe("Dr. X");
    expect(d?.renglones.map((r) => r.id)).toEqual(["n", "m"]);
    expect(desdeElUltimoPase({ protocolo: [], otros: [] })).toBeNull();
  });
});
