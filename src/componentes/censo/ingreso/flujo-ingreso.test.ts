import { describe, expect, it } from "vitest";
import {
  agregadoDe,
  agregadoNuevoOk,
  agregadosParecidos,
  conciliarConocido,
  conocerPaciente,
  precargadosAlConocer,
  esReingreso,
  familiarParecido,
  soltarConocido,
  datosEnBlanco,
  edadDe,
  nombreDe,
  nssOk,
  type PacienteConocido,
  obligatoriosOk,
  razonDelBaseOk,
  complementoDxOk,
  obligatoriosSalvoMaterial,
  pideMaterial,
  urgenciaOk,
  operacionOk,
  flujoAlRetomar,
  definicionIngreso,
  cirujanosDelPosquirurgico,
  eligeTratante,
  medicoDelPosquirurgico,
  tratanteOk,
  lineaResuelto,
  cirugiaALigar,
  alCambiarDePersona,
  ligarOk,
  pasoPorLigar,
  suspendidaALigar,
  suspendidasAparte,
  pasosProtocolo as pasosProt,
  textoFuente,
  tratanteMostrado,
  estadoPrevisto,
  faltaDelProtocolo,
  lugarEsperaDe,
  pasosIngreso,
  pasosProtocolo,
  pedidoHbPosqx,
  pendientesPrevistos,
  planDeIngreso,
  textoPedidoHbPosqx,
  textoEsperaCamaIngreso,
  protocoloEnBlanco,
  faltaConLoContestado,
  guardaAlgoDelProtocolo,
  renglonesIngreso,
  renglonesProtocolo,
  type DatosEmbudoIngreso,
  alternarEstudio,
  resultadoValoracion,
  textoNingunoTodavia,
  valoracionesDelIngreso,
} from "./flujo-ingreso";
import { bateriaEnBlanco, type FijoBateria } from "@/lib/dominio/censo";
import { avanzar, editarDesdeResumen, iniciarFlujo } from "@/componentes/ui/embudo-flujo";

/** Batería con fecha elegida (ayer respecto del ingreso de prueba) y los valores tecleados. */
const bateria = (
  valores: Partial<Record<FijoBateria, string>>,
  fecha: string | null = "2026-11-28",
) => ({
  ...bateriaEnBlanco(),
  fecha,
  atajo: fecha ? ("otra" as const) : null,
  valores,
});

const ctx = {
  siguienteRol: { id: "m1", nombre: "Dr. Prueba Uno" },
  yo: { id: "r1", nombre: "Residente", esMedico: false },
};
const RX_AP_LAT = {
  decision: "fotos" as const,
  vistas: [
    { vista: "ap" as const, modalidad: "rx" as const },
    { vista: "lateral" as const, modalidad: "rx" as const },
  ],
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
  // 1129: el estudio de la lesión (y del resultado) contestado con fotos AP y lateral.
  estudioLesion: RX_AP_LAT,
  estudioResultado: via === "posquirurgico" ? RX_AP_LAT : null,
  ...extra,
});

describe("NSS del ingreso (la regla de Quirófano)", () => {
  it("10 obligatorios; el verificador, opcional y comprobado; se guardan solo los 10", () => {
    expect(nssOk("9900000012")).toBe(true);
    expect(nssOk("99000000127")).toBe(true);
    expect(nssOk("99000000120")).toBe(false);
    expect(nssOk("990000001")).toBe(false);
    expect(nssOk("99 0000-0012")).toBe(true);
    expect(planDeIngreso(base("urgencias", { nss: "99000000127" })).ingreso.nss).toBe("9900000012");
    expect(planDeIngreso(base("urgencias", { nss: "9900000012" })).ingreso.nss).toBe("9900000012");
  });
});

describe("pasos del ingreso", () => {
  it("el protocolo se pregunta en todas las vías menos en el posquirúrgico", () => {
    for (const via of ["urgencias", "otro_servicio", "consulta_externa"] as const)
      expect(pasosIngreso(base(via))).toContain("preq");
    expect(pasosIngreso(base("posquirurgico"))).not.toContain("preq");
  });
  it("«¿En qué servicio?» solo en de otro servicio, y ahí no hay cama del piso", () => {
    expect(pasosIngreso(base("otro_servicio", { cargo: "conjunto" }))).toEqual(
      expect.arrayContaining(["servicio", "camaOtro", "cargo", "motivoOtro"]),
    );
    expect(pasosIngreso(base("otro_servicio"))).not.toContain("cama");
    expect(pasosIngreso(base("urgencias"))).not.toContain("servicio");
  });
  it("sin protocolo no hay laboratorios ni valoraciones; con suplencia se pregunta el titular", () => {
    expect(pasosIngreso(base("urgencias", { preq: "no" }))).not.toContain("labs");
    expect(pasosIngreso(base("posquirurgico", { suplido: true }))).toContain("titular");
  });
  it("TSH solo con tiroides; Hb posquirúrgica por cirugía mayor o sangrado > 100 ml", () => {
    // Una sola pantalla de batería (fecha arriba, renglones abajo): TSH es un renglón más.
    expect(pasosIngreso(base("urgencias", { labsModo: "capt", cronicas: [] }))).toContain(
      "bateria",
    );
    expect(
      renglonesIngreso(base("urgencias", { labsModo: "capt", cronicas: ["tiroides"] })),
    ).toContain("tsh");
    expect(renglonesIngreso(base("urgencias", { labsModo: "capt", cronicas: [] }))).not.toContain(
      "tsh",
    );
    expect(renglonesIngreso(base("posquirurgico"))).toEqual(["hb"]);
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
  it("el complemento y el código CIE-10 son obligatorios (1137): ya no hay «Después»", () => {
    expect(obligatoriosOk(base("urgencias", { complemento: "  " }))).toBe(false);
    expect(obligatoriosOk(base("urgencias", { complemento: "Fx" }))).toBe(false);
    const sinCodigo = base("urgencias", { dx: null, lado: null, material: "no" });
    expect(obligatoriosOk(sinCodigo)).toBe(false);
    expect(obligatoriosOk(base("urgencias", { material: "no" }))).toBe(true);
    // Ya no se prevé «Anotar código CIE-10»: el código se elige al ingresar.
    expect(pendientesPrevistos(sinCodigo).map((x) => x.texto)).not.toContain(
      "Anotar código CIE-10",
    );
  });
  it("el complemento no puede ser solo el nombre oficial del código (la regla de la base)", () => {
    const oficial = base("urgencias", { complemento: "FRACTURA del cuello del  fémur" });
    expect(complementoDxOk(oficial)).toBe(false);
    expect(obligatoriosOk({ ...oficial, material: "no" })).toBe(false);
    expect(complementoDxOk(base("urgencias"))).toBe(true);
  });
  it("viaja: código en diagnostico_cie10 y complemento en diagnostico_texto", () => {
    const plan = planDeIngreso(
      base("urgencias", { complemento: "  Fractura de   olécranon derecho " }),
    );
    expect(plan.ingreso.diagnosticoCie10).toBe("S72.0");
    expect(plan.ingreso.diagnosticoTexto).toBe("Fractura de olécranon derecho");
  });
  it("un borrador de antes sin código vuelve a preguntar el diagnóstico", () => {
    const def = definicionIngreso();
    const d = base("urgencias", { dx: null, lado: null });
    const enResumen = {
      ...iniciarFlujo("nss"),
      actual: "resumen",
      marcas: { dx: "despues" as const },
    };
    const f = flujoAlRetomar(def, d, enResumen);
    expect(f.actual).toBe("dx");
    expect(f.regreso).toEqual({ raiz: "dx" });
    expect(f.marcas.dx).toBeUndefined();
    // A la mitad del embudo, ya pasado el diagnóstico: vuelve al diagnóstico y sigue de ahí.
    const aMedias = { ...iniciarFlujo("nss"), actual: "cama", marcas: { dx: "despues" as const } };
    const g = flujoAlRetomar(def, d, aMedias);
    expect(g.actual).toBe("dx");
    expect(g.regreso).toBeNull();
    // Antes del diagnóstico, o con código: sigue donde quedó.
    const antes = { ...iniciarFlujo("nss"), actual: "agregado" };
    expect(flujoAlRetomar(def, d, antes)).toBe(antes);
    expect(flujoAlRetomar(def, base("urgencias"), enResumen)).toBe(enResumen);
  });
});

describe("previsión y plan", () => {
  it("sin protocolo: En evolución · manejo médico y ningún pendiente de protocolo", () => {
    const d = base("consulta_externa", { preq: "no", cronicas: [], alergias: [], anticoag: "no" });
    expect(estadoPrevisto(d).titulo).toBe("Entrará como: En evolución · manejo médico");
    expect(pendientesPrevistos(d)).toEqual([]);
  });
  it("glucosa > 190 pone el semáforo en rojo; TSH entre 4.5 y 10 solo amarillo", () => {
    const d = base("urgencias", {
      preq: "si",
      cronicas: ["diabetes"],
      labsModo: "capt",
      bateria: bateria({ hb: "13", tp: "12", plaquetas: "250", glucosa: "245" }),
    });
    expect(estadoPrevisto(d).color).toBe("rojo");
    const t = base("urgencias", {
      preq: "si",
      cronicas: ["tiroides"],
      labsModo: "capt",
      bateria: bateria({ hb: "13", tp: "12", plaquetas: "250", tsh: "6" }),
      estudios: ["ecg", "tele", "rx", "vpo", "vpa"],
      vpo: "apto",
      vpa: "apto",
    });
    expect(estadoPrevisto(t).color).toBe("amarillo");
    // Con TSH normal y la foto del estudio de la lesión (1129), el protocolo queda completo.
    const tshNormal = estadoPrevisto({
      ...t,
      bateria: { ...t.bateria, valores: { ...t.bateria.valores, tsh: "2" } },
    });
    expect(tshNormal.color).toBe("verde");
    // Sin estudio (con su motivo), falta.
    const sinRx = estadoPrevisto({
      ...t,
      estudioLesion: { decision: "sin_estudio", motivo: "tomando" },
      bateria: { ...t.bateria, valores: { ...t.bateria.valores, tsh: "2" } },
    });
    expect(sinRx.color).toBe("amarillo");
    expect(sinRx.detalle).toMatch(/radiografía de la lesión/);
  });
  it("lo saltado queda sin mandar (la base lo vuelve «preguntar …») y las plaquetas van en unidades", () => {
    const d = base("urgencias", {
      preq: "si",
      labsModo: "capt",
      bateria: bateria({ hb: "9.4", tp: "12", plaquetas: "182", glucosa: "" }),
    });
    const { ingreso, despues } = planDeIngreso(d);
    expect(ingreso.comorbilidades).toBeUndefined();
    expect(ingreso.alergias).toBeUndefined();
    expect(ingreso.anticoagulante).toBeUndefined();
    expect(ingreso.lado).toBe("derecho");
    // La batería va aparte, en una sola operación, con la fecha elegida (nunca la del ingreso).
    expect(ingreso).not.toHaveProperty("labs");
    expect(ingreso.protocolo).toBeUndefined();
    const b = despues.find((a) => a.tipo === "bateria");
    expect(b && b.tipo === "bateria" ? b.entrada : null).toEqual({
      tomadoEn: "2026-11-28T14:00:00.000Z",
      conHora: false,
      fijos: { hb: 9.4, tp_seg: 12, plaquetas: 182000 },
      otros: [],
      contexto: "prequirurgico",
    });
  });
  it("sin fecha de toma no se manda la batería (el embudo no deja confirmar así)", () => {
    const d = base("urgencias", {
      preq: "si",
      labsModo: "capt",
      bateria: bateria({ hb: "12" }, null),
    });
    expect(planDeIngreso(d).despues.some((a) => a.tipo === "bateria")).toBe(false);
  });
  it("Hb posquirúrgica: batería de un renglón en contexto posquirúrgico; «Pedir Hb» deja el pendiente", () => {
    const d = base("posquirurgico", {
      cirugia: "urgencia",
      mayor: "si",
      bateria: { ...bateria({ hb: "8.9" }), hora: "06:30" },
    });
    const b = planDeIngreso(d).despues.find((a) => a.tipo === "bateria");
    expect(b && b.tipo === "bateria" ? b.entrada : null).toEqual({
      tomadoEn: "2026-11-28T12:30:00.000Z",
      conHora: true,
      fijos: { hb: 8.9 },
      otros: [],
      contexto: "posquirurgico",
    });
    const pedir = planDeIngreso({ ...d, hbpq: "pedir", bateria: bateria({}) });
    // Ya no es bandera: es el pendiente con lo que se pidió (biometría hemática de entrada).
    expect(pedir.ingreso.pedirHbPosquirurgica).toBeUndefined();
    expect(pedir.despues).toContainEqual({
      tipo: "pendiente",
      pendiente: "hb_posquirurgica",
      descripcion: "biometría hemática",
      datos: { pedido: ["Biometría hemática"] },
    });
    expect(pedir.despues.some((a) => a.tipo === "bateria")).toBe(false);
    // Con valor capturado no queda pendiente.
    expect(
      planDeIngreso(d).despues.some(
        (a) => a.tipo === "pendiente" && a.pendiente === "hb_posquirurgica",
      ),
    ).toBe(false);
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
  it("queda en evolución por petición del médico de base: con su razón; sin ella, falta el motivo", () => {
    const d = base("posquirurgico", {
      cirugia: "c1",
      salida: "en_evolucion",
      motivoEvol: "Por petición del médico de base",
      labEsp: [],
    });
    const falta = {
      tipo: "pendiente",
      pendiente: "otro",
      descripcion: "Anotar motivo de evolución",
    };
    expect(planDeIngreso(d).despues).toContainEqual(falta);
    expect(planDeIngreso(d).despues.some((x) => x.tipo === "salida")).toBe(false);
    const con = planDeIngreso({ ...d, razonBase: " Vigilar el colgajo " });
    expect(con.despues).not.toContainEqual(falta);
    expect(con.despues).toContainEqual({
      tipo: "salida",
      salida: "en_evolucion",
      motivo: "Por petición del médico de base: Vigilar el colgajo",
      cirugiaId: "c1",
    });
    // Urgencia escrita a mano (sin cirugía registrada): va en el estado.
    expect(
      planDeIngreso({ ...d, cirugia: "urgencia", razonBase: "Vigilar el colgajo" }).despues,
    ).toContainEqual({
      tipo: "estado",
      estado: "en_evolucion",
      motivo: "Por petición del médico de base: Vigilar el colgajo",
    });
  });
  it("por petición del médico de base: sin su razón no se ofrece el resumen ni se ingresa", () => {
    const def = definicionIngreso();
    const d = base("posquirurgico", {
      cirugia: "c1",
      salida: "en_evolucion",
      motivoEvol: "Por petición del médico de base",
    });
    const enResumen = { ...iniciarFlujo("qx"), actual: "resumen" };
    for (const razonBase of [undefined, "", "   "]) {
      const sin = { ...d, razonBase };
      expect(razonDelBaseOk(sin)).toBe(false);
      expect(obligatoriosSalvoMaterial(sin)).toBe(false);
      expect(obligatoriosOk(sin)).toBe(false);
      // El borrador que quedó en el resumen vuelve a preguntarla y de ahí regresa.
      const f = flujoAlRetomar(def, sin, enResumen);
      expect(f.actual).toBe("motivoEvol");
      expect(f.regreso).toEqual({ raiz: "motivoEvol" });
      expect(avanzar(def, { ...sin, razonBase: "Vigilar el colgajo" }, f).actual).toBe("resumen");
    }
    const con = { ...d, razonBase: "Vigilar el colgajo" };
    expect(obligatoriosOk(con)).toBe(true);
    expect(flujoAlRetomar(def, con, enResumen)).toBe(enResumen);
    // Los demás motivos, sin motivo todavía, otra salida u otra vía: igual que antes.
    for (const x of [
      { motivoEvol: "Se agravó" },
      { motivoEvol: null },
      { salida: "alta" as const },
      { salida: null },
    ])
      expect(obligatoriosOk({ ...d, ...x })).toBe(true);
    expect(razonDelBaseOk({ ...d, via: "urgencias" })).toBe(true);
  });
  it("de otro servicio, interconsulta: entra con la marca de manejo conjunto (0556)", () => {
    expect(
      planDeIngreso(
        base("otro_servicio", {
          cargo: "conjunto",
          motivoOtro: "Sepsis",
          servicio: "Medicina Interna",
        }),
      ).despues,
    ).toContainEqual({ tipo: "manejo_conjunto", motivo: "Sepsis", servicio: "Medicina Interna" });
    // Sin decir quién lo lleva: la pregunta queda como pendiente.
    expect(planDeIngreso(base("otro_servicio")).despues).toContainEqual(
      expect.objectContaining({ tipo: "pendiente", pendiente: "otro" }),
    );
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
    expect(pasos.indexOf("preq")).toBe(pasos.indexOf("cargo") + 1);
    expect(pasos).not.toContain("motivoOtro");
    expect(pasos).toContain("labs");
    expect(pasosIngreso(base("otro_servicio", { preq: "nose", cargo: "conjunto" }))).toContain(
      "motivoOtro",
    );
    expect(pasosIngreso(base("otro_servicio", { preq: "nose", cargo: "ortopedia" }))).not.toContain(
      "motivoOtro",
    );
    expect(pasosIngreso(base("otro_servicio", { preq: "nose" }))).not.toContain("labs");
    // Sí y pasa a cargo de Ortopedia: protocolo como cualquier quirúrgico, sin marca.
    const si = planDeIngreso(base("otro_servicio", { preq: "si", cargo: "ortopedia" }));
    expect(si.ingreso.requiereProtocolo).toBe(true);
    expect(si.despues.some((a) => a.tipo === "manejo_conjunto")).toBe(false);
    // No, en manejo conjunto: sin protocolo, con la marca (actualización diaria).
    const no = planDeIngreso(
      base("otro_servicio", { preq: "no", cargo: "conjunto", motivoOtro: "Sepsis" }),
    );
    expect(no.ingreso.requiereProtocolo).toBe(false);
    expect(no.despues.some((a) => a.tipo === "manejo_conjunto")).toBe(true);
    expect(no.despues).not.toContainEqual({ tipo: "pendiente", pendiente: "preguntar_cirugia" });
    // No se sabe (o sin contestar): sin protocolo y la pregunta pendiente.
    for (const preq of ["nose", null] as const) {
      const ns = planDeIngreso(base("otro_servicio", { preq, motivoOtro: "Sepsis" }));
      expect(ns.ingreso.requiereProtocolo).toBe(false);
      expect(ns.despues).toContainEqual({ tipo: "pendiente", pendiente: "preguntar_cirugia" });
    }
  });
  it("pasa a cargo de Ortopedia: «¿Se queda en su cama o cama nueva?» (0558)", () => {
    const d = base("otro_servicio", { servicio: "Medicina Interna", camaOtro: "MI-12" });
    const orto = pasosIngreso({ ...d, cargo: "ortopedia" });
    expect(orto.indexOf("camaQueda")).toBe(orto.indexOf("cargo") + 1);
    expect(orto).not.toContain("cama");
    expect(pasosIngreso({ ...d, cargo: "conjunto" })).not.toContain("camaQueda");
    // Se queda en su cama (un toque): la del otro servicio, prestada.
    const misma = planDeIngreso({ ...d, cargo: "ortopedia", camaQueda: "misma" }).ingreso;
    expect(misma).toMatchObject({ cama: "MI-12" });
    expect(misma.camaPropia).toBeUndefined();
    // Cama nueva: la de Ortopedia, propia (la base la valida como cualquier cama).
    const nueva = { ...d, cargo: "ortopedia" as const, camaQueda: "nueva" as const };
    expect(pasosIngreso(nueva)).toContain("cama");
    expect(pasosIngreso(nueva)).not.toContain("llegada");
    expect(planDeIngreso({ ...nueva, cama: "305" }).ingreso).toMatchObject({
      cama: "305",
      camaPropia: true,
    });
    // Sin elegirla todavía: se queda en la suya.
    expect(planDeIngreso(nueva).ingreso).toMatchObject({ cama: "MI-12" });
  });
  it("vuelve a Ortopedia (egresó por cambio de servicio): reingreso con servicio y cama", () => {
    const c = {
      nombre: "Paciente Vuelta",
      nss: "1234567890",
      agregado: "1M1970OR",
      sexo: "M" as const,
      fechaNacimiento: null,
      egresoEn: "2026-12-01T10:00:00Z",
      dias: 3,
      vuelta: { servicio: "Medicina Interna", cama: "MI-214" },
    };
    const d = conocerPaciente(base("otro_servicio", { servicio: null, camaOtro: null }), c);
    expect(esReingreso(d)).toBe(true);
    expect(d).toMatchObject({ servicio: "Medicina Interna", camaOtro: "MI-214" });
    // Esos pasos ya no se preguntan (quedan como contestados).
    expect(precargadosAlConocer(base("otro_servicio"), c)).toEqual(["servicio", "camaOtro"]);
    expect(
      precargadosAlConocer(base("otro_servicio"), { ...c, vuelta: { ...c.vuelta, cama: null } }),
    ).toEqual(["servicio"]);
    // Por otra vía no se precarga nada del otro servicio.
    expect(conocerPaciente(base("urgencias", { servicio: null }), c).servicio).toBeNull();
    expect(precargadosAlConocer(base("urgencias"), c)).toEqual([]);
  });
});

describe("completar protocolo", () => {
  it("con `forzarLabs` (un valor fuera de rango, 0640) pide una toma nueva aunque la haya", () => {
    const labs = { hb: { valor: 9.1 }, tp: { valor: 12 }, plaquetas: { valor: 200000 } };
    expect(
      faltaDelProtocolo({ labs, comorbilidades: [], pendientes: [], forzarLabs: true }).labs,
    ).toEqual(["hb", "tp", "plaquetas"]);
    // Sin forzar, con todo capturado, el embudo no tiene nada (y NO por eso está completo).
    expect(faltaDelProtocolo({ labs, comorbilidades: [], pendientes: [] }).labs).toEqual([]);
  });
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
    expect(renglonesProtocolo(f, true)).toEqual(["hb", "tp", "plaquetas", "glucosa", "tsh"]);
    expect(renglonesProtocolo({ ...f, labs: ["tp"] })).toEqual([
      "hb",
      "tp",
      "plaquetas",
      "glucosa",
    ]);
    expect(pasosProtocolo(f, { ...protocoloEnBlanco(), labsModo: "capt" })).toEqual([
      "pl",
      "bateria",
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
  it("el texto de la valoración va con su resultado; «Apto» no pregunta nada", () => {
    const d = base("urgencias", {
      preq: "si",
      cronicas: ["diabetes"],
      estudios: ["vpo", "vpa"],
      vpo: "no_apto",
      vpoNota: "TSH elevada",
      vpa: "apto",
      vpaNota: "lo que sea",
    });
    expect(pasosIngreso(d)).toEqual(expect.arrayContaining(["vpo", "vpoNota", "vpa"]));
    expect(pasosIngreso(d)).not.toContain("vpaNota");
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
    expect(pasosProt(f, { ...protocoloEnBlanco(), vpo: "apto" })).toEqual(["vpo", "presumen"]);
    expect(pasosProt(f, { ...protocoloEnBlanco(), vpo: "apto_con_recomendaciones" })).toEqual([
      "vpo",
      "vpoNota",
      "presumen",
    ]);
    expect(pasosProt(f, { ...protocoloEnBlanco(), vpo: "pedir" })).toEqual(["vpo", "presumen"]);
  });
  it("grave pide motivo: sin él no se puede ingresar; con él va al servidor", () => {
    const d = base("urgencias", { grave: true, graveMotivo: "", material: "no" });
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

describe("espera cama · dónde (0193, 0410)", () => {
  it("urgencias sin texto: nada que anotar (lo pone la base); con detalle, la acción que lo anota", () => {
    const urg = planDeIngreso(base("urgencias", { cama: "espera" }));
    expect(urg.ingreso.cama).toBeUndefined();
    expect(urg.despues.some((a) => a.tipo === "espera_cama")).toBe(false);
    const camilla = planDeIngreso(
      base("urgencias", {
        cama: "espera",
        esperaLugar: "urgencias",
        esperaDetalle: "  Camilla   4 ",
      }),
    );
    expect(camilla.despues).toContainEqual({
      tipo: "espera_cama",
      lugar: "urgencias",
      detalle: "Camilla 4",
      desde: null,
    });
    // Llegó antes: la hora anotada viaja aunque espere en urgencias sin detalle.
    const antes = planDeIngreso(
      base("urgencias", { cama: "espera", esperaLlego: "2026-12-01T08:00:00.000Z" }),
    );
    expect(antes.despues).toContainEqual({
      tipo: "espera_cama",
      lugar: "urgencias",
      detalle: null,
      desde: "2026-12-01T08:00:00.000Z",
    });
    // No se sabe cuándo llegó: desde el ingreso, marcada aproximada (0195).
    const nose = planDeIngreso(base("urgencias", { cama: "espera", esperaAproximada: true }));
    expect(nose.despues).toContainEqual({
      tipo: "espera_cama",
      lugar: "urgencias",
      detalle: null,
      desde: null,
      aproximada: true,
    });
    // Con hora anotada, la marca no aplica.
    const ambas = planDeIngreso(
      base("urgencias", {
        cama: "espera",
        esperaAproximada: true,
        esperaLlego: "2026-12-01T08:00:00.000Z",
      }),
    );
    expect(ambas.despues.find((a) => a.tipo === "espera_cama")).not.toHaveProperty("aproximada");
    // Con cama elegida, lo escrito no cuenta.
    const conCama = planDeIngreso(
      base("urgencias", { cama: "101", esperaLugar: "recuperacion", esperaDetalle: "Pasillo 1" }),
    );
    expect(conCama.despues.some((a) => a.tipo === "espera_cama")).toBe(false);
    expect(textoEsperaCamaIngreso({ via: "urgencias", esperaDetalle: null })).toBe(
      "Espera cama · Urgencias",
    );
    expect(textoEsperaCamaIngreso({ via: "urgencias", esperaDetalle: "URG" })).toBe(
      "Espera cama · Urgencias",
    );
    expect(textoEsperaCamaIngreso({ via: "urgencias", esperaDetalle: "Camilla 4" })).toBe(
      "Espera cama · Urgencias · Camilla 4",
    );
  });

  it("posquirúrgico: de fábrica espera cama en recuperación; se anota el lugar", () => {
    const d = base("posquirurgico", { cama: "espera" });
    expect(lugarEsperaDe(d)).toBe("recuperacion");
    expect(textoEsperaCamaIngreso(d)).toBe("Espera cama · Recuperación");
    expect(planDeIngreso(d).despues).toContainEqual({
      tipo: "espera_cama",
      lugar: "recuperacion",
      detalle: null,
      desde: null,
    });
    // Eligió urgencias: lo de siempre, sin acción.
    expect(
      planDeIngreso(
        base("posquirurgico", { cama: "espera", esperaLugar: "urgencias" }),
      ).despues.some((a) => a.tipo === "espera_cama"),
    ).toBe(false);
    // Otro lugar: lo escrito.
    expect(
      planDeIngreso(
        base("urgencias", { cama: "espera", esperaLugar: "otro", esperaDetalle: "UCI" }),
      ).despues,
    ).toContainEqual({ tipo: "espera_cama", lugar: "otro", detalle: "UCI", desde: null });
  });

  it("el paso de la hora va justo después de la cama, en cualquier lugar", () => {
    for (const esperaLugar of ["urgencias", "recuperacion", "otro"] as const) {
      const s = pasosIngreso(base("urgencias", { cama: "espera", esperaLugar }));
      expect(s[s.indexOf("cama") + 1]).toBe("llegada");
    }
  });
});

describe("ronda de correcciones del 2-dic (ingreso)", () => {
  const conProto = (extra: Partial<DatosEmbudoIngreso> = {}) =>
    base("urgencias", {
      preq: "si",
      cronicas: [],
      alergias: [],
      anticoag: "no",
      labsModo: "pedir",
      ...extra,
    });
  const textos = (d: DatosEmbudoIngreso) => pendientesPrevistos(d).map((p) => p.texto);

  it("1129: la imagen de la lesión ya no se marca; la cierra su foto (con o sin protocolo)", () => {
    // Con fotos: ni el resumen la anuncia ni va como «ya la tenía»; la cierra la foto al subirla.
    const con = conProto({ estudios: ["ecg", "tele"] });
    expect(textos(con)).not.toContain("Radiografía de la lesión");
    expect(planDeIngreso(con).ingreso.protocolo).toEqual(["ecg", "rx_torax"]);
    expect(planDeIngreso(con).ingreso.estudiosImagen).toEqual(["radiografia"]);
    expect(planDeIngreso(con).despues).toContainEqual({
      tipo: "estudio_imagen",
      momento: "lesion",
      decision: "fotos",
    });
    // Las casillas viejas de imagen (borradores de antes) no mandan nada.
    expect(planDeIngreso(conProto({ estudios: ["rx", "tac"] })).ingreso.protocolo).toBeUndefined();
    // TAC y resonancia se registran como estudios de imagen.
    const tac = conProto({
      estudioLesion: {
        decision: "fotos",
        vistas: [
          { vista: "ap", modalidad: "rx" },
          { vista: "corte", modalidad: "tac" },
          { vista: "corte", modalidad: "rm" },
        ],
      },
    });
    expect(planDeIngreso(tac).ingreso.estudiosImagen).toEqual(["radiografia", "tac", "rm"]);
  });
  it("1129: sin estudio deja «Radiografía de la lesión» con su motivo, también sin protocolo", () => {
    for (const d of [
      conProto({ estudioLesion: { decision: "sin_estudio", motivo: "urgencia" } }),
      base("consulta_externa", {
        preq: "no",
        estudioLesion: { decision: "sin_estudio", motivo: "otro", texto: "  Se fue  la luz " },
      }),
    ]) {
      expect(textos(d)).toContain("Radiografía de la lesión");
      const a = planDeIngreso(d).despues.find((x) => x.tipo === "estudio_imagen");
      expect(a).toMatchObject({ momento: "lesion", decision: "sin_estudio" });
    }
    const otro = planDeIngreso(
      base("urgencias", {
        estudioLesion: { decision: "sin_estudio", motivo: "otro", texto: "  Se fue  la luz " },
      }),
    ).despues.find((x) => x.tipo === "estudio_imagen");
    expect(otro).toEqual({
      tipo: "estudio_imagen",
      momento: "lesion",
      decision: "sin_estudio",
      motivo: "otro",
      texto: "Se fue la luz",
    });
    // «Otro» sin texto no contesta el paso: no se puede ingresar.
    const sinTexto = base("urgencias", {
      estudioLesion: { decision: "sin_estudio", motivo: "otro", texto: "" },
    });
    expect(obligatoriosOk(sinTexto)).toBe(false);
  });
  it("1129: el estudio de imagen es obligatorio y va justo después del diagnóstico", () => {
    const sin = base("urgencias", { estudioLesion: null });
    expect(obligatoriosOk(sin)).toBe(false);
    const pasos = pasosIngreso(sin);
    expect(pasos.indexOf("imagenLesion")).toBe(pasos.indexOf("lado") + 1);
    expect(pasos).not.toContain("imagenResultado");
    // No aplica (p. ej. tendinosa): contesta y no deja pendiente.
    const na = base("urgencias", { estudioLesion: { decision: "no_aplica" } });
    expect(obligatoriosSalvoMaterial(na)).toBe(true);
    expect(textos(na)).not.toContain("Radiografía de la lesión");
    // Posquirúrgico: también el resultado, con la cirugía de Quirófano si la hay.
    const posqx = base("posquirurgico", {
      cirugia: "00000000-0000-0000-0000-00000000c001",
      estudioResultado: null,
    });
    expect(pasosIngreso(posqx)).toContain("imagenResultado");
    expect(obligatoriosOk(posqx)).toBe(false);
    const enEspera = { ...posqx, estudioResultado: { decision: "en_espera" as const } };
    expect(planDeIngreso(enEspera).despues).toContainEqual({
      tipo: "estudio_imagen",
      momento: "resultado",
      decision: "en_espera",
      cirugiaId: "00000000-0000-0000-0000-00000000c001",
    });
    // Sin protocolo: «¿Qué estudios ya tiene?» ya no sale (solo era la lesión).
    expect(pasosIngreso(base("consulta_externa", { preq: "no" }))).not.toContain("estudios");
  });
  it("todo el que entra con protocolo nace con la VPA pendiente (Ángel, 5 dic)", () => {
    // Joven sano: la VPA sí, la VPO no; ni se le pregunta «¿Ya tiene valoraciones?».
    const joven = conProto({ estudios: ["rx", "ecg", "tele"] });
    expect(valoracionesDelIngreso(joven)).toEqual(["vpa"]);
    expect(textos(joven)).toContain("Valoración preanestésica (VPA)");
    expect(textos(joven).some((t) => t.includes("VPO"))).toBe(false);
    expect(pasosIngreso(joven)).not.toContain("vpa");
    expect(pasosIngreso(joven)).not.toContain("vpo");
    expect(estadoPrevisto(joven).detalle).toMatch(/valoración preanestésica/);
    expect(planDeIngreso(joven).despues.some((a) => a.tipo === "valoracion")).toBe(false);
    // Mayor de 45 o con crónica: las dos.
    expect(valoracionesDelIngreso(conProto({ agregado: "2F1970OR" }))).toEqual(["vpo", "vpa"]);
    expect(valoracionesDelIngreso(conProto({ cronicas: ["asma"] }))).toEqual(["vpo", "vpa"]);
    // Sin protocolo y posquirúrgico: ninguna.
    expect(valoracionesDelIngreso(base("consulta_externa", { preq: "no" }))).toEqual([]);
    expect(valoracionesDelIngreso(base("posquirurgico"))).toEqual([]);
    expect(textos(base("posquirurgico")).some((t) => /VP[AO]/.test(t))).toBe(false);
  });
  it("la VPA marcada pregunta su resultado y nace hecha; «No apto» lleva su porqué", () => {
    const d = conProto({ estudios: ["rx", "ecg", "tele", "vpa"] });
    expect(pasosIngreso(d)).toContain("vpa");
    expect(pasosIngreso(d)).not.toContain("vpaNota");
    // Marcada sin resultado todavía: sigue pendiente (no se manda nada).
    expect(textos(d)).toContain("Valoración preanestésica (VPA)");
    const apta = { ...d, vpa: "apto" as const };
    expect(textos(apta).some((t) => t.includes("VPA"))).toBe(false);
    expect(planDeIngreso(apta).despues).toContainEqual({
      tipo: "valoracion",
      valoracion: "vpa",
      resultado: "apto",
      nota: null,
    });
    expect(estadoPrevisto({ ...apta, labsModo: null }).titulo).not.toMatch(/Listo/);
    const noApta = { ...d, vpa: "no_apto" as const, vpaNota: "Vía aérea difícil" };
    expect(pasosIngreso(noApta)).toContain("vpaNota");
    expect(planDeIngreso(noApta).despues).toContainEqual({
      tipo: "valoracion",
      valoracion: "vpa",
      resultado: "no_apto",
      nota: "Vía aérea difícil",
    });
    expect(estadoPrevisto(noApta).color).toBe("rojo");
    // Desmarcarla borra el resultado: vuelve a nacer pendiente.
    const otraVez = alternarEstudio(noApta, "vpa");
    expect(otraVez.vpa).toBeNull();
    expect(otraVez.vpaNota).toBeNull();
    expect(planDeIngreso(otraVez).despues.some((a) => a.tipo === "valoracion")).toBe(false);
    // Un resultado sin su casilla no cuenta (p. ej. tras «Ninguno todavía»).
    expect(resultadoValoracion({ ...apta, estudios: [] }, "vpa")).toBeNull();
    // La VPO de un joven sano no se manda aunque quede un resultado viejo.
    expect(resultadoValoracion({ ...apta, estudios: ["vpo"], vpo: "apto" }, "vpo")).toBeNull();
  });
  it("mayor de 45: VPO y VPA en casillas; solo la marcada pregunta su resultado", () => {
    const d = conProto({ agregado: "2F1970OR", estudios: ["vpo"], vpo: "apto" });
    expect(pasosIngreso(d)).toContain("vpo");
    expect(pasosIngreso(d)).not.toContain("vpa");
    expect(textos(d)).toContain("Valoración preanestésica (VPA)");
    expect(textos(d).some((t) => t.includes("VPO"))).toBe(false);
    expect(textoNingunoTodavia(d)).toBe("ECG, tele de tórax, VPO y VPA quedan pendientes");
    expect(textoNingunoTodavia(conProto())).toBe("ECG, tele de tórax y VPA quedan pendientes");
  });
  it("protocolo completo con la VPA apta: entra como listo para programar", () => {
    const d = conProto({
      labsModo: "capt",
      bateria: bateria({ hb: "13", tp: "12", plaquetas: "250", glucosa: "90" }),
      estudios: ["rx", "ecg", "tele", "vpa"],
      vpa: "apto",
    });
    expect(estadoPrevisto(d).titulo).toBe("Entrará como: Listo para programar");
    expect(estadoPrevisto({ ...d, estudios: ["rx", "ecg", "tele"] }).titulo).toMatch(
      /Recién ingresado/,
    );
  });
  it("23: sin cama se pregunta desde qué hora está en urgencias; con cama, no", () => {
    expect(pasosIngreso(base("urgencias", { cama: "espera" }))).toContain("llegada");
    const p = pasosIngreso(base("urgencias", { cama: "espera" }));
    expect(p.indexOf("llegada")).toBe(p.indexOf("cama") + 1);
    expect(pasosIngreso(base("urgencias", { cama: "301-A" }))).not.toContain("llegada");
    expect(pasosIngreso(base("urgencias"))).not.toContain("llegada");
    expect(pasosIngreso(base("otro_servicio"))).not.toContain("llegada");
  });
  it("25: «Pedir Hb posquirúrgica» deja el pendiente con lo que se pidió, y el resumen lo dice", () => {
    const d = base("posquirurgico", {
      cirugia: "urgencia",
      mayor: "si",
      hbpq: "pedir",
      hbpqPedido: ["Biometría hemática", "Electrolitos", "Química sanguínea"],
      hbpqOtro: "  Ferritina ",
    });
    expect(pedidoHbPosqx(d)).toEqual([
      "Biometría hemática",
      "Química sanguínea",
      "Electrolitos",
      "Ferritina",
    ]);
    const texto = "biometría hemática, química sanguínea, electrolitos y Ferritina";
    expect(textoPedidoHbPosqx(d)).toBe(texto);
    expect(planDeIngreso(d).despues).toContainEqual({
      tipo: "pendiente",
      pendiente: "hb_posquirurgica",
      descripcion: texto,
      datos: { pedido: ["Biometría hemática", "Química sanguínea", "Electrolitos", "Ferritina"] },
    });
    expect(textos(d)).toContain(`Hb posquirúrgica: ${texto}`);
  });
  it("25: sin contestar no bloquea: el resumen y el plan coinciden (biometría hemática)", () => {
    const d = base("posquirurgico", { cirugia: "urgencia", mayor: "si" });
    expect(pasosIngreso(d)).toContain("hbpq");
    expect(textos(d)).toContain("Hb posquirúrgica: biometría hemática");
    expect(planDeIngreso(d).despues).toContainEqual(
      expect.objectContaining({ pendiente: "hb_posquirurgica", descripcion: "biometría hemática" }),
    );
    // Sin nada marcado queda el pendiente simple.
    const nada = { ...d, hbpq: "pedir" as const, hbpqPedido: [] };
    expect(planDeIngreso(nada).despues).toContainEqual({
      tipo: "pendiente",
      pendiente: "hb_posquirurgica",
    });
    // Sin sugerencia (no fue mayor, sin sangrado) no hay nada que pedir.
    const no = base("posquirurgico", { cirugia: "urgencia", mayor: "no" });
    expect(textos(no).some((t) => t.startsWith("Hb posquirúrgica"))).toBe(false);
  });
});

// ── Reingreso por afiliación (decisión del 3-dic; 0440) ──────────────────────────
describe("identidad: el NSS primero y el paciente que ya existe", () => {
  const titular: PacienteConocido = {
    nombre: "Paciente Prueba Titular",
    nss: "9900000012",
    agregado: "1M1960OR",
    sexo: "M",
    fechaNacimiento: "1960-03-15",
    egresoEn: "2026-11-20T18:00:00Z",
    dias: 9,
  };
  const consulta = (agregado: string) => ({ nss: "9900000012", agregado, pacientes: [titular] });

  it("el NSS es lo primero; el agregado antes del nombre; la foto lleva a revisar", () => {
    const p = pasosIngreso(base("urgencias"));
    expect(p.slice(0, 3)).toEqual(["nss", "agregado", "nombre"]);
    expect(p).not.toContain("foto");
    expect(pasosIngreso(base("urgencias", { ocr: true })).slice(0, 2)).toEqual(["nss", "revisar"]);
    expect(pasosIngreso(base("posquirurgico")).slice(0, 4)).toEqual([
      "qx",
      "nss",
      "agregado",
      "nombre",
    ]);
  });

  it("con NSS y agregado de un paciente del servicio, su nombre guardado manda y no se pregunta", () => {
    const d = base("urgencias", { nombre: "Paciente Prueva Titlar", agregado: "1M1960OR" });
    const r = conciliarConocido(d, "9900000012", "1M1960OR", consulta("1M1960OR"));
    expect(r?.previos).toEqual({ limpiar: [], marcar: ["nombre"] });
    expect(nombreDe(r!.cambio)).toBe("Paciente Prueba Titular");
    // Y ya conciliado, nada que hacer.
    expect(conciliarConocido(r!.cambio, "9900000012", "1M1960OR", consulta("1M1960OR"))).toBeNull();
  });

  it("sin respuesta para esas claves, otro agregado o sin agregado: no se reconoce a nadie", () => {
    const d = base("urgencias", { agregado: "1M1960OR" });
    expect(conciliarConocido(d, "9900000012", "1M1960OR", null)).toBeNull();
    expect(conciliarConocido(d, "9900000012", "1M1960OR", consulta(""))).toBeNull();
    const otro = base("urgencias", { agregado: "3M2001OR" });
    expect(conciliarConocido(otro, "9900000012", "3M2001OR", consulta("3M2001OR"))).toBeNull();
  });

  it("si cambian el NSS o el agregado, se suelta: el nombre guardado no se queda", () => {
    const d = conocerPaciente(base("urgencias"), titular);
    const r = conciliarConocido(d, "9900000012", "2F1990OR", consulta("2F1990OR"));
    expect(r?.cambio.conocido).toBeNull();
    expect(r?.cambio.nombre).toBe("");
    expect(r?.previos).toEqual({ limpiar: ["agregado", "nombre"], marcar: [] });
    expect(conciliarConocido(d, "9900000013", "1M1960OR", null)?.cambio.conocido).toBeNull();
  });

  it("el nombre guardado solo cambia corregido a propósito; el plan lo dice a la base", () => {
    const d = { ...conocerPaciente(base("urgencias"), titular), nombre: "Paciente Prueba X" };
    expect(planDeIngreso(d).ingreso).toMatchObject({
      nombre: "Paciente Prueba Titular",
      fechaNacimiento: "1960-03-15",
      agregado: "1M1960OR",
    });
    expect(planDeIngreso(d).ingreso.corregirNombre).toBeUndefined();
    const corregido = { ...d, nombre: "  Paciente  Prueba Corregido ", corregirNombre: true };
    expect(planDeIngreso(corregido).ingreso).toMatchObject({
      nombre: "Paciente Prueba Corregido",
      corregirNombre: true,
    });
    // Un paciente nuevo nunca manda la corrección.
    expect(planDeIngreso(base("urgencias", { corregirNombre: true })).ingreso.corregirNombre).toBe(
      undefined,
    );
  });

  it("la edad sale de la fecha de nacimiento guardada (sin ella, del agregado)", () => {
    const ahora = new Date(2026, 2, 14, 12);
    expect(edadDe({ agregado: "1M1960OR", conocido: titular }, ahora)).toBe(65);
    expect(edadDe({ agregado: "1M1960OR", conocido: titular }, new Date(2026, 2, 15, 12))).toBe(66);
    expect(edadDe({ agregado: "1M1960OR" }, ahora)).toBe(66);
  });

  it("el reingreso entra al rol como cualquier ingreso (sin «su médico anterior»)", () => {
    const d = conocerPaciente(base("urgencias"), titular);
    expect(
      tratanteMostrado(d, { ...ctx, modo: "rol_al_ingresar", siguienteRol: ctx.siguienteRol }),
    ).toEqual({ ...ctx.siguienteRol, fuente: "rol" });
    expect(planDeIngreso(d).ingreso.medicoTratanteId).toBeUndefined();
  });
});

// ── El NSS es por familia; cambio de régimen (decisión del 3-dic; 0445) ──────────
describe("familia: agregado casi igual y cambio de agregado", () => {
  const titular: PacienteConocido = {
    nombre: "Paciente Prueba Titular",
    nss: "9900000012",
    agregado: "1M1960OR",
    sexo: "M",
    fechaNacimiento: "1960-03-15",
    egresoEn: "2026-11-20T18:00:00Z",
    dias: 9,
  };
  const esposa: PacienteConocido = {
    ...titular,
    nombre: "Paciente Prueba Esposa",
    agregado: "2F1965OR",
    sexo: "F",
    fechaNacimiento: null,
  };
  const familia = [titular, esposa];

  it("misma persona probable: mismo sexo y año, un carácter distinto o dos vecinos invertidos", () => {
    expect(agregadosParecidos("1M1960PE", "1M1960OR")).toBe(true); // régimen
    expect(agregadosParecidos("3M1960OR", "1M1960OR")).toBe(true); // dígito
    expect(agregadosParecidos("1M1961OR", "1M1960OR")).toBe(true); // un carácter
    expect(agregadosParecidos("1M1906OR", "1M1960OR")).toBe(true); // invertidos
    expect(agregadosParecidos("1m1960pe", "1M1960OR")).toBe(true);
    // Otra persona: otro sexo y año, o igual (ese se reconoce solo), o incompleto.
    expect(agregadosParecidos("3M2001OR", "1M1960OR")).toBe(false);
    expect(agregadosParecidos("2F1990OR", "1M1960OR")).toBe(false);
    expect(agregadosParecidos("1M1960OR", "1M1960OR")).toBe(false);
    expect(agregadosParecidos("1M196", "1M1960OR")).toBe(false);
    expect(agregadosParecidos("1M1970ES", "1M1960OR")).toBe(false); // dos caracteres, no vecinos
  });

  it("el familiar parecido: nunca el idéntico ni uno sin parecido", () => {
    expect(familiarParecido("1M1960PE", familia)).toBe(titular);
    expect(familiarParecido("2F1966OR", familia)).toBe(esposa);
    expect(familiarParecido("1M1960OR", familia)).toBeNull();
    expect(familiarParecido("3M2001OR", familia)).toBeNull();
    expect(familiarParecido("1M1960PE", [])).toBeNull();
  });

  it("«Sí, es la misma persona» usa su registro; lo escrito queda solo como propuesta", () => {
    const d = conocerPaciente(base("urgencias", { agregado: "1M1960PE" }), titular, "1M1960PE");
    expect(d.agregado).toBe("1M1960OR");
    expect(d.agregadoNuevo).toBe("1M1960PE");
    expect(agregadoDe(d)).toBe("1M1960OR");
    expect(planDeIngreso(d).ingreso.agregado).toBe("1M1960OR");
    expect(planDeIngreso(d).ingreso.agregadoNuevo).toBeUndefined();
    expect(nombreDe(d)).toBe("Paciente Prueba Titular");
  });

  it("el agregado guardado solo cambia a propósito, y nunca al de otro familiar", () => {
    const d = conocerPaciente(base("urgencias"), titular);
    expect(agregadoNuevoOk(d, familia)).toBe(false); // igual al guardado
    const pe = { ...d, agregadoNuevo: "1m1960pe" };
    expect(agregadoNuevoOk(pe, familia)).toBe(true);
    expect(agregadoNuevoOk({ ...d, agregadoNuevo: "2F1965OR" }, familia)).toBe(false);
    expect(agregadoNuevoOk({ ...d, agregadoNuevo: "1X1960PE" }, familia)).toBe(false);
    expect(agregadoNuevoOk({ ...base("urgencias"), agregadoNuevo: "1M1960PE" }, familia)).toBe(
      false,
    );
    // Escrito pero sin «Guardar el agregado nuevo»: no cambia nada.
    expect(planDeIngreso(pe).ingreso.agregadoNuevo).toBeUndefined();
    const guardado = { ...pe, actualizarAgregado: true };
    expect(agregadoDe(guardado)).toBe("1M1960PE");
    expect(planDeIngreso(guardado).ingreso).toMatchObject({
      agregado: "1M1960OR",
      agregadoNuevo: "1M1960PE",
    });
    // Un paciente nuevo nunca manda el cambio; soltar al conocido lo olvida.
    expect(
      planDeIngreso(base("urgencias", { agregadoNuevo: "1M1960PE", actualizarAgregado: true }))
        .ingreso.agregadoNuevo,
    ).toBeUndefined();
    expect(soltarConocido(guardado)).toMatchObject({
      agregadoNuevo: "",
      actualizarAgregado: false,
    });
  });

  it("«Actualizar el agregado» solo se abre desde el resumen", () => {
    expect(pasosIngreso(conocerPaciente(base("urgencias"), titular))).not.toContain(
      "actualizarAgregado",
    );
  });
});

// ── Cirugía de Quirófano en el ingreso (0967, E3) y material Sí/No (0968) ─────────────────────
const ligable = (
  id: string,
  para: "operarse" | "posoperado",
  origen: "externa" | "urgencia" = "externa",
) => ({
  cirugiaId: id,
  version: 3,
  origen,
  para,
  diagnostico: { cie10: "S82.2", texto: "Fractura de tibia" },
  procedimiento: { cie9: "79.36", texto: "Reducción abierta con fijación interna de tibia" },
  cirujano: { id: "m1", nombre: "Dr. Prueba Uno" },
  programada: null,
  cerradaEn: null,
});

describe("material de osteosíntesis Sí / No", () => {
  it("se pregunta cuando queda para cirugía, sin valor por omisión; no en el posquirúrgico", () => {
    const d = base("urgencias", { preq: "si" });
    expect(d.material ?? null).toBeNull();
    expect(pideMaterial(d)).toBe(true);
    expect(pasosIngreso(d)).toContain("material");
    expect(obligatoriosOk(d)).toBe(false);
    expect(obligatoriosSalvoMaterial(d)).toBe(true);
    expect(obligatoriosOk({ ...d, material: "no" })).toBe(true);
    expect(pideMaterial(base("urgencias", { preq: "no" }))).toBe(false);
    expect(pideMaterial(base("posquirurgico"))).toBe(false);
  });
  it("el reingreso que queda para cirugía también la pregunta (estancia nueva, sin contestar)", () => {
    const d = conocerPaciente(base("urgencias", { preq: "si" }), {
      nombre: "Paciente Prueba Reingreso",
      nss: "9900000012",
      agregado: "1M1960OR",
      sexo: "M",
      fechaNacimiento: "1960-03-15",
      egresoEn: "2026-11-20T18:00:00Z",
      dias: 9,
    });
    expect(esReingreso(d)).toBe(true);
    expect(pasosIngreso(d)).toContain("material");
    expect(obligatoriosOk(d)).toBe(false);
  });
  it("«No» y «Sí» van explícitos al servidor; con Sí nace el pendiente", () => {
    const no = planDeIngreso(base("urgencias", { preq: "si", material: "no" }));
    expect(no.despues).toContainEqual({ tipo: "material", requiere: false });
    const si = planDeIngreso(base("urgencias", { preq: "si", material: "si" }));
    expect(si.despues).toContainEqual({ tipo: "material", requiere: true });
    expect(
      pendientesPrevistos(base("urgencias", { preq: "si", material: "si" })).map((x) => x.texto),
    ).toContain("Elegir material de osteosíntesis");
  });
});

describe("posquirúrgico de urgencia sin programar (0967)", () => {
  const urg = (extra: Partial<DatosEmbudoIngreso> = {}) =>
    base("posquirurgico", {
      cirugia: "urgencia",
      cirujano: { id: "m1", nombre: "Dr. Prueba Uno" },
      // Como lo deja el embudo: quien operó, médico de base, es el tratante.
      medico: { id: "m1", nombre: "Dr. Prueba Uno", fuente: "cirujano" },
      ...extra,
    } as Partial<DatosEmbudoIngreso>);
  it("pide la operación y el motivo; sin ellos no se ingresa", () => {
    const d = urg();
    expect(pasosIngreso(d)).toEqual(expect.arrayContaining(["operacion", "motivoUrg"]));
    expect(urgenciaOk(d)).toBe(false);
    // Solo el código, sin complemento: no basta (el complemento es obligatorio).
    const sinTexto = urg({
      operacion: { cie9: "78.17", descripcion: "Fijación externa de tibia" },
      motivoUrg: "fractura_expuesta",
    } as Partial<DatosEmbudoIngreso>);
    expect(urgenciaOk(sinTexto)).toBe(false);
    expect(obligatoriosSalvoMaterial(sinTexto)).toBe(false);
    const listo = { ...sinTexto, operacionTexto: "  Tutor externo   en tibia derecha " };
    expect(urgenciaOk(listo)).toBe(true);
    expect(urgenciaOk({ ...listo, motivoUrg: "otro", motivoUrgTexto: "x" })).toBe(false);
    expect(planDeIngreso(listo).despues).toContainEqual({
      tipo: "urgencia",
      datos: expect.objectContaining({
        diagnosticoCie10: "S72.0",
        procedimientoCie9: "78.17",
        procedimientoTexto: "Tutor externo en tibia derecha",
        motivo: "fractura_expuesta",
        cirujanoId: "m1",
      }),
    });
  });
  it("el complemento de la operación: 3 a 300 letras y no solo el nombre oficial del código", () => {
    const d = urg({
      operacion: { cie9: "78.17", descripcion: "Fijación externa de tibia" },
      motivoUrg: "fractura_expuesta",
    } as Partial<DatosEmbudoIngreso>);
    expect(operacionOk({ ...d, operacionTexto: "Tx" })).toBe(false);
    expect(operacionOk({ ...d, operacionTexto: "FIJACION externa  de tibia" })).toBe(false);
    expect(operacionOk({ ...d, operacionTexto: "Fijación externa de tibia derecha" })).toBe(true);
    // Lo que va a Quirófano es solo lo que escribió el médico: nunca el nombre oficial de relleno.
    const plan = planDeIngreso(d).despues.find((a) => a.tipo === "urgencia");
    expect(plan).toMatchObject({ tipo: "urgencia", datos: { procedimientoCie9: "78.17" } });
    expect(plan && plan.tipo === "urgencia" ? plan.datos?.procedimientoTexto : "—").toBeUndefined();
  });
  it("un borrador en el resumen sin el complemento de la operación vuelve a preguntarla", () => {
    const def = definicionIngreso();
    const d = urg({
      operacion: { cie9: "78.17", descripcion: "Fijación externa de tibia" },
      motivoUrg: "fractura_expuesta",
    } as Partial<DatosEmbudoIngreso>);
    const enResumen = { ...iniciarFlujo("qx"), actual: "resumen" };
    const f = flujoAlRetomar(def, d, enResumen);
    expect(f.actual).toBe("operacion");
    expect(f.regreso).toEqual({ raiz: "operacion" });
    // Con complemento, o a la mitad del embudo, el borrador sigue donde quedó.
    const conTexto = { ...d, operacionTexto: "Tutor externo en tibia derecha" };
    expect(flujoAlRetomar(def, conTexto, enResumen)).toBe(enResumen);
    const aMedias = { ...iniciarFlujo("qx"), actual: "cama" };
    expect(flujoAlRetomar(def, d, aMedias)).toBe(aMedias);
  });
  it("si Quirófano ya la registró, no pregunta y solo la liga", () => {
    const d = urg({ ligables: [ligable("u1", "operarse", "urgencia")] });
    expect(pasosIngreso(d)).not.toContain("operacion");
    expect(urgenciaOk(d)).toBe(true);
    expect(planDeIngreso(d).despues).toContainEqual({ tipo: "urgencia", datos: null });
  });
});

describe("de la consulta externa: para qué ingresa y su cirugía (E3)", () => {
  it("se interna para operarse: ofrece su cirugía programada, la liga y guarda el motivo", () => {
    const d = base("consulta_externa", {
      proposito: "cirugia",
      ligables: [ligable("c1", "operarse"), ligable("c2", "posoperado")],
    } as Partial<DatosEmbudoIngreso>);
    expect(pasosIngreso(d)).toContain("ligar");
    expect(cirugiaALigar(d)?.cirugiaId).toBe("c1");
    // Con su cirugía de Quirófano, el material lo dice esa solicitud.
    expect(pideMaterial(d)).toBe(false);
    const plan = planDeIngreso(d);
    expect(plan.ingreso.tratamientoRequerido).toBe("Cirugía programada");
    expect(plan.despues).toContainEqual({ tipo: "ligar", cirugiaId: "c1", version: 3 });
    // «Ninguna de estas»: no liga y sí pregunta el material.
    const ninguna = { ...d, ligar: "" };
    expect(cirugiaALigar(ninguna)).toBeNull();
    expect(planDeIngreso(ninguna).despues.some((a) => a.tipo === "ligar")).toBe(false);
  });
  describe("la que se suspendió y espera fecha (pedido 154)", () => {
    const suspendida = (id: string, faltaMaterial = false) => ({
      ...ligable(id, "operarse"),
      suspendida: { fecha: "2026-01-12", causa: "Falta de material", faltaMaterial },
    });
    const para = (ligables: unknown[], extra: Partial<DatosEmbudoIngreso> = {}) =>
      base("consulta_externa", {
        proposito: "cirugia",
        preq: "si",
        ligables,
        ...extra,
      } as Partial<DatosEmbudoIngreso>);

    it("se ofrece, no se elige sola y no deja ingresar sin contestar", () => {
      const d = para([suspendida("s1")], { material: "no" });
      expect(pasosIngreso(d)).toContain("ligar");
      expect(cirugiaALigar(d)).toBeNull();
      expect(ligarOk(d)).toBe(false);
      expect(obligatoriosOk(d)).toBe(false);
      const si = { ...d, ligar: "s1" };
      expect(obligatoriosOk(si)).toBe(true);
      expect(pideMaterial(si)).toBe(false);
      expect(planDeIngreso(si).despues).toContainEqual({
        tipo: "ligar",
        cirugiaId: "s1",
        version: 3,
      });
      const ninguna = { ...d, ligar: "" };
      expect(obligatoriosOk(ninguna)).toBe(true);
      expect(planDeIngreso(ninguna).despues.some((a) => a.tipo === "ligar")).toBe(false);
    });
    it("si su pedido de material ya no existe, se vuelve a preguntar", () => {
      const d = para([suspendida("s1", true)], { ligar: "s1" });
      expect(pideMaterial(d)).toBe(true);
      expect(pasosIngreso(d)).toContain("material");
    });
    it("con otra programada, la programada sigue preseleccionada", () => {
      const d = para([ligable("c1", "operarse"), suspendida("s1")]);
      expect(cirugiaALigar(d)?.cirugiaId).toBe("c1");
      expect(ligarOk(d)).toBe(true);
    });
    it("una que aparece después no se elige sola ni borra lo ya contestado del material", () => {
      const antes = para([], { material: "si" });
      const d = { ...antes, ligables: [suspendida("s1")] } as DatosEmbudoIngreso;
      expect(cirugiaALigar(d)).toBeNull();
      expect(d.material).toBe("si");
      expect(pideMaterial(d)).toBe(true);
    });
    describe("quien entra por otra cosa", () => {
      const vias: [string, DatosEmbudoIngreso][] = [
        ["urgencias", base("urgencias", { preq: "si" })],
        ["otro servicio", base("otro_servicio", { preq: "si" })],
        ["otra razón", base("consulta_externa", { proposito: "estudios", preq: "si" })],
      ];
      it.each(vias)("%s: sin suspendida no se pregunta nada más", (_, d) => {
        const con = { ...d, ligables: [ligable("c1", "operarse")] } as DatosEmbudoIngreso;
        expect(pasosIngreso(con)).toEqual(pasosIngreso(d));
        expect(pasosIngreso(con)).not.toContain("suspendida");
        expect(ligarOk(con)).toBe(true);
      });
      it.each(vias)("%s: se ofrece solo la suspendida, sin elegirla", (_, d) => {
        const con = {
          ...d,
          material: "si",
          ligables: [ligable("c1", "operarse"), suspendida("s1")],
        } as DatosEmbudoIngreso;
        expect(pasosIngreso(con)).toContain("suspendida");
        expect(suspendidasAparte(con).map((c) => c.cirugiaId)).toEqual(["s1"]);
        expect(suspendidaALigar(con)).toBeNull();
        expect(pasoPorLigar(con)).toBe("suspendida");
        expect(pideMaterial(con)).toBe(true);
        const ligar = (x: DatosEmbudoIngreso) =>
          planDeIngreso(x).despues.filter((a) => a.tipo === "ligar");
        const si = { ...con, ligarSuspendida: "s1" };
        expect(ligarOk(si)).toBe(true);
        expect(pideMaterial(si)).toBe(false);
        expect(ligar(si)).toEqual([{ tipo: "ligar", cirugiaId: "s1", version: 3 }]);
        // La deja pendiente: no se liga y lo que contestó del material sigue.
        const no = { ...con, ligarSuspendida: "" };
        expect(ligarOk(no)).toBe(true);
        expect(ligar(no)).toEqual([]);
        expect(planDeIngreso(no).despues).toContainEqual({ tipo: "material", requiere: true });
      });
      it("consulta externa sin decir para qué ingresa: también se pregunta", () => {
        const d = para([suspendida("s1")], { proposito: null });
        expect(pasoPorLigar(d)).toBe("suspendida");
        expect(obligatoriosOk({ ...d, material: "no" })).toBe(false);
      });
      it("ya operado: solo la que no es lo que le hicieron", () => {
        const conLado = (lado: string | null) => ({
          ...suspendida("s1"),
          procedimiento: { cie9: "79.35", texto: null },
          suspendida: { fecha: "2026-01-12", causa: null, lado, faltaMaterial: false },
        });
        const operado = (cie9: string | null, lado: string | null) =>
          base("posquirurgico", {
            cirugia: "q1",
            cirugiaInfo: { procedimiento: null, cie9, fin: null, sangradoMl: null, mayor: false },
            lado: "derecho",
            ligables: [conLado(lado)],
          } as Partial<DatosEmbudoIngreso>);
        expect(suspendidasAparte(operado("79.35", "derecho"))).toEqual([]);
        expect(suspendidasAparte(operado("79.35", null))).toEqual([]);
        expect(suspendidasAparte(operado(null, "derecho"))).toEqual([]);
        expect(suspendidasAparte(operado("79.35", "izquierdo"))).toHaveLength(1);
        // Se eligió y, al corregir la operación, resultó ser la que le hicieron: no se liga callada.
        const corregida = { ...operado("79.35", "derecho"), ligarSuspendida: "s1" };
        expect(planDeIngreso(corregida).despues.some((a) => a.tipo === "ligar")).toBe(false);
        expect(
          planDeIngreso({ ...corregida, ligables: [] }).despues.some((a) => a.tipo === "ligar"),
        ).toBe(true);
        expect(pasosIngreso(operado("81.51", "derecho"))).toContain("suspendida");
        // De consulta externa: se liga la que le hicieron y, aparte, la que espera.
        const d = para([ligable("c2", "posoperado"), suspendida("s1")], {
          proposito: "posoperado",
        });
        const hecha = {
          ...ligable("c2", "posoperado"),
          procedimiento: { cie9: "81.51", texto: null },
        };
        const dos = {
          ...d,
          ligables: [hecha, conLado(null)],
          ligarSuspendida: "s1",
        } as DatosEmbudoIngreso;
        expect(
          planDeIngreso(dos).despues.flatMap((a) => (a.tipo === "ligar" ? [a.cirugiaId] : [])),
        ).toEqual(["s1", "c2"]);
      });
      it("al cambiar el NSS o el agregado no se hereda lo contestado de la otra persona", () => {
        const d = base("urgencias", {
          ligables: [suspendida("s1")],
          ligar: "c1",
          ligarSuspendida: "s1",
        } as Partial<DatosEmbudoIngreso>);
        expect(alCambiarDePersona("", "1|A")).toBeNull();
        expect(alCambiarDePersona("1|A", "1|A")).toBeNull();
        for (const ahora of ["2|A", "1|B"]) {
          const r = alCambiarDePersona("1|A", ahora)!;
          const x = { ...d, ...r.cambio };
          expect([x.ligables, x.ligar, x.ligarSuspendida]).toEqual([null, undefined, undefined]);
          expect(suspendidaALigar(x)).toBeNull();
          expect(r.previos.limpiar).toEqual(["ligar", "suspendida"]);
        }
      });
      it("la urgencia que Quirófano suspendió no cuenta como la registrada", () => {
        const u = { ...suspendida("u1"), origen: "urgencia" };
        const d = base("posquirurgico", {
          cirugia: "urgencia",
          ligables: [u],
        } as Partial<DatosEmbudoIngreso>);
        expect(urgenciaOk(d)).toBe(false);
      });
    });
  });
  it("posoperado: sin protocolo, liga la realizada y queda en vigilancia posquirúrgica", () => {
    const d = base("consulta_externa", {
      proposito: "posoperado",
      ligables: [ligable("c2", "posoperado")],
    } as Partial<DatosEmbudoIngreso>);
    expect(pasosIngreso(d)).not.toContain("preq");
    expect(pideMaterial(d)).toBe(false);
    const plan = planDeIngreso(d);
    expect(plan.ingreso.tratamientoRequerido).toBe("Posoperado");
    expect(plan.ingreso.requiereProtocolo).toBe(false);
    expect(plan.despues).toContainEqual({ tipo: "ligar", cirugiaId: "c2", version: 3 });
    expect(plan.despues).toContainEqual({
      tipo: "estado",
      estado: "en_evolucion",
      motivo: "Vigilancia posquirúrgica",
    });
    // Con su cirugía ligada, el control nace de ella: no se pide otro.
    expect(plan.despues.some((a) => a.tipo === "estudio_imagen" && a.momento === "resultado")).toBe(
      false,
    );
  });
  it("posoperado sin cirugía ligada: el control queda por contestar en la ficha, sin preguntarlo", () => {
    const d = base("consulta_externa", {
      proposito: "posoperado",
      ligables: [],
    } as Partial<DatosEmbudoIngreso>);
    expect(pasosIngreso(d)).not.toContain("imagenResultado");
    expect(planDeIngreso(d).despues).toContainEqual({
      tipo: "estudio_imagen",
      momento: "resultado",
      decision: "en_espera",
    });
  });
  it("otra razón: no ofrece cirugías", () => {
    const d = base("consulta_externa", {
      proposito: "estudios",
      ligables: [ligable("c1", "operarse")],
    } as Partial<DatosEmbudoIngreso>);
    expect(pasosIngreso(d)).not.toContain("ligar");
    expect(planDeIngreso(d).ingreso.tratamientoRequerido).toBe("Otra razón (no es cirugía)");
  });
});

describe("posquirúrgico: quien operó no puede ser tratante (1242)", () => {
  // Como en app.datos_para_ingreso: solo médicos de base activos (nunca el jefe).
  const medicos = [
    { id: "m1", nombre: "Dr. Prueba Uno" },
    { id: "m2", nombre: "Dr. Prueba Dos" },
  ];
  const jefe = { id: "j1", nombre: "Jefe Prueba" };
  const posqx = (extra: Partial<DatosEmbudoIngreso> = {}) => {
    const d = base("posquirurgico", { cirugia: "c1", cirujano: jefe, ...extra });
    return { ...d, medico: medicoDelPosquirurgico(d, medicos) };
  };
  const elegido = { ...medicos[1], fuente: "elegido" as const };

  it("no lo propone: pide elegir, y sin elegir no se ingresa", () => {
    const d = posqx();
    expect(d.medico).toBeNull();
    expect(eligeTratante(d)).toBe(true);
    // Después de la identidad (si ya está internado, no se pregunta) y antes del diagnóstico.
    expect(pasosIngreso(d).slice(0, 6)).toEqual(["qx", "nss", "agregado", "nombre", "med", "dx"]);
    expect(obligatoriosOk(d)).toBe(false);
    expect(planDeIngreso(d).ingreso.medicoTratanteId).toBeUndefined();
  });
  it("elegido: se manda, el paso sigue en su lugar y el texto dice quién lo operó", () => {
    const d = posqx({ medico: elegido });
    expect(d.medico).toEqual(elegido);
    expect(pasosIngreso(d)).toContain("med");
    expect(obligatoriosOk(d)).toBe(true);
    expect(planDeIngreso(d).ingreso.medicoTratanteId).toBe("m2");
    expect(lineaResuelto(d)).toMatchObject({
      medico: "Dr. Prueba Dos",
      fuente: "elegido; lo operó Jefe Prueba",
    });
  });
  it("igual en la urgencia sin registrar, y se registra con quien operó de cirujano", () => {
    const d = posqx({ cirugia: "urgencia", medico: elegido });
    expect(pasosIngreso(d)).toEqual(expect.arrayContaining(["cirujano", "med"]));
    expect(planDeIngreso(d).ingreso).toMatchObject({ medicoTratanteId: "m2", cirujanoId: "j1" });
    expect(tratanteOk(posqx({ cirugia: "urgencia" }))).toBe(false);
  });
  it("«¿Quién lo operó?» ofrece al jefe, primero y señalado; los médicos de base no cambian", () => {
    expect(cirujanosDelPosquirurgico(medicos, [jefe])).toEqual([
      { ...jefe, esJefe: true, termino: false },
      { ...medicos[0], esJefe: false, termino: false },
      { ...medicos[1], esJefe: false, termino: false },
    ]);
    // Sin el dato (o sin jefe activo): la lista de antes.
    expect(cirujanosDelPosquirurgico(medicos, []).map((m) => m.id)).toEqual(["m1", "m2"]);
    expect(medicos.map((m) => m.id)).toEqual(["m1", "m2"]);
  });
  it("«¿Quién lo operó?» ofrece también al suplente de fuera que terminó ayer; de tratante, no", () => {
    const deFuera = [
      // Hoy suple: ya viene en `medicos` y no se repite.
      { ...medicos[1], termino: false },
      { id: "f1", nombre: "Dr. Prueba De Fuera", termino: true },
    ];
    const lista = cirujanosDelPosquirurgico(medicos, [jefe], deFuera);
    expect(lista.map((m) => [m.id, m.termino])).toEqual([
      ["j1", false],
      ["m1", false],
      ["m2", false],
      ["f1", true],
    ]);
    const d = posqx({ cirugia: "urgencia", cirujano: { id: "f1", nombre: "Dr. Prueba De Fuera" } });
    expect(d.medico).toBeNull();
    expect(eligeTratante(d)).toBe(true);
    expect(tratanteOk(d)).toBe(false);
  });
  it("si la base no acepta al cirujano: vuelve a «¿Quién lo operó?», y con otro regresa al resumen", () => {
    const def = definicionIngreso();
    const capturado: Partial<DatosEmbudoIngreso> = {
      cirugia: "urgencia",
      operacion: { cie9: "79.35", descripcion: "Reducción abierta con fijación interna, fémur" },
      operacionTexto: "Osteosíntesis de prueba",
      motivoUrg: "fractura_expuesta",
      cama: "305-A",
    };
    const d = posqx({ ...capturado, cirujano: medicos[0] });
    const f = editarDesdeResumen(def, d, { ...iniciarFlujo("qx"), actual: "resumen" }, "cirujano");
    expect(f.actual).toBe("cirujano");
    // Otro médico de base: un toque y al resumen, sin volver a preguntar nada.
    const deBase = posqx({ ...capturado, cirujano: medicos[1] });
    expect(avanzar(def, deBase, f).actual).toBe("resumen");
    expect(deBase).toMatchObject(capturado);
    expect(planDeIngreso(deBase).ingreso.cirujanoId).toBe("m2");
    // El jefe no puede ser tratante: solo se pregunta eso.
    expect(avanzar(def, posqx({ ...capturado, cirujano: jefe }), f).actual).toBe("med");
  });
  it("urgencia sin registrar: se elige al jefe, luego al tratante, y el plan lleva a los dos", () => {
    const def = definicionIngreso();
    const [opero] = cirujanosDelPosquirurgico(medicos, [jefe]);
    const urgencia: Partial<DatosEmbudoIngreso> = {
      cirugia: "urgencia",
      cirujano: { id: opero.id, nombre: opero.nombre },
      operacion: { cie9: "79.35", descripcion: "Reducción abierta con fijación interna, fémur" },
      operacionTexto: "Osteosíntesis de prueba",
      motivoUrg: "fractura_expuesta",
    };
    const sinElegir = posqx(urgencia);
    let f = { ...iniciarFlujo("qx"), actual: "cirujano" };
    for (const paso of ["nss", "agregado", "nombre", "med"]) {
      f = avanzar(def, sinElegir, f);
      expect(f.actual).toBe(paso);
    }
    expect(obligatoriosOk(sinElegir)).toBe(false);
    const d = posqx({ ...urgencia, medico: elegido });
    expect(avanzar(def, d, f).actual).toBe("dx");
    expect(obligatoriosOk(d)).toBe(true);
    const plan = planDeIngreso(d);
    expect(plan.ingreso).toMatchObject({ cirujanoId: "j1", medicoTratanteId: "m2" });
    expect(plan.despues).toContainEqual(
      expect.objectContaining({
        tipo: "urgencia",
        datos: expect.objectContaining({ cirujanoId: "j1" }),
      }),
    );
  });
  it("urgencia sin registrar operada por el jefe en suplencia: el tratante es el titular", () => {
    const d = posqx({ cirugia: "urgencia", suplido: true, titular: medicos[1] });
    expect(d.medico).toEqual({ ...medicos[1], fuente: "suplencia" });
    expect(pasosIngreso(d)).toEqual(expect.arrayContaining(["cirujano", "titular"]));
    expect(pasosIngreso(d)).not.toContain("med");
    expect(planDeIngreso(d).ingreso).toMatchObject({
      cirujanoId: "j1",
      medicoTratanteId: "m2",
      suplencia: true,
    });
  });
  it("opera un médico de base: es él, sin paso de más ni tratante explícito", () => {
    const d = posqx({ cirujano: medicos[0] });
    expect(d.medico).toEqual({ ...medicos[0], fuente: "cirujano" });
    expect(pasosIngreso(d)).not.toContain("med");
    expect(obligatoriosOk(d)).toBe(true);
    expect(planDeIngreso(d).ingreso.medicoTratanteId).toBeUndefined();
    // Lo elegido por otra cirugía no se queda; lo cambiado a mano, sí (como antes).
    expect(posqx({ cirujano: medicos[0], medico: elegido }).medico?.id).toBe("m1");
    const aMano = { ...medicos[1], fuente: "manual" as const };
    expect(posqx({ cirujano: medicos[0], medico: aMano }).medico).toEqual(aMano);
  });
  it("con suplencia, el titular; no se pregunta otra vez", () => {
    const d = posqx({ suplido: true, titular: medicos[0] });
    expect(d.medico).toEqual({ ...medicos[0], fuente: "suplencia" });
    expect(pasosIngreso(d)).toContain("titular");
    expect(pasosIngreso(d)).not.toContain("med");
    expect(obligatoriosOk(d)).toBe(true);
  });
  it("sin cirujano anotado: queda pendiente y se puede ingresar", () => {
    const d = posqx({ cirujano: null });
    expect(d.medico).toBeNull();
    expect(pasosIngreso(d)).not.toContain("med");
    expect(obligatoriosOk(d)).toBe(true);
  });
  it("ya internado: conserva a su tratante, no le falta elegirlo ni se le pregunta", () => {
    const d = posqx({ internado: true });
    expect(tratanteOk(d)).toBe(true);
    expect(obligatoriosOk(d)).toBe(true);
    // El embudo marca el paso como «previo»: de la cirugía pasa al diagnóstico.
    const flujo = {
      ...iniciarFlujo("qx"),
      marcas: { nss: "previo", agregado: "previo", nombre: "previo", med: "previo" } as const,
    };
    expect(avanzar(definicionIngreso(), d, flujo).actual).toBe("dx");
  });
  it("borrador de antes en el resumen: lo pregunta y regresa; ya elegido, sigue donde quedó", () => {
    const def = definicionIngreso();
    const enResumen = { ...iniciarFlujo("qx"), actual: "resumen" };
    const f = flujoAlRetomar(def, posqx({ medico: { ...jefe, fuente: "cirujano" } }), enResumen);
    expect(f.actual).toBe("med");
    expect(f.regreso).toEqual({ raiz: "med" });
    expect(avanzar(def, posqx({ medico: elegido }), f).actual).toBe("resumen");
    expect(flujoAlRetomar(def, posqx({ medico: elegido }), enResumen)).toBe(enResumen);
  });
  it("al corregir la cirugía desde el resumen por una del jefe, pasa por el tratante", () => {
    const def = definicionIngreso();
    const e = {
      ...iniciarFlujo("qx"),
      regreso: { raiz: "qx" },
      marcas: { nss: "previo" as const, agregado: "previo" as const, nombre: "previo" as const },
    };
    expect(avanzar(def, posqx(), e).actual).toBe("med");
  });
});

describe("lo contestado que otra persona ya capturó", () => {
  const NADA = { labs: [], ecg: false, rxLesion: false, tele: false, vpo: false, vpa: false };
  it("sigue a la vista; lo que no se contestó, no", () => {
    const p = { ...protocoloEnBlanco(), vpo: "apto" as const, labsModo: "capt" as const };
    const f = faltaConLoContestado(NADA, p, ["tp", "hb"]);
    expect(f).toEqual({ ...NADA, vpo: true, labs: ["hb", "tp"] });
    expect(faltaConLoContestado(NADA, protocoloEnBlanco(), ["hb"])).toEqual(NADA);
  });
  it("«Aún no» no guarda nada", () => {
    const p = { ...protocoloEnBlanco(), ecg: false, vpo: "pedir" as const };
    expect(guardaAlgoDelProtocolo({ ...p, labsModo: "pedir" })).toBe(false);
    expect(guardaAlgoDelProtocolo({ ...p, labsModo: "tomados" })).toBe(true);
    expect(guardaAlgoDelProtocolo({ ...p, vpa: "no_apto" })).toBe(true);
    expect(guardaAlgoDelProtocolo({ ...p, tele: true })).toBe(true);
  });
});
