/**
 * Reglas puras del censo (especificación §6, §7, §12, §16 y decisiones del 28-nov-2026).
 * Las que también decide la base (valoraciones requeridas, alertas de Hb posquirúrgica)
 * repiten exactamente la regla de 0041/0042.
 */
import { CONFIG_CENSO_FABRICA, limitesGlucosa, type ConfigCenso } from "./config";
import { avisoGlucosa, bandaGlucosa } from "../glucosa";
import type {
  ContextoLaboratorio,
  EstadoEstancia,
  EstadoVisible,
  EstudioLab,
  LabsVigentes,
  ViaIngreso,
} from "./tipos";

const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;
const ms = (iso: string | Date) => (typeof iso === "string" ? Date.parse(iso) : iso.getTime());

// ── Cama ───────────────────────────────────────────────────────────────────────
/**
 * ¿La cama del paciente es de otro servicio? (0151: `cama_ajena`; antes de 0151, la vía "de otro
 * servicio"). Esas camas no son del catálogo de Ortopedia ni cuentan en su ocupación.
 */
export function camaAjena(f: { cama_ajena?: boolean | null; via_ingreso: ViaIngreso }): boolean {
  return f.cama_ajena ?? f.via_ingreso === "otro_servicio";
}

// ── Valoraciones (§7) ──────────────────────────────────────────────────────────
/**
 * VPO (medicina interna): más de `edad_valoracion` años (de fábrica 45) o alguna enfermedad
 * crónica. Ángel, 5 dic: «todos los pacientes arriba de 45 años requieren valoración por medicina
 * interna, así como todos los pacientes, aunque sean jóvenes, con alguna enfermedad crónica».
 */
export function requiereVpo(
  edad: number,
  comorbilidades: readonly string[],
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): boolean {
  return edad > cfg.edad_valoracion || comorbilidades.length > 0;
}

/**
 * Las valoraciones que pide el protocolo prequirúrgico (espejo exacto de
 * app.valoraciones_del_protocolo, 0598). La VPA (preanestésica) va SIEMPRE: «Todos los pacientes,
 * ya sean enfermos, no enfermos, mayores de 45 o no, van a requerir valoración preanestésica»
 * (Ángel, 5 dic). La VPO, solo con `requiereVpo`. Quien no está en protocolo (manejo médico,
 * posquirúrgico) no pide ninguna: eso lo decide quien llama.
 */
export function valoracionesDelProtocolo(
  edad: number,
  comorbilidades: readonly string[],
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): ("vpo" | "vpa")[] {
  return requiereVpo(edad, comorbilidades, cfg) ? ["vpo", "vpa"] : ["vpa"];
}

/** Enfermedad tiroidea sin TSH → pendiente "tomar TSH". */
export function requiereTsh(comorbilidades: readonly string[], tsh: number | null): boolean {
  return comorbilidades.includes("tiroides") && tsh === null;
}

// ── Alertas de laboratorio (§6) ────────────────────────────────────────────────
export type NivelAlerta = "amarillo" | "rojo" | "urgente";

export interface AlertaLab {
  clave:
    | "hb_baja"
    | "hb_posquirurgica_baja"
    | "valorar_transfusion"
    | "tp_prolongado"
    | "plaquetas_bajas"
    | "glucosa_no_operable"
    | "glucosa_alerta"
    | "hipoglucemia"
    | "tsh_elevada"
    | "tsh_baja"
    | "tsh_critica";
  estudio: EstudioLab;
  nivel: NivelAlerta;
  texto: string;
}

/**
 * Qué se pinta y qué se avisa con los laboratorios vigentes. Solo referencia; nunca bloquea.
 * - Hb < 10: rojo (posquirúrgica: rojo + un solo aviso breve, que manda la base).
 * - Hb < 8 (corte de transfusión del servicio), en cualquier contexto: "valorar transfusión"
 *   (urgente; Ángel, 11 dic: al tratante y al jefe, uno por laboratorio, 0961).
 * - TP > 15 s, plaquetas < 150,000: rojo.
 * - Glucosa en tres bandas (Ángel, 9 dic; `glucosa.ts`): > 190 rojo (descontrol metabólico, no
 *   operable); 126–190 amarillo (alerta, no bloquea); 60–125 normal; < 60 rojo (hipoglucemia).
 * - TSH (cortes del 29-nov-2026): > 10 rojo ("probable hipotiroidismo sin control; valorar antes
 *   de programar"); > 4.5 o < 0.4 amarillo; 0.4–4.5 normal.
 */
export function alertasLaboratorio(
  labs: Partial<Record<EstudioLab, { valor: number; contexto?: ContextoLaboratorio } | null>>,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): AlertaLab[] {
  const alertas: AlertaLab[] = [];
  const hb = labs.hb;
  if (hb && hb.valor < cfg.hb_baja) {
    const posq = hb.contexto === "posquirurgico";
    alertas.push({
      clave: posq ? "hb_posquirurgica_baja" : "hb_baja",
      estudio: "hb",
      nivel: "rojo",
      texto: `${posq ? "Hb posquirúrgica" : "Hb"} menor de ${cfg.hb_baja} g/dL`,
    });
    if (hb.valor < cfg.hb_transfusion) {
      alertas.push({
        clave: "valorar_transfusion",
        estudio: "hb",
        nivel: "urgente",
        texto: "Valorar transfusión",
      });
    }
  }
  if (labs.tp && labs.tp.valor > cfg.tp_prolongado_seg) {
    alertas.push({
      clave: "tp_prolongado",
      estudio: "tp",
      nivel: "rojo",
      texto: `TP mayor de ${cfg.tp_prolongado_seg} s`,
    });
  }
  if (labs.plaquetas && labs.plaquetas.valor < cfg.plaquetas_bajas) {
    alertas.push({
      clave: "plaquetas_bajas",
      estudio: "plaquetas",
      nivel: "rojo",
      texto: `Plaquetas menores de ${cfg.plaquetas_bajas.toLocaleString("en-US")}`,
    });
  }
  if (labs.glucosa) {
    const l = limitesGlucosa(cfg);
    const banda = bandaGlucosa(labs.glucosa.valor, l);
    const texto = avisoGlucosa(labs.glucosa.valor, l);
    if (banda !== "normal" && texto)
      alertas.push({
        clave:
          banda === "descontrol"
            ? "glucosa_no_operable"
            : banda === "alerta"
              ? "glucosa_alerta"
              : "hipoglucemia",
        estudio: "glucosa",
        nivel: banda === "alerta" ? "amarillo" : "rojo",
        texto,
      });
  }
  const tsh = labs.tsh?.valor;
  if (tsh !== undefined) {
    if (tsh > cfg.tsh_critica) {
      alertas.push({
        clave: "tsh_critica",
        estudio: "tsh",
        nivel: "rojo",
        texto: "TSH elevada · Probable hipotiroidismo sin control · Valorar antes de programar",
      });
    } else if (tsh > cfg.tsh_alta) {
      alertas.push({
        clave: "tsh_elevada",
        estudio: "tsh",
        nivel: "amarillo",
        texto: "TSH elevada",
      });
    } else if (tsh < cfg.tsh_baja) {
      alertas.push({ clave: "tsh_baja", estudio: "tsh", nivel: "amarillo", texto: "TSH baja" });
    }
  }
  return alertas;
}

/** ¿Ese valor se pinta en rojo? */
export function labEnRojo(
  estudio: EstudioLab,
  valor: number,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): boolean {
  switch (estudio) {
    case "hb":
      return valor < cfg.hb_baja;
    case "tp":
      return valor > cfg.tp_prolongado_seg;
    case "plaquetas":
      return valor < cfg.plaquetas_bajas;
    case "glucosa": {
      const b = bandaGlucosa(valor, limitesGlucosa(cfg));
      return b === "descontrol" || b === "hipoglucemia";
    }
    case "tsh":
      return valor > cfg.tsh_critica;
  }
}

/**
 * Aviso NO bloqueante al programar (decisión del 28-nov-2026): última Hb < 10.
 * null si no aplica (sin Hb no se avisa: el semáforo ya dice "falta hemoglobina").
 */
export function avisoHbAlProgramar(
  hbUltima: number | null,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): string | null {
  if (hbUltima === null || hbUltima >= cfg.hb_baja) return null;
  return `La última hemoglobina registrada es menor de ${cfg.hb_baja}. Actualice el dato; riesgo alto de suspensión.`;
}

/**
 * Sugerir Hb posquirúrgica ("laboratorios de control"): cirugía mayor (huesos largos o grandes:
 * `cat_procedimientos.hb_control` o el CIE-10 en `hb_control_cie10`) O sangrado transquirúrgico
 * > 100 ml, y sin Hb tomada después de la cirugía. La misma regla que devuelve
 * app.fn_salida_operado como `sugerir_hb`.
 */
export function sugerirHbPosquirurgica(
  cirugia: { sangradoMl: number | null; mayor: boolean; fin: string | null },
  labs: Pick<LabsVigentes, "hb">,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): boolean {
  const porSangrado =
    cirugia.sangradoMl !== null && cirugia.sangradoMl > cfg.sangrado_sugiere_hb_ml;
  if (!cirugia.mayor && !porSangrado) return false;
  const finCirugia = cirugia.fin;
  const hb = labs.hb;
  if (!hb) return true;
  return finCirugia !== null && ms(hb.tomado_en) < ms(finCirugia);
}

// ── Reloj de meta (cadera) desde la llegada a urgencias (§16; decisión del 1 dic) ──
/**
 * Desde cuándo corre el reloj: la llegada a urgencias (la hora capturada para la espera de cama,
 * 0193–0194) o, si no esperó en urgencias, el ingreso. Único punto de verdad: al subir a piso la
 * espera se cierra pero la llegada se conserva, así que el reloj no se reinicia.
 */
export function inicioRelojMeta(f: {
  ingreso_en: string;
  llegada_urgencias?: string | null;
}): string {
  const l = f.llegada_urgencias;
  return l && ms(l) < ms(f.ingreso_en) + 2 * 60_000 ? l : f.ingreso_en;
}

export interface Meta {
  nombre: string;
  horas_amarillo: number;
  horas_rojo: number;
}

export interface RelojMeta {
  nombre: string;
  horas: number;
  nivel: "verde" | "amarillo" | "rojo";
  /** El reloj se detiene al entrar a quirófano. */
  detenido: boolean;
}

/**
 * Horas desde `inicio` (ver `inicioRelojMeta`: llegada a urgencias o ingreso) hasta la entrada a
 * quirófano (o hasta ahora). Amarillo a las 24 h y rojo a las 48 h de fábrica (metas_tiempo).
 */
export function relojMeta(
  meta: Meta | null,
  ingresoEn: string,
  ahora: Date,
  entradaQuirofano: string | null = null,
): RelojMeta | null {
  if (!meta) return null;
  const fin = entradaQuirofano ? ms(entradaQuirofano) : ahora.getTime();
  const horas = Math.max(0, (fin - ms(ingresoEn)) / HORA_MS);
  const nivel =
    horas >= Number(meta.horas_rojo)
      ? "rojo"
      : horas >= Number(meta.horas_amarillo)
        ? "amarillo"
        : "verde";
  return {
    nombre: meta.nombre,
    horas: Math.floor(horas * 10) / 10,
    nivel,
    detenido: entradaQuirofano !== null,
  };
}

// ── Estado efectivo y alertas de tiempo (§16) ──────────────────────────────────
/**
 * La tarea programada pasa las prealtas vencidas cada 15 min; mientras tanto, la vista ya
 * muestra "listo para alta" si se cumplieron las 24 h.
 */
export function estadoEfectivo(
  estado: EstadoEstancia,
  prealtaHasta: string | null,
  ahora: Date,
  /**
   * Semáforo calculado al leer y si el estado se fijó a mano: "listo para programar" deducido con
   * el semáforo ya no verde (p. ej. vencieron los laboratorios, 0155) se ve "recién ingresado"
   * aunque la sincronización aún no lo haya guardado (igual que app.estado_derivado).
   */
  semaforo?: { color: string } | null,
  manual?: boolean | null,
  /**
   * El juicio del protocolo calculado al leer (app.protocolo_juicio, 0640): el mismo juez que
   * guarda el estado. Con él, «Listo para programar» ⇔ sin motivos, en los dos sentidos.
   */
  protocolo?: { listo: boolean; requiere?: boolean } | null,
): EstadoEstancia {
  if (estado === "prealta" && prealtaHasta && ms(prealtaHasta) <= ahora.getTime()) {
    return "listo_para_alta";
  }
  if (
    protocolo &&
    protocolo.requiere !== false &&
    !manual &&
    (estado === "recien_ingresado" || estado === "listo_para_programar")
  ) {
    return protocolo.listo ? "listo_para_programar" : "recien_ingresado";
  }
  if (estado === "listo_para_programar" && !manual && semaforo && semaforo.color !== "verde") {
    return "recien_ingresado";
  }
  return estado;
}

/**
 * «Completar protocolo» (Ángel, 3 y 4 dic): el estado guardado `recien_ingresado` (protocolo
 * incompleto) se ve siempre «Completar protocolo» (`en_protocolo`). «Recién ingresado» ya no es un
 * estado: es la MARCA del corte de guardia (lo que resta de su día de guardia más el siguiente;
 * `esRecienIngresado`, dominio/corte-guardia.ts) y convive con el estado real, así que el mismo
 * nombre no dice dos cosas. Antes se veía «Recién ingresado» las primeras `recien_ingresado_horas`
 * (0420); esa regla queda sin uso. Con el protocolo completo la base ya lo pasó a «Listo para
 * programar»: aquí solo cambia lo que se ve. Recibe el estado ya efectivo.
 */
export function estadoVisible(efectivo: EstadoEstancia): EstadoVisible {
  return efectivo === "recien_ingresado" ? "en_protocolo" : efectivo;
}

/**
 * Alta demorada automática (Ángel, 3 dic: «cuando pongan listo para alta, y ese listo para alta
 * dura más de 24 horas, eso prácticamente es una alta demorada»): un listo para alta por más de
 * `alerta_listo_alta_dias` (de fábrica 1 día) sin egresar se ve «Alta demorada». La prealta vencida
 * es listo para alta desde que venció. No se guarda (igual que app.estado_vigente, 0422); la causa
 * se anota aparte («¿Por qué no se ha ido?»).
 */
export function altaDemoradaDesde(
  f: { estado: EstadoEstancia; estado_desde: string; prealta_hasta: string | null },
  ahora: Date,
  horasDemora: number = CONFIG_CENSO_FABRICA.alerta_listo_alta_dias * 24,
): Date | null {
  const listoDesde =
    f.estado === "listo_para_alta"
      ? ms(f.estado_desde)
      : f.estado === "prealta" && f.prealta_hasta && ms(f.prealta_hasta) <= ahora.getTime()
        ? ms(f.prealta_hasta)
        : null;
  if (listoDesde === null) return null;
  const limite = listoDesde + horasDemora * HORA_MS;
  return limite <= ahora.getTime() ? new Date(limite) : null;
}

type ValoracionesVigentes = {
  vpo?: { resultado: string } | null;
  vpa?: { resultado: string } | null;
} | null;

/** Las valoraciones vigentes «No apto»: «VPO», «VPA» o «VPO y VPA»; null si ninguna. */
export function noAptoVigente(v: ValoracionesVigentes | undefined): string | null {
  const t = (["vpo", "vpa"] as const).filter((k) => v?.[k]?.resultado === "no_apto");
  return t.length ? t.map((k) => k.toUpperCase()).join(" y ") : null;
}

/** Estados de antes de operarse que un «No apto» vuelve «En evolución». */
const ANTES_DE_OPERARSE: readonly EstadoVisible[] = [
  "recien_ingresado",
  "en_protocolo",
  "listo_para_programar",
  "en_evolucion",
];

/**
 * Estado de una fila del censo como se ve (una sola regla para todas las vistas): el efectivo,
 * la alta demorada automática y «Completar protocolo». Con una valoración vigente «No apto», el
 * paciente que espera operarse está «En evolución · no apto (VPO)» (entrega 3, decisión del 3 dic):
 * se deduce al leer y vuelve solo cuando la revaloran apta.
 */
export function estadoDelPaciente(
  f: {
    estado: EstadoEstancia;
    prealta_hasta: string | null;
    ingreso_en: string;
    estado_desde: string;
    semaforo?: { color: string; urgencia?: unknown } | null;
    estado_manual?: boolean | null;
    valoraciones?: ValoracionesVigentes;
    protocolo?: { listo: boolean; requiere?: boolean } | null;
  },
  ahora: Date,
  horasDemora: number = CONFIG_CENSO_FABRICA.alerta_listo_alta_dias * 24,
): EstadoVisible {
  if (altaDemoradaDesde(f, ahora, horasDemora)) return "alta_demorada";
  const visible = estadoVisible(
    estadoEfectivo(f.estado, f.prealta_hasta, ahora, f.semaforo, f.estado_manual, f.protocolo),
  );
  // «Se opera aceptando el riesgo» (0467): la jefatura decidió; ya no está en evolución.
  if (noAptoVigente(f.valoraciones) && !f.semaforo?.urgencia && ANTES_DE_OPERARSE.includes(visible))
    return "en_evolucion";
  return visible;
}

/**
 * El motivo que acompaña al estado a la vista: «no apto (VPO)» si el «En evolución» viene de una
 * valoración no apta; si no, el guardado, solo cuando el estado a la vista es el guardado.
 */
export function motivoDelEstado(p: {
  estado: EstadoEstancia;
  estadoEfectivo: EstadoVisible;
  estado_motivo?: string | null;
  valoraciones?: ValoracionesVigentes;
}): string | null {
  const noApto = noAptoVigente(p.valoraciones);
  if (noApto && p.estadoEfectivo === "en_evolucion" && p.estado !== "en_evolucion")
    return `no apto (${noApto})`;
  return p.estadoEfectivo === p.estado ? (p.estado_motivo ?? null) : null;
}

/** El estado que la base guarda detrás del visible («Completar protocolo» es un recién ingresado). */
export function estadoGuardado(e: EstadoVisible): EstadoEstancia {
  return e === "en_protocolo" ? "recien_ingresado" : e;
}

export type AlertaTiempo = "listo_para_alta_prolongado" | "en_evolucion_prolongado";

/** Parpadeo por demasiados días en "listo para alta" (> 1) o "en evolución" (> 3). */
export function alertaTiempoEnEstado(
  estado: EstadoVisible,
  estadoDesde: string,
  ahora: Date,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): AlertaTiempo | null {
  const dias = (ahora.getTime() - ms(estadoDesde)) / DIA_MS;
  if (estado === "listo_para_alta" && dias > cfg.alerta_listo_alta_dias) {
    return "listo_para_alta_prolongado";
  }
  if (estado === "en_evolucion" && dias > cfg.alerta_en_evolucion_dias) {
    return "en_evolucion_prolongado";
  }
  return null;
}

/** Estancia resaltada: más de 7 días naturales. */
export function estanciaProlongada(dias: number, cfg: ConfigCenso = CONFIG_CENSO_FABRICA): boolean {
  return dias > cfg.estancia_prolongada_dias;
}

/** Días-cama perdidos por alta demorada (días, con un decimal). */
export function diasCamaPerdidos(horasAltaDemorada: number | null): number {
  return horasAltaDemorada ? Math.round((horasAltaDemorada / 24) * 10) / 10 : 0;
}

// ── Decisiones del 29-nov-2026 ─────────────────────────────────────────────────
/**
 * ¿Requiere protocolo prequirúrgico? Valor sugerido por vía (lo confirma el médico con un
 * toque): urgencias sí; consulta externa no; de otro servicio se pregunta (null; sin respuesta
 * vale sí); posquirúrgico nunca. Igual que app.protocolo_sugerido.
 */
export function protocoloSugerido(via: ViaIngreso): boolean | null {
  switch (via) {
    case "urgencias":
      return true;
    case "consulta_externa":
    case "posquirurgico":
      return false;
    case "otro_servicio":
      return null;
  }
}

/** Lo que vale la respuesta: la del médico, si no la sugerencia, si no sí. Posquirúrgico: no. */
export function requiereProtocolo(via: ViaIngreso, respuesta: boolean | null | undefined): boolean {
  if (via === "posquirurgico") return false;
  return respuesta ?? protocoloSugerido(via) ?? true;
}

/** ¿El CIE-10 empieza con alguno de los prefijos? (igual que app.cie10_en_lista) */
export function cie10EnLista(
  cie10: string | null | undefined,
  prefijos: readonly string[],
): boolean {
  if (!cie10) return false;
  const c = cie10.toUpperCase().replace(/\./g, "");
  return prefijos.some((p) => c.startsWith(p.toUpperCase().replace(/\./g, "")));
}

/** Ambulancia sugerida al egreso por diagnóstico (cadera, fémur, huesos largos, pelvis, columna, hernia discal). */
export function ambulanciaSugerida(
  cie10: string | null | undefined,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): boolean {
  return cie10EnLista(cie10, cfg.ambulancia_cie10);
}

/** ¿El diagnóstico es de cirugía mayor por CIE-10? (la otra mitad es la bandera del procedimiento) */
export function diagnosticoHbControl(
  cie10: string | null | undefined,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): boolean {
  return cie10EnLista(cie10, cfg.hb_control_cie10);
}

/** "En evolución" exige motivo (entrevista del 29-nov), en el cambio manual y en la salida. */
export function motivoRequerido(estado: EstadoEstancia): boolean {
  return estado === "en_evolucion" || estado === "alta_demorada";
}

/**
 * Avisos que viajan a la programación (no bloquean; igual que app.avisos_de, 0450): Hb < 10, y por
 * valoración: «Apto con recomendaciones» → "VPO con recomendaciones: <texto>" (o «sin texto
 * capturado»); "no apto" → "VPO no apto: <motivo>". El «Apto» va sin texto.
 */
export function avisosProgramacion(
  hbUltima: number | null,
  valoraciones: Partial<
    Record<
      "vpo" | "vpa",
      { resultado: string; nota?: string | null; riesgo?: string | null } | null
    >
  >,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): string[] {
  const avisos: string[] = [];
  const hb = avisoHbAlProgramar(hbUltima, cfg);
  if (hb) avisos.push(hb);
  for (const tipo of ["vpo", "vpa"] as const) {
    const v = valoraciones[tipo];
    const t = tipo.toUpperCase();
    const comentario = v?.nota?.trim() || null;
    if (v?.resultado === "apto_con_recomendaciones") {
      avisos.push(`${t} con recomendaciones: ${comentario ?? "sin texto capturado"}`);
    } else if (v?.resultado === "no_apto") {
      avisos.push(`${t} no apto${comentario ? `: ${comentario}` : ""}`);
    }
  }
  return avisos;
}

/** "Operó Dr. X en suplencia de Dr. Y". */
export function textoSuplencia(
  s: { cirujano: string | null; titular: string | null } | null,
): string | null {
  if (!s) return null;
  return `Operó ${s.cirujano ?? "otro médico"} en suplencia de ${s.titular ?? "el titular"}`;
}

/**
 * Médico tratante del posquirúrgico (decisión del 29-nov, igual que app.fn_ingresar_paciente):
 * con suplencia, el titular (distinto del cirujano); si no, el indicado o el cirujano, que si no
 * puede ser tratante (no es médico de base activo) obliga a indicar a otro (1242). El rol nunca avanza. Devuelve el error en español si la combinación no vale.
 */
export function tratantePosquirurgico(e: {
  cirujanoId: string | null;
  suplido: boolean;
  titularId: string | null;
  indicadoId?: string | null;
  /** ¿Es médico de base activo? Por omisión, sí. */
  cirujanoPuedeSerTratante?: boolean;
}):
  | { tratanteId: string | null; suplencia: { cirujanoId: string; titularId: string } | null }
  | { error: string } {
  if (e.suplido) {
    if (!e.titularId)
      return { error: "Indica el médico tratante titular al que suplió el cirujano" };
    if (!e.cirujanoId) return { error: "Falta el cirujano que operó en suplencia" };
    if (e.titularId === e.cirujanoId)
      return { error: "El titular y el cirujano que lo suplió deben ser distintos" };
    return {
      tratanteId: e.titularId,
      suplencia: { cirujanoId: e.cirujanoId, titularId: e.titularId },
    };
  }
  if (!e.indicadoId && e.cirujanoId && e.cirujanoPuedeSerTratante === false)
    return { error: "Quien lo operó no puede ser su médico tratante: elige a un médico de base" };
  return { tratanteId: e.indicadoId ?? e.cirujanoId ?? null, suplencia: null };
}

// ── Ronda 2 (29-nov, noche) ─────────────────────────────────────────────────────
/**
 * Cómo queda el tratante de un ingreso que no es posquirúrgico ni consulta externa, aunque sea
 * reingreso (igual que app.fn_ingresar_paciente, 0074 y 0440):
 * - quien_ingresa: el médico de base que ingresa ("quien_ingresa"); si no lo es, por rol ahora;
 * - rol_al_asignar_cama: sin cama (y no de otro servicio) → temporal (quien ingresa) y el rol
 *   avanza al asignar cama; con cama → por rol ahora;
 * - rol_al_ingresar: por rol ahora.
 */
export function tratanteAlIngresar(
  modo: string,
  e: { quienIngresaEsMedicoDeBase: boolean; tieneCama: boolean; via: ViaIngreso },
): "quien_ingresa" | "rol" | "temporal" {
  if (modo === "rol_al_ingresar") return "rol";
  if (modo === "rol_al_asignar_cama") {
    return !e.tieneCama && e.via !== "otro_servicio" ? "temporal" : "rol";
  }
  return e.quienIngresaEsMedicoDeBase ? "quien_ingresa" : "rol";
}

/**
 * ¿Le falta la actualización de hoy? En manejo conjunto sin la de hoy (la marca la pide cada
 * guardia, como la pedía el pendiente «a cargo», 0557), o en evolución desde antes de que empezara
 * la guardia sin la de hoy (igual que "sin_actualizar_hoy" de app.hoy_en_el_piso).
 */
export function faltaActualizacionHoy(
  f: {
    estado: EstadoEstancia;
    estado_desde: string;
    manejo_conjunto?: unknown;
    actualizacion?: { hoy: boolean } | null;
  },
  guardiaDesde: string,
): boolean {
  if (f.actualizacion?.hoy) return false;
  if (f.manejo_conjunto) return true;
  return f.estado === "en_evolucion" && ms(f.estado_desde) < ms(guardiaDesde);
}

/** ¿Todavía se puede anular el ingreso? (la base vuelve a comprobarlo, con quién lo pide). */
export function anulableAun(anulableHasta: string | null | undefined, ahora: Date): boolean {
  return !!anulableHasta && ms(anulableHasta) > ahora.getTime();
}
