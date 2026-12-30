import { describe, expect, it } from "vitest";
import { causaConGrupo } from "../quirofano/causas";
import {
  AHORA_EGRESO,
  egresaDeVerdad,
  sinCirugiaDelEgreso,
  type ContextoEgreso,
  type Respuestas,
} from "./salidas";
import {
  avisoCirugiaCambio,
  avisoDelPrevisto,
  cambiosDeSuCirugia,
  cirugiaPrincipal,
  conElMotivo,
  detalleDeLaAlerta,
  loVistoDeSuCirugia,
  loQueRegreso,
  loQueSeCancela,
  loQueSeCancelo,
  motivosDeLaAlerta,
  planConCirugia,
  respuestasPrevistas,
  textoConfirmarConCirugia,
  textoMotivo,
  tituloDeLaAlerta,
  type CirugiaDelEgreso,
  type CirugiaDeRegreso,
  type MotivoPrevisto,
} from "./egreso-con-cirugia";

const ctx: ContextoEgreso = {
  estado: "hospitalizado" as ContextoEgreso["estado"],
  ambulanciaSugerida: false,
  diagnostico: "Fractura ficticia",
  pendientes: [],
};
const cirugia: CirugiaDelEgreso = {
  id: "c1",
  que: "Clavo de fémur",
  sala: "Sala 2",
  fecha: "2027-01-08",
  hora: "08:00",
  esHoy: false,
  porCerrar: false,
  material: { que: "Placa", confirmado: true },
};
const regreso = (x: Partial<CirugiaDeRegreso> = {}): CirugiaDeRegreso => ({
  que: "Clavo de fémur",
  sala: "Sala 2",
  fecha: "2027-01-08",
  hora: "08:00",
  resultado: "en_su_lugar",
  motivo: null,
  texto: "Regresó a su lugar",
  material: { que: "Placa", igual: true },
  ...x,
});

describe("lo que dice la alerta", () => {
  it("el día; hoy, la hora; con la hora pasada, que falta cerrarla", () => {
    expect(tituloDeLaAlerta(cirugia)).toBe("Está programado para el viernes 8 de enero");
    expect(detalleDeLaAlerta("Paciente Uno", cirugia)).toBe("Paciente Uno · 08:00, Sala 2");
    const hoy = { ...cirugia, esHoy: true };
    expect(tituloDeLaAlerta(hoy)).toBe("Su cirugía es hoy a las 08:00");
    expect(detalleDeLaAlerta("Paciente Uno", hoy)).toBe("Paciente Uno · Sala 2");
    expect(tituloDeLaAlerta({ ...hoy, porCerrar: true })).toBe(
      "Su cirugía era hoy a las 08:00 y no se ha cerrado",
    );
  });

  it("con dos, nombra las otras; y manda la que falta cerrar", () => {
    const sinFecha = { ...cirugia, id: "c2", que: "Retiro de placa", fecha: null, sala: null };
    expect(tituloDeLaAlerta(sinFecha)).toBe("Tiene una cirugía por programar");
    expect(detalleDeLaAlerta("P", cirugia, [cirugia, sinFecha])).toContain(
      "También: Retiro de placa, por programar",
    );
    const vieja = { ...cirugia, id: "c3", porCerrar: true };
    expect(cirugiaPrincipal([cirugia, vieja])).toBe(vieja);
    expect(cirugiaPrincipal([])).toBeNull();
  });
});

describe("los motivos", () => {
  it("los seis de la maqueta, en su orden; el que ya se había elegido, primero", () => {
    expect(motivosDeLaAlerta(false).map((o) => o.titulo)).toEqual([
      "Ya no se quiere operar",
      "Alta voluntaria",
      "Ya no necesita cirugía",
      "Traslado a otra unidad",
      "Defunción",
      "Otra causa",
    ]);
    expect(motivosDeLaAlerta(false, "alta_voluntaria")[0].valor).toBe("alta_voluntaria");
    expect(motivosDeLaAlerta(false, "alta_voluntaria")).toHaveLength(6);
  });

  it("cada uno dice qué egreso es, y con el protocolo abierto también por qué se va sin operarse", () => {
    const c = { ...ctx, protocoloPendiente: true };
    const de = (a: Record<string, string>) => {
      const v = conElMotivo(a, c);
      return [v.tipo, sinCirugiaDelEgreso(v, c), v.medio];
    };
    expect(de({ qx: "no_quiere" })).toEqual(["alta", "no_quiere", "propios_medios"]);
    expect(de({ qx: "no_necesita" })).toEqual(["alta", "manejo_conservador", "propios_medios"]);
    expect(de({ qx: "alta_voluntaria" })).toEqual([
      "alta_voluntaria",
      "alta_voluntaria",
      "propios_medios",
    ]);
    expect(de({ qx: "traslado" })).toEqual(["traslado", "traslado", "propios_medios"]);
    expect(de({ qx: "defuncion" })).toEqual(["defuncion", null, undefined]);
    expect(de({ qx: "otra_causa", qx_otra: "cambio_servicio" })).toEqual([
      "cambio_servicio",
      null,
      undefined,
    ]);
    expect(de({ qx: "otra_causa", qx_otra: "otra", qx_causa: "X" })).toEqual([
      "alta",
      "otra_causa",
      "propios_medios",
    ]);
  });

  it("lo sugerido es la ambulancia si el paciente la necesita, y se puede cambiar", () => {
    const c = { ...ctx, ambulanciaSugerida: true };
    expect(conElMotivo({ qx: "no_quiere" }, c).medio).toBe("ambulancia");
    expect(conElMotivo({ qx: "no_quiere", medio: "propios_medios" }, c).medio).toBe(
      "propios_medios",
    );
  });
});

describe("lo que se manda", () => {
  it("el motivo y lo que se veía de cada cirugía", () => {
    const plan = planConCirugia(
      { qx: "otra_causa", qx_otra: "otra", qx_causa: " Se va a su pueblo ", hora: AHORA_EGRESO },
      ctx,
      [cirugia],
    );
    expect(plan).toMatchObject({
      tipo: "alta",
      medio: "propios_medios",
      cirugia: {
        motivo: "otra",
        detalle: "Se va a su pueblo",
        vistas: [
          {
            id: "c1",
            sala: "Sala 2",
            fecha: "2027-01-08",
            hora: "08:00",
            material: { que: "Placa", confirmado: true },
          },
        ],
      },
    });
    expect(textoConfirmarConCirugia(plan, false)).toBe("Egresar y cancelar cirugía");
    expect(textoConfirmarConCirugia(plan, true)).toBe("Egresar y cancelar cirugías");
  });

  it("la causa escrita no se manda si después se eligió otro motivo", () => {
    const a = { qx: "no_quiere", qx_otra: "otra", qx_causa: "Se va a su pueblo" };
    expect(planConCirugia(a, ctx, [cirugia]).cirugia).toMatchObject({
      motivo: "no_quiere",
      detalle: undefined,
    });
    expect(textoMotivo(a)).toBe("Ya no se quiere operar");
  });

  it("la defunción lo dice en el botón; sin ambulancia todavía, no se cancela nada", () => {
    expect(
      textoConfirmarConCirugia(planConCirugia({ qx: "defuncion" }, ctx, [cirugia]), false),
    ).toBe("Registrar defunción y cancelar cirugía");
    const a = { qx: "no_quiere", medio: "ambulancia", amb: "no_solicitada" };
    expect(textoConfirmarConCirugia(planConCirugia(a, ctx, [cirugia]), false)).toBe(
      "Dejar en alta demorada",
    );
  });
});

describe("lo que se dice al terminar", () => {
  it("qué se cancela y qué se canceló, con el motivo en palabras", () => {
    expect(loQueSeCancela([cirugia]).map((r) => [r.titulo, r.detalle])).toEqual([
      ["Cirugía del viernes 8 de enero", "Clavo de fémur"],
      ["Sala 2, 08:00", "La sala queda libre"],
      ["Placa", "Se cancela el pedido. El proveedor ya confirmó el material."],
    ]);
    const quitada = { ...cirugia, material: { que: "Placa", cancelado: true } };
    expect(loQueSeCancelo([quitada], "Alta voluntaria").map((r) => r.detalle)).toEqual([
      "Cancelada: alta voluntaria",
      "Libre para otra cirugía",
      "Pedido cancelado",
    ]);
  });

  it("al deshacer: regresó a su lugar, o su lugar ya se ocupó y espera fecha", () => {
    expect(loQueRegreso([])).toBeNull();
    const bien = loQueRegreso([regreso()], ["Placa"])!;
    expect(bien).toMatchObject({
      titulo: "La cirugía regresó a su lugar",
      estado: "Programado",
      enSuLugar: true,
    });
    expect(bien.renglones.at(-1)?.detalle).toBe(
      "El pedido volvió igual: el proveedor ya lo había confirmado",
    );
    const mal = loQueRegreso([
      regreso(),
      regreso({
        resultado: "por_programar",
        motivo: "ocupado",
        material: { que: "Placa", igual: false },
      }),
    ])!;
    expect(mal).toMatchObject({
      titulo: "Su lugar ya se ocupó",
      estado: "Cirugía por programar",
      enSuLugar: false,
    });
    expect(mal.renglones.map((r) => r.detalle)).toEqual(
      expect.arrayContaining([
        "Ya tiene otra cirugía",
        "El jefe le da nueva fecha",
        "Pedido otra vez: el proveedor tiene que volver a confirmar",
      ]),
    );
    expect(new Set(mal.renglones.map((r) => r.clave)).size).toBe(mal.renglones.length);
  });

  it("si la programan o la quitan mientras se egresa, lo dice y que no se guardó", () => {
    expect(avisoCirugiaCambio(true).titulo).toContain("programar su cirugía");
    expect(avisoCirugiaCambio(false).titulo).toBe("Ya no tiene cirugía programada");
    for (const t of [true, false])
      expect(avisoCirugiaCambio(t).detalle).toContain("No se guardó nada");
  });

  it("un motivo que la app no conoce se dice con la frase de la base", () => {
    expect(
      loQueRegreso([regreso({ resultado: "por_programar", motivo: "nuevo", texto: "Frase" })]),
    ).toMatchObject({ titulo: "Frase" });
  });

  it("los motivos del egreso se leen en palabras en el historial", () => {
    expect(causaConGrupo("egreso_no_quiere")).toContain("ya no se quiere operar");
  });
});

describe("el motivo que ya se dijo, al irse en ambulancia", () => {
  const dicho = (x: Partial<MotivoPrevisto> = {}): MotivoPrevisto => ({
    motivo: "no_quiere",
    detalle: null,
    destino: null,
    en: "2027-01-05T10:00:00+00:00",
    igual: true,
    ...x,
  });
  it("no se vuelve a preguntar, y se manda cuál se veía", () => {
    const a = respuestasPrevistas(dicho(), ctx)!;
    expect(a).toEqual({ qx: "no_quiere", medio: "ambulancia" });
    const plan = planConCirugia(a, { ...ctx, yaSeFue: true }, [cirugia], dicho());
    expect(plan).toMatchObject({ tipo: "alta", medio: "ambulancia", ambulancia: "disponible" });
    expect(plan.cirugia).toMatchObject({ motivo: "no_quiere", previsto: dicho().en });
    expect(planConCirugia(a, ctx, [cirugia]).cirugia.previsto).toBeNull();
  });
  it("la causa escrita y la unidad de destino vuelven como se contestaron", () => {
    const otra = respuestasPrevistas(dicho({ motivo: "otra", detalle: "Se va a su pueblo" }), ctx)!;
    expect(textoMotivo(otra)).toBe("Se va a su pueblo");
    const c = { ...ctx, unidadesDestino: ["Unidad ficticia"] };
    const a = (destino: string | null, x = c) =>
      planConCirugia(respuestasPrevistas(dicho({ motivo: "traslado", destino }), x)!, x, [cirugia]);
    expect(a("Unidad ficticia").destino).toBe("Unidad ficticia");
    expect(a("Otra ficticia").destino).toBe("Otra ficticia");
    expect(a("Otra ficticia", { ...ctx, unidadesDestino: [] }).destino).toBe("Otra ficticia");
    expect(a(null).destino).toBeUndefined();
  });
  it("se pregunta otra vez si su cirugía cambió, si no se había dicho o si se tocó otro egreso", () => {
    expect(respuestasPrevistas(dicho({ igual: false }), ctx)).toBeNull();
    expect(respuestasPrevistas(null, ctx)).toBeNull();
    expect(respuestasPrevistas(dicho(), { ...ctx, tipoInicial: "alta_voluntaria" })).toBeNull();
    expect(avisoDelPrevisto(dicho(), true)).toEqual({
      titulo: "Su cirugía cambió",
      detalle:
        "Cambió después de anotar el motivo del egreso: Ya no se quiere operar. Revísala y elige el motivo.",
    });
    expect(avisoDelPrevisto(dicho(), false).titulo).toBe("Ya no tiene cirugía programada");
  });
  it("si se pregunta otra vez, sigue saliendo en ambulancia", () => {
    // La hoja de un borrador de antes tampoco trae cómo se va.
    const plan = (c: ContextoEgreso, a: Respuestas = { qx: "no_necesita" }) =>
      planConCirugia(a, c, [cirugia], dicho({ igual: false }));
    expect(plan({ ...ctx, yaSeFue: true })).toMatchObject({
      medio: "ambulancia",
      ambulancia: "disponible",
    });
    // Sin «Ya se fue»: en ambulancia, y falta decir si ya está.
    const espera = plan({ ...ctx, ambulanciaPedida: true });
    expect(espera).toMatchObject({ medio: "ambulancia" });
    expect(egresaDeVerdad(espera)).toBe(false);
    // Lo que la persona cambia en la hoja manda; la defunción no lleva medio.
    expect(
      plan({ ...ctx, yaSeFue: true }, { qx: "no_quiere", medio: "propios_medios" }).medio,
    ).toBe("propios_medios");
    expect(plan({ ...ctx, yaSeFue: true }, { qx: "defuncion" }).medio).toBeUndefined();
  });
});

describe("lo que se tenía enfrente al contestar", () => {
  const de = (x: Partial<CirugiaDelEgreso>, m: MotivoPrevisto | null = null) =>
    loVistoDeSuCirugia([{ ...cirugia, ...x }], m);
  const cambios = (x: ReturnType<typeof de>, antes = de({})) =>
    cambiosDeSuCirugia(antes, x).map((c) => `${c.dato} · ${c.titulo} · ${c.ahora}`);
  it("sin cambios no avisa; ni por el orden ni por lo que cambia solo", () => {
    expect(cambios(de({ esHoy: true }))).toEqual([]);
    const otra = { ...cirugia, id: "c2" };
    expect(loVistoDeSuCirugia([otra, cirugia], null)).toEqual(
      loVistoDeSuCirugia([cirugia, otra], null),
    );
  });
  it("la movieron", () => {
    expect(cambios(de({ fecha: "2027-01-09", hora: "10:00" }))).toEqual([
      "cirugia · Su cirugía cambió · Ahora: Clavo de fémur, sábado 9 de enero, Sala 2, 10:00",
    ]);
    expect(cambios(de({ fecha: null, hora: null, sala: null }))).toEqual([
      "cirugia · Su cirugía cambió · Ahora: Clavo de fémur, por programar",
    ]);
  });
  it("solo su material", () => {
    expect(cambios(de({ material: { que: "Placa", confirmado: false } }))).toEqual([
      "material · Cambió el material de su cirugía · Ahora: Placa",
    ]);
    expect(cambios(de({ material: null }))).toEqual([
      "material · Cambió el material de su cirugía · Ahora: sin material pedido",
    ]);
  });
  it("aparece otra, o desaparece", () => {
    const dos = loVistoDeSuCirugia([cirugia, { ...cirugia, id: "c2", que: "Artroscopia" }], null);
    expect(cambios(dos)[0]).toContain("; Artroscopia, viernes 8 de enero");
    expect(cambios(dos)).toHaveLength(1);
    expect(cambios(de({}), dos)).toHaveLength(1);
    expect(cambios(loVistoDeSuCirugia([], null))).toEqual([
      "cirugia · Ya no tiene cirugía programada · Cambió mientras lo egresabas",
    ]);
  });
  it("otra persona anotó otro motivo", () => {
    const m: MotivoPrevisto = {
      motivo: "traslado",
      detalle: null,
      destino: "Unidad ficticia",
      en: "2027-01-05T10:00:00Z",
      igual: true,
    };
    expect(cambios(de({}, m))).toEqual([
      "motivo · Cambió el motivo anotado de su egreso · Ahora: Traslado a otra unidad",
    ]);
    expect(cambios(de({}, { ...m, en: "2027-01-05T11:00:00Z" }), de({}, m))).toEqual([]);
  });
});
