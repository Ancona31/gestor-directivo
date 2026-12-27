import { describe, expect, it } from "vitest";
import {
  preguntaDelOtro,
  atajoDeFecha,
  avisoCapturaLabs,
  bateriaEnBlanco,
  listaY,
  diasDesde,
  entradaDeBateria,
  fechaDeAtajo,
  limpiarNumero,
  numeroDeTexto,
  problemaBateria,
  restarDias,
  textoAntiguedadToma,
  textoDia,
  textoFecha,
  type BorradorBateria,
} from "./bateria";

/** Mérida es UTC−6 todo el año. */
const merida = (fechaHora: string) => new Date(`${fechaHora}:00-06:00`);
const b = (x: Partial<BorradorBateria>): BorradorBateria => ({ ...bateriaEnBlanco(), ...x });

describe("fecha de un toque (en Mérida, sin depender de la hora)", () => {
  it.each([
    ["07:05", "2026-11-30 07:05", "2026-11-30", "2026-11-29", "2026-11-28"],
    ["00:10 (en UTC ya es otro día)", "2026-11-30 00:10", "2026-11-30", "2026-11-29", "2026-11-28"],
    [
      "fin de mes 23:50 (en UTC ya es diciembre)",
      "2026-11-30 23:50",
      "2026-11-30",
      "2026-11-29",
      "2026-11-28",
    ],
    ["primero de mes 00:10", "2026-12-01 00:10", "2026-12-01", "2026-11-30", "2026-11-29"],
    ["primero de año", "2027-01-01 06:00", "2027-01-01", "2026-12-31", "2026-12-30"],
    ["después de un febrero", "2028-03-01 08:00", "2028-03-01", "2028-02-29", "2028-02-28"],
  ])("%s", (_, ahora, hoy, ayer, antier) => {
    const t = merida(ahora);
    expect(fechaDeAtajo("hoy", t)).toBe(hoy);
    expect(fechaDeAtajo("ayer", t)).toBe(ayer);
    expect(fechaDeAtajo("antier", t)).toBe(antier);
    expect(atajoDeFecha(ayer, t)).toBe("ayer");
    expect(atajoDeFecha(restarDias(antier, 1), t)).toBe("otra");
  });
  it("textos de día y antigüedad", () => {
    const t = merida("2026-11-30 23:50");
    expect(textoFecha("2026-11-30")).toBe("lunes 30 nov");
    expect(textoDia("2026-11-29", t)).toBe("Ayer");
    expect(textoDia("2026-11-20", t)).toBe("20 nov");
    expect(textoDia("2025-12-20", t)).toBe("20 dic 2025");
    expect(diasDesde(merida("2026-11-29 23:59"), t)).toBe(1);
    expect(textoAntiguedadToma(merida("2026-11-30 00:01"), t)).toBe("hoy");
    expect(textoAntiguedadToma(merida("2026-11-27 08:00"), t)).toBe("hace 3 días");
  });
});

describe("números del teclado", () => {
  it("acepta coma o punto y rechaza lo demás", () => {
    expect(numeroDeTexto("12,4")).toBe(12.4);
    expect(numeroDeTexto(".5")).toBe(0.5);
    expect(numeroDeTexto("12.")).toBe(12);
    expect(numeroDeTexto("")).toBeNull();
    expect(numeroDeTexto("1.2.3")).toBeNull();
    expect(limpiarNumero("12,4a")).toBe("12.4");
    expect(limpiarNumero("1.2.3")).toBe("1.23");
  });
});

describe("lo que la base rechazaría", () => {
  const ingreso = merida("2026-11-29 10:00");
  const ahora = merida("2026-11-30 07:05");
  it("sin fecha no se guarda; el sistema no la pone", () => {
    expect(bateriaEnBlanco().fecha).toBeNull();
    expect(problemaBateria(b({ valores: { hb: "12" } }), ingreso, ahora)).toBe(
      "Elige la fecha de la toma",
    );
  });
  it("futura, o de más de dos años antes del ingreso (consulta externa: meses atrás sí)", () => {
    expect(
      problemaBateria(
        b({ fecha: "2026-11-30", hora: "09:00", valores: { hb: "12" } }),
        ingreso,
        ahora,
      ),
    ).toMatch(/futura/);
    // Tres meses antes del ingreso: se acepta (ronda del 2-dic, punto 20).
    expect(
      problemaBateria(b({ fecha: "2026-08-20", valores: { hb: "12" } }), ingreso, ahora),
    ).toBeNull();
    expect(
      problemaBateria(b({ fecha: "2025-01-10", valores: { hb: "12" } }), ingreso, ahora),
    ).toBeNull();
    expect(
      problemaBateria(b({ fecha: "2024-11-20", valores: { hb: "12" } }), ingreso, ahora),
    ).toMatch(/dos años/);
  });
  it("vacía, fuera de rango, agregados incompletos, fijos repetidos o nombres dobles", () => {
    const f = { fecha: "2026-11-29" };
    expect(problemaBateria(b(f), ingreso, ahora)).toBe("Escribe al menos un valor");
    expect(problemaBateria(b({ ...f, valores: { hb: "120" } }), ingreso, ahora)).toMatch(/revisa/);
    expect(
      problemaBateria(
        b({ ...f, otros: [{ id: "1", nombre: "LDH", valor: "", unidad: "" }] }),
        ingreso,
        ahora,
      ),
    ).toMatch(/Falta el valor/);
    expect(
      problemaBateria(
        b({ ...f, otros: [{ id: "1", nombre: "Hb", valor: "9", unidad: "" }] }),
        ingreso,
        ahora,
      ),
    ).toMatch(/ya está en la lista/);
    // 0710: la PCR con número va en su renglón; en el ingreso (sin ese renglón) se dice dónde.
    const pcr = b({ ...f, otros: [{ id: "1", nombre: "PCR", valor: "12", unidad: "mg/L" }] });
    expect(problemaBateria(pcr, ingreso, ahora, ["hb", "tp"])).toMatch(/en la ficha del paciente/);
    expect(problemaBateria(pcr, ingreso, ahora, ["hb", "pcr"])).toMatch(/ya está en la lista/);
    // Un resultado que no es número se queda como «otro».
    expect(
      problemaBateria(
        b({
          ...f,
          otros: [{ id: "1", nombre: "Procalcitonina", valor: "< 0.05", unidad: "ng/mL" }],
        }),
        ingreso,
        ahora,
        ["hb", "tp"],
      ),
    ).toBeNull();
    expect(
      problemaBateria(
        b({
          ...f,
          otros: [
            { id: "1", nombre: "LDH", valor: "1", unidad: "" },
            { id: "2", nombre: "ldh", valor: "2", unidad: "" },
          ],
        }),
        ingreso,
        ahora,
      ),
    ).toMatch(/dos veces/);
    // Un renglón agregado en blanco no cuenta ni estorba.
    expect(
      problemaBateria(
        b({
          ...f,
          valores: { hb: "12" },
          otros: [{ id: "1", nombre: " ", valor: "", unidad: "" }],
        }),
        ingreso,
        ahora,
      ),
    ).toBeNull();
  });
});

describe("lo que se manda", () => {
  it("los vacíos no se mandan; plaquetas en unidades; la hora solo si la puso", () => {
    const ahora = merida("2026-11-30 07:05");
    const e = entradaDeBateria(
      b({
        fecha: "2026-11-28",
        valores: { hb: "12.4", tp: "", plaquetas: "245", tsh: "2,35" },
        otros: [
          { id: "1", nombre: " NT-proBNP ", valor: "1450", unidad: "pg/mL" },
          { id: "2", nombre: "", valor: "", unidad: "" },
        ],
      }),
      { ahora },
    );
    expect(e).toEqual({
      tomadoEn: "2026-11-28T14:00:00.000Z",
      conHora: false,
      fijos: { hb: 12.4, plaquetas: 245000, tsh: 2.35 },
      otros: [{ nombre: "NT-proBNP", valor: "1450", unidad: "pg/mL" }],
    });
    const hoy = entradaDeBateria(b({ fecha: "2026-11-30", hora: "06:40", valores: { hb: "9" } }), {
      ahora,
      soloFijos: ["hb"],
      contexto: "posquirurgico",
    });
    expect(hoy.tomadoEn).toBe("2026-11-30T12:40:00.000Z");
    expect(hoy.conHora).toBe(true);
    expect(hoy.contexto).toBe("posquirurgico");
  });
});

describe("bateriaTieneValores (la hoja nunca sustituye la captura)", () => {
  it("solo con un valor fijo o un agregado escrito", async () => {
    const { bateriaTieneValores, bateriaEnBlanco } = await import("./bateria");
    expect(bateriaTieneValores(bateriaEnBlanco())).toBe(false);
    expect(bateriaTieneValores({ ...bateriaEnBlanco(), valores: { hb: " " } })).toBe(false);
    expect(bateriaTieneValores({ ...bateriaEnBlanco(), valores: { hb: "12.1" } })).toBe(true);
    expect(
      bateriaTieneValores({
        ...bateriaEnBlanco(),
        otros: [{ id: "o", nombre: "PCR", valor: "3", unidad: "" }],
      }),
    ).toBe(true);
  });
});

describe("lo que dice la pantalla al guardar (0593)", () => {
  const resumen = "1 valor guardado · hoy";
  it("el pendiente que se recababa se cerró: verde y la tarjeta se va", () => {
    const a = avisoCapturaLabs({
      resumen,
      pendiente: { id: "p", tipo: "hb_posquirurgica", cerrado: true, falta: [], ya: null },
      labsAbiertos: [],
    });
    expect(a).toEqual({
      titulo: "Laboratorios guardados",
      mensaje: "Recabar Hb posquirúrgica quedó resuelto. 1 valor guardado · hoy",
      tono: "verde",
      cerrado: true,
    });
  });
  it("sigue abierto: nunca «guardados» en verde; dice qué falta", () => {
    const a = avisoCapturaLabs({
      resumen,
      pendiente: {
        id: "p",
        tipo: "labs_prequirurgicos",
        cerrado: false,
        falta: ["TP", "plaquetas"],
        ya: null,
      },
      labsAbiertos: [],
    });
    expect(a.tono).toBe("naranja");
    expect(a.cerrado).toBe(false);
    expect(a.titulo).toBe("Guardados, pero sigue pendiente");
    expect(a.mensaje).toBe(
      "Laboratorios prequirúrgicos: falta TP y plaquetas. 1 valor guardado · hoy",
    );
  });
  it("ya lo había cerrado otra persona: se dice quién", () => {
    const a = avisoCapturaLabs({
      resumen,
      pendiente: {
        id: "p",
        tipo: "tomar_tsh",
        cerrado: true,
        falta: [],
        ya: { por: "R2 Ku", en: "2026-12-05T20:00:00Z", estado: "resuelto" },
      },
      labsAbiertos: [],
    });
    expect(a.mensaje).toContain("Recabar TSH ya lo había cerrado R2 Ku");
    expect(a.cerrado).toBe(true);
  });
  it("captura suelta con laboratorios pendientes: naranja con lo que falta a cada uno", () => {
    const a = avisoCapturaLabs({
      resumen,
      pendiente: null,
      labsAbiertos: [{ id: "h", tipo: "hb_posquirurgica", descripcion: null, falta: ["Hb"] }],
    });
    expect(a.tono).toBe("naranja");
    expect(a.mensaje).toBe("Recabar Hb posquirúrgica: falta Hb. 1 valor guardado · hoy");
    expect(avisoCapturaLabs({ resumen, pendiente: null, labsAbiertos: [] }).tono).toBe("verde");
  });
  it("listaY", () => {
    expect(listaY([])).toBe("");
    expect(listaY(["Hb"])).toBe("Hb");
    expect(listaY(["Hb", "TP", "plaquetas"])).toBe("Hb, TP y plaquetas");
  });
});

// Pedido 98: lo que se pidió con su texto se captura en la misma hoja.
describe("lo pedido con texto", () => {
  const ingreso = merida("2026-11-29 10:00");
  const ahora = merida("2026-11-30 12:00");
  const con = (otro: object) => ({
    ...bateriaEnBlanco(),
    fecha: "2026-11-30",
    otros: [{ id: "1", nombre: "Troponina", valor: "0.4", unidad: "", de: "Troponina", ...otro }],
  });

  it("un número sin unidad se pregunta; «Sin unidad» y un resultado en palabras, no", () => {
    expect(problemaBateria(con({}), ingreso, ahora)).toBe(
      "¿En qué unidad viene Troponina? Escríbela o toca «Sin unidad»",
    );
    expect(problemaBateria(con({ sinUnidad: true }), ingreso, ahora)).toBeNull();
    expect(problemaBateria(con({ unidad: "ng/mL" }), ingreso, ahora)).toBeNull();
    expect(problemaBateria(con({ valor: "Negativo" }), ingreso, ahora)).toBeNull();
  });

  it("el día nunca viene puesto", () => {
    expect(problemaBateria({ ...con({ unidad: "ng/mL" }), fecha: null }, ingreso, ahora)).toBe(
      "Elige la fecha de la toma",
    );
  });

  it("el renglón de lo pedido que se deja vacío no estorba, salvo que se pidiera por su nombre", () => {
    const b = { ...con({ valor: "" }), valores: { glucosa: "260" } };
    expect(problemaBateria(b, ingreso, ahora)).toBeNull();
    expect(entradaDeBateria(b, { ahora }).otros).toEqual([]);
    expect(
      problemaBateria(
        { ...con({ valor: "", sinSaltar: true }), valores: { hb: "9" } },
        ingreso,
        ahora,
      ),
    ).toMatch(/Falta el valor de Troponina/);
  });

  it("cada renglón dice a qué parte contesta", () => {
    const e = entradaDeBateria(
      { ...con({ unidad: "ng/mL" }), valores: { hb: "8.5", glucosa: "100" } },
      { ahora, de: { hb: "Hb pre" } },
    );
    expect(e.fijos).toEqual({ hb: 8.5, glucosa: 100, de: { hb: "Hb pre" } });
    expect(e.otros).toEqual([
      { nombre: "Troponina", valor: "0.4", unidad: "ng/mL", de: "Troponina" },
    ]);
  });
});

describe("un estudio que se parece a uno con renglón (pedido 98)", () => {
  const otro = (nombre: string, valor: string, confirmado?: string) =>
    preguntaDelOtro({ id: "o", nombre, valor, unidad: "", confirmado });
  it("pregunta solo si puede ser uno que avisa", () => {
    expect(otro("Azúcar en sangre", "260")).toEqual(["glucosa"]);
    expect(otro("Glucosa central", "> 500")).toEqual(["glucosa"]);
    expect(otro("Azúcar en sangre", "260", "Azúcar en sangre")).toEqual([]);
    expect(otro("Procalcitonina", "< 0.05")).toEqual([]);
    expect(otro("Ferritina", "80")).toEqual([]);
  });
});
