/**
 * Lo que la base dice que le falta al protocolo (app.protocolo_juicio, 0640), listo para
 * mostrarse: cada motivo con su número («Hb 9.1, menor de 10») y su acceso directo.
 *
 * Un solo juez: «Completar protocolo» nunca dice «completo» si la base no lo dice. El embudo sigue
 * recorriendo lo que se puede capturar (laboratorios que faltan, ECG, tele, VPO, VPA); lo que no se
 * captura ahí (un valor fuera de rango, «Grave», una valoración «No apto», lo que detiene a
 * «Programar», el estado puesto a mano) se dice con su motivo y a dónde ir.
 *
 * FALTA y AVISO (Ángel, 6 dic): una analítica presente pero fuera de rango AVISA y no bloquea
 * («tienen el protocolo completo pero con analíticas anormales»). Sigue faltando lo no hecho o
 * vencido, la VPO/VPA «no apto» y «grave» (como hoy). La lista de lo que es aviso es UNA: `AVISOS_DEL_PROTOCOLO`,
 * espejo de app.protocolo_es_aviso (0640). Mover un motivo de lado es cambiar esa lista (y la de la
 * base) con su prueba.
 *
 * Ángel cambió eso el 11 dic para dos valores (0960): la Hb menor de 10 (corte `hb_baja`) y la
 * glucosa mayor del corte de descontrol DETIENEN (`GRAVES_DEL_PROTOCOLO`, espejo de
 * app.protocolo_es_grave), con su número, hasta que llega un valor corregido o el jefe o un médico de
 * base eligen «Programar de todos modos».
 */
import { CONFIG_CENSO_FABRICA, type ConfigCenso } from "./config";
import type { FilaCenso, JuicioProtocolo, MotivoProtocolo } from "./fila";

/** Las claves que el semáforo calcula: el resumen del embudo ya predice cómo quedan. */
const DEL_SEMAFORO = new Set([
  "grave",
  "hb_baja",
  "glucosa_alta",
  "tsh_critica",
  "vpo_no_apto",
  "vpa_no_apto",
  "falta_hb",
  "falta_tp",
  "tp_prolongado",
  "falta_plaquetas",
  "plaquetas_bajas",
  "falta_glucosa",
  "falta_tsh",
  "tsh_elevada",
  "tsh_baja",
  "labs_vencidos",
  "falta_ecg",
  "falta_rx_lesion",
  "falta_rx_torax",
  "falta_vpo",
  "falta_vpa",
]);

/**
 * Analíticas fuera de rango: AVISAN, no bloquean (Ángel, 6 dic). Espejo exacto de
 * app.protocolo_es_aviso. «Grave» y VPO/VPA «no apto» no están: detienen el camino normal. La
 * Hb menor de 10 y la glucosa no operable salieron de aquí el 11 dic (0960): ahora detienen.
 */
export const AVISOS_DEL_PROTOCOLO: ReadonlySet<string> = new Set([
  "tp_prolongado",
  "plaquetas_bajas",
  "tsh_elevada",
  "tsh_baja",
  "tsh_critica",
]);

/** ¿El motivo avisa sin bloquear? */
export function esAvisoDelProtocolo(clave: string): boolean {
  return AVISOS_DEL_PROTOCOLO.has(clave);
}

/**
 * Valores graves (Ángel, 11 dic; 0960): detienen el «listo» aunque el protocolo esté completo; su
 * salida es un valor corregido o «Programar de todos modos». Espejo exacto de app.protocolo_es_grave.
 */
export const GRAVES_DEL_PROTOCOLO: ReadonlySet<string> = new Set(["hb_baja", "glucosa_alta"]);

/** ¿El motivo es un valor grave de laboratorio? */
export function esGraveDelProtocolo(clave: string): boolean {
  return GRAVES_DEL_PROTOCOLO.has(clave);
}

/**
 * La valoración de otra especialidad que sigue abierta (1507, Ángel): «Falta valoración de
 * Cardiología», con su pendiente. No está en `DEL_SEMAFORO`: el embudo no la captura y su resumen la
 * toma de la base, así que con una abierta no dice «Tiene protocolo completo».
 */
const FALTA_VALORACION = "falta_valoracion";

/**
 * «Falta hemoglobina» → «hemoglobina»: el título ya dice «Falta» o «Le falta», no se repite.
 */
export function sinPrefijoFalta(texto: string): string {
  // 1509: lo que se dice al programar sin protocolo no empieza con «Falta».
  const anteriores = /^laboratorios de antes de la última cirugía: (.+)$/i.exec(texto.trim());
  if (anteriores) return `laboratorios posteriores a la última cirugía (${anteriores[1]})`;
  const limpio = texto
    .trim()
    .replace(/^no hay (?=valoración)/i, "")
    .replace(/^(le\s+)?faltan?\s+(el\s+|la\s+|los\s+|las\s+)?/i, "");
  return limpio || texto.trim();
}

/** Lo mismo, para un renglón propio bajo «Le falta»: con mayúscula. */
export function faltaEnRenglon(texto: string): string {
  const t = sinPrefijoFalta(texto);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Las interconsultas que hoy detienen al paciente, según la base (una por servicio). */
export function valoracionesQueFaltan(f: {
  protocolo?: Pick<JuicioProtocolo, "motivos"> | null;
}): MotivoProtocolo[] {
  return (f.protocolo?.motivos ?? []).filter((m) => m.clave === FALTA_VALORACION);
}

/** ¿Este pendiente es una interconsulta que hoy detiene al paciente? */
export function esValoracionQueFalta(
  f: { protocolo?: Pick<JuicioProtocolo, "motivos"> | null },
  pendienteId: string,
): boolean {
  return valoracionesQueFaltan(f).some((m) => m.pendiente_id === pendienteId);
}

/** Lo que de verdad falta: lo que lo detiene y lo que se dejó pasar con «Sin protocolo completo». */
function faltasDelJuez(
  j: Pick<JuicioProtocolo, "motivos" | "sin_protocolo_completo"> | null | undefined,
): MotivoProtocolo[] {
  return [...(j?.motivos ?? []), ...(j?.sin_protocolo_completo?.faltan ?? [])].filter(
    (m) => m.clave !== "estado" && m.clave !== "detencion",
  );
}

/**
 * Lo que el juez dice que falta, para el encabezado «Protocolo prequirúrgico» de la ficha: nunca
 * «Completo» con algo pendiente (1507). Solo antes de programarse; después ya no lo detiene.
 * `valoraciones` no tienen renglón en esa sección; `otras`, lo demás, tal cual lo dice la base.
 */
export function faltaSegunElJuez(
  f: {
    estado: string;
    protocolo?: Pick<JuicioProtocolo, "motivos" | "sin_protocolo_completo"> | null;
  },
  /** Lo que se acaba de resolver en la pantalla y la base aún no relee. */
  resuelto: (pendienteId: string) => boolean = () => false,
): { valoraciones: string[]; otras: string[] } {
  if (f.estado !== "recien_ingresado" && f.estado !== "listo_para_programar")
    return { valoraciones: [], otras: [] };
  const faltan = faltasDelJuez(f.protocolo).filter(
    (m) => !(m.pendiente_id && resuelto(m.pendiente_id)),
  );
  const es = (m: MotivoProtocolo) => m.clave === FALTA_VALORACION;
  return {
    valoraciones: faltan.filter(es).map((m) => faltaEnRenglon(m.texto)),
    otras: faltan.filter((m) => !es(m)).map((m) => m.texto),
  };
}

/** El servicio que falta de un motivo así: «Cardiología». */
export function servicioQueFalta(m: Pick<MotivoProtocolo, "texto">): string {
  return m.texto.replace(/^Falta (la )?valoración de /, "");
}

/**
 * El renglón con su semáforo diciendo lo mismo que el juez: las valoraciones que faltan van con lo
 * demás que falta y el verde pasa a amarillo. Así la burbuja del Censo, el siguiente paso y
 * «Ingresos nuevos» no dicen «Listo» de quien espera una interconsulta.
 */
export function conValoracionesQueFaltan<T extends Pick<FilaCenso, "semaforo" | "protocolo">>(
  f: T,
): T {
  // También la que se dejó pasar: el semáforo dice lo que falta, aunque ya se pueda programar.
  const faltan = faltasDelJuez(f.protocolo).filter((m) => m.clave === FALTA_VALORACION);
  if (!faltan.length) return f;
  return {
    ...f,
    semaforo: {
      ...f.semaforo,
      color: f.semaforo.color === "verde" ? "amarillo" : f.semaforo.color,
      motivos: [
        ...f.semaforo.motivos,
        ...faltan.map((m) => ({ clave: m.clave, nivel: "amarillo" as const, texto: m.texto })),
      ],
    },
  };
}

/** Laboratorios abiertos (su clave es el tipo del pendiente): se resuelven capturando una toma. */
const LAB_ABIERTO = new Set([
  "labs_prequirurgicos",
  "labs_tomados",
  "actualizar_labs",
  "tomar_tsh",
]);

/** Lo que se resuelve con una toma nueva de laboratorios. */
const DE_LABORATORIO = new Set([
  ...LAB_ABIERTO,
  "falta_hb",
  "hb_baja",
  "falta_tp",
  "tp_prolongado",
  "falta_plaquetas",
  "plaquetas_bajas",
  "falta_glucosa",
  "glucosa_alta",
  "falta_tsh",
  "tsh_critica",
  "tsh_elevada",
  "tsh_baja",
  "labs_vencidos",
]);

type Valor = { valor: number } | null | undefined;
export interface LabsDelMotivo {
  hb?: Valor;
  tp?: Valor;
  plaquetas?: Valor;
  glucosa?: Valor;
  tsh?: Valor;
}

export interface AccesoMotivo {
  href: string;
  etiqueta: string;
}

export interface MotivoConAcceso {
  clave: string;
  /** Rojo: no operable por ahora; amarillo: le falta. */
  nivel: string;
  /** El motivo con su número cuando lo tiene («Hb 9.1, menor de 10»). */
  texto: string;
  acceso: AccesoMotivo;
}

const num = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
/** Plaquetas en miles, como se dicen: «132 mil». */
const miles = (n: number) => `${num(Math.round(n / 100) / 10)} mil`;

/** El texto del motivo con el valor que lo causa. Sin valor, el texto de la base tal cual. */
export function textoMotivoProtocolo(
  m: Pick<MotivoProtocolo, "clave" | "texto">,
  labs: LabsDelMotivo,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): string {
  const v = (k: keyof LabsDelMotivo) => labs[k]?.valor ?? null;
  const con = (valor: number | null, texto: (x: number) => string) =>
    valor === null ? m.texto : texto(valor);
  switch (m.clave) {
    case "hb_baja":
      return con(
        v("hb"),
        (x) =>
          `Corregir Hb ${num(x)}, menor de ${num(cfg.hb_baja)}${x < cfg.hb_transfusion ? " · anemia severa" : ""}`,
      );
    case "tp_prolongado":
      return con(v("tp"), (x) => `TP ${num(x)} s, mayor de ${num(cfg.tp_prolongado_seg)} s`);
    case "plaquetas_bajas":
      return con(
        v("plaquetas"),
        (x) => `Plaquetas ${miles(x)}, menor de ${miles(cfg.plaquetas_bajas)}`,
      );
    case "glucosa_alta":
      return con(
        v("glucosa"),
        (x) => `Glucosa ${num(x)} mg/dL, mayor de ${num(cfg.glucosa_no_operable)}`,
      );
    case "tsh_critica":
      return con(v("tsh"), (x) => `TSH ${num(x)}, mayor de ${num(cfg.tsh_critica)}`);
    case "tsh_elevada":
      return con(v("tsh"), (x) => `TSH ${num(x)}, mayor de ${num(cfg.tsh_alta)}`);
    case "tsh_baja":
      return con(v("tsh"), (x) => `TSH ${num(x)}, menor de ${num(cfg.tsh_baja)}`);
    default:
      return m.texto;
  }
}

/** A dónde ir para resolver el motivo (un toque). */
export function accesoMotivoProtocolo(
  m: Pick<MotivoProtocolo, "clave" | "pendiente_id">,
  estanciaId: string,
): AccesoMotivo {
  const ficha = `/censo?paciente=${estanciaId}`;
  if (DE_LABORATORIO.has(m.clave))
    return { href: `/censo/${estanciaId}/protocolo?labs=1`, etiqueta: "Capturar laboratorios" };
  switch (m.clave) {
    case "grave":
      return { href: `/censo/${estanciaId}/grave`, etiqueta: "Revisar «Grave»" };
    case "estado":
      return { href: `/censo/${estanciaId}/estado`, etiqueta: "Cambiar el estado" };
    case "detencion":
      return {
        href: m.pendiente_id ? `${ficha}&pendiente=${m.pendiente_id}` : ficha,
        etiqueta: "Ver lo que lo detiene",
      };
    case FALTA_VALORACION:
      return {
        href: m.pendiente_id ? `${ficha}&pendiente=${m.pendiente_id}` : ficha,
        etiqueta: "Ver la interconsulta",
      };
    case "vpo_no_apto":
    case "vpa_no_apto":
      return { href: ficha, etiqueta: "Ver la valoración" };
    case "falta_ecg":
    case "falta_rx_lesion":
    case "falta_rx_torax":
    case "falta_vpo":
    case "falta_vpa":
      return { href: `/censo/${estanciaId}/protocolo`, etiqueta: "Completar" };
    default:
      return { href: ficha, etiqueta: "Abrir la ficha" };
  }
}

/** Todos los motivos de la base, con número y acceso. Vacío ⇔ la base dice «listo». */
export function motivosDelProtocolo(
  juicio: JuicioProtocolo | null | undefined,
  estanciaId: string,
  labs: LabsDelMotivo,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): MotivoConAcceso[] {
  return (juicio?.motivos ?? []).map((m) => ({
    clave: m.clave,
    nivel: m.nivel,
    texto: textoMotivoProtocolo(m, labs, cfg),
    acceso: accesoMotivoProtocolo(m, estanciaId),
  }));
}

/**
 * ¿La base dice que está completo? Sin juicio (una base sin 0640) nunca: mejor pedir de más que
 * decir «completo» de menos.
 */
export function protocoloCompleto(juicio: JuicioProtocolo | null | undefined): boolean {
  return juicio?.listo === true;
}

/**
 * Los motivos de la base que el embudo no ve en su semáforo de «cómo queda»: lo que detiene a
 * «Programar», el estado y los laboratorios abiertos cuando el embudo no pide toma. Con ellos, el
 * resumen no dice «Tiene protocolo completo».
 */
export function motivosFueraDelEmbudo(
  motivos: readonly MotivoConAcceso[],
  capturaLabs: boolean,
): MotivoConAcceso[] {
  return motivos.filter(
    (m) => !DEL_SEMAFORO.has(m.clave) && !(capturaLabs && LAB_ABIERTO.has(m.clave)),
  );
}

/** ¿El motivo se resuelve con una toma de laboratorios? (Para abrir el embudo en la batería.) */
export function motivoDeLaboratorio(clave: string): boolean {
  return DE_LABORATORIO.has(clave);
}

/**
 * Los avisos de la base (analíticas fuera de rango), con su número y su umbral: no
 * bloquean. Cada uno conserva su nivel (rojo o amarillo) para el color, nunca para bloquear. Con la
 * estancia, cada uno trae además su acceso directo.
 */
export function avisosDelProtocolo(
  juicio: Pick<JuicioProtocolo, "avisos"> | null | undefined,
  labs: LabsDelMotivo,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
  estanciaId?: string,
): { clave: string; nivel: string; texto: string; acceso?: AccesoMotivo }[] {
  return (juicio?.avisos ?? []).map((m) => ({
    clave: m.clave,
    nivel: m.nivel,
    texto: textoMotivoProtocolo(m, labs, cfg),
    ...(estanciaId ? { acceso: accesoMotivoProtocolo(m, estanciaId) } : {}),
  }));
}

/** ¿Todos los avisos son analíticas? (Para decir «con analíticas anormales» o «con avisos».) */
function soloAnaliticas(avisos: readonly { clave?: string }[]): boolean {
  return avisos.every((a) => a.clave === undefined || DE_LABORATORIO.has(a.clave));
}

/** «Protocolo completo, con analíticas anormales: …» (o «con avisos»; null sin avisos). */
export function leyendaAvisos(avisos: readonly { texto: string; clave?: string }[]): string | null {
  if (!avisos.length) return null;
  const con = soloAnaliticas(avisos) ? "con analíticas anormales" : "con avisos";
  return `Protocolo completo, ${con}: ${avisos.map((a) => a.texto).join(" · ")}`;
}

/**
 * Lo serio que ya no cambia el paso de un PROGRAMADO (Ángel, 6 dic: «Programado» es un hecho; ningún
 * laboratorio, valoración o «grave» lo regresa): «no apto», «grave» y lo rojo del semáforo. La Hb
 * para transfundir y la glucosa no operable no van aquí: el programado las trae en su letrero rojo
 * («Labs alterados», `labs_alterados` de la base, 0960), con su aviso urgente al tratante y al jefe.
 */
const SERIO_TRAS_PROGRAMAR = new Set(["grave", "vpo_no_apto", "vpa_no_apto", "tsh_critica"]);

/**
 * «Se sugiere reprogramar: <motivo>» para un programado al que después le salió algo serio (un
 * solo renglón sobrio en la tarjeta; el detalle, al tocar). Se calcula al leer, nunca se guarda; no
 * crea pendientes. null si no está programado o no hay nada serio.
 */
export function sugerenciaReprogramar(
  estado: string,
  motivos: readonly { clave: string; texto: string }[],
): string | null {
  if (estado !== "programado") return null;
  const serios = motivos.filter((m) => SERIO_TRAS_PROGRAMAR.has(m.clave));
  return serios.length ? `Se sugiere reprogramar: ${serios.map((m) => m.texto).join(" · ")}` : null;
}
