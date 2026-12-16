import type { DestinoNavegacion, NombreIcono } from "@/componentes/ui";
import { MESES, RUTA_CENSOS_ANTERIORES, rutaDelMes } from "@/lib/dominio/historial-censos";

/**
 * Navegación por bloques (decisión del 30-nov, maqueta `docs/maquetas/navegacion-bloques.html`).
 *
 * El jefe elige arriba el bloque de trabajo y la barra lateral muestra solo sus destinos. "Inicio"
 * (el tablero del servicio) y "Configuración" (el engrane, al fondo de la barra) no son bloques.
 * Médicos y residentes solo tienen el bloque Piso, sin selector, sin Inicio y sin Configuración.
 *
 * Agregar un bloque = declararlo en BLOQUES (orden del selector). Los que aún no existen
 * (Administrativo, Indicadores) van en BLOQUES_PRONTO: el jefe los ve atenuados, con
 * «pronto», sin llevar a ningún lado (decisión 29 del 2 dic, que sustituye la del 30-nov de
 * ocultarlos). Al construir uno, pasa de BLOQUES_PRONTO a BLOQUES.
 * Reglas puras: sin React ni red; las usan los marcos, las pruebas y el proxy.
 */

export type ClaveBloque = "piso" | "quirofano";

export interface Bloque {
  clave: ClaveBloque;
  etiqueta: string;
  icono: NombreIcono;
  /** Destinos de la barra lateral (escritorio), en orden. */
  destinos: DestinoNavegacion[];
  /** Pestañas del teléfono (rótulos cortos; la última suele ser "Más"). */
  pestanas: DestinoNavegacion[];
  /** Rutas que también pertenecen al bloque aunque no sean destinos (p. ej. la ficha, "Más"). */
  rutas: string[];
}

export const RUTA_INICIO_JEFE = "/jefatura";
export const RUTA_CONFIGURACION = "/jefatura/configuracion";
/** Resumen de piso (antes «Hoy en el piso»; decisión 30 del 2 dic). La ruta se queda: enlaces y PWA. */
export const RUTA_RESUMEN_PISO = "/hoy";
/**
 * Vista completa de los pendientes más antiguos (punto 31 del 2 dic): se mudó del tablero del jefe
 * a Resumen de piso, para todo el personal. La ruta anterior (/jefatura/pendientes) redirige aquí.
 */
export const RUTA_PENDIENTES_ANTIGUOS = "/hoy/pendientes";
const RUTA_PENDIENTES_ANTIGUOS_ANTERIOR = "/jefatura/pendientes";
/** Entregas de guardia anteriores, con su detalle (antes solo en el tablero del jefe). */
export const RUTA_ENTREGAS_ANTERIORES = "/hoy/entregas";
export const RUTA_MAS = "/mas";

const HOY: DestinoNavegacion = {
  href: RUTA_RESUMEN_PISO,
  etiqueta: "Resumen de piso",
  icono: "actividad",
  color: "azul",
  atajo: 1,
};
const CENSO: DestinoNavegacion = {
  href: "/censo",
  etiqueta: "Censo",
  icono: "lista",
  color: "turquesa",
  atajo: 2,
};
/**
 * Pase de visita (propuesta pase-de-visita-modo-pendientes-y-secciones §2): una tarjeta por
 * paciente, cama por cama. Disponible todo el día; sin atajo de teclado propio (⌘1…4 se quedan).
 */
export const RUTA_PASE_VISITA = "/hoy/pase";
const PASE: DestinoNavegacion = {
  href: RUTA_PASE_VISITA,
  etiqueta: "Pase de visita",
  icono: "estetoscopio",
  color: "morado",
};
const INGRESAR: DestinoNavegacion = {
  href: "/censo/ingresar",
  etiqueta: "Ingresar",
  icono: "mas",
  color: "verde",
  transicion: "presentar",
  atajo: 3,
};
/**
 * La entrega de guardia. Su destino (barra lateral y ⌘4) solo se ve de las 05:00 a la hora de corte
 * del servicio (ronda del 2 dic, punto 3): lo decide la barra con `useEntregaAbierta`.
 */
export const RUTA_ENTREGA_GUARDIA = "/hoy/entrega";
const ENTREGA: DestinoNavegacion = {
  href: RUTA_ENTREGA_GUARDIA,
  etiqueta: "Entrega de guardia",
  icono: "portapapeles",
  color: "indigo",
  transicion: "presentar",
  atajo: 4,
};

/**
 * Pendientes (p3): UNA lista para el jefe, el médico de base y los residentes (antes «Pendientes de
 * hoy», docs/especificacion/origen/pendientes-de-hoy.md). Se llega desde la barra, el final del
 * pase y el Resumen de piso.
 */
export const RUTA_MODO_PENDIENTES = "/pendientes";
/** La lista (se conserva el nombre de 0575; `?vista=hoy` sigue abriendo la misma lista). */
export const RUTA_PENDIENTES_DE_HOY = RUTA_MODO_PENDIENTES;
/**
 * Modo pendientes «uno por uno» (Pieza 2 de docs/propuestas/pase-de-visita-modo-pendientes-y-secciones.md):
 * solo residentes, desde la lista. Pantalla completa en el teléfono (sin pestañas).
 */
export const RUTA_MODO_UNO_POR_UNO = `${RUTA_MODO_PENDIENTES}?vista=modo`;
const MODO: DestinoNavegacion = {
  href: RUTA_MODO_PENDIENTES,
  etiqueta: "Pendientes",
  icono: "cheque",
  color: "naranja",
  transicion: "presentar",
};

/**
 * Quirófano (plan técnico de Quirófano §4.1): «Mi servicio», el tablero y las colas del servicio.
 * El contrato (Q0) solo deja la pantalla con su navegación; los paquetes que siguen le agregan
 * destinos (solicitar, mis solicitudes, configuración, colegiado).
 */
export const RUTA_QUIROFANO = "/quirofano";
const QUIROFANO_MI_SERVICIO: DestinoNavegacion = {
  href: RUTA_QUIROFANO,
  etiqueta: "Mi servicio",
  icono: "bisturi",
  color: "rosa",
};
/**
 * Configuración del quirófano del hospital (Q1P): salas y turnos, servicios, festivos (y las
 * vigencias del servicio, Q2B). Solo la ve el jefe y su suplente (`destinosDe`); la pantalla
 * comprueba además que su servicio sea el anfitrión del quirófano.
 */
export const RUTA_QUIROFANO_CONFIGURACION = "/quirofano/configuracion";
const QUIROFANO_CONFIGURACION: DestinoNavegacion = {
  href: RUTA_QUIROFANO_CONFIGURACION,
  etiqueta: "Configuración",
  icono: "engrane",
  color: "gris",
};

/**
 * La colegiada (E4B; quirofano-colegiada.md §1 y §6.1): todas las salas del hospital con lo que
 * programaron todos los servicios, la junta y sus compromisos. La ven el jefe y su suplente de
 * cualquier servicio de la unidad (y el moderador); los médicos de base y los residentes NO
 * (decisión del 11-dic). La gente de la colegiada y el moderador sin jefatura entran por /colegiada.
 */
export const RUTA_QUIROFANO_COLEGIADA = `${RUTA_QUIROFANO}/colegiada`;
const QUIROFANO_COLEGIADA: DestinoNavegacion = {
  href: RUTA_QUIROFANO_COLEGIADA,
  etiqueta: "Colegiada",
  icono: "personas",
  color: "indigo",
};

/**
 * Consulta externa (Q2B): el médico de base o el jefe manda pacientes a la cola («Solicitar
 * cirugía») y ve los suyos («Mis solicitudes»); los residentes no mandan y no ven estos destinos
 * (`destinosDe`). Desde «Mi servicio» se llega también (el teléfono del médico no tiene la barra).
 * Las vigencias del protocolo son una sección de Configuración: el jefe y su suplente las cambian
 * ahí; el médico de base las ve en solo lectura en la misma pantalla, con su propio destino.
 */
export const RUTA_SOLICITAR_EXTERNA = `${RUTA_QUIROFANO}/solicitar`;
export const RUTA_MIS_SOLICITUDES = `${RUTA_QUIROFANO}/mis-solicitudes`;
/** Cierre de una cirugía (Q3B): `/quirofano/cierre/<cirugía>` (QR de la hoja o «Cerrar a mano»). */
export const RUTA_CIERRE = `${RUTA_QUIROFANO}/cierre`;
export const RUTA_VIGENCIAS_EXTERNA = `${RUTA_QUIROFANO_CONFIGURACION}/vigencias`;
export const QUIROFANO_SOLICITAR: DestinoNavegacion = {
  href: RUTA_SOLICITAR_EXTERNA,
  etiqueta: "Solicitar cirugía",
  icono: "documento",
  color: "turquesa",
};
export const QUIROFANO_MIS_SOLICITUDES: DestinoNavegacion = {
  href: RUTA_MIS_SOLICITUDES,
  etiqueta: "Mis solicitudes",
  icono: "bandeja",
  color: "azul",
};
const QUIROFANO_VIGENCIAS: DestinoNavegacion = {
  href: RUTA_VIGENCIAS_EXTERNA,
  etiqueta: "Vigencias",
  icono: "reloj",
  color: "gris",
};
const SOLO_QUIEN_SOLICITA = new Set([RUTA_SOLICITAR_EXTERNA, RUTA_MIS_SOLICITUDES]);

/**
 * Concentrado de solicitudes de cirugía (E4D): todas las del servicio en una tabla, con filtros. Solo
 * el jefe y su suplente (`destinosDe` con `esJefe`; la base lo vuelve a decidir).
 */
export const RUTA_SOLICITUDES_SERVICIO = `${RUTA_QUIROFANO}/solicitudes`;
const QUIROFANO_SOLICITUDES: DestinoNavegacion = {
  href: RUTA_SOLICITUDES_SERVICIO,
  etiqueta: "Solicitudes",
  icono: "columnas",
  color: "indigo",
};

/**
 * Cirugía de urgencia (Q3C): la registra cualquiera del servicio (residentes incluidos). Se entra
 * desde «Mi servicio» (botón «Solicitar urgencia»); no es un destino de la barra.
 */
export const RUTA_URGENCIA = `${RUTA_QUIROFANO}/urgencia`;

/**
 * ¿Manda pacientes de consulta externa? El médico de base y el jefe (la base lo vuelve a decidir,
 * `app.externa_solicitante`); los residentes y las computadoras sin persona, no.
 */
export function puedeSolicitarExterna(
  tipo: "jefe" | "medico_base" | "residente" | null | undefined,
): boolean {
  return tipo === "jefe" || tipo === "medico_base";
}

export const BLOQUES: readonly Bloque[] = [
  {
    clave: "piso",
    etiqueta: "Piso",
    icono: "cama",
    // Pendientes: la misma lista para todos (p3).
    destinos: [HOY, CENSO, PASE, INGRESAR, MODO, ENTREGA],
    pestanas: [
      { ...HOY, etiqueta: "Resumen" },
      CENSO,
      INGRESAR,
      { href: RUTA_MAS, etiqueta: "Más", icono: "mas-opciones" },
    ],
    rutas: ["/hoy", "/censo", RUTA_MAS, RUTA_MODO_PENDIENTES],
  },
  {
    clave: "quirofano",
    etiqueta: "Quirófano",
    icono: "bisturi",
    // La configuración solo la ven el jefe y su suplente; la consulta externa, todos menos los
    // residentes; «Vigencias» suelta, solo quien no entra a Configuración (`destinosDe`). Las
    // pestañas del teléfono de un bloque solo las tiene el jefe.
    destinos: [
      QUIROFANO_MI_SERVICIO,
      QUIROFANO_SOLICITUDES,
      QUIROFANO_SOLICITAR,
      QUIROFANO_MIS_SOLICITUDES,
      QUIROFANO_VIGENCIAS,
      QUIROFANO_COLEGIADA,
      QUIROFANO_CONFIGURACION,
    ],
    pestanas: [
      { ...QUIROFANO_MI_SERVICIO, etiqueta: "Quirófano" },
      QUIROFANO_SOLICITUDES,
      QUIROFANO_CONFIGURACION,
      { href: RUTA_MAS, etiqueta: "Más", icono: "mas-opciones" },
    ],
    rutas: [RUTA_QUIROFANO],
  },
];

export const BLOQUE_DEL_PERSONAL: Bloque = BLOQUES[0];

/**
 * Los destinos que ve una persona: la configuración del
 * quirófano, solo el jefe y su suplente (sesión de jefatura: `esJefe`); la consulta externa
 * (solicitar, mis solicitudes), todos menos los residentes; las vigencias sueltas, quien no es
 * residente ni entra a Configuración (el jefe las tiene en su pestaña).
 */
export function destinosDe(
  destinos: readonly DestinoNavegacion[],
  tipo: "jefe" | "medico_base" | "residente" | null | undefined,
  esJefe = false,
): DestinoNavegacion[] {
  return destinos.filter(
    (d) =>
      (d.href !== RUTA_QUIROFANO_CONFIGURACION || esJefe) &&
      (d.href !== RUTA_QUIROFANO_COLEGIADA || esJefe) &&
      (d.href !== RUTA_SOLICITUDES_SERVICIO || esJefe) &&
      (!SOLO_QUIEN_SOLICITA.has(d.href) || puedeSolicitarExterna(tipo)) &&
      (d.href !== RUTA_VIGENCIAS_EXTERNA || (!esJefe && puedeSolicitarExterna(tipo))),
  );
}

/**
 * «Quirófano» en «Más» (decisión del jefe, 11 dic): médicos de base y residentes no tienen selector
 * de bloques, así que un renglón de su «Más» los lleva a Quirófano. El jefe no lo tiene ahí: ya lo
 * ve en su selector de bloques (sin duplicar la entrada).
 */
export function quirofanoEnMas(persona: { esJefe: boolean }): DestinoNavegacion | null {
  return persona.esJefe ? null : { ...QUIROFANO_MI_SERVICIO, etiqueta: "Quirófano" };
}

/**
 * Barra lateral de quien no es jefe (decisión del jefe, 11 dic: «que tengan su propio botón en la
 * barra lateral así como el jefe, pero solo verán lo que tienen autorizado»). Mismo patrón que el
 * Inicio del jefe: una sección por bloque con sus destinos, ya filtrados por rol (`destinosDe` sin
 * jefatura): el médico de base ve en Quirófano Mi servicio, Solicitar cirugía, Mis solicitudes y
 * Vigencias; el residente y la computadora del piso, solo Mi servicio. Así entran a Quirófano y
 * regresan a Piso desde la barra. Nunca Configuración ni la colegiada; ningún otro bloque. En el
 * teléfono no cambia nada (pestañas de Piso; «Más» → Quirófano).
 */
export function seccionesDelPersonal(
  tipo: "jefe" | "medico_base" | "residente" | null | undefined,
): { bloque: Bloque; destinos: DestinoNavegacion[] }[] {
  return BLOQUES.map((bloque) => ({ bloque, destinos: destinosDe(bloque.destinos, tipo) })).filter(
    (s) => s.destinos.length > 0,
  );
}

/** Un bloque del servicio que aún no existe: se ve atenuado, con «pronto», y no navega. */
export interface BloquePronto {
  clave: "administrativo" | "indicadores";
  etiqueta: string;
  icono: NombreIcono;
}

/** Los que faltan, en el orden de los cuatro bloques del tablero (maqueta tablero-del-servicio v2). */
export const BLOQUES_PRONTO: readonly BloquePronto[] = [
  { clave: "administrativo", etiqueta: "Administrativo", icono: "personas" },
  { clave: "indicadores", etiqueta: "Indicadores", icono: "grafica" },
];

/** Atajos ⌘/Ctrl 1…4: siempre los destinos del piso, desde cualquier pantalla. */
export const DESTINOS_CON_ATAJO: DestinoNavegacion[] = BLOQUE_DEL_PERSONAL.destinos.filter(
  (d) => d.atajo !== undefined,
);

/** Atajo de Configuración: ⌘, (convención de macOS para "Ajustes"). */
export const ATAJO_CONFIGURACION = ",";

/** Configuración: lo que se ajusta de vez en cuando (las pantallas de /jefatura/*). */
export const DESTINOS_CONFIGURACION: DestinoNavegacion[] = [
  {
    href: RUTA_CONFIGURACION,
    etiqueta: "Resumen",
    icono: "deslizadores",
    color: "gris",
  },
  // Dos plantillas separadas (residentes aparte, 30 nov) y su sistema de guardias.
  {
    href: "/jefatura/plantilla",
    etiqueta: "Médicos de base",
    icono: "estetoscopio",
    color: "indigo",
  },
  { href: "/jefatura/residentes", etiqueta: "Residentes", icono: "personas", color: "indigo" },
  { href: "/jefatura/guardias", etiqueta: "Guardias", icono: "reloj-arena", color: "indigo" },
  { href: "/jefatura/rol", etiqueta: "Rol", icono: "calendario", color: "indigo" },
  { href: "/jefatura/turnos", etiqueta: "Turnos", icono: "reloj", color: "indigo" },
  { href: "/jefatura/servicio", etiqueta: "Servicio", icono: "cama", color: "turquesa" },
  // Identidad de la unidad (0390): institución, unidad, logos, y catálogos de los formatos.
  {
    href: "/jefatura/identidad",
    etiqueta: "Identidad y formatos",
    icono: "sello",
    color: "turquesa",
  },
  { href: "/jefatura/accesos", etiqueta: "Accesos", icono: "candado", color: "gris" },
  { href: "/jefatura/dispositivos", etiqueta: "Dispositivos", icono: "telefono", color: "gris" },
];

export type Vista =
  { tipo: "inicio" } | { tipo: "configuracion" } | { tipo: "bloque"; bloque: Bloque };

function dentro(ruta: string, base: string): boolean {
  return ruta === base || ruta.startsWith(`${base}/`);
}

/** A qué vista pertenece una ruta (sin consulta ni ancla). */
export function vistaDeRuta(ruta: string): Vista {
  const r = ruta.split(/[?#]/)[0] || "/";
  // La ruta anterior de los pendientes antiguos solo redirige a Resumen de piso.
  // Censos anteriores (0680) cuelgan del tablero (Inicio), no de Configuración.
  if (
    r === RUTA_INICIO_JEFE ||
    dentro(r, RUTA_PENDIENTES_ANTIGUOS_ANTERIOR) ||
    dentro(r, RUTA_CENSOS_ANTERIORES)
  )
    return { tipo: "inicio" };
  if (dentro(r, RUTA_INICIO_JEFE)) return { tipo: "configuracion" };
  const bloque = BLOQUES.find((b) => b.rutas.some((base) => dentro(r, base)));
  return bloque ? { tipo: "bloque", bloque } : { tipo: "bloque", bloque: BLOQUE_DEL_PERSONAL };
}

/**
 * Destino de la barra lateral que corresponde a una ruta: el más largo que la contiene
 * (/censo/ingresar gana sobre /censo). null si ninguno.
 */
export function destinoActivo(destinos: DestinoNavegacion[], ruta: string): string | null {
  const r = ruta.split(/[?#]/)[0];
  let mejor: string | null = null;
  for (const d of destinos) {
    if (dentro(r, d.href) && (!mejor || d.href.length > mejor.length)) mejor = d.href;
  }
  return mejor;
}

/** Nombre de la vista para "Volver a …" y la píldora del teléfono. */
export function nombreVista(v: Vista): string {
  if (v.tipo === "inicio") return "Inicio";
  if (v.tipo === "configuracion") return "Configuración";
  return v.bloque.etiqueta;
}

export function iconoVista(v: Vista): NombreIcono {
  if (v.tipo === "inicio") return "casa";
  if (v.tipo === "configuracion") return "engrane";
  return v.bloque.icono;
}

/** Botón de volver del encabezado: a dónde lleva y con qué nombre (estilo iOS). */
export interface Padre {
  href: string;
  etiqueta: string;
  /** En escritorio no se pinta: la barra lateral ya muestra ese destino a la vista. */
  soloTelefono: boolean;
}

/**
 * Padre lógico de una pantalla interior (punto 34 del 2-dic): en la app instalada no hay botón
 * atrás del navegador, así que cada pantalla interior lleva en su encabezado «‹ Pantalla padre».
 * Sale de la RUTA, no del historial: funciona igual al abrir un enlace directo o tras recargar.
 * null en las raíces de cada vista (Inicio, Configuración, Hoy, Censo, Más), que ya tienen sus
 * pestañas o la píldora de bloque.
 *
 * Los destinos de Configuración vuelven a Configuración (solo en el teléfono: en escritorio la
 * barra lateral ya los lista junto con «Volver a Inicio»); lo que cuelga de uno de ellos vuelve a
 * ese destino en todos los tamaños.
 */
export function padreDeRuta(ruta: string): Padre | null {
  const r = (ruta.split(/[?#]/)[0] || "/").replace(/\/+$/, "") || "/";
  if (r === RUTA_INICIO_JEFE || r === RUTA_CONFIGURACION) return null;
  // Lo que cuelga de Resumen de piso vuelve a él en todos los tamaños.
  if (dentro(r, RUTA_PENDIENTES_ANTIGUOS) || dentro(r, RUTA_ENTREGAS_ANTERIORES)) {
    return { href: RUTA_RESUMEN_PISO, etiqueta: "Resumen", soloTelefono: false };
  }
  // Censos anteriores (0680): el índice vuelve a Inicio; un mes, al índice; un día, a su mes.
  if (dentro(r, RUTA_CENSOS_ANTERIORES)) {
    const [anio, mes, dia] = r.slice(RUTA_CENSOS_ANTERIORES.length + 1).split("/");
    if (!anio) return { href: RUTA_INICIO_JEFE, etiqueta: "Inicio", soloTelefono: true };
    if (!dia || !/^\d{4}$/.test(anio) || !/^\d{2}$/.test(mes ?? ""))
      return { href: RUTA_CENSOS_ANTERIORES, etiqueta: "Censos anteriores", soloTelefono: false };
    const nombre = MESES[Number(mes) - 1] ?? "";
    return {
      href: rutaDelMes(Number(anio), Number(mes)),
      etiqueta: `${nombre.charAt(0).toUpperCase()}${nombre.slice(1)}`,
      soloTelefono: false,
    };
  }
  // El destino de Configuración más largo que contiene la ruta (sin el Resumen).
  let destino: DestinoNavegacion | null = null;
  for (const d of DESTINOS_CONFIGURACION) {
    if (d.href === RUTA_CONFIGURACION || !dentro(r, d.href)) continue;
    if (!destino || d.href.length > destino.href.length) destino = d;
  }
  if (destino) {
    return r === destino.href
      ? { href: RUTA_CONFIGURACION, etiqueta: "Configuración", soloTelefono: true }
      : { href: destino.href, etiqueta: destino.etiqueta, soloTelefono: false };
  }
  if (dentro(r, RUTA_INICIO_JEFE)) {
    return { href: RUTA_CONFIGURACION, etiqueta: "Configuración", soloTelefono: true };
  }
  // La consulta externa cuelga de «Mi servicio» (en escritorio la barra ya la muestra).
  if (dentro(r, RUTA_SOLICITAR_EXTERNA) || dentro(r, RUTA_MIS_SOLICITUDES)) {
    return { href: RUTA_QUIROFANO, etiqueta: "Mi servicio", soloTelefono: true };
  }
  // La colegiada vuelve a «Mi servicio» en el teléfono (en escritorio la barra ya la muestra).
  if (dentro(r, RUTA_QUIROFANO_COLEGIADA)) {
    return { href: RUTA_QUIROFANO, etiqueta: "Mi servicio", soloTelefono: true };
  }
  // El cierre de una cirugía y la urgencia (no están en la barra) vuelven a «Mi servicio» en todos
  // los tamaños.
  if (dentro(r, RUTA_CIERRE) || dentro(r, RUTA_URGENCIA)) {
    return { href: RUTA_QUIROFANO, etiqueta: "Mi servicio", soloTelefono: false };
  }
  return null;
}
