/**
 * Lógica pura del embudo de INGRESO y de COMPLETAR PROTOCOLO (maqueta aprobada
 * docs/maquetas/embudos-ingreso.html, decisiones docs/decisiones/2026-11-29-embudos.md).
 *
 * Qué pasos aplican según lo contestado, qué depende de qué al corregir desde el resumen,
 * cuándo se puede saltar al resumen, qué pendientes y qué estado se prevén (con las reglas de
 * src/lib/dominio/censo, sin reescribirlas) y cómo se traduce todo a las operaciones del
 * servidor (src/lib/datos/censo). Sin React ni tipos de pantalla: la definición del flujo
 * (`definicionIngreso`, `definicionProtocolo`) vive en src/componentes/censo/ingreso/flujo-ingreso.ts,
 * que reexporta todo lo de aquí.
 */
import type { DatosIngreso } from "@/lib/datos/censo/operaciones";
import type { CirugiaLigable } from "@/lib/datos/quirofano/paso-externa";
import type { MotivoUrgencia } from "@/lib/dominio/quirofano/urgencias";
import {
  estudioContestado,
  estudiosImagenDe,
  type EstudioCapturado,
  type MotivoSinEstudio,
} from "./estudios-de-imagen";
import {
  CONFIG_CENSO_FABRICA,
  limitesGlucosa,
  ETIQUETA_PENDIENTE,
  ETIQUETA_VIA,
  protocoloSugerido,
  requiereProtocolo,
  valoracionesDelProtocolo,
  tratanteAlIngresar,
  semaforoPrequirurgico,
  type ConfigCenso,
  type LadoDiagnostico,
  type ResultadoValoracion,
  type SalidaOperado,
  type TipoPendiente,
  type ViaIngreso,
  bateriaEnBlanco,
  entradaDeBateria,
  numeroDeTexto,
  problemaBateria,
  valoresBateria,
  type BorradorBateria,
  type EntradaBateria,
  type FijoBateria,
  LUGARES_ESPERA,
  detalleEspera,
  textoEsperaCama,
  type LugarEspera,
  type CargoOtroServicio,
  type VueltaDeOtroServicio,
} from "@/lib/dominio/censo";
import { complementoDeCodigoValido, complementoValido } from "@/lib/dominio/censo/diagnostico";
import { motivoDelBase, PETICION_DEL_BASE } from "@/lib/dominio/censo/peticion-del-base";
import { edadAproximada, validarAgregado } from "@/lib/dominio/agregado";
import { fechaMerida } from "@/lib/dominio/fechas";
import { ahoraDelServidor } from "@/lib/dominio/reloj";
import { nivelGlucosa } from "@/lib/dominio/glucosa";
import { nssParaGuardar, validarNssCaptura } from "@/lib/dominio/nss";

// ── Catálogos de un toque ──────────────────────────────────────────────────────
export const VIAS: readonly {
  via: ViaIngreso;
  titulo: string;
  descripcion: string;
  icono: "ambulancia" | "tijeras" | "edificio" | "calendario";
  color: "rojo" | "morado" | "indigo" | "turquesa";
}[] = [
  {
    via: "urgencias",
    titulo: "Urgencias",
    descripcion: "Lesión quirúrgica, complicación o antibiótico IV",
    icono: "ambulancia",
    color: "rojo",
  },
  {
    via: "posquirurgico",
    titulo: "Posquirúrgico",
    descripcion: "Viene de cirugía, urgente o programada",
    icono: "tijeras",
    color: "morado",
  },
  {
    via: "otro_servicio",
    titulo: "De otro servicio",
    descripcion: "Ya internado; también a cargo de ortopedia",
    icono: "edificio",
    color: "indigo",
  },
  {
    via: "consulta_externa",
    titulo: "Consulta externa",
    descripcion: "Programado; conserva a su médico",
    icono: "calendario",
    color: "turquesa",
  },
];

export const CRONICAS = [
  { valor: "hipertension", titulo: "Hipertensión" },
  { valor: "diabetes", titulo: "Diabetes" },
  { valor: "tiroides", titulo: "Tiroides" },
  { valor: "cardiopatia", titulo: "Cardiaca" },
  { valor: "otra", titulo: "Otra" },
] as const;

export const ALERGIAS = [
  { valor: "Penicilina", titulo: "Penicilina" },
  { valor: "Sulfas", titulo: "Sulfas" },
  { valor: "AINE", titulo: "AINE" },
  { valor: "Látex", titulo: "Látex" },
  { valor: "Otra", titulo: "Otra" },
] as const;

export const ANTICOAGULANTES = [
  "Enoxaparina",
  "Rivaroxabán",
  "Apixabán",
  "Warfarina",
  "Acenocumarol",
  "Otro",
] as const;

/**
 * La imagen de la lesión ya no se marca en «¿Qué estudios ya tiene?»: se toma su foto en «Fotos
 * del estudio de la lesión» (1129), y solo la foto cierra «Radiografía de la lesión».
 */
export const ESTUDIOS_PROTOCOLO = [
  { valor: "ecg", titulo: "Electrocardiograma" },
  { valor: "tele", titulo: "Tele de tórax" },
] as const;
/**
 * Valoraciones ya hechas, en la misma pantalla que el ECG y la tele (Ángel, 5 dic: «tiene que
 * estar en los checkbox donde dice si ya tiene parte del protocolo»). La VPA sale siempre con
 * protocolo; la VPO, solo si la regla la pide (`valoracionesDelIngreso`).
 */
export const VALORACIONES_PROTOCOLO = [
  { valor: "vpa", titulo: "Valoración preanestésica (VPA)" },
  { valor: "vpo", titulo: "Valoración preoperatoria (VPO)" },
] as const;

/**
 * Marca o desmarca una casilla de «¿Qué estudios ya tiene?». Desmarcar una valoración borra su
 * resultado y su texto (vuelve a nacer pendiente).
 */
export function alternarEstudio(d: DatosEmbudoIngreso, v: string): DatosEmbudoIngreso {
  const a = d.estudios ?? [];
  if (!a.includes(v)) return { ...d, estudios: [...a, v] };
  const x = { ...d, estudios: a.filter((y) => y !== v) };
  if (v === "vpo" || v === "vpa") return { ...x, [v]: null, [`${v}Nota`]: null };
  return x;
}

/** Lo que queda pendiente con «Ninguno todavía» (con protocolo). */
export function textoNingunoTodavia(d: DatosEmbudoIngreso, cfg = CONFIG_CENSO_FABRICA): string {
  const v = valoracionesDelIngreso(d, cfg);
  const partes = ["ECG", "tele de tórax", ...(v.includes("vpo") ? ["VPO"] : []), "VPA"];
  return `${yLista(partes)} quedan pendientes`;
}

/** Servicios de origen (no se inventan camas de otros servicios: la cama se escribe). */
export const SERVICIOS_ORIGEN = [
  { valor: "Medicina Interna", icono: "estetoscopio", color: "morado" },
  { valor: "Cirugía General", icono: "tijeras", color: "indigo" },
  { valor: "Terapia intensiva", icono: "actividad", color: "rojo" },
  { valor: "Pediatría", icono: "persona", color: "turquesa" },
  { valor: "Ginecoobstetricia", icono: "persona", color: "rosa" },
  { valor: "Neurocirugía", icono: "actividad", color: "azul" },
] as const;

export const MOTIVOS_OTRO_SERVICIO = [
  "Manejo conjunto",
  "Infarto",
  "Tromboembolia pulmonar",
  "Desaturación",
  "Insuficiencia cardiaca",
  "Sepsis",
  "Otro motivo",
] as const;

/** Motivos de "En evolución" tras la cirugía (motivo obligatorio). */
export const MOTIVOS_EVOLUCION_POSQX = [
  "Complicación posquirúrgica",
  "Se agravó",
  "A cargo de otro servicio",
  "Espera de traslado a otra unidad",
  PETICION_DEL_BASE,
  "Otro motivo",
] as const;

/** El motivo que se guarda. Null si falta, también si es del médico de base y no dice la razón. */
export const motivoDeEvolucion = (d: Pick<DatosEmbudoIngreso, "motivoEvol" | "razonBase">) =>
  d.motivoEvol === PETICION_DEL_BASE ? motivoDelBase(d.razonBase) : d.motivoEvol;
/** Ya operado y en evolución por petición del médico de base: sin su razón no se pasa al resumen ni se ingresa. */
export const razonDelBaseOk = (
  d: Pick<DatosEmbudoIngreso, "via" | "salida" | "motivoEvol" | "razonBase">,
) =>
  d.via !== "posquirurgico" ||
  d.salida !== "en_evolucion" ||
  d.motivoEvol !== PETICION_DEL_BASE ||
  motivoDeEvolucion(d) !== null;

/**
 * «Pedir Hb posquirúrgica» (ronda del 2-dic, punto 25): lo que se pide, en lista corta. La
 * biometría hemática va marcada de entrada; lo demás se agrega con un toque y «Otro» se escribe.
 */
export const PEDIDO_HB_POSQX = [
  "Biometría hemática",
  "Química sanguínea",
  "Electrolitos",
  "Tiempos de coagulación",
] as const;
export const PEDIDO_HB_POSQX_FABRICA: readonly string[] = ["Biometría hemática"];

export const LABS_ESPECIALES_OPCIONES = [
  { valor: "Tiempos de coagulación", titulo: "Tiempos de coagulación" },
  { valor: "Enzimas hepáticas", titulo: "Enzimas hepáticas" },
  { valor: "Otro laboratorio", titulo: "Otro laboratorio" },
] as const;

// ── Laboratorios (cortes de ConfigCenso: una sola fuente) ─────────────────────
export type ClaveLab = "hb" | "tp" | "plaquetas" | "glucosa" | "tsh";
export type ClaveTeclado = ClaveLab | "hbpq";

export interface DefLab {
  corto: string;
  nombre: string;
  pregunta: string;
  unidad: string;
  decimales: number;
  /** Umbral "menor que": la nota espera a que se deje de teclear. */
  menorQue: boolean;
  /** Ayuda bajo la pregunta. */
  rango: string;
  /** Botón de "sin dato". */
  sinDato: string;
  /** Rojo (fuera de rango) y nota discreta. */
  fuera: (v: number) => boolean;
  nota: (v: number) => string;
  /** Amarillo (solo la glucosa, 0711): la nota si el valor está en alerta; null si no. */
  alerta?: (v: number) => string | null;
  /** Riesgo real: bloque rojo una sola vez. */
  riesgo?: (v: number) => { titulo: string; subtitulo: string; detalle: string } | null;
}

const fmt = (v: number, dec: number) =>
  v.toLocaleString("es-MX", { maximumFractionDigits: dec, minimumFractionDigits: 0 });

export function definicionesLabs(
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): Record<ClaveTeclado, DefLab> {
  const pltMil = cfg.plaquetas_bajas / 1000;
  const glu = limitesGlucosa(cfg);
  return {
    hb: {
      corto: "Hb",
      nombre: "Hemoglobina",
      pregunta: "Hemoglobina",
      unidad: "g/dL",
      decimales: 1,
      menorQue: true,
      rango: `Rojo si es menor de ${cfg.hb_baja} g/dL.`,
      sinDato: "No hay dato · pedir",
      fuera: (v) => v < cfg.hb_baja,
      nota: () => `Menor de ${cfg.hb_baja} g/dL · quedará en rojo`,
    },
    tp: {
      corto: "TP",
      nombre: "Tiempo de protrombina",
      pregunta: "Tiempo de protrombina (TP)",
      unidad: "s",
      decimales: 1,
      menorQue: false,
      rango: `Rojo si es mayor de ${cfg.tp_prolongado_seg} s. Bajo no es problema.`,
      sinDato: "No hay dato · pedir",
      fuera: (v) => v > cfg.tp_prolongado_seg,
      nota: () => `Prolongado: mayor de ${cfg.tp_prolongado_seg} s · quedará en rojo`,
    },
    plaquetas: {
      corto: "Plt",
      nombre: "Plaquetas",
      pregunta: "Plaquetas",
      unidad: "mil/µL",
      decimales: 0,
      menorQue: true,
      rango: `En miles: 182 = 182,000. Rojo si es menor de ${fmt(cfg.plaquetas_bajas, 0)}.`,
      sinDato: "No hay dato · pedir",
      fuera: (v) => v < pltMil,
      nota: (v) => `${fmt(v * 1000, 0)}: menos de ${fmt(cfg.plaquetas_bajas, 0)} · quedará en rojo`,
    },
    glucosa: {
      corto: "Glu",
      nombre: "Glucosa",
      pregunta: "Glucosa",
      unidad: "mg/dL",
      decimales: 0,
      menorQue: false,
      // Tres bandas (Ángel, 9 dic; 0711).
      rango: `Normal ${glu.min}–${glu.max}; hasta ${glu.noOperable}, alerta. Mayor de ${glu.noOperable}: no operable. Menor de ${glu.min}: hipoglucemia.`,
      sinDato: "No hay dato · pedir",
      fuera: (v) => nivelGlucosa(v, glu) === "rojo",
      nota: (v) =>
        v < glu.min
          ? `Menor de ${glu.min} · hipoglucemia`
          : `Mayor de ${glu.noOperable} · descontrol metabólico, no operable`,
      alerta: (v) =>
        nivelGlucosa(v, glu) === "alerta" ? `Mayor de ${glu.max} · alerta, no bloquea` : null,
      riesgo: (v) =>
        v > cfg.glucosa_no_operable
          ? {
              titulo: `Glucosa mayor de ${cfg.glucosa_no_operable}`,
              subtitulo: "No operable por ahora",
              detalle: `${fmt(v, 0)} mg/dL. No bloquea el ingreso; el semáforo queda en rojo.`,
            }
          : null,
    },
    tsh: {
      corto: "TSH",
      nombre: "TSH",
      pregunta: "Última TSH",
      unidad: "mUI/L",
      decimales: 2,
      menorQue: true,
      rango: `Normal ${cfg.tsh_baja}–${cfg.tsh_alta} mUI/L. Mayor de ${cfg.tsh_critica}: valorar antes de programar.`,
      sinDato: "No hay dato · tomar TSH",
      fuera: (v) => v < cfg.tsh_baja || v > cfg.tsh_alta,
      nota: (v) =>
        v < cfg.tsh_baja
          ? `TSH baja · menor de ${cfg.tsh_baja}`
          : `TSH elevada · mayor de ${cfg.tsh_alta}`,
      riesgo: (v) =>
        v > cfg.tsh_critica
          ? {
              titulo: "TSH elevada",
              subtitulo: "Probable hipotiroidismo sin control",
              detalle: `${fmt(v, 2)} mUI/L. Valorar antes de programar. No bloquea el ingreso; el semáforo queda en rojo.`,
            }
          : null,
    },
    hbpq: {
      corto: "Hb posqx",
      nombre: "Hb posquirúrgica",
      pregunta: "Hemoglobina posquirúrgica",
      unidad: "g/dL",
      decimales: 1,
      menorQue: true,
      rango: `Menor de ${cfg.hb_baja}: rojo y un aviso. Menor de ${cfg.hb_transfusion}: valorar transfusión.`,
      sinDato: "Pedir Hb",
      fuera: (v) => v < cfg.hb_baja,
      nota: () => `Menor de ${cfg.hb_baja} · se pinta en rojo y avisa una vez`,
      riesgo: (v) =>
        v < cfg.hb_transfusion
          ? {
              titulo: `Hb posquirúrgica menor de ${cfg.hb_transfusion}`,
              subtitulo: "Valorar transfusión",
              detalle: `${fmt(v, 1)} g/dL. Es un aviso: no bloquea.`,
            }
          : null,
    },
  };
}

export const formatoLab = fmt;

const yLista = (a: readonly string[]) =>
  a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} y ${a[a.length - 1]}`;

// ── Datos del embudo ───────────────────────────────────────────────────────────
export type FuenteMedico =
  | "rol"
  | "propio"
  | "manual"
  | "cirujano"
  | "suplencia"
  /** Posquirúrgico: se eligió porque quien operó no puede ser tratante (1242). */
  | "elegido"
  /** Modo "rol al asignar cama" sin cama: quien ingresa, hasta que le den cama. */
  | "temporal";
export interface Persona {
  id: string;
  nombre: string;
}
/** Código CIE-10 elegido en el buscador (la descripción oficial solo se ve ahí). */
export interface Diagnostico {
  cie10: string;
  /** Descripción oficial del catálogo: ayuda del buscador, no se muestra en el censo. */
  texto: string;
  admiteLado: boolean;
  /** Cirugía mayor por CIE-10 (Hb de control). */
  mayor: boolean;
}
/** Valor de un laboratorio en el embudo: número, o "pedir" (no hay dato). */
export type ValorLab = number | "pedir";

export interface DatosEmbudoIngreso {
  via: ViaIngreso;
  /** ISO; por omisión, la hora en que se abrió. */
  ingresoEn: string;
  medico: (Persona & { fuente: FuenteMedico }) | null;
  /** Posquirúrgico: id de la cirugía registrada, "urgencia" (sin programar) o null. */
  cirugia: string | null;
  cirugiaInfo: {
    procedimiento: string | null;
    /** CIE-9 de lo que se le hizo. */
    cie9?: string | null;
    fin: string | null;
    sangradoMl: number | null;
    mayor: boolean;
  } | null;
  cirujano: Persona | null;
  suplido: boolean;
  titular: Persona | null;
  /** Los datos de identidad vienen de la foto (paso "revisar"). */
  ocr: boolean;
  /**
   * El paciente ya existe en el servicio (mismo NSS y agregado; 0440): su identidad guardada manda
   * y, si egresó antes, es reingreso. null o ausente (borradores de antes): paciente nuevo.
   */
  conocido?: PacienteConocido | null;
  /**
   * Se corrigió a propósito el nombre guardado del conocido («Corregir el nombre», solo desde el
   * resumen). Sin esto, manda el guardado aunque `nombre` diga otra cosa (`nombreDe`).
   */
  corregirNombre?: boolean;
  /**
   * Agregado nuevo del conocido (cambio de régimen, muy raro; 0445): lo que se escribe en
   * «Actualizar el agregado» (solo desde el resumen). `agregado` sigue siendo el guardado (dice
   * quién es); el nuevo solo se usa con `actualizarAgregado`, que pone únicamente su botón.
   */
  agregadoNuevo?: string;
  actualizarAgregado?: boolean;
  /** Campos que la lectura marcó dudosos, con su motivo. */
  dudosos: Partial<Record<"nombre" | "nss" | "agregado", string>>;
  nombre: string;
  nss: string;
  agregado: string;
  /**
   * Código CIE-10; null sin elegir. Obligatorio (1137: «el código es obligatorio en todos lados»):
   * ya no hay «Después»; un borrador de antes sin código vuelve a preguntarlo (flujoAlRetomar).
   */
  dx: Diagnostico | null;
  lado: LadoDiagnostico | null;
  /** Complemento diagnóstico: el diagnóstico como lo maneja el servicio (obligatorio). */
  complemento: string;
  /** null sin contestar · "espera" (espera cama: urgencias, recuperación u otro; 0193, 0410) · la cama. */
  cama: string | null;
  /**
   * Espera cama: dónde. null = el de la vía (recuperación en posquirúrgico, urgencias en las
   * demás; `lugarEsperaDe`).
   */
  esperaLugar?: LugarEspera | null;
  /** Espera cama: detalle opcional («Camilla 4»); en «otro», el lugar escrito (obligatorio). */
  esperaDetalle?: string | null;
  /** Espera cama: desde qué hora está ahí (ISO, no futura); null = ahora (la hora del ingreso). */
  esperaLlego?: string | null;
  /**
   * Espera cama y no se sabe desde cuándo: se cuenta desde el ingreso, marcada aproximada (0195).
   * Excluye `esperaLlego`.
   */
  esperaAproximada?: boolean | null;
  servicio: string | null;
  /** null sin contestar · "nose" · la cama escrita. */
  camaOtro: string | null;
  /**
   * De otro servicio (Ángel, 4 dic; 0556–0558): «Pasa a cargo de Ortopedia» o «Interconsulta ·
   * manejo conjunto» (entra con la marca). null sin contestar.
   */
  cargo?: CargoOtroServicio | null;
  /** Pasa a cargo de Ortopedia: «Se queda en su cama» o «Cama nueva» (de Ortopedia, en `cama`). */
  camaQueda?: "misma" | "nueva" | null;
  motivoOtro: string | null;
  /**
   * Consulta externa: ¿para qué ingresa? (Ángel, 11-dic; quirofano-dia.md §7): «posoperado» (entró
   * programado a quirófano y sube ya operado), «cirugia» (se interna para operarse) o «estudios»
   * (otra razón que no es cirugía: impregnación antibiótica, toma de un estudio…).
   */
  proposito: "posoperado" | "cirugia" | "estudios" | null;
  /**
   * Las cirugías del paciente en Quirófano que se pueden ligar (app.cirugias_ligables, 0951), por
   * NSS y agregado. null o ausente = no se sabe (sin consultar o sin respuesta): al confirmar se vuelve a pedir. No se guarda en el borrador (la base las vuelve a dar).
   */
  ligables?: CirugiaLigable[] | null;
  /**
   * Ya está internado en el servicio (con ese NSS y agregado): conserva a su tratante y no se le
   * pide elegir. Ausente = sin consultar. No se guarda en el borrador.
   */
  internado?: boolean;
  /**
   * Consulta externa: la cirugía de Quirófano que se liga al ingreso. Ausente = sin elegir (si hay
   * una sola, va preseleccionada); "" = ninguna de las ofrecidas.
   */
  ligar?: string;
  /**
   * Fuera de «Se interna para operarse»: la suspendida que se liga (1528). Ausente = sin contestar; "" = ninguna.
   */
  ligarSuspendida?: string;
  /**
   * Posquirúrgico · cirugía de urgencia sin programar (0967): la operación (CIE-9) y el motivo de la
   * urgencia, para registrarla en Quirófano (salvo que Quirófano ya la tenga registrada).
   */
  operacion?: { cie9: string; descripcion: string } | null;
  operacionTexto?: string;
  motivoUrg?: MotivoUrgencia | null;
  motivoUrgTexto?: string;
  /**
   * «¿Requiere material de osteosíntesis?» (0968): obligatoria cuando queda para cirugía, sin valor
   * por omisión. null o ausente = sin contestar.
   */
  material?: "si" | "no" | null;
  /**
   * Posquirúrgico: ¿fue cirugía mayor? La marca el médico (entrevista 3); null sin contestar (vale
   * la regla: procedimiento o diagnóstico). Dispara la Hb de control.
   */
  mayor?: "si" | "no" | null;
  /** Posquirúrgico: "pedir" si no hay dato; el valor vive en `bateria` (hbpqDe). */
  hbpq: ValorLab | null;
  /**
   * «Pedir Hb posquirúrgica»: lo que se pide de la lista corta (PEDIDO_HB_POSQX). null o ausente =
   * no se ha tocado: vale la biometría hemática sola (va marcada de entrada).
   */
  hbpqPedido?: string[] | null;
  /** «Otro» de lo que se pide: null sin marcar; texto (puede ir vacío) si se marcó. */
  hbpqOtro?: string | null;
  labEsp: string[] | null;
  salida: SalidaOperado | null;
  motivoEvol: string | null;
  /** Con «Por petición del médico de base»: la razón, obligatoria. */
  razonBase?: string;
  cronicas: string[] | null;
  alergias: string[] | null;
  /** "no" o el nombre del anticoagulante. */
  anticoag: string | null;
  /**
   * ¿Requiere protocolo prequirúrgico? En la vía "de otro servicio" es "¿Va a requerir cirugía?"
   * y admite "nose" (No se sabe: queda como pregunta pendiente, sin protocolo por ahora).
   */
  preq: "si" | "no" | "nose" | null;
  labsModo: "capt" | "pedir" | "tomados" | null;
  /** @deprecated Antes de la batería (30-nov): se deriva de `bateria` con `labsDe`. */
  labs: Partial<Record<ClaveLab, ValorLab>>;
  /**
   * Batería de laboratorios (0145): la fecha la elige quien captura; los valores tal como se
   * teclean. Vía posquirúrgica: el renglón "hb" es la Hb posquirúrgica.
   */
  bateria: BorradorBateria;
  /**
   * Lo que ya tiene del protocolo, en casillas: «ecg», «tele», «vpa» y «vpo» (esta solo si la
   * regla la pide). Una valoración marcada pregunta su resultado; sin marcar nace pendiente (0598:
   * la VPA, para todo el que entra a protocolo). La imagen de la lesión va en `estudioLesion`.
   */
  estudios: string[] | null;
  /**
   * «Fotos del estudio de la lesión» (1129), obligatorio: con fotos (las fotos viven solo en la
   * pantalla, nunca en el borrador), sin estudio (con motivo: queda «Radiografía de la lesión»
   * abierto) o no aplica. null = sin contestar.
   */
  estudioLesion: EstudioCapturado | null;
  /** Posquirúrgico: «Resultado posquirúrgico · AP y lateral», igual que la lesión. */
  estudioResultado: EstudioCapturado | null;
  /** Resultado de la VPO/VPA marcada en `estudios` (sin marcar no cuenta: `resultadoValoracion`). */
  vpo: ResultadoValoracion | null;
  vpa: ResultadoValoracion | null;
  /**
   * Texto de la valoración: las recomendaciones escritas («Apto con recomendaciones», obligatorio)
   * o el porqué (no apto, opcional). «Apto» no lleva texto.
   */
  vpoNota: string | null;
  vpaNota: string | null;
  /** null = no se tocó (no grave). */
  grave: boolean | null;
  graveMotivo: string;
}

/** Quién ingresa y cómo asigna el servicio el tratante (banderas.censo.tratante_modo). */
export interface ContextoTratante {
  modo: string;
  yo: (Persona & { esMedico: boolean }) | null;
  siguienteRol: Persona | null;
}

/**
 * Médico tratante que se muestra (y que asignará la base) en urgencias y de otro servicio, con
 * `tratanteAlIngresar` del dominio; un reingreso, igual que cualquier ingreso (decisión del 3-dic).
 * El cambio manual del jefe manda; posquirúrgico y consulta externa llevan el suyo en `d.medico`.
 */
export function tratanteMostrado(
  d: DatosEmbudoIngreso,
  ctx: ContextoTratante,
): (Persona & { fuente: FuenteMedico }) | null {
  if (d.via === "posquirurgico" || d.via === "consulta_externa") return d.medico;
  if (d.medico?.fuente === "manual") return d.medico;
  const t = tratanteAlIngresar(ctx.modo, {
    quienIngresaEsMedicoDeBase: !!ctx.yo?.esMedico,
    tieneCama: !!d.cama && d.cama !== "espera",
    via: d.via,
  });
  if (t === "quien_ingresa" && ctx.yo)
    return { id: ctx.yo.id, nombre: ctx.yo.nombre, fuente: "propio" };
  if (t === "temporal")
    return ctx.yo ? { id: ctx.yo.id, nombre: ctx.yo.nombre, fuente: "temporal" } : null;
  return ctx.siguienteRol ? { ...ctx.siguienteRol, fuente: "rol" } : null;
}

/** Texto del origen del tratante (línea de lo resuelto y resumen). */
export function textoFuente(fuente: FuenteMedico, cirujano?: string | null): string {
  return {
    rol: "por rol",
    propio: "lo ingresa",
    manual: "asignado por el jefe",
    cirujano: "lo operó",
    suplencia: `operó ${cirujano ?? "otro médico"} en suplencia`,
    elegido: `elegido; lo operó ${cirujano ?? "otro médico"}`,
    temporal: "temporal: quien ingresa · se asigna al darle cama",
  }[fuente];
}

// ── Tratante del posquirúrgico cuando quien operó no puede serlo (1242) ──────────
/**
 * El tratante de un posquirúrgico: el elegido a mano, el titular suplido o quien operó. Si quien
 * operó no está entre los `medicos` que pueden ser tratantes (los de base activos de
 * app.datos_para_ingreso; el jefe no viene ahí), no se propone: queda el que se eligió, o null para
 * que el embudo lo pida.
 */
export function medicoDelPosquirurgico(
  d: Pick<DatosEmbudoIngreso, "medico" | "cirujano" | "suplido" | "titular">,
  medicos: readonly Persona[],
): DatosEmbudoIngreso["medico"] {
  const { medico, cirujano } = d;
  const puedeSerlo = !!cirujano && medicos.some((m) => m.id === cirujano.id);
  if (medico?.fuente === "manual" && (!cirujano || puedeSerlo || d.suplido)) return medico;
  if (d.suplido && d.titular) return { ...d.titular, fuente: "suplencia" };
  if (!cirujano) return null;
  if (puedeSerlo) return { ...cirujano, fuente: "cirujano" };
  return medico?.fuente === "manual" || medico?.fuente === "elegido"
    ? { ...medico, fuente: "elegido" }
    : null;
}
/** Un suplente de fuera que la base ofrece como cirujano; `termino`: ayer fue su último día. */
export type CirujanoDeFuera = Persona & { termino: boolean };
/**
 * «¿Quién lo operó?» en la urgencia sin registrar: el jefe del servicio primero (como en Quirófano)
 * y los médicos de base en su orden; al final, el suplente de fuera que terminó ayer (lo decide la
 * base, 1500). Solo para el cirujano: el tratante y el titular suplido salen de `medicos`, donde ni
 * el jefe ni él van.
 */
export function cirujanosDelPosquirurgico(
  medicos: readonly Persona[],
  jefes: readonly Persona[],
  deFuera: readonly CirujanoDeFuera[] = [],
): (Persona & { esJefe: boolean; termino: boolean })[] {
  const lista = (personas: readonly Persona[], esJefe: boolean, termino = false) =>
    personas.map(({ id, nombre }) => ({ id, nombre, esJefe, termino }));
  const ya = new Set(medicos.map((m) => m.id));
  return [
    ...lista(jefes, true),
    ...lista(medicos, false),
    ...deFuera.filter((f) => !ya.has(f.id)).flatMap((f) => lista([f], false, f.termino)),
  ];
}
/** Posquirúrgico cuyo tratante se elige porque quien operó no puede serlo (`medicoDelPosquirurgico`). */
export const eligeTratante = (
  d: Pick<DatosEmbudoIngreso, "via" | "medico" | "cirujano" | "suplido">,
) =>
  d.via === "posquirurgico" &&
  !d.suplido &&
  !!d.cirujano &&
  (!d.medico || d.medico.fuente === "elegido");
/** Ese tratante ya se eligió. Quien ya está internado conserva al suyo: no le falta. */
export const tratanteOk = (
  d: Pick<DatosEmbudoIngreso, "via" | "medico" | "cirujano" | "suplido" | "internado">,
) => !eligeTratante(d) || !!d.medico || !!d.internado;

export function datosEnBlanco(
  via: ViaIngreso,
  ctx: { siguienteRol: Persona | null; yo: (Persona & { esMedico: boolean }) | null },
  ahora = ahoraDelServidor(),
): DatosEmbudoIngreso {
  const medico =
    via === "consulta_externa"
      ? ctx.yo?.esMedico
        ? { id: ctx.yo.id, nombre: ctx.yo.nombre, fuente: "propio" as const }
        : null
      : null;
  return {
    via,
    ingresoEn: ahora.toISOString(),
    medico,
    cirugia: null,
    cirugiaInfo: null,
    cirujano: null,
    suplido: false,
    titular: null,
    ocr: false,
    conocido: null,
    corregirNombre: false,
    agregadoNuevo: "",
    actualizarAgregado: false,
    dudosos: {},
    nombre: "",
    nss: "",
    agregado: "",
    dx: null,
    lado: null,
    complemento: "",
    cama: null,
    esperaLugar: null,
    esperaDetalle: null,
    servicio: null,
    camaOtro: null,
    cargo: null,
    camaQueda: null,
    motivoOtro: null,
    proposito: null,
    mayor: null,
    hbpq: null,
    hbpqPedido: null,
    hbpqOtro: null,
    labEsp: null,
    salida: null,
    motivoEvol: null,
    cronicas: null,
    alergias: null,
    anticoag: null,
    preq: null,
    labsModo: null,
    labs: {},
    bateria: bateriaEnBlanco(),
    estudios: null,
    estudioLesion: null,
    estudioResultado: null,
    vpo: null,
    vpa: null,
    vpoNota: null,
    vpaNota: null,
    grave: null,
    graveMotivo: "",
  };
}

// ── Reglas del embudo ──────────────────────────────────────────────────────────
export const nombreOk = (s: string) =>
  s.trim().replace(/\s+/g, " ").length >= 3 && !s.includes("?");
/**
 * La regla de captura del NSS, la misma de Quirófano (`validarNssCaptura`): 10 dígitos
 * obligatorios; el verificador, opcional y, si viene, comprobado. Se guardan solo los 10.
 */
export const nssOk = (s: string) => validarNssCaptura(s).valido;
export const agregadoOk = (s: string) => validarAgregado(s).valido;
export const identidadOk = (d: DatosEmbudoIngreso) =>
  nombreOk(nombreDe(d)) && nssOk(d.nss) && agregadoOk(d.agregado);
export const ladoOk = (d: DatosEmbudoIngreso) => !d.dx?.admiteLado || d.lado !== null;
export const complementoOk = (d: Pick<DatosEmbudoIngreso, "complemento">) =>
  complementoValido(d.complemento);
/** El código CIE-10 elegido (obligatorio, 1137). */
export const dxOk = (d: Pick<DatosEmbudoIngreso, "dx">) => !!d.dx;
/**
 * El complemento diagnóstico que acepta la base (app.exigir_complemento, 1137): de 3 a 300 letras y
 * no solo el nombre oficial del código elegido.
 */
export const complementoDxOk = (d: Pick<DatosEmbudoIngreso, "complemento" | "dx">) =>
  complementoDeCodigoValido(d.complemento, d.dx?.texto);
/**
 * El estudio de imagen contestado (1129): la lesión siempre; en el posquirúrgico, también el
 * resultado. Con fotos, al menos una; sin estudio, con su motivo; o no aplica.
 */
export const estudiosDeImagenOk = (
  d: Pick<DatosEmbudoIngreso, "via" | "estudioLesion" | "estudioResultado">,
) =>
  estudioContestado(d.estudioLesion) &&
  (d.via !== "posquirurgico" || estudioContestado(d.estudioResultado));
/**
 * Los obligatorios (nombre, NSS, agregado, el código CIE-10 —1137— y el complemento diagnóstico),
 * el lado si el CIE lo admite, si se marcó grave, su motivo y, si quien operó no puede ser tratante,
 * el que se eligió. En evolución por petición del médico de base, su razón.
 */
export const obligatoriosOk = (d: DatosEmbudoIngreso) =>
  obligatoriosSalvoMaterial(d) && ligarOk(d) && materialOk(d);
/**
 * Todo lo obligatorio menos el Sí/No del material: con esto ya se ofrece «Ir al resumen», que pasa
 * antes por «¿Requiere material?» si falta (un toque, sin recorrer los pasos de en medio).
 */
export const obligatoriosSalvoMaterial = (d: DatosEmbudoIngreso) =>
  identidadOk(d) &&
  dxOk(d) &&
  complementoDxOk(d) &&
  ladoOk(d) &&
  estudiosDeImagenOk(d) &&
  (!d.grave || d.graveMotivo.trim() !== "") &&
  tratanteOk(d) &&
  urgenciaOk(d) &&
  razonDelBaseOk(d);

// ── Cirugía de Quirófano en el ingreso (0951, 0967) y material (0968) ─────────────
/** Posquirúrgico de una cirugía de urgencia sin programar. */
export const urgenciaSinRegistro = (d: Pick<DatosEmbudoIngreso, "via" | "cirugia">) =>
  d.via === "posquirurgico" && d.cirugia === "urgencia";

/** La urgencia que Quirófano ya registró para este paciente (abierta, sin internamiento): se liga. */
export function urgenciaRegistrada(d: DatosEmbudoIngreso): CirugiaLigable | null {
  if (!urgenciaSinRegistro(d)) return null;
  return (
    d.ligables?.find((c) => c.origen === "urgencia" && c.para === "operarse" && !c.suspendida) ??
    null
  );
}

/** Consulta externa que sube ya operado. */
export const posoperadoDeExterna = (d: Pick<DatosEmbudoIngreso, "via" | "proposito">) =>
  d.via === "consulta_externa" && d.proposito === "posoperado";

/** Las ligables que corresponden a lo que contestó: posoperado → realizadas; operarse → programadas y suspendidas. */
export function ligablesDelProposito(d: DatosEmbudoIngreso): CirugiaLigable[] {
  if (d.via !== "consulta_externa" || (d.proposito !== "posoperado" && d.proposito !== "cirugia"))
    return [];
  const para = d.proposito === "posoperado" ? "posoperado" : "operarse";
  return (d.ligables ?? []).filter((c) => c.para === para);
}

/**
 * La cirugía que se ligará: la elegida o, si hay una sola con fecha (o ya operada), esa (preseleccionada). La
 * suspendida nunca se elige sola (1528).
 */
export function cirugiaALigar(d: DatosEmbudoIngreso): CirugiaLigable | null {
  const l = ligablesDelProposito(d);
  if (d.ligar === "") return null;
  if (d.ligar) return l.find((c) => c.cirugiaId === d.ligar) ?? null;
  const conFecha = l.filter((c) => !c.suspendida);
  return conFecha.length === 1 ? conFecha[0] : null;
}
/** El código de lo que ya le hicieron, si llega operado. */
function yaLeHicieron(d: DatosEmbudoIngreso): string | null {
  if (d.via === "consulta_externa") return cirugiaALigar(d)?.procedimiento.cie9 ?? null;
  if (urgenciaSinRegistro(d))
    return urgenciaRegistrada(d)?.procedimiento.cie9 ?? d.operacion?.cie9 ?? null;
  return d.cirugiaInfo?.cie9 ?? null;
}

/**
 * Las suspendidas que esperan fecha de quien entra por otra cosa: urgencias, otro servicio, otra razón o ya operado (1528).
 * «Se interna para operarse» las trae en `ligablesDelProposito`. Al que llega operado, solo la que no es lo que le hicieron.
 */
export function suspendidasAparte(d: DatosEmbudoIngreso): CirugiaLigable[] {
  if (d.via === "consulta_externa" && d.proposito === "cirugia") return [];
  const lista = (d.ligables ?? []).filter((c) => c.suspendida);
  if (d.via !== "posquirurgico" && !posoperadoDeExterna(d)) return lista;
  const hecha = yaLeHicieron(d);
  const lados = ["derecho", "izquierdo"];
  return lista.filter((c) => {
    const suyo = c.suspendida?.lado ?? "";
    const otroLado = lados.includes(suyo) && lados.includes(d.lado ?? "") && suyo !== d.lado;
    return !!hecha && (c.procedimiento.cie9 !== hecha || otroLado);
  });
}
/** La suspendida que se liga aparte: nunca se elige sola. */
export const suspendidaALigar = (d: DatosEmbudoIngreso): CirugiaLigable | null =>
  suspendidasAparte(d).find((c) => c.cirugiaId === d.ligarSuspendida) ?? null;

/** Cambió la persona (NSS o agregado): sus cirugías y lo que se contestó de ellas no se heredan (1528). */
export function alCambiarDePersona(
  antes: string,
  ahora: string,
): {
  cambio: Partial<DatosEmbudoIngreso>;
  previos: { limpiar: string[]; marcar: string[] };
} | null {
  if (!antes || antes === ahora) return null;
  return {
    cambio: { ligables: null, ligar: undefined, ligarSuspendida: undefined },
    previos: { limpiar: ["ligar", "suspendida"], marcar: [] },
  };
}

/** Tiene una suspendida: falta decir en qué paso se liga, o que no es ninguna, para no crear otra. */
export function pasoPorLigar(d: DatosEmbudoIngreso): "ligar" | "suspendida" | null {
  if (d.ligar !== "" && !cirugiaALigar(d) && ligablesDelProposito(d).some((c) => c.suspendida))
    return "ligar";
  if (d.ligarSuspendida !== "" && !suspendidaALigar(d) && suspendidasAparte(d).length)
    return "suspendida";
  return null;
}
export const ligarOk = (d: DatosEmbudoIngreso) => pasoPorLigar(d) === null;

/**
 * ¿Se pregunta el material? Cuando queda para cirugía (con protocolo), salvo el posquirúrgico y el
 * que se interna con su cirugía de Quirófano ligada (el material ya lo dice esa solicitud, salvo que
 * se haya suspendido y su pedido ya no exista).
 */
export function pideMaterial(d: DatosEmbudoIngreso): boolean {
  if (d.via === "posquirurgico" || !conProtocolo(d)) return false;
  const c = (d.via === "consulta_externa" ? cirugiaALigar(d) : null) ?? suspendidaALigar(d);
  return c?.para !== "operarse" || !!c.suspendida?.faltaMaterial;
}
export const materialOk = (d: DatosEmbudoIngreso) =>
  !pideMaterial(d) || d.material === "si" || d.material === "no";

/**
 * La operación de la urgencia sin registrar: su código CIE-9 y el complemento del médico,
 * obligatorio (decisión de Ángel): de 3 a 300 letras y no solo el nombre oficial del código.
 */
export const operacionOk = (d: Pick<DatosEmbudoIngreso, "operacion" | "operacionTexto">) =>
  !!d.operacion && complementoDeCodigoValido(d.operacionTexto, d.operacion.descripcion);

/**
 * La urgencia sin registrar necesita cirujano, diagnóstico (CIE-10), operación (CIE-9 con su
 * complemento) y motivo.
 */
export function urgenciaOk(d: DatosEmbudoIngreso): boolean {
  if (!urgenciaSinRegistro(d) || urgenciaRegistrada(d)) return true;
  return (
    !!d.cirujano &&
    !!d.dx &&
    operacionOk(d) &&
    !!d.motivoUrg &&
    (d.motivoUrg !== "otro" || (d.motivoUrgTexto ?? "").trim().length >= 3)
  );
}

export const tiroides = (d: DatosEmbudoIngreso) => !!d.cronicas?.includes("tiroides");
export const diabetes = (d: DatosEmbudoIngreso) => !!d.cronicas?.includes("diabetes");
/** Edad: la exacta si el paciente conocido tiene fecha de nacimiento; si no, la del agregado. */
export function edadDe(
  d: Pick<DatosEmbudoIngreso, "agregado" | "conocido">,
  ahora = ahoraDelServidor(),
): number | null {
  const nacio = d.conocido?.fechaNacimiento;
  if (nacio && /^\d{4}-\d{2}-\d{2}$/.test(nacio)) {
    // Día de calendario de la unidad (como edadAproximada): AAAA-MM-DD se compara como texto.
    const hoy = fechaMerida(ahora);
    return (
      Number(hoy.slice(0, 4)) - Number(nacio.slice(0, 4)) - (hoy.slice(5) < nacio.slice(5) ? 1 : 0)
    );
  }
  const a = validarAgregado(d.agregado);
  return a.valido ? edadAproximada(a.anioNacimiento, ahora) : null;
}

// ── Paciente que ya existe en el servicio (reingreso por afiliación, 0440) ──────
/** Lo que el servicio ya tiene de un paciente (app.paciente_por_nss), con el NSS canónico. */
export interface PacienteConocido {
  nombre: string;
  nss: string;
  agregado: string;
  sexo: "M" | "F" | null;
  /** AAAA-MM-DD, o null si no se guardó. */
  fechaNacimiento: string | null;
  /** Último egreso del servicio: es reingreso. null: existe pero nunca egresó de aquí. */
  egresoEn: string | null;
  dias: number | null;
  /**
   * Egresó «pasa a otro servicio» (0556) y vuelve: el servicio y la cama a donde se fue (se
   * precargan en el ingreso «De otro servicio»).
   */
  vuelta?: VueltaDeOtroServicio | null;
}

/** El nombre con el que se ingresa: el guardado del conocido, salvo que se haya corregido. */
export const nombreDe = (d: Pick<DatosEmbudoIngreso, "nombre" | "conocido" | "corregirNombre">) =>
  d.conocido && !d.corregirNombre ? d.conocido.nombre : d.nombre;

export const esReingreso = (d: Pick<DatosEmbudoIngreso, "conocido">) => !!d.conocido?.egresoEn;

/**
 * Elegido (o reconocido por NSS y agregado): su identidad guardada llena el embudo. `tecleado`:
 * el agregado que se escribió antes de confirmar «Es la misma persona»; queda solo como propuesta
 * de «Actualizar el agregado» (no cambia nada si no se guarda a propósito).
 */
export function conocerPaciente(
  d: DatosEmbudoIngreso,
  p: PacienteConocido,
  tecleado?: string,
): DatosEmbudoIngreso {
  // Vuelve a Ortopedia de donde se fue por cambio de servicio: de qué servicio y su cama ya están.
  const vuelta = d.via === "otro_servicio" ? p.vuelta : null;
  return {
    ...d,
    ...(vuelta
      ? {
          servicio: d.servicio ?? vuelta.servicio,
          camaOtro: d.camaOtro ?? vuelta.cama ?? null,
        }
      : {}),
    conocido: p,
    corregirNombre: false,
    nombre: p.nombre,
    agregado: p.agregado,
    agregadoNuevo: tecleado ?? p.agregado,
    actualizarAgregado: false,
  };
}

/**
 * Pasos que quedan contestados al reconocer al paciente, además de los de su identidad: si vuelve de
 * otro servicio a donde pasó (egreso por cambio de servicio), el servicio y su cama ya están.
 */
export function precargadosAlConocer(d: DatosEmbudoIngreso, p: PacienteConocido): string[] {
  if (d.via !== "otro_servicio" || !p.vuelta) return [];
  return d.camaOtro || p.vuelta.cama ? ["servicio", "camaOtro"] : ["servicio"];
}

/** Ya no es ese paciente (cambió el NSS o el agregado): su nombre guardado no se queda. */
export function soltarConocido(d: DatosEmbudoIngreso): DatosEmbudoIngreso {
  return {
    ...d,
    conocido: null,
    corregirNombre: false,
    nombre: "",
    agregadoNuevo: "",
    actualizarAgregado: false,
  };
}

// ── Familia: el NSS es por familia; el agregado distingue a cada persona ──────
const AGREGADO = /^([1-6])([MF])(\d{4})(OR|ES|PE)$/;

/**
 * ¿Es probable que dos agregados distintos sean la misma persona? Mismo sexo y mismo año (cambió
 * el dígito o el régimen), o un solo carácter distinto, o dos vecinos invertidos (1970 ↔ 1907).
 */
export function agregadosParecidos(a: string, b: string): boolean {
  const x = a.toUpperCase();
  const y = b.toUpperCase();
  if (x === y || x.length !== 8 || y.length !== 8) return false;
  const mx = AGREGADO.exec(x);
  const my = AGREGADO.exec(y);
  if (!mx || !my) return false;
  if (mx[2] === my[2] && mx[3] === my[3]) return true;
  const distintos: number[] = [];
  for (let i = 0; i < 8; i++) if (x[i] !== y[i]) distintos.push(i);
  if (distintos.length === 1) return true;
  const [i, j] = distintos;
  return distintos.length === 2 && j === i + 1 && x[i] === y[j] && x[j] === y[i];
}

/**
 * El familiar ya guardado con un agregado casi igual al escrito (misma persona probable), o null.
 * Con agregado idéntico no: ese ya se reconoce solo (`conciliarConocido`).
 */
export function familiarParecido(
  agregado: string,
  familia: readonly PacienteConocido[],
): PacienteConocido | null {
  const a = agregado.toUpperCase();
  if (familia.some((f) => f.agregado === a)) return null;
  return familia.find((f) => agregadosParecidos(a, f.agregado)) ?? null;
}

/** El agregado con el que se ingresa: el guardado, o el nuevo si se actualizó a propósito. */
export const agregadoDe = (
  d: Pick<DatosEmbudoIngreso, "agregado" | "conocido" | "agregadoNuevo" | "actualizarAgregado">,
) =>
  d.conocido && d.actualizarAgregado && agregadoOk(d.agregadoNuevo ?? "")
    ? (d.agregadoNuevo ?? "").toUpperCase()
    : d.agregado;

/**
 * Lo escrito en «Actualizar el agregado» se puede guardar: válido, distinto del guardado y que no
 * sea el de otro familiar (ese es otra persona: se elige de la lista del NSS).
 */
export function agregadoNuevoOk(
  d: Pick<DatosEmbudoIngreso, "conocido" | "agregadoNuevo">,
  familia: readonly PacienteConocido[],
): boolean {
  const n = (d.agregadoNuevo ?? "").toUpperCase();
  return (
    !!d.conocido &&
    agregadoOk(n) &&
    n !== d.conocido.agregado &&
    !familia.some((f) => f.agregado === n && f.agregado !== d.conocido?.agregado)
  );
}

/** Respuesta de app.paciente_por_nss para esas claves (NSS canónico; agregado o ""). */
export interface ConsultaNss {
  nss: string;
  agregado: string;
  pacientes: readonly PacienteConocido[];
}

/**
 * Concilia lo capturado con lo que el servicio ya tiene. Con NSS y agregado de un paciente que ya
 * existe, su identidad guardada manda (el nombre ya no se pregunta: queda «previo»); si después
 * cambian el NSS o el agregado, se suelta y el nombre se vuelve a preguntar. null: nada que hacer.
 * `nss` y `agregado` son las claves de lo capturado ahora (canónicas, o "" si aún no son válidas).
 */
export function conciliarConocido(
  d: DatosEmbudoIngreso,
  nss: string,
  agregado: string,
  consulta: ConsultaNss | null,
): { cambio: DatosEmbudoIngreso; previos: { limpiar: string[]; marcar: string[] } } | null {
  if (d.conocido) {
    if (d.conocido.nss === nss && d.conocido.agregado === agregado) return null;
    return { cambio: soltarConocido(d), previos: { limpiar: ["agregado", "nombre"], marcar: [] } };
  }
  if (!nss || !agregado || !consulta || consulta.nss !== nss || consulta.agregado !== agregado)
    return null;
  const p = consulta.pacientes.find((x) => x.agregado === agregado);
  return p
    ? {
        cambio: conocerPaciente(d, p),
        previos: { limpiar: [], marcar: ["nombre", ...precargadosAlConocer(d, p)] },
      }
    : null;
}
export const conProtocolo = (d: DatosEmbudoIngreso) =>
  d.via === "otro_servicio"
    ? d.preq === "si"
    : posoperadoDeExterna(d)
      ? false
      : requiereProtocolo(d.via, d.preq === null ? null : d.preq === "si");
/**
 * Las valoraciones que pide este ingreso (regla del dominio, 0598): con protocolo, la VPA siempre
 * y la VPO si pasa de la edad de valoración o tiene alguna crónica; sin protocolo, ninguna.
 */
export const valoracionesDelIngreso = (
  d: DatosEmbudoIngreso,
  cfg = CONFIG_CENSO_FABRICA,
): ("vpo" | "vpa")[] =>
  conProtocolo(d) ? valoracionesDelProtocolo(edadDe(d) ?? 0, d.cronicas ?? [], cfg) : [];
/**
 * Resultado de la valoración ya hecha: solo si su casilla está marcada en «¿Qué estudios ya
 * tiene?» y la regla la pide. null = nace pendiente.
 */
export const resultadoValoracion = (
  d: DatosEmbudoIngreso,
  k: "vpo" | "vpa",
  cfg = CONFIG_CENSO_FABRICA,
): ResultadoValoracion | null =>
  d.estudios?.includes(k) && valoracionesDelIngreso(d, cfg).includes(k) ? d[k] : null;
/** De otro servicio que pasa a cargo de Ortopedia en una cama nueva (de Ortopedia, 0558). */
export const camaPropiaDeOtroServicio = (
  d: Pick<DatosEmbudoIngreso, "via" | "cargo" | "camaQueda" | "cama">,
): boolean =>
  d.via === "otro_servicio" &&
  d.cargo === "ortopedia" &&
  d.camaQueda === "nueva" &&
  !!d.cama &&
  d.cama !== "espera";
/** Otro servicio: "¿Va a requerir cirugía?" sin respuesta o "No se sabe" → pregunta pendiente. */
export const cirugiaPorDefinir = (d: DatosEmbudoIngreso) =>
  d.via === "otro_servicio" && d.preq !== "si" && d.preq !== "no";
export const preqSugerido = (via: ViaIngreso): "si" | "no" | null => {
  const s = protocoloSugerido(via);
  return s === null ? null : s ? "si" : "no";
};
export const labsDelIngreso = (d: DatosEmbudoIngreso): ClaveLab[] => [
  "hb",
  "tp",
  "plaquetas",
  "glucosa",
  ...(tiroides(d) ? (["tsh"] as const) : []),
];
/** Valores de laboratorio capturados en la batería (plaquetas en miles, como se teclean). */
export function labsDe(d: DatosEmbudoIngreso): Partial<Record<ClaveLab, ValorLab>> {
  if (d.labsModo !== "capt" || !d.bateria) return {};
  const v = valoresBateria(d.bateria);
  const r: Partial<Record<ClaveLab, ValorLab>> = {};
  for (const k of labsDelIngreso(d)) if (v[k] !== undefined) r[k] = v[k] as number;
  return r;
}

/** Hb posquirúrgica: el valor de la batería, "pedir" o null (sin contestar). */
export function hbpqDe(d: DatosEmbudoIngreso): ValorLab | null {
  if (d.hbpq === "pedir") return "pedir";
  const v = numeroDeTexto(d.bateria?.valores.hb);
  return v ?? (typeof d.hbpq === "number" ? d.hbpq : null);
}

/** Renglones de la batería del ingreso: los habituales; en posquirúrgico, la Hb de control. */
export const renglonesIngreso = (d: DatosEmbudoIngreso): FijoBateria[] =>
  d.via === "posquirurgico" ? ["hb"] : labsDelIngreso(d);

/** Lo que la base rechazaría de la batería del ingreso (null si está bien o no hay batería). */
export function problemaBateriaIngreso(
  d: DatosEmbudoIngreso,
  ahora = ahoraDelServidor(),
  zona?: string | null,
): string | null {
  return problemaBateria(d.bateria, new Date(d.ingresoEn), ahora, renglonesIngreso(d), zona);
}

/** Cirugía mayor por la regla (procedimiento o diagnóstico): la sugerencia del Sí/No del médico. */
export function mayorPorRegla(d: DatosEmbudoIngreso): boolean {
  return !!d.cirugiaInfo?.mayor || !!d.dx?.mayor;
}

/**
 * Hb posquirúrgica sugerida: cirugía mayor o sangrado > 100 ml. La cirugía mayor la marca el médico
 * (Sí/No); sin marcar vale la regla. Urgencia sin registro de sangrado: se ofrece salvo que el médico
 * diga que no fue mayor.
 */
export function hbPosqxSugerida(d: DatosEmbudoIngreso, cfg = CONFIG_CENSO_FABRICA): boolean {
  if (d.via !== "posquirurgico") return false;
  if (d.mayor === "si") return true;
  if (d.cirugia === "urgencia") return d.mayor !== "no";
  const c = d.cirugiaInfo;
  if (!c) return false;
  const sangro = c.sangradoMl !== null && c.sangradoMl > cfg.sangrado_sugiere_hb_ml;
  if (d.mayor === "no") return sangro;
  return mayorPorRegla(d) || sangro;
}

/** Lo que se pide con «Pedir Hb posquirúrgica»: lo marcado de la lista y el «otro» escrito. */
export function pedidoHbPosqx(d: Pick<DatosEmbudoIngreso, "hbpqPedido" | "hbpqOtro">): string[] {
  const marcados = d.hbpqPedido ?? PEDIDO_HB_POSQX_FABRICA;
  const otro = (d.hbpqOtro ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  return [...PEDIDO_HB_POSQX.filter((x) => marcados.includes(x)), ...(otro ? [otro] : [])];
}

/** "biometría hemática, química sanguínea y electrolitos" (descripción del pendiente). */
export function textoPedidoHbPosqx(
  d: Pick<DatosEmbudoIngreso, "hbpqPedido" | "hbpqOtro">,
): string | null {
  const p = pedidoHbPosqx(d);
  if (!p.length) return null;
  const catalogo = new Set<string>(PEDIDO_HB_POSQX);
  return yLista(p.map((x) => (catalogo.has(x) ? x[0].toLowerCase() + x.slice(1) : x)));
}

/**
 * ¿Queda el pendiente de la Hb posquirúrgica? Cuando se sugiere y no se capturó un valor: se haya
 * pedido o se haya dejado sin contestar (el resumen lo anuncia en los dos casos).
 */
export function pideHbPosqx(d: DatosEmbudoIngreso, cfg = CONFIG_CENSO_FABRICA): boolean {
  return hbPosqxSugerida(d, cfg) && typeof hbpqDe(d) !== "number";
}

// ── Pasos ──────────────────────────────────────────────────────────────────────
/**
 * Identidad: el NSS primero (decisión del 3-dic: si el paciente ya existe en el servicio, sus datos
 * se cargan solos y no se reteclea el nombre). En el mismo paso, la foto de la cartilla. Luego el
 * agregado (con el NSS dice quién es) y, solo si es nuevo, el nombre.
 */
export const PASOS_IDENTIDAD = ["nss", "revisar", "agregado", "nombre"] as const;
/** Pasos donde no se ofrece "Ir al resumen" (son o llevan a los obligatorios). */
export const SIN_IR_AL_RESUMEN = new Set<string>([
  ...PASOS_IDENTIDAD,
  "dx",
  "complemento",
  "lado",
  "imagenLesion",
  "imagenResultado",
  "qx",
  "cirujano",
  "titular",
  "operacion",
  "motivoUrg",
  "ligar",
  "suspendida",
  "material",
]);

export function pasosIngreso(d: DatosEmbudoIngreso, cfg = CONFIG_CENSO_FABRICA): string[] {
  const s: string[] = [];
  if (d.via === "posquirurgico") {
    s.push("qx");
    if (d.cirugia === "urgencia") s.push("cirujano");
    if (d.suplido) s.push("titular");
  }
  s.push("nss");
  if (d.ocr) s.push("revisar");
  else s.push("agregado", "nombre");
  // Quien operó no puede ser tratante (1242): se elige. Después de la identidad, para no
  // preguntarlo si ya está internado (el embudo lo marca «previo»).
  if (eligeTratante(d)) s.push("med");
  s.push("dx", "complemento");
  if (d.dx?.admiteLado) s.push("lado");
  // 1129: las fotos del estudio de la lesión (y, ya operado, las del resultado), obligatorias.
  s.push("imagenLesion");
  if (d.via === "posquirurgico") s.push("imagenResultado");
  // Urgencia sin programar (0967): la operación y el motivo, salvo que Quirófano ya la registró.
  if (urgenciaSinRegistro(d) && !urgenciaRegistrada(d)) s.push("operacion", "motivoUrg");
  // Otro servicio: de qué servicio y su cama; «¿Quién lo lleva?» (pasa a cargo de Ortopedia, en su
  // cama o en una nueva, o interconsulta en manejo conjunto, 0556); "¿Va a requerir cirugía?" en
  // lugar de la pregunta de protocolo; el motivo del manejo conjunto si no se va a operar.
  if (d.via === "otro_servicio") {
    s.push("servicio", "camaOtro", "cargo");
    if (d.cargo === "ortopedia") {
      s.push("camaQueda");
      if (d.camaQueda === "nueva") s.push("cama");
    }
    s.push("preq");
    if (d.cargo === "conjunto" && d.preq !== "si") s.push("motivoOtro");
  }
  if (d.via === "consulta_externa") {
    s.push("proposito");
    // Su cirugía en Quirófano (programada u operada), para ligarla sin capturar doble (0951).
    if (ligablesDelProposito(d).length) s.push("ligar");
  }
  // Entra por otra cosa y tiene una suspendida que espera fecha: ¿se liga? (1528)
  if (suspendidasAparte(d).length) s.push("suspendida");
  if (d.via !== "otro_servicio") {
    s.push("cama");
    // Espera cama: «¿Desde qué hora está en urgencias / en recuperación?» (ronda del 2-dic; 0410).
    if (d.cama === "espera") s.push("llegada");
  }
  if (d.via === "posquirurgico") {
    s.push("mayor");
    if (hbPosqxSugerida(d, cfg)) s.push("hbpq");
    s.push("labesp");
  }
  s.push("cronicas", "alergias", "anticoag");
  if (d.via !== "posquirurgico") {
    if (d.via !== "otro_servicio" && !posoperadoDeExterna(d)) s.push("preq");
    // Queda para cirugía: «¿Requiere material de osteosíntesis?», Sí o No (0968).
    if (pideMaterial(d)) s.push("material");
    if (conProtocolo(d)) {
      s.push("labs");
      if (d.labsModo === "capt") s.push("bateria");
    }
    // Con protocolo: ECG, tele y valoraciones ya hechas (la lesión ya tiene su paso de fotos).
    if (conProtocolo(d)) s.push("estudios");
    // Las valoraciones son casillas de «¿Qué estudios ya tiene?» (0598): solo la marcada pregunta
    // su resultado (y su texto si no es «Apto»); la que no, nace pendiente sin preguntar nada.
    for (const k of valoracionesDelIngreso(d, cfg)) {
      if (!d.estudios?.includes(k)) continue;
      s.push(k);
      if (d[k] && d[k] !== "apto") s.push(`${k}Nota`);
    }
  } else {
    s.push("salida");
    if (d.salida === "en_evolucion") s.push("motivoEvol");
  }
  if (d.grave) s.push("graveMotivo");
  s.push("resumen");
  return s;
}

/** Al corregir un paso desde el resumen, qué otros pasos puede volver necesarios. */
export const DEPENDENCIAS_INGRESO: Record<string, readonly string[]> = {
  grave: ["graveMotivo"],
  vpo: ["vpoNota"],
  vpa: ["vpaNota"],
  nss: ["revisar", "agregado", "nombre", "suspendida", "vpo", "vpa"],
  dx: ["lado"],
  mayor: ["hbpq"],
  labs: ["bateria"],
  // Marcar una valoración ya hecha pregunta su resultado (y su texto si no es «Apto»).
  estudios: ["vpo", "vpoNota", "vpa", "vpaNota"],
  servicio: ["camaOtro"],
  cargo: ["camaQueda", "cama", "motivoOtro"],
  camaQueda: ["cama"],
  cama: ["llegada"],
  cirujano: ["med"],
  qx: [
    "cirujano",
    "titular",
    "med",
    "nss",
    "revisar",
    "agregado",
    "nombre",
    "dx",
    "complemento",
    "lado",
    "mayor",
    "hbpq",
    "cronicas",
    "alergias",
    "anticoag",
    "operacion",
    "motivoUrg",
    "suspendida",
  ],
  proposito: [
    "ligar",
    "suspendida",
    "preq",
    "material",
    "labs",
    "bateria",
    "estudios",
    "vpo",
    "vpa",
  ],
  ligar: ["suspendida", "material"],
  suspendida: ["material"],
  operacion: ["suspendida"],
  cronicas: ["vpo", "vpa"],
  agregado: ["nombre", "suspendida", "vpo", "vpa"],
  revisar: ["suspendida", "vpo", "vpa"],
  // «Actualizar el agregado» (solo desde el resumen) no vuelve a preguntar nada: la persona y su
  // edad (fecha de nacimiento o agregado guardados) son las mismas.
  salida: ["motivoEvol"],
  preq: ["material", "labs", "bateria", "estudios", "vpo", "vpa", "motivoOtro"],
};

// ── Lo que se prevé (resumen) ──────────────────────────────────────────────────
export interface PendientePrevisto {
  texto: string;
  icono:
    | "documento"
    | "escudo"
    | "pastilla"
    | "gota"
    | "matraz"
    | "ecg"
    | "radiografia"
    | "estetoscopio"
    | "reloj"
    | "edificio"
    | "puerta"
    | "actividad"
    | "persona";
}

/** "Falta electrocardiograma" → "falta electrocardiograma"; siglas y unidades intactas (Hb, TP, VPO, g/dL). */
export const minusculaInicial = (t: string) =>
  /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2}/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;

/** Lo que tiene un valor (no "pedir"). */
const conValor = (v: ValorLab | undefined | null): v is number => typeof v === "number";

export function pendientesPrevistos(
  d: DatosEmbudoIngreso,
  cfg = CONFIG_CENSO_FABRICA,
): PendientePrevisto[] {
  const p: PendientePrevisto[] = [];
  const P = (texto: string, icono: PendientePrevisto["icono"]) => p.push({ texto, icono });
  if (d.cronicas === null) P(ETIQUETA_PENDIENTE.preguntar_cronicas, "documento");
  if (d.alergias === null) P(ETIQUETA_PENDIENTE.preguntar_alergias, "escudo");
  else if (d.alergias.includes("Otra")) P("Especificar la alergia «otra»", "escudo");
  if (d.anticoag === null) P(ETIQUETA_PENDIENTE.preguntar_anticoagulante, "pastilla");
  // 1129: sin estudio (o con fotos que aún no suben) queda el de la lesión, con o sin protocolo.
  if (d.estudioLesion?.decision === "sin_estudio") P(ETIQUETA_PENDIENTE.rx_lesion, "radiografia");
  if (
    d.via === "posquirurgico" &&
    (d.estudioResultado?.decision === "sin_estudio" || d.estudioResultado?.decision === "en_espera")
  )
    P(`${ETIQUETA_PENDIENTE.rx_control}: resultado posquirúrgico`, "radiografia");
  if (d.via === "posquirurgico") {
    if (pideHbPosqx(d, cfg)) {
      const pedido = textoPedidoHbPosqx(d);
      P(`${ETIQUETA_PENDIENTE.hb_posquirurgica}${pedido ? `: ${pedido}` : ""}`, "gota");
    }
    if (d.labEsp === null) P("¿Pidieron laboratorio especial?", "matraz");
    else for (const l of d.labEsp) P(`Laboratorio especial: ${l.toLowerCase()}`, "matraz");
    if (!d.salida) P("Definir salida: alta, prealta o evolución", "puerta");
    if (d.salida === "en_evolucion" && !motivoDeEvolucion(d))
      P("Anotar motivo de evolución", "actividad");
    if (d.cirugia === "urgencia" && !d.cirujano) P("Anotar quién lo operó", "persona");
  } else if (conProtocolo(d)) {
    const labs = labsDe(d);
    const faltan = (["hb", "tp", "plaquetas"] as const).filter((k) => !conValor(labs[k]));
    if (d.labsModo === "tomados") P(ETIQUETA_PENDIENTE.labs_tomados, "matraz");
    else if (d.labsModo !== "capt") P(ETIQUETA_PENDIENTE.labs_prequirurgicos, "matraz");
    else if (faltan.length)
      P(
        `${ETIQUETA_PENDIENTE.labs_prequirurgicos} (faltan ${yLista(faltan.map((k) => definicionesLabs(cfg)[k].corto))})`,
        "matraz",
      );
    if (tiroides(d) && !conValor(labs.tsh)) P(ETIQUETA_PENDIENTE.tomar_tsh, "matraz");
    if (!d.estudios?.includes("ecg")) P(ETIQUETA_PENDIENTE.ecg, "ecg");
    // La imagen de la lesión ya no se marca aquí: la cierra su foto (1129, paso imagenLesion).
    if (!d.estudios?.includes("tele")) P(ETIQUETA_PENDIENTE.rx_torax, "radiografia");
    // VPA siempre (0598); VPO si la regla la pide. Sin su casilla y su resultado, nace pendiente.
    for (const k of valoracionesDelIngreso(d, cfg))
      if (!resultadoValoracion(d, k, cfg)) P(ETIQUETA_PENDIENTE[k], "estetoscopio");
  }
  if (pideMaterial(d) && d.material === "si")
    P(ETIQUETA_PENDIENTE.material_osteosintesis, "documento");
  if (d.via === "otro_servicio") {
    if (cirugiaPorDefinir(d)) P(ETIQUETA_PENDIENTE.preguntar_cirugia, "persona");
    if (d.cargo === "conjunto") P("Actualización diaria (manejo conjunto)", "reloj");
    if (!d.cargo) P("¿Pasa a cargo de Ortopedia o es interconsulta?", "edificio");
    if (!camaPropiaDeOtroServicio(d) && (!d.camaOtro || d.camaOtro === "nose"))
      P(ETIQUETA_PENDIENTE.anotar_cama, "edificio");
  }
  return p;
}

export interface EstadoPrevisto {
  color: "verde" | "amarillo" | "rojo" | "gris";
  titulo: string;
  detalle: string;
}

/** Cómo entrará al censo, con las reglas del dominio (semáforo de app.semaforo_prequirurgico). */
export function estadoPrevisto(d: DatosEmbudoIngreso, cfg = CONFIG_CENSO_FABRICA): EstadoPrevisto {
  if (d.via === "posquirurgico") {
    if (d.salida === "alta")
      return {
        color: "verde",
        titulo: "Entrará como: Listo para alta",
        detalle: "Menos de 24 h; puede irse hoy.",
      };
    if (d.salida === "prealta")
      return {
        color: "verde",
        titulo: "Entrará como: Prealta",
        detalle: "Más de 24 h; pasa sola a listo para alta.",
      };
    if (d.salida === "en_evolucion") {
      const m = motivoDeEvolucion(d);
      return {
        color: "gris",
        titulo: `Entrará como: En evolución${m ? ` · ${m[0].toLowerCase()}${m.slice(1)}` : ""}`,
        detalle: "Sin fecha: complicación, grave u otro servicio.",
      };
    }
    return {
      color: "gris",
      titulo: "Entrará como: En evolución · vigilancia posquirúrgica",
      detalle: "Hasta que definas la salida.",
    };
  }
  if (d.via === "otro_servicio" && !conProtocolo(d))
    return {
      color: "gris",
      titulo:
        d.cargo === "conjunto"
          ? `Entrará como: En evolución · manejo conjunto con ${d.servicio ?? "otro servicio"}`
          : "Entrará como: En evolución · manejo médico",
      detalle: cirugiaPorDefinir(d)
        ? "Pedirá una actualización diaria. «¿Va a requerir cirugía?» queda por responder."
        : "Seguimiento con actualización diaria; sin protocolo prequirúrgico.",
    };
  if (posoperadoDeExterna(d))
    return {
      color: "gris",
      titulo: "Entrará como: En evolución · vigilancia posquirúrgica",
      detalle: cirugiaALigar(d)
        ? "Con su cirugía de Quirófano ligada."
        : "Sin cirugía de Quirófano ligada.",
    };
  const ligada = d.via === "consulta_externa" ? cirugiaALigar(d) : null;
  if (ligada?.para === "operarse" && ligada.programada)
    return {
      color: "verde",
      titulo: "Entrará como: Programado",
      detalle: `Su cirugía: ${ligada.programada.texto}.`,
    };
  if (!conProtocolo(d))
    return {
      color: "gris",
      titulo: "Entrará como: En evolución · manejo médico",
      detalle: "Sin protocolo prequirúrgico: no se crean pendientes de protocolo.",
    };
  const abiertos: TipoPendiente[] = [];
  if (!d.estudios?.includes("ecg")) abiertos.push("ecg");
  if (d.estudioLesion?.decision === "sin_estudio") abiertos.push("rx_lesion");
  if (!d.estudios?.includes("tele")) abiertos.push("rx_torax");
  for (const k of valoracionesDelIngreso(d, cfg))
    if (!resultadoValoracion(d, k, cfg)) abiertos.push(k);
  const capt = labsDe(d);
  const labs = Object.fromEntries(
    (["hb", "tp", "plaquetas", "glucosa", "tsh"] as const).map((k) => {
      const v = capt[k];
      return [k, conValor(v) ? { valor: k === "plaquetas" ? v * 1000 : v } : null];
    }),
  );
  const s = semaforoPrequirurgico(
    {
      grave: !!d.grave,
      graveMotivo: d.graveMotivo,
      impedimentos: [],
      comorbilidades: d.cronicas ?? [],
      labs,
      valoraciones: {
        vpo: resultadoValoracion(d, "vpo", cfg),
        vpa: resultadoValoracion(d, "vpa", cfg),
      },
      pendientesAbiertos: abiertos,
      enProtocolo: true,
    },
    cfg,
  );
  const conRecomendaciones = (["vpo", "vpa"] as const)
    .filter((k) => resultadoValoracion(d, k, cfg) === "apto_con_recomendaciones")
    .map((k) => `${k.toUpperCase()} con recomendaciones: se verán al programar y en la entrega`);
  if (s.color === "verde")
    return {
      color: "verde",
      titulo: "Entrará como: Listo para programar",
      detalle: ["Tiene protocolo completo.", ...conRecomendaciones].join(" "),
    };
  const motivos = s.motivos.slice(0, 4).map((m) => minusculaInicial(m.texto));
  return {
    color: s.color,
    titulo: "Entrará como: Recién ingresado · completar protocolo",
    detalle:
      `${s.color === "rojo" ? "No operable por ahora" : "Le falta protocolo"}: ${motivos.join(", ")}${s.motivos.length > 4 ? "…" : "."}` +
      (conRecomendaciones.length ? ` ${conRecomendaciones.join(". ")}.` : ""),
  };
}

export function lineaResuelto(
  d: DatosEmbudoIngreso,
  medico: (Persona & { fuente: FuenteMedico }) | null = d.medico,
): {
  via: string;
  hora: string;
  medico: string | null;
  fuente: string;
} {
  const hora = new Date(d.ingresoEn).toLocaleTimeString("es-MX", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "America/Merida",
  });
  return {
    via: ETIQUETA_VIA[d.via],
    hora,
    medico: medico?.nombre ?? null,
    fuente: medico ? textoFuente(medico.fuente, d.cirujano?.nombre) : "",
  };
}

// ── Traducción a las operaciones del servidor ──────────────────────────────────
export type AccionDespues =
  /** Interconsulta de otro servicio: la marca de manejo conjunto (0556), origen «ingreso». */
  | { tipo: "manejo_conjunto"; servicio: string; motivo: string | null }
  | { tipo: "salida"; salida: SalidaOperado; motivo: string | null; cirugiaId: string | null }
  | { tipo: "estado"; estado: "listo_para_alta" | "prealta" | "en_evolucion"; motivo: string }
  | {
      tipo: "pendiente";
      pendiente: TipoPendiente;
      descripcion?: string;
      /** Detalle estructurado (p. ej. lo pedido con la Hb posquirúrgica). */
      datos?: { pedido: string[] };
    }
  /** La batería de laboratorios (o la Hb posquirúrgica), en una sola operación (0145). */
  | { tipo: "bateria"; entrada: EntradaBateria }
  /** Sí/No del médico sobre la cirugía registrada (la de urgencia sin registro no tiene dónde). */
  | { tipo: "cirugia_mayor"; cirugiaId: string; mayor: boolean }
  | {
      tipo: "valoracion";
      valoracion: "vpo" | "vpa";
      resultado: ResultadoValoracion;
      nota: string | null;
    }
  /** Cambio del tratante hecho por el jefe en urgencias o de otro servicio (la base lo asigna sola). */
  | { tipo: "reasignar"; medicoId: string }
  /** Espera cama (0193, 0410): dónde (si no es urgencias sin detalle) y desde cuándo (si no es ahora). */
  | {
      tipo: "espera_cama";
      lugar: LugarEspera;
      detalle: string | null;
      desde: string | null;
      /** No se supo la hora de llegada: desde el ingreso, aproximada. */
      aproximada?: true;
    }
  | { tipo: "labs_tomados" }
  /** Posquirúrgico de urgencia sin programar (0967): registra (o liga) su urgencia en Quirófano. */
  | {
      tipo: "urgencia";
      datos: {
        diagnosticoCie10: string;
        diagnosticoTexto?: string;
        procedimientoCie9: string;
        procedimientoTexto?: string;
        motivo: MotivoUrgencia;
        motivoTexto?: string;
        cirujanoId: string;
      } | null;
    }
  /** Liga su cirugía de Quirófano (app.fn_ligar_cirugia, 0951): la de la consulta externa o su suspendida (1528). */
  | { tipo: "ligar"; cirugiaId: string; version?: number }
  /** ¿Requiere material de osteosíntesis? (0968). */
  | { tipo: "material"; requiere: boolean }
  /**
   * El estudio de imagen (1129): la lesión o el resultado posquirúrgico. Deja listo su pendiente
   * (con o sin protocolo) y, sin estudio o no aplica, lo decide; con fotos, el embudo las sube
   * al pendiente que se devuelve y lo cierra.
   */
  | {
      tipo: "estudio_imagen";
      momento: "lesion" | "resultado";
      decision: "fotos" | "sin_estudio" | "no_aplica" | "en_espera";
      motivo?: MotivoSinEstudio;
      texto?: string;
      /** Resultado de la cirugía registrada que se liga al ingreso. */
      cirugiaId?: string;
    };

export interface PlanIngreso {
  ingreso: Omit<DatosIngreso, "clave">;
  despues: AccionDespues[];
}

const LADOS: Record<string, LadoDiagnostico> = {
  derecho: "derecho",
  izquierdo: "izquierdo",
  bilateral: "bilateral",
  no_aplica: "no_aplica",
};

/** Lo capturado → DatosIngreso (app.fn_ingresar_paciente + fn_completar_ingreso) y lo que sigue. */
export function planDeIngreso(
  d: DatosEmbudoIngreso,
  cfg = CONFIG_CENSO_FABRICA,
  /** Zona de la unidad: en ella cae el día de los laboratorios. */
  zona?: string | null,
): PlanIngreso {
  const nss = nssParaGuardar(d.nss);
  const agr = validarAgregado(d.agregado);
  const posqx = d.via === "posquirurgico";
  const proto = conProtocolo(d);
  // Laboratorios: una batería con la fecha que eligió quien captura (0145); la base cierra
  // "Pedir laboratorios" cuando quedan Hb, TP y plaquetas. Sin fecha o con valores que la base
  // rechazaría no se manda (el embudo no deja confirmar así).
  const conBateria =
    ((proto && d.labsModo === "capt") ||
      (posqx && hbPosqxSugerida(d, cfg) && conValor(hbpqDe(d)))) &&
    !!d.bateria &&
    problemaBateriaIngreso(d, undefined, zona) === null;
  const bateria: EntradaBateria | null = conBateria
    ? entradaDeBateria(d.bateria, {
        zona,
        soloFijos: renglonesIngreso(d),
        contexto: posqx ? "posquirurgico" : "prequirurgico",
      })
    : null;
  const protocolo: ("labs" | "ecg" | "rx_lesion" | "rx_torax")[] = [];
  if (proto) {
    if (d.estudios?.includes("ecg")) protocolo.push("ecg");
    // La radiografía de la lesión ya no se marca: la cierra su foto (1129, estudio_imagen abajo).
    if (d.estudios?.includes("tele")) protocolo.push("rx_torax");
  }
  const otroServicio = d.via === "otro_servicio";
  const camaOtro = d.camaOtro && d.camaOtro !== "nose" ? d.camaOtro.trim().toUpperCase() : null;
  // Pasa a cargo de Ortopedia en una cama nueva: es de Ortopedia (0558), no la del otro servicio.
  const camaPropia = camaPropiaDeOtroServicio(d);
  // via_ingreso_detalle solo vale para "de otro servicio" (check estancias_via_detalle): el
  // servicio. Su cama se guarda como cama real (cama ajena, 0151); sin cama queda "Sin cama" y
  // el pendiente de anotarla. El "¿Para qué ingresa?" de consulta externa viaja como tratamiento
  // que requiere (entrega de guardia).
  const detalle = otroServicio ? (d.servicio ?? "Otro servicio") : undefined;
  const tratamientoRequerido =
    d.via === "consulta_externa" && d.proposito ? TRATAMIENTO_DE_PROPOSITO[d.proposito] : undefined;

  let medicoTratanteId: string | undefined;
  if (posqx) {
    if (d.suplido && d.titular) medicoTratanteId = d.titular.id;
    else if (d.medico?.fuente === "manual" || d.medico?.fuente === "elegido")
      medicoTratanteId = d.medico.id;
  } else if (d.via === "consulta_externa" && d.medico) medicoTratanteId = d.medico.id;

  const ingreso: Omit<DatosIngreso, "clave"> = {
    nombre: nombreDe(d).trim().replace(/\s+/g, " "),
    corregirNombre: d.conocido && d.corregirNombre ? true : undefined,
    agregadoNuevo: agregadoDe(d) !== d.agregado ? agregadoDe(d) : undefined,
    fechaNacimiento: d.conocido?.fechaNacimiento ?? undefined,
    via: d.via,
    nss: nss ?? d.nss,
    agregado: agr.valido ? agr.agregado : d.agregado,
    diagnosticoCie10: d.dx?.cie10 ?? undefined,
    // El complemento va en diagnostico_texto (la descripción del CIE-10 no se guarda aparte).
    diagnosticoTexto: d.complemento.trim().replace(/\s+/g, " ") || undefined,
    lado: d.lado ? LADOS[d.lado] : undefined,
    cama: camaPropia
      ? (d.cama ?? undefined)
      : otroServicio
        ? (camaOtro ?? undefined)
        : d.cama && d.cama !== "espera"
          ? d.cama
          : undefined,
    camaPropia: camaPropia ? true : undefined,
    viaDetalle: detalle,
    tratamientoRequerido,
    ingresoEn: d.ingresoEn,
    comorbilidades: d.cronicas ?? undefined,
    alergias: d.alergias === null ? undefined : d.alergias,
    sinAlergiasConocidas: d.alergias === null ? undefined : d.alergias.length === 0,
    anticoagulante: d.anticoag === null ? undefined : d.anticoag !== "no",
    anticoagulanteDetalle: d.anticoag && d.anticoag !== "no" ? d.anticoag : undefined,
    estudiosImagen: estudiosImagenDe(d.estudioLesion) as ("radiografia" | "tac" | "rm")[],
    requiereProtocolo: posqx
      ? undefined
      : otroServicio || posoperadoDeExterna(d)
        ? proto
        : d.preq === null
          ? undefined
          : d.preq === "si",
    medicoTratanteId,
    cirugiaId: posqx && d.cirugia && d.cirugia !== "urgencia" ? d.cirugia : undefined,
    cirujanoId: posqx && d.cirugia === "urgencia" ? d.cirujano?.id : undefined,
    suplencia: posqx && d.suplido ? true : undefined,
    // La Hb posquirúrgica pedida va como pendiente con lo que se pidió (abajo), no como bandera.
    pedirHbPosquirurgica: undefined,
    labsEspeciales: posqx && d.labEsp?.length ? d.labEsp : undefined,
    grave: d.grave ? true : undefined,
    graveMotivo: d.grave ? d.graveMotivo.trim() || undefined : undefined,
    protocolo: protocolo.length ? protocolo : undefined,
  };
  // Sin respuesta a la pregunta de protocolo vale la sugerencia; los envoltorios mandan
  // `undefined` y la base aplica app.protocolo_sugerido.

  const despues: AccionDespues[] = [];
  if (bateria) despues.push({ tipo: "bateria", entrada: bateria });
  if ((d.via === "urgencias" || d.via === "otro_servicio") && d.medico?.fuente === "manual")
    despues.push({ tipo: "reasignar", medicoId: d.medico.id });
  if (posqx) {
    // Primero la marca: la salida del operado ya la toma en cuenta para sugerir la Hb.
    if (d.cirugia && d.cirugia !== "urgencia" && d.mayor)
      despues.push({ tipo: "cirugia_mayor", cirugiaId: d.cirugia, mayor: d.mayor === "si" });
    if (pideHbPosqx(d, cfg)) {
      // «Pedir Hb posquirúrgica»: queda registrado qué se pidió (descripción y datos) y cuándo (la
      // hora del pendiente). Sin contestar vale la biometría hemática sola.
      const pedido = pedidoHbPosqx(d);
      const texto = textoPedidoHbPosqx(d);
      despues.push({
        tipo: "pendiente",
        pendiente: "hb_posquirurgica",
        ...(texto ? { descripcion: texto, datos: { pedido } } : {}),
      });
    }
    if (d.labEsp === null)
      despues.push({
        tipo: "pendiente",
        pendiente: "otro",
        descripcion: "¿Pidieron laboratorio especial?",
      });
    const motivo = d.salida === "en_evolucion" ? motivoDeEvolucion(d) : d.motivoEvol;
    if (d.salida && (d.salida !== "en_evolucion" || motivo)) {
      if (d.cirugia && d.cirugia !== "urgencia")
        despues.push({
          tipo: "salida",
          salida: d.salida,
          motivo,
          cirugiaId: d.cirugia,
        });
      else
        despues.push({
          tipo: "estado",
          estado: d.salida === "alta" ? "listo_para_alta" : d.salida,
          motivo:
            d.salida === "en_evolucion"
              ? (motivo as string)
              : d.salida === "alta"
                ? "Alta tras cirugía"
                : "Prealta (24 h)",
        });
    }
    if (!d.salida)
      despues.push({
        tipo: "pendiente",
        pendiente: "otro",
        descripcion: "Definir salida: alta, prealta o evolución",
      });
    if (d.salida === "en_evolucion" && !motivo)
      despues.push({
        tipo: "pendiente",
        pendiente: "otro",
        descripcion: "Anotar motivo de evolución",
      });
  }
  if (d.alergias?.includes("Otra"))
    despues.push({
      tipo: "pendiente",
      pendiente: "otro",
      descripcion: "Especificar la alergia «otra»",
    });
  if (proto && d.labsModo === "tomados") despues.push({ tipo: "labs_tomados" });
  const lugarEspera = lugarEsperaDe(d);
  const detalleEsperaCama = esperaDetalleDe(d);
  const llego = d.esperaLlego && !Number.isNaN(Date.parse(d.esperaLlego)) ? d.esperaLlego : null;
  const aproximada = !llego && !!d.esperaAproximada;
  if (
    d.via !== "otro_servicio" &&
    d.cama === "espera" &&
    (lugarEspera !== "urgencias" || detalleEsperaCama || llego || aproximada)
  )
    despues.push({
      tipo: "espera_cama",
      lugar: lugarEspera,
      detalle: detalleEsperaCama,
      desde: llego,
      ...(aproximada ? { aproximada: true as const } : {}),
    });
  // La valoración marcada como ya hecha se captura con su resultado (cierra el pendiente que la
  // base hizo nacer; «No apto» lo deja abierto y en rojo). La no marcada queda pendiente.
  for (const k of valoracionesDelIngreso(d, cfg)) {
    const r = resultadoValoracion(d, k, cfg);
    if (r)
      despues.push({
        tipo: "valoracion",
        valoracion: k,
        resultado: r,
        nota: r === "apto" ? null : d[`${k}Nota`]?.trim() || null,
      });
  }
  if (otroServicio) {
    if (cirugiaPorDefinir(d)) despues.push({ tipo: "pendiente", pendiente: "preguntar_cirugia" });
    // Interconsulta: entra con la marca de manejo conjunto (0556; no es un pendiente). Pasa a
    // cargo de Ortopedia: ya es nuestro, sin marca. Sin contestar: queda la pregunta.
    if (d.cargo === "conjunto")
      despues.push({
        tipo: "manejo_conjunto",
        servicio: d.servicio ?? "Otro servicio",
        motivo: d.preq !== "si" ? d.motivoOtro : null,
      });
    else if (!d.cargo)
      despues.push({
        tipo: "pendiente",
        pendiente: "otro",
        descripcion: "¿Pasa a cargo de Ortopedia o es interconsulta (manejo conjunto)?",
      });
  }
  // La suspendida (1528), antes del material: contesta también por ella. Elegida y sin lista (un borrador, o la
  // reprogramaron mientras tanto), se intenta igual: la base decide. La que sigue en la lista y ya no se ofrece, porque es lo que
  // le hicieron, no se liga.
  const externa = d.via === "consulta_externa" ? cirugiaALigar(d) : null;
  const elegida =
    d.via === "consulta_externa" && d.proposito === "cirugia" ? d.ligar : d.ligarSuspendida;
  const suspendida = externa?.suspendida ? externa : suspendidaALigar(d);
  if (suspendida)
    despues.push({ tipo: "ligar", cirugiaId: suspendida.cirugiaId, version: suspendida.version });
  else if (elegida && !externa && !d.ligables?.some((c) => c.cirugiaId === elegida && c.suspendida))
    despues.push({ tipo: "ligar", cirugiaId: elegida });
  // Material (0968): la respuesta explícita; con Sí nace su pendiente.
  if (pideMaterial(d) && (d.material === "si" || d.material === "no"))
    despues.push({ tipo: "material", requiere: d.material === "si" });
  // Al final, la cirugía de Quirófano: así el estado que deja (Programado, posoperado) es el último.
  if (urgenciaSinRegistro(d)) {
    const op = d.operacion;
    despues.push({
      tipo: "urgencia",
      datos:
        !urgenciaRegistrada(d) && d.dx && op && d.motivoUrg && d.cirujano
          ? {
              diagnosticoCie10: d.dx.cie10,
              diagnosticoTexto: d.complemento.trim().replace(/\s+/g, " ") || undefined,
              procedimientoCie9: op.cie9,
              // Solo lo que escribió el médico (obligatorio): nunca se rellena con el nombre
              // oficial del código.
              procedimientoTexto: (d.operacionTexto ?? "").trim().replace(/\s+/g, " ") || undefined,
              motivo: d.motivoUrg,
              motivoTexto:
                d.motivoUrg === "otro" ? (d.motivoUrgTexto ?? "").trim() || undefined : undefined,
              cirujanoId: d.cirujano.id,
            }
          : null,
    });
  }
  if (d.via === "consulta_externa") {
    if (externa && !externa.suspendida)
      despues.push({ tipo: "ligar", cirugiaId: externa.cirugiaId, version: externa.version });
    // Sube ya operado: en vigilancia posquirúrgica (sin protocolo), con o sin cirugía ligada.
    if (posoperadoDeExterna(d))
      despues.push({
        tipo: "estado",
        estado: "en_evolucion",
        motivo: "Vigilancia posquirúrgica",
      });
  }
  // 1129: los estudios de imagen, al último (la urgencia de Quirófano ya hizo nacer su «Estudio de
  // imagen», que es el del resultado).
  const estudios: [EstudioCapturado | null, "lesion" | "resultado"][] = [
    [d.estudioLesion, "lesion"],
  ];
  if (posqx) estudios.push([d.estudioResultado, "resultado"]);
  // De consulta externa ya operado y sin cirugía ligada (con ella nace al ligarla): no se le pregunta
  // (ni un toque más), pero su control queda por contestar en la ficha, con foto o «No aplica» (1314).
  else if (posoperadoDeExterna(d) && !cirugiaALigar(d))
    estudios.push([{ decision: "en_espera" }, "resultado"]);
  for (const [e, momento] of estudios) {
    if (!e || !estudioContestado(e)) continue;
    despues.push({
      tipo: "estudio_imagen",
      momento,
      decision: e.decision,
      ...(e.decision === "sin_estudio" && e.motivo
        ? {
            motivo: e.motivo,
            ...(e.motivo === "otro" && e.texto
              ? { texto: e.texto.trim().replace(/\s+/g, " ") }
              : {}),
          }
        : {}),
      ...(momento === "resultado" && d.cirugia && d.cirugia !== "urgencia"
        ? { cirugiaId: d.cirugia }
        : {}),
    });
  }
  return { ingreso, despues };
}

/** «¿Para qué ingresa?» de la consulta externa → tratamiento que requiere (entrega de guardia). */
export const TRATAMIENTO_DE_PROPOSITO: Record<
  NonNullable<DatosEmbudoIngreso["proposito"]>,
  string
> = {
  posoperado: "Posoperado",
  cirugia: "Cirugía programada",
  estudios: "Otra razón (no es cirugía)",
};

/** Dónde espera cama: lo elegido o, de fábrica, recuperación en posquirúrgico y urgencias en las demás. */
export function lugarEsperaDe(d: Pick<DatosEmbudoIngreso, "via" | "esperaLugar">): LugarEspera {
  if (d.esperaLugar && LUGARES_ESPERA.includes(d.esperaLugar)) return d.esperaLugar;
  return d.via === "posquirurgico" ? "recuperacion" : "urgencias";
}

/** El detalle escrito (sin repetir «URG»), o null. */
export function esperaDetalleDe(
  d: Pick<DatosEmbudoIngreso, "via" | "esperaLugar" | "esperaDetalle">,
): string | null {
  const t = (d.esperaDetalle ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
  const sin = detalleEspera({ lugar: lugarEsperaDe(d), detalle: t });
  return sin || null;
}

/** «Espera cama · Urgencias», «Espera cama · Recuperación · Cubículo 2» (resumen del ingreso). */
export function textoEsperaCamaIngreso(
  d: Pick<DatosEmbudoIngreso, "via" | "esperaLugar" | "esperaDetalle">,
): string {
  return textoEsperaCama({ lugar: lugarEsperaDe(d), detalle: esperaDetalleDe(d) });
}

// ── Completar protocolo ────────────────────────────────────────────────────────
export interface FaltaProtocolo {
  labs: ClaveLab[];
  ecg: boolean;
  rxLesion: boolean;
  tele: boolean;
  vpo: boolean;
  vpa: boolean;
}

export interface DatosProtocolo {
  /** "capt" captura los faltantes; "tomados" se tomaron sin resultado; "pedir" aún no. */
  labsModo: "capt" | "pedir" | "tomados" | null;
  /** @deprecated Antes de la batería: se deriva de `bateria`. */
  labs: Partial<Record<ClaveLab, ValorLab>>;
  /** Batería de laboratorios (0145): fecha elegida por quien captura y valores tecleados. */
  bateria: BorradorBateria;
  ecg: boolean | null;
  rxLesion: boolean | null;
  tele: boolean | null;
  vpo: ResultadoValoracion | "pedir" | null;
  vpa: ResultadoValoracion | "pedir" | null;
  vpoNota: string | null;
  vpaNota: string | null;
}

export const protocoloEnBlanco = (): DatosProtocolo => ({
  labsModo: null,
  labs: {},
  bateria: bateriaEnBlanco(),
  ecg: null,
  rxLesion: null,
  tele: null,
  vpo: null,
  vpa: null,
  vpoNota: null,
  vpaNota: null,
});

export function pasosProtocolo(f: FaltaProtocolo, p: DatosProtocolo): string[] {
  const s: string[] = [];
  if (f.labs.length) {
    s.push("pl");
    if (p.labsModo === "capt") s.push("bateria");
  }
  if (f.ecg) s.push("ecg");
  if (f.rxLesion) s.push("rxLesion");
  if (f.tele) s.push("tele");
  if (f.vpo) {
    s.push("vpo");
    if (p.vpo && p.vpo !== "pedir" && p.vpo !== "apto") s.push("vpoNota");
  }
  if (f.vpa) {
    s.push("vpa");
    if (p.vpa && p.vpa !== "pedir" && p.vpa !== "apto") s.push("vpaNota");
  }
  s.push("presumen");
  return s;
}

/**
 * Lo que el embudo de «Completar protocolo» puede capturar, con los mismos criterios del semáforo:
 * Hb, TP y plaquetas siempre; glucosa del diabético; TSH del tiroideo; ECG, tele, VPO y VPA
 * mientras su pendiente siga abierto. NO decide si el protocolo está completo: eso lo dice la base
 * (`protocolo` de la fila, app.protocolo_juicio, 0640; `protocoloCompleto`).
 */
export function faltaDelProtocolo(fila: {
  labs: Partial<Record<ClaveLab, { valor: number } | null>>;
  comorbilidades: readonly string[];
  pendientes: readonly { tipo: TipoPendiente }[];
  /** Requeridos con la toma vencida (app.vigencia_labs, 0155): faltan como si no estuvieran. */
  vencidos?: readonly string[];
  /**
   * Pedir una toma nueva aunque la haya (un valor fuera de rango o «Actualizar laboratorios»; el
   * acceso directo `?labs=1`): todos los requeridos, más la TSH si la pide el protocolo.
   */
  forzarLabs?: boolean;
}): FaltaProtocolo {
  const abiertos = new Set(fila.pendientes.map((p) => p.tipo));
  const no = (k: ClaveLab) => fila.forzarLabs || !fila.labs[k] || (fila.vencidos ?? []).includes(k);
  const labs: ClaveLab[] = (["hb", "tp", "plaquetas"] as const).filter(no);
  if (fila.comorbilidades.includes("diabetes") && no("glucosa")) labs.push("glucosa");
  if (fila.comorbilidades.includes("tiroides") && no("tsh")) labs.push("tsh");
  else if (fila.forzarLabs && (abiertos.has("tomar_tsh") || fila.labs.tsh)) labs.push("tsh");
  return {
    labs,
    ecg: abiertos.has("ecg"),
    rxLesion: abiertos.has("rx_lesion"),
    tele: abiertos.has("rx_torax"),
    vpo: abiertos.has("vpo"),
    vpa: abiertos.has("vpa"),
  };
}

/** ¿Hay algo que guardar? «Aún no» deja las cosas como están. */
export function guardaAlgoDelProtocolo(p: DatosProtocolo): boolean {
  const contesto = (v: DatosProtocolo["vpo"]) => !!v && v !== "pedir";
  return (
    p.ecg === true ||
    p.rxLesion === true ||
    p.tele === true ||
    contesto(p.vpo) ||
    contesto(p.vpa) ||
    p.labsModo === "capt" ||
    p.labsModo === "tomados"
  );
}

/**
 * Lo que falta ahora más lo que ya se contestó: aunque otra persona lo haya capturado entretanto, lo contestado sigue a la vista
 * para decidir. `labs`: los que faltaban al contestar.
 */
export function faltaConLoContestado(
  ahora: FaltaProtocolo,
  p: DatosProtocolo,
  labs: readonly ClaveLab[],
): FaltaProtocolo {
  const orden: readonly ClaveLab[] = ["hb", "tp", "plaquetas", "glucosa", "tsh"];
  return {
    labs: p.labsModo ? orden.filter((k) => ahora.labs.includes(k) || labs.includes(k)) : ahora.labs,
    ecg: ahora.ecg || p.ecg !== null,
    rxLesion: ahora.rxLesion || p.rxLesion !== null,
    tele: ahora.tele || p.tele !== null,
    vpo: ahora.vpo || p.vpo !== null,
    vpa: ahora.vpa || p.vpa !== null,
  };
}

/**
 * Renglones de la batería al completar el protocolo: los habituales (Hb, TP, plaquetas, glucosa)
 * y la TSH si la pide el protocolo o el paciente es tiroideo; lo que falta va marcado.
 */
export function renglonesProtocolo(f: FaltaProtocolo, tiroideo = false): FijoBateria[] {
  return [
    "hb",
    "tp",
    "plaquetas",
    "glucosa",
    ...(tiroideo || f.labs.includes("tsh") ? (["tsh"] as const) : []),
  ];
}

// ── Texto de la valoración ───────────────────────────────────────────────────────
// Las recomendaciones se escriben a mano, como vienen en la nota: nunca un catálogo (entrega 1 de
// docs/propuestas/flujo-valoraciones-preoperatorias.md).
/** Sugerencias del porqué de un no apto. */
export const MOTIVOS_NO_APTO = [
  "TSH elevada: control tiroideo antes de cirugía",
  "Glucosa descontrolada",
  "Cardiopatía por estudiar",
  "Hb baja",
] as const;

/** Pregunta del texto según el resultado («Apto» no pregunta nada). */
export function preguntaNota(resultado: ResultadoValoracion): string {
  return resultado === "no_apto" ? "¿Por qué no fue apto?" : "¿Qué recomendaciones dejó?";
}
