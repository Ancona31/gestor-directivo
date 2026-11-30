import { describe, expect, it } from "vitest";
import {
  datosEnBlanco,
  obligatoriosOk,
  pasosProtocolo as pasosProt,
  textoFuente,
  tratanteMostrado,
  estadoPrevisto,
  faltaDelProtocolo,
  pasosIngreso,
  pasosProtocolo,
  pendientesPrevistos,
  planDeIngreso,
  protocoloEnBlanco,
  type DatosEmbudoIngreso,
} from "./flujo-ingreso";

const ctx = {
  siguienteRol: { id: "m1", nombre: "Dr. Prueba Uno" },
  yo: { id: "r1", nombre: "Residente", esMedico: false },
};
const base = (
  via: Parameters<typeof datosEnBlanco>[0],
  extra: Partial<DatosEmbudoIngreso> = {},
) => ({
  ...datosEnBlanco(via, ctx, new Date("2026-11-29T15:00:00Z")),
  nombre: "Paciente Prueba 20",
  nss: "9900000012",
  agregado: "2F1990OR",
  dx: { cie10: "S72.0", texto: "Fractura del cuello del fémur", admiteLado: true, mayor: true },
  lado: "derecho" as const,
  complemento: "Fractura de cuello femoral derecho",
  ...extra,
});

describe("pasos del ingreso", () => {
  it("el protocolo se pregunta en todas las vías menos en el posquirúrgico", () => {
    for (const via of ["urgencias", "otro_servicio", "consulta_externa"] as const)
      expect(pasosIngreso(base(via))).toContain("preq");
    expect(pasosIngreso(base("posquirurgico"))).not.toContain("preq");
  });
  it("«¿En qué servicio?» solo en de otro servicio, y ahí no hay cama del piso", () => {
    expect(pasosIngreso(base("otro_servicio"))).toEqual(
      expect.arrayContaining(["servicio", "camaOtro", "motivoOtro"]),
    );
    expect(pasosIngreso(base("otro_servicio"))).not.toContain("cama");
    expect(pasosIngreso(base("urgencias"))).not.toContain("servicio");
  });
  it("sin protocolo no hay laboratorios ni valoraciones; con suplencia se pregunta el titular", () => {
    expect(pasosIngreso(base("urgencias", { preq: "no" }))).not.toContain("labs");
    expect(pasosIngreso(base("posquirurgico", { suplido: true }))).toContain("titular");
  });
  it("TSH solo con tiroides; Hb posquirúrgica por cirugía mayor o sangrado > 100 ml", () => {
    expect(pasosIngreso(base("urgencias", { labsModo: "capt", cronicas: ["tiroides"] }))).toContain(
      "tsh",
    );
    expect(pasosIngreso(base("urgencias", { labsModo: "capt", cronicas: [] }))).not.toContain(
      "tsh",
    );
    const posqx = base("posquirurgico", {
      cirugia: "c1",
      cirugiaInfo: { procedimiento: null, fin: null, sangradoMl: 90, mayor: false },
      dx: { cie10: "S52.5", texto: "Radio", admiteLado: true, mayor: false },
    });
    expect(pasosIngreso(posqx)).not.toContain("hbpq");
    expect(
      pasosIngreso({ ...posqx, cirugiaInfo: { ...posqx.cirugiaInfo!, sangradoMl: 150 } }),
    ).toContain("hbpq");
  });
  it("cirugía mayor: el médico la marca (Sí/No) y su marca decide la Hb de control", () => {
    const posqx = base("posquirurgico", {
      cirugia: "c1",
      cirugiaInfo: { procedimiento: null, fin: null, sangradoMl: 50, mayor: false },
      dx: { cie10: "S52.5", texto: "Radio", admiteLado: true, mayor: false },
    });
    expect(pasosIngreso(posqx)).toContain("mayor");
    expect(pasosIngreso(base("urgencias"))).not.toContain("mayor");
    expect(pasosIngreso(posqx)).not.toContain("hbpq");
    expect(pasosIngreso({ ...posqx, mayor: "si" })).toContain("hbpq");
    // Por regla sería mayor (fémur), pero el médico dice que no.
    const femur = { ...posqx, dx: { ...posqx.dx!, mayor: true } };
    expect(pasosIngreso(femur)).toContain("hbpq");
    expect(pasosIngreso({ ...femur, mayor: "no" })).not.toContain("hbpq");
    // El sangrado > 100 ml sigue sugiriéndola aunque no haya sido mayor.
    expect(
      pasosIngreso({
        ...femur,
        mayor: "no",
        cirugiaInfo: { ...posqx.cirugiaInfo!, sangradoMl: 150 },
      }),
    ).toContain("hbpq");
    // Urgencia sin registro: se ofrece salvo que el médico diga que no fue mayor.
    expect(pasosIngreso(base("posquirurgico", { cirugia: "urgencia" }))).toContain("hbpq");
    expect(pasosIngreso(base("posquirurgico", { cirugia: "urgencia", mayor: "no" }))).not.toContain(
      "hbpq",
    );
    // La marca se guarda en la cirugía registrada, antes que la salida.
    const plan = planDeIngreso({ ...posqx, mayor: "si", salida: "alta", labEsp: [] });
    expect(plan.despues[0]).toEqual({ tipo: "cirugia_mayor", cirugiaId: "c1", mayor: true });
    expect(
      planDeIngreso({ ...base("posquirurgico", { cirugia: "urgencia" }), mayor: "si" }).despues,
    ).not.toContainEqual(expect.objectContaining({ tipo: "cirugia_mayor" }));
  });
  it("lateralidad «No aplica» viaja como tal", () => {
    expect(planDeIngreso(base("urgencias", { lado: "no_aplica" })).ingreso.lado).toBe("no_aplica");
  });
});

describe("diagnóstico: código CIE-10 más complemento", () => {
  it("después del código se escribe el complemento; el lado sigue si el código lo admite", () => {
    const p = pasosIngreso(base("urgencias"));
    expect(p.slice(p.indexOf("dx"), p.indexOf("dx") + 3)).toEqual(["dx", "complemento", "lado"]);
    expect(pasosIngreso(base("urgencias", { dx: null, lado: null }))).not.toContain("lado");
  });
  it("el complemento es obligatorio; el código puede quedar para después", () => {
    expect(obligatoriosOk(base("urgencias", { complemento: "  " }))).toBe(false);
    expect(obligatoriosOk(base("urgencias", { complemento: "Fx" }))).toBe(false);
    const sinCodigo = base("urgencias", { dx: null, lado: null });
    expect(obligatoriosOk(sinCodigo)).toBe(true);
    expect(pendientesPrevistos(sinCodigo).map((x) => x.texto)).toContain("Anotar código CIE-10");
    expect(pendientesPrevistos(base("urgencias")).map((x) => x.texto)).not.toContain(
      "Anotar código CIE-10",
    );
  });
  it("viaja: código en diagnostico_cie10, complemento en diagnostico_texto; sin código, su pendiente", () => {
    const plan = planDeIngreso(
      base("urgencias", { complemento: "  Fractura de   olécranon derecho " }),
    );
    expect(plan.ingreso.diagnosticoCie10).toBe("S72.0");
    expect(plan.ingreso.diagnosticoTexto).toBe("Fractura de olécranon derecho");
    expect(plan.despues).not.toContainEqual({ tipo: "pendientes_diagnostico" });
    const sin = planDeIngreso(base("urgencias", { dx: null, lado: null }));
    expect(sin.ingreso.diagnosticoCie10).toBeUndefined();
    expect(sin.ingreso.diagnosticoTexto).toBe("Fractura de cuello femoral derecho");
    expect(sin.despues).toContainEqual({ tipo: "pendientes_diagnostico" });
  });
});

describe("previsión y plan", () => {
  it("sin protocolo: En evolución · manejo médico y ningún pendiente de protocolo", () => {
    const d = base("consulta_externa", { preq: "no", cronicas: [], alergias: [], anticoag: "no" });
    expect(estadoPrevisto(d).titulo).toBe("Entrará como: En evolución · manejo médico");
    expect(pendientesPrevistos(d)).toEqual([]);
  });
  it("glucosa > 200 pone el semáforo en rojo; TSH entre 4.5 y 10 solo amarillo", () => {
    const d = base("urgencias", {
      preq: "si",
      cronicas: ["diabetes"],
      labsModo: "capt",
      labs: { hb: 13, tp: 12, plaquetas: 250, glucosa: 245 },
    });
    expect(estadoPrevisto(d).color).toBe("rojo");
    const t = base("urgencias", {
      preq: "si",
      cronicas: ["tiroides"],
      labsModo: "capt",
      labs: { hb: 13, tp: 12, plaquetas: 250, tsh: 6 },
      estudios: ["ecg", "tele", "rx"],
      vpo: "apto",
      vpa: "apto",
    });
    expect(estadoPrevisto(t).color).toBe("amarillo");
    // Con TSH normal solo falta la radiografía de la lesión: ninguna radiografía se da por hecha
    // al ingresar (aunque se anote que la trae), así que sigue amarillo hasta que se marque.
    const tshNormal = estadoPrevisto({ ...t, labs: { ...t.labs, tsh: 2 } });
    expect(tshNormal.color).toBe("amarillo");
  });
  it("lo saltado queda sin mandar (la base lo vuelve «preguntar …») y las plaquetas van en unidades", () => {
    const d = base("urgencias", {
      preq: "si",
      labsModo: "capt",
      labs: { hb: 9.4, tp: 12, plaquetas: 182 },
    });
    const { ingreso } = planDeIngreso(d);
    expect(ingreso.comorbilidades).toBeUndefined();
    expect(ingreso.alergias).toBeUndefined();
    expect(ingreso.anticoagulante).toBeUndefined();
    expect(ingreso.labs?.plaquetas).toBe(182000);
    expect(ingreso.protocolo).toEqual(["labs"]);
    expect(ingreso.lado).toBe("derecho");
  });
  it("posquirúrgico con suplencia manda al titular y la salida va después", () => {
    const d = base("posquirurgico", {
      cirugia: "c1",
      suplido: true,
      titular: { id: "m2", nombre: "Dr. Dos" },
      cirujano: { id: "m3", nombre: "Dr. Tres" },
      salida: "en_evolucion",
      motivoEvol: "Se agravó",
      labEsp: [],
    });
    const p = planDeIngreso(d);
    expect(p.ingreso.medicoTratanteId).toBe("m2");
    expect(p.ingreso.suplencia).toBe(true);
    expect(p.ingreso.requiereProtocolo).toBeUndefined();
    expect(p.despues).toContainEqual({
      tipo: "salida",
      salida: "en_evolucion",
      motivo: "Se agravó",
      cirugiaId: "c1",
    });
  });
  it("de otro servicio con motivo: a cargo; sin motivo: pendiente para anotarlo", () => {
    expect(
      planDeIngreso(base("otro_servicio", { motivoOtro: "Sepsis", servicio: "Medicina Interna" }))
        .despues,
    ).toContainEqual({ tipo: "a_cargo", motivo: "Sepsis", servicio: "Medicina Interna" });
    // El detalle es solo el servicio; la cama va como cama real (cama de otro servicio, 0151).
    expect(planDeIngreso(base("otro_servicio")).ingreso.viaDetalle).toBe("Otro servicio");
    const conCama = planDeIngreso(
      base("otro_servicio", { servicio: "Medicina Interna", camaOtro: "mi-214" }),
    ).ingreso;
    expect(conCama).toMatchObject({ viaDetalle: "Medicina Interna", cama: "MI-214" });
    expect(planDeIngreso(base("otro_servicio", { camaOtro: "nose" })).ingreso.cama).toBeUndefined();
  });
  it("de otro servicio: «¿Va a requerir cirugía?» (sí, no, no se sabe)", () => {
    // La pregunta va con lo del otro servicio; el motivo solo si no se va a operar.
    const pasos = pasosIngreso(base("otro_servicio", { preq: "si" }));
    expect(pasos.indexOf("preq")).toBe(pasos.indexOf("camaOtro") + 1);
    expect(pasos).not.toContain("motivoOtro");
    expect(pasos).toContain("labs");
    expect(pasosIngreso(base("otro_servicio", { preq: "nose" }))).toContain("motivoOtro");
    expect(pasosIngreso(base("otro_servicio", { preq: "nose" }))).not.toContain("labs");
    // Sí: protocolo como cualquier quirúrgico, sin "a cargo" ni pregunta pendiente.
    const si = planDeIngreso(base("otro_servicio", { preq: "si", motivoOtro: "Sepsis" }));
    expect(si.ingreso.requiereProtocolo).toBe(true);
    expect(si.despues.some((a) => a.tipo === "a_cargo")).toBe(false);
    // No: sin protocolo, a cargo (actualización diaria), sin pregunta pendiente.
    const no = planDeIngreso(base("otro_servicio", { preq: "no", motivoOtro: "Sepsis" }));
    expect(no.ingreso.requiereProtocolo).toBe(false);
    expect(no.despues.some((a) => a.tipo === "a_cargo")).toBe(true);
    expect(no.despues).not.toContainEqual({ tipo: "pendiente", pendiente: "preguntar_cirugia" });
    // No se sabe (o sin contestar): sin protocolo y la pregunta pendiente.
    for (const preq of ["nose", null] as const) {
      const ns = planDeIngreso(base("otro_servicio", { preq, motivoOtro: "Sepsis" }));
      expect(ns.ingreso.requiereProtocolo).toBe(false);
      expect(ns.despues).toContainEqual({ tipo: "pendiente", pendiente: "preguntar_cirugia" });
    }
  });
});

describe("completar protocolo", () => {
  it("recorre solo lo que falta", () => {
    const f = faltaDelProtocolo({
      labs: { hb: { valor: 12 }, glucosa: { valor: 214 } },
      comorbilidades: ["diabetes", "tiroides"],
      pendientes: [{ tipo: "ecg" }, { tipo: "vpo" }],
    });
    expect(f).toEqual({
      labs: ["tp", "plaquetas", "tsh"],
      ecg: true,
      rxLesion: false,
      tele: false,
      vpo: true,
      vpa: false,
    });
    expect(pasosProtocolo(f, protocoloEnBlanco())).toEqual(["pl", "ecg", "vpo", "presumen"]);
    expect(pasosProtocolo(f, { ...protocoloEnBlanco(), labsModo: "capt" })).toEqual([
      "pl",
      "tp",
      "plaquetas",
      "tsh",
      "ecg",
      "vpo",
      "presumen",
    ]);
  });
});

describe("ronda nocturna: tratante, valoraciones con comentario y grave", () => {
  const yoBase = { id: "m9", nombre: "Dr. Base", esMedico: true };
  const yoRes = { id: "r1", nombre: "Residente", esMedico: false };
  const rol = { id: "m1", nombre: "Dr. Prueba Uno" };
  it("modo quien ingresa: el médico de base se lo queda; el residente va por rol", () => {
    const d = base("urgencias");
    expect(
      tratanteMostrado(d, { modo: "quien_ingresa", yo: yoBase, siguienteRol: rol }),
    ).toMatchObject({ id: "m9", fuente: "propio" });
    expect(
      tratanteMostrado(d, { modo: "quien_ingresa", yo: yoRes, siguienteRol: rol }),
    ).toMatchObject({ id: "m1", fuente: "rol" });
  });
  it("modo rol al asignar cama: sin cama es temporal (quien ingresa); con cama, por rol", () => {
    const ctxB = { modo: "rol_al_asignar_cama", yo: yoRes, siguienteRol: rol };
    expect(tratanteMostrado(base("urgencias", { cama: "espera" }), ctxB)).toMatchObject({
      id: "r1",
      fuente: "temporal",
    });
    expect(tratanteMostrado(base("urgencias", { cama: "301-A" }), ctxB)).toMatchObject({
      id: "m1",
      fuente: "rol",
    });
    expect(textoFuente("temporal")).toBe("temporal: quien ingresa · se asigna al darle cama");
  });
  it("la nota de la valoración va con su resultado; tras elegirlo se pregunta", () => {
    const d = base("urgencias", {
      preq: "si",
      cronicas: ["diabetes"],
      valModo: "capt",
      vpo: "no_apto",
      vpoNota: "TSH elevada",
      vpa: "apto",
      vpaNota: "",
    });
    expect(pasosIngreso(d)).toEqual(expect.arrayContaining(["vpo", "vpoNota", "vpa", "vpaNota"]));
    expect(planDeIngreso(d).despues).toContainEqual({
      tipo: "valoracion",
      valoracion: "vpo",
      resultado: "no_apto",
      nota: "TSH elevada",
    });
    expect(planDeIngreso(d).despues).toContainEqual({
      tipo: "valoracion",
      valoracion: "vpa",
      resultado: "apto",
      nota: null,
    });
    const f = { labs: [], ecg: false, rxLesion: false, tele: false, vpo: true, vpa: false };
    expect(pasosProt(f, { ...protocoloEnBlanco(), vpo: "apto" })).toEqual([
      "vpo",
      "vpoNota",
      "presumen",
    ]);
    expect(pasosProt(f, { ...protocoloEnBlanco(), vpo: "pedir" })).toEqual(["vpo", "presumen"]);
  });
  it("grave pide motivo: sin él no se puede ingresar; con él va al servidor", () => {
    const d = base("urgencias", { grave: true, graveMotivo: "" });
    expect(pasosIngreso(d)).toContain("graveMotivo");
    expect(obligatoriosOk(d)).toBe(false);
    const ok = { ...d, graveMotivo: "Traumatismo craneoencefálico" };
    expect(obligatoriosOk(ok)).toBe(true);
    expect(planDeIngreso(ok).ingreso).toMatchObject({
      grave: true,
      graveMotivo: "Traumatismo craneoencefálico",
    });
    expect(estadoPrevisto({ ...ok, preq: "si" }).color).toBe("rojo");
  });
  it("el jefe que cambia el tratante en urgencias lo reasigna después del ingreso", () => {
    const d = base("urgencias", { medico: { id: "m2", nombre: "Dr. Dos", fuente: "manual" } });
    expect(planDeIngreso(d).despues).toContainEqual({ tipo: "reasignar", medicoId: "m2" });
  });
});
