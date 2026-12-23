import { describe, expect, it } from "vitest";
import { CONFIG_CENSO_FABRICA, normalizarConfig } from "./config";
import {
  alertaTiempoEnEstado,
  alertasLaboratorio,
  avisoHbAlProgramar,
  diasCamaPerdidos,
  estadoEfectivo,
  estanciaProlongada,
  labEnRojo,
  relojMeta,
  inicioRelojMeta,
  requiereTsh,
  requiereVpo,
  valoracionesDelProtocolo,
  sugerirHbPosquirurgica,
  protocoloSugerido,
  requiereProtocolo,
  cie10EnLista,
  diagnosticoHbControl,
  ambulanciaSugerida,
  motivoRequerido,
  avisosProgramacion,
  tratantePosquirurgico,
  textoSuplencia,
  tratanteAlIngresar,
  faltaActualizacionHoy,
  anulableAun,
} from "./reglas";

const ahora = new Date("2026-11-29T18:00:00Z");
const horasAntes = (h: number) => new Date(ahora.getTime() - h * 3_600_000).toISOString();
const lab = (valor: number, tomado_en = horasAntes(1)) => ({
  valor,
  tomado_en,
  contexto: "prequirurgico" as const,
  laboratorio_id: "l",
});

describe("valoraciones y TSH", () => {
  it("VPO: más de 45 años o alguna comorbilidad", () => {
    expect(requiereVpo(45, [])).toBe(false);
    expect(requiereVpo(46, [])).toBe(true);
    expect(requiereVpo(20, ["otra"])).toBe(true);
    expect(requiereVpo(50, [], { ...CONFIG_CENSO_FABRICA, edad_valoracion: 55 })).toBe(false);
  });
  it("VPA: todo paciente con protocolo, sin importar edad ni enfermedades (Ángel, 5 dic)", () => {
    expect(valoracionesDelProtocolo(20, [])).toEqual(["vpa"]);
    expect(valoracionesDelProtocolo(45, [])).toEqual(["vpa"]);
    expect(valoracionesDelProtocolo(46, [])).toEqual(["vpo", "vpa"]);
    expect(valoracionesDelProtocolo(19, ["asma"])).toEqual(["vpo", "vpa"]);
  });
  it("tiroides sin TSH → tomar TSH", () => {
    expect(requiereTsh(["tiroides"], null)).toBe(true);
    expect(requiereTsh(["tiroides"], 2.1)).toBe(false);
    expect(requiereTsh(["diabetes"], null)).toBe(false);
  });
});

describe("alertas de laboratorio", () => {
  it("Hb prequirúrgica < 10: solo rojo", () => {
    expect(alertasLaboratorio({ hb: { valor: 9, contexto: "prequirurgico" } })).toEqual([
      { clave: "hb_baja", estudio: "hb", nivel: "rojo", texto: "Hb menor de 10 g/dL" },
    ]);
  });
  it("Hb < 10: rojo; < 8 (en cualquier contexto, 0961): además valorar transfusión", () => {
    expect(
      alertasLaboratorio({ hb: { valor: 9, contexto: "posquirurgico" } }).map((a) => a.clave),
    ).toEqual(["hb_posquirurgica_baja"]);
    expect(
      alertasLaboratorio({ hb: { valor: 7.9, contexto: "posquirurgico" } }).map((a) => a.clave),
    ).toEqual(["hb_posquirurgica_baja", "valorar_transfusion"]);
    expect(alertasLaboratorio({ hb: { valor: 8, contexto: "posquirurgico" } })).toHaveLength(1);
    // Ángel, 11 dic: «Valorar transfusión» para cualquier Hb menor del corte.
    expect(
      alertasLaboratorio({ hb: { valor: 7, contexto: "prequirurgico" } }).map((a) => a.clave),
    ).toEqual(["hb_baja", "valorar_transfusion"]);
    expect(alertasLaboratorio({ hb: { valor: 8 } }).map((a) => a.clave)).toEqual(["hb_baja"]);
  });
  it("TP > 15, plaquetas < 150,000, glucosa > 190; TSH > 10 rojo", () => {
    expect(
      alertasLaboratorio({
        tp: { valor: 16 },
        plaquetas: { valor: 100_000 },
        glucosa: { valor: 250 },
        tsh: { valor: 40 },
      }).map((a) => a.clave),
    ).toEqual(["tp_prolongado", "plaquetas_bajas", "glucosa_no_operable", "tsh_critica"]);
    expect(
      alertasLaboratorio({
        tp: { valor: 15 },
        plaquetas: { valor: 150_000 },
        glucosa: { valor: 125 },
      }),
    ).toEqual([]);
    expect(labEnRojo("tsh", 99)).toBe(true);
    expect(labEnRojo("tsh", 10)).toBe(false);
    expect(labEnRojo("hb", 9.9)).toBe(true);
    expect(labEnRojo("tp", 9)).toBe(false);
  });
  it("glucosa en tres bandas (Ángel, 9 dic): bordes 59, 60, 125, 126, 190, 191", () => {
    const glu = (valor: number) =>
      alertasLaboratorio({ glucosa: { valor } }).map((a) => [a.clave, a.nivel, a.texto]);
    expect(glu(59)).toEqual([["hipoglucemia", "rojo", "Glucosa menor de 60: hipoglucemia"]]);
    expect(glu(60)).toEqual([]);
    expect(glu(86)).toEqual([]);
    expect(glu(125)).toEqual([]);
    expect(glu(126)).toEqual([["glucosa_alerta", "amarillo", "Glucosa mayor de 125: alerta"]]);
    expect(glu(190)).toEqual([["glucosa_alerta", "amarillo", "Glucosa mayor de 125: alerta"]]);
    expect(glu(191)).toEqual([
      ["glucosa_no_operable", "rojo", "Glucosa mayor de 190: descontrol metabólico, no operable"],
    ]);
    expect(labEnRojo("glucosa", 59)).toBe(true);
    expect(labEnRojo("glucosa", 150)).toBe(false);
    expect(labEnRojo("glucosa", 191)).toBe(true);
    // Con la configuración del servicio (el jefe la cambia en Rangos de laboratorio).
    const cfg = normalizarConfig({
      glucosa_normal_min: 70,
      glucosa_normal_max: 140,
      glucosa_no_operable: 250,
    });
    expect(alertasLaboratorio({ glucosa: { valor: 69 } }, cfg)[0].clave).toBe("hipoglucemia");
    expect(alertasLaboratorio({ glucosa: { valor: 140 } }, cfg)).toEqual([]);
    expect(alertasLaboratorio({ glucosa: { valor: 250 } }, cfg)[0].nivel).toBe("amarillo");
    expect(alertasLaboratorio({ glucosa: { valor: 251 } }, cfg)[0].clave).toBe(
      "glucosa_no_operable",
    );
  });
  it("Hb < 10 al programar: aviso no bloqueante", () => {
    expect(avisoHbAlProgramar(9.8)).toMatch(/menor de 10.*riesgo alto de suspensión/);
    expect(avisoHbAlProgramar(10)).toBeNull();
    expect(avisoHbAlProgramar(null)).toBeNull();
  });
});

describe("Hb posquirúrgica sugerida", () => {
  const fin = horasAntes(3);
  const cx = (sangradoMl: number | null, mayor = false) => ({ sangradoMl, mayor, fin });
  it("sangrado > 100 ml sin Hb posterior a la cirugía", () => {
    expect(sugerirHbPosquirurgica(cx(101), { hb: null })).toBe(true);
    expect(sugerirHbPosquirurgica(cx(101), { hb: lab(11, horasAntes(5)) })).toBe(true);
    expect(sugerirHbPosquirurgica(cx(101), { hb: lab(11, horasAntes(1)) })).toBe(false);
    expect(sugerirHbPosquirurgica(cx(100), { hb: null })).toBe(false);
    expect(sugerirHbPosquirurgica(cx(null), { hb: null })).toBe(false);
  });
  it("cirugía mayor (fémur con 50 ml): se sugiere igual (mismo caso que 044)", () => {
    expect(sugerirHbPosquirurgica(cx(50, true), { hb: null })).toBe(true);
    expect(sugerirHbPosquirurgica(cx(50, false), { hb: null })).toBe(false);
    expect(sugerirHbPosquirurgica(cx(50, true), { hb: lab(11, horasAntes(1)) })).toBe(false);
  });
});

describe("reloj de cadera desde el ingreso a piso", () => {
  const meta = { nombre: "Fractura de cadera", horas_amarillo: 24, horas_rojo: 48 };
  it("verde, amarillo a las 24 h y rojo a las 48 h", () => {
    expect(relojMeta(meta, horasAntes(23.9), ahora)?.nivel).toBe("verde");
    expect(relojMeta(meta, horasAntes(24), ahora)?.nivel).toBe("amarillo");
    expect(relojMeta(meta, horasAntes(48), ahora)).toMatchObject({
      nivel: "rojo",
      horas: 48,
      detenido: false,
    });
  });
  it("se detiene al entrar a quirófano; sin meta, sin reloj", () => {
    expect(relojMeta(meta, horasAntes(60), ahora, horasAntes(40))).toMatchObject({
      horas: 20,
      nivel: "verde",
      detenido: true,
    });
    expect(relojMeta(null, horasAntes(60), ahora)).toBeNull();
  });
});

describe("estado efectivo y tiempo en estado", () => {
  it("prealta con 24 h cumplidas se ve como listo para alta", () => {
    expect(estadoEfectivo("prealta", horasAntes(0.1), ahora)).toBe("listo_para_alta");
    expect(estadoEfectivo("prealta", new Date(ahora.getTime() + 60_000).toISOString(), ahora)).toBe(
      "prealta",
    );
    expect(estadoEfectivo("en_evolucion", null, ahora)).toBe("en_evolucion");
  });
  it("con el juicio del protocolo (0640), «Listo para programar» ⇔ sin motivos, en los dos sentidos", () => {
    const listo = { listo: true, requiere: true };
    const falta = { listo: false, requiere: true };
    const verde = { color: "verde" };
    // El semáforo verde ya no basta: «Actualizar laboratorios» abierto lo detiene.
    expect(estadoEfectivo("listo_para_programar", null, ahora, verde, false, falta)).toBe(
      "recien_ingresado",
    );
    expect(estadoEfectivo("recien_ingresado", null, ahora, verde, false, listo)).toBe(
      "listo_para_programar",
    );
    // El estado puesto a mano y los demás estados no los toca.
    expect(estadoEfectivo("recien_ingresado", null, ahora, verde, true, listo)).toBe(
      "recien_ingresado",
    );
    expect(estadoEfectivo("en_evolucion", null, ahora, verde, false, listo)).toBe("en_evolucion");
    expect(estadoEfectivo("programado", null, ahora, verde, false, falta)).toBe("programado");
  });
  it("parpadea en listo para alta > 1 día y en evolución > 3 días", () => {
    expect(alertaTiempoEnEstado("listo_para_alta", horasAntes(24), ahora)).toBeNull();
    expect(alertaTiempoEnEstado("listo_para_alta", horasAntes(25), ahora)).toBe(
      "listo_para_alta_prolongado",
    );
    expect(alertaTiempoEnEstado("en_evolucion", horasAntes(73), ahora)).toBe(
      "en_evolucion_prolongado",
    );
    expect(alertaTiempoEnEstado("programado", horasAntes(500), ahora)).toBeNull();
  });
  it("estancia prolongada > 7 días y días-cama perdidos", () => {
    expect(estanciaProlongada(7)).toBe(false);
    expect(estanciaProlongada(8)).toBe(true);
    expect(diasCamaPerdidos(36)).toBe(1.5);
    expect(diasCamaPerdidos(null)).toBe(0);
  });
});

describe("TSH (cortes del 29-nov)", () => {
  const t = (valor: number) =>
    alertasLaboratorio({ tsh: { valor } }).map((a) => [a.clave, a.nivel]);
  it("0.4–4.5 normal; > 4.5 hasta 10 y < 0.4 amarillo; > 10 rojo", () => {
    expect(t(0.4)).toEqual([]);
    expect(t(4.5)).toEqual([]);
    expect(t(4.6)).toEqual([["tsh_elevada", "amarillo"]]);
    expect(t(10)).toEqual([["tsh_elevada", "amarillo"]]);
    expect(t(10.1)).toEqual([["tsh_critica", "rojo"]]);
    expect(t(0.3)).toEqual([["tsh_baja", "amarillo"]]);
  });
});

describe("decisiones del 29-nov", () => {
  it("protocolo sugerido por vía; sin respuesta vale la sugerencia o sí; posquirúrgico nunca", () => {
    expect(protocoloSugerido("urgencias")).toBe(true);
    expect(protocoloSugerido("consulta_externa")).toBe(false);
    expect(protocoloSugerido("otro_servicio")).toBeNull();
    expect(requiereProtocolo("otro_servicio", undefined)).toBe(true);
    expect(requiereProtocolo("consulta_externa", undefined)).toBe(false);
    expect(requiereProtocolo("consulta_externa", true)).toBe(true);
    expect(requiereProtocolo("posquirurgico", true)).toBe(false);
  });
  it("listas por prefijo CIE-10: cirugía mayor y ambulancia", () => {
    expect(cie10EnLista("S72.0", ["S72"])).toBe(true);
    expect(cie10EnLista("s820", ["S82.0"])).toBe(true);
    expect(cie10EnLista("S82.6", ["S82.1", "S82.2"])).toBe(false);
    expect(diagnosticoHbControl("S82.2")).toBe(true);
    expect(diagnosticoHbControl("S42.0")).toBe(false);
    expect(ambulanciaSugerida("M51.1")).toBe(true);
    expect(ambulanciaSugerida("S62.0")).toBe(false);
    expect(ambulanciaSugerida(null)).toBe(false);
  });
  it("en evolución y alta demorada exigen motivo", () => {
    expect(motivoRequerido("en_evolucion")).toBe(true);
    expect(motivoRequerido("alta_demorada")).toBe(true);
    expect(motivoRequerido("listo_para_alta")).toBe(false);
  });
  it("avisos a la programación: Hb < 10 y las recomendaciones escritas (0450)", () => {
    expect(
      avisosProgramacion(9.5, {
        vpo: { resultado: "apto" },
        vpa: { resultado: "apto_con_recomendaciones", nota: "Con monitoreo invasivo" },
      }),
    ).toEqual([
      "La última hemoglobina registrada es menor de 10. Actualice el dato; riesgo alto de suspensión.",
      "VPA con recomendaciones: Con monitoreo invasivo",
    ]);
    // Las de antes de 0450 sin texto: se dice, no se inventa.
    expect(
      avisosProgramacion(12, { vpo: { resultado: "apto_con_recomendaciones", riesgo: "ASA III" } }),
    ).toEqual(["VPO con recomendaciones: sin texto capturado"]);
    // Mismos textos que app.avisos_de (076, 450)
    expect(
      avisosProgramacion(12, {
        vpo: { resultado: "apto_con_recomendaciones", nota: "Corregir Hb antes de cirugía" },
        vpa: { resultado: "no_apto", nota: "TSH elevada; control tiroideo" },
      }),
    ).toEqual([
      "VPO con recomendaciones: Corregir Hb antes de cirugía",
      "VPA no apto: TSH elevada; control tiroideo",
    ]);
    expect(
      avisosProgramacion(12, { vpo: { resultado: "apto" }, vpa: { resultado: "no_apto" } }),
    ).toEqual(["VPA no apto"]);
  });
  it("posquirúrgico: tratante = cirujano, o el titular suplido (distinto del cirujano)", () => {
    expect(tratantePosquirurgico({ cirujanoId: "m1", suplido: false, titularId: null })).toEqual({
      tratanteId: "m1",
      suplencia: null,
    });
    expect(
      tratantePosquirurgico({
        cirujanoId: "m1",
        suplido: false,
        titularId: null,
        indicadoId: "m2",
      }),
    ).toEqual({
      tratanteId: "m2",
      suplencia: null,
    });
    // Quien operó no puede ser tratante (1242): hay que indicar a otro; con suplencia, el titular.
    const jefe = { cirujanoId: "j1", cirujanoPuedeSerTratante: false };
    expect(tratantePosquirurgico({ ...jefe, suplido: false, titularId: null })).toEqual({
      error: "Quien lo operó no puede ser su médico tratante: elige a un médico de base",
    });
    expect(
      tratantePosquirurgico({ ...jefe, suplido: false, titularId: null, indicadoId: "m2" }),
    ).toEqual({ tratanteId: "m2", suplencia: null });
    expect(tratantePosquirurgico({ ...jefe, suplido: true, titularId: "m3" })).toEqual({
      tratanteId: "m3",
      suplencia: { cirujanoId: "j1", titularId: "m3" },
    });
    expect(tratantePosquirurgico({ cirujanoId: "m2", suplido: true, titularId: "m3" })).toEqual({
      tratanteId: "m3",
      suplencia: { cirujanoId: "m2", titularId: "m3" },
    });
    expect(tratantePosquirurgico({ cirujanoId: "m2", suplido: true, titularId: "m2" })).toEqual({
      error: "El titular y el cirujano que lo suplió deben ser distintos",
    });
    expect(
      tratantePosquirurgico({ cirujanoId: "m2", suplido: true, titularId: null }),
    ).toHaveProperty("error");
    expect(textoSuplencia({ cirujano: "Dr. Prueba M2", titular: "Dr. Prueba M3" })).toBe(
      "Operó Dr. Prueba M2 en suplencia de Dr. Prueba M3",
    );
    expect(textoSuplencia(null)).toBeNull();
  });
});

describe("ronda 2", () => {
  it("tratante al ingresar según el modo (mismos casos que 076)", () => {
    const base = { quienIngresaEsMedicoDeBase: true, tieneCama: false, via: "urgencias" as const };
    expect(tratanteAlIngresar("quien_ingresa", base)).toBe("quien_ingresa");
    expect(
      tratanteAlIngresar("quien_ingresa", { ...base, quienIngresaEsMedicoDeBase: false }),
    ).toBe("rol");
    expect(tratanteAlIngresar("rol_al_ingresar", base)).toBe("rol");
    expect(tratanteAlIngresar("rol_al_asignar_cama", base)).toBe("temporal");
    expect(tratanteAlIngresar("rol_al_asignar_cama", { ...base, tieneCama: true })).toBe("rol");
    expect(tratanteAlIngresar("rol_al_asignar_cama", { ...base, via: "otro_servicio" })).toBe(
      "rol",
    );
  });
  it("sin actualizar hoy: otro servicio, o en evolución desde antes de la guardia", () => {
    const guardia = horasAntes(3);
    const f = {
      estado: "en_evolucion" as const,
      estado_desde: horasAntes(30),
      manejo_conjunto: null,
    };
    expect(faltaActualizacionHoy(f, guardia)).toBe(true);
    expect(faltaActualizacionHoy({ ...f, actualizacion: { hoy: true } }, guardia)).toBe(false);
    expect(faltaActualizacionHoy({ ...f, estado_desde: horasAntes(1) }, guardia)).toBe(false);
    expect(faltaActualizacionHoy({ ...f, estado: "listo_para_alta" }, guardia)).toBe(false);
    expect(
      faltaActualizacionHoy(
        { ...f, estado: "listo_para_alta", manejo_conjunto: { servicio: "Medicina interna" } },
        guardia,
      ),
    ).toBe(true);
  });
  it("anulable mientras no venza el plazo", () => {
    expect(anulableAun(new Date(ahora.getTime() + 60_000).toISOString(), ahora)).toBe(true);
    expect(anulableAun(horasAntes(1), ahora)).toBe(false);
    expect(anulableAun(null, ahora)).toBe(false);
  });
});

describe("reloj de cadera desde la llegada a urgencias (decisión del 1 dic)", () => {
  const meta = { nombre: "Fractura de cadera", horas_amarillo: 24, horas_rojo: 48 };
  it("espera 30 h en urgencias y sube a piso: conserva su reloj (no se reinicia)", () => {
    // Llegó hace 32 h, ingresó (sin cama) hace 32 h, subió a piso hace 2 h.
    const fila = { ingreso_en: horasAntes(32), llegada_urgencias: horasAntes(32) };
    expect(inicioRelojMeta(fila)).toBe(fila.llegada_urgencias);
    expect(relojMeta(meta, inicioRelojMeta(fila), ahora)).toMatchObject({
      nivel: "amarillo",
      horas: 32,
    });
  });
  it("llegó antes del ingreso: cuenta desde la llegada", () => {
    const fila = { ingreso_en: horasAntes(10), llegada_urgencias: horasAntes(40) };
    expect(relojMeta(meta, inicioRelojMeta(fila), ahora)?.horas).toBe(40);
  });
  it("sin espera en urgencias, desde el ingreso como antes", () => {
    expect(inicioRelojMeta({ ingreso_en: horasAntes(5), llegada_urgencias: null })).toBe(
      horasAntes(5),
    );
    expect(inicioRelojMeta({ ingreso_en: horasAntes(5) })).toBe(horasAntes(5));
    // Una espera que empezó después del ingreso (no es la llegada) no cuenta.
    expect(inicioRelojMeta({ ingreso_en: horasAntes(5), llegada_urgencias: horasAntes(1) })).toBe(
      horasAntes(5),
    );
  });
});
