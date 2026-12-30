/**
 * Embudos de salida (maqueta aprobada docs/maquetas/embudos-salida.html, v2): qué se pregunta,
 * en qué orden y qué operaciones del censo resultan. Puro (sin React ni red), con pruebas.
 *
 * Cada embudo es una lista de pasos que depende de lo contestado (`Respuestas`, texto por paso).
 * Una opción "Otra…" vale `OTRA` y abre el paso `<id>_txt` para escribirla; "Después" vale
 * `DESPUES` y deja un pendiente. Las reglas clínicas (ambulancia sugerida, Hb posquirúrgica,
 * motivo obligatorio en evolución…) son las del dominio y de la base; aquí no se reescriben.
 */
import type { NombreIcono, ColorSistema } from "@/componentes/ui";
import {
  MOTIVOS_GRAVE,
  LARGO_MAXIMO_CAMA,
  TODAVIA_PENDIENTES,
  ETIQUETA_DECISION,
  type EstadoVisible,
  type ValorActualizacion,
  ETIQUETA_ESTADO,
  ETIQUETA_VALOR_ACTUALIZACION,
  PRIMERO_SE_CIERRAN,
  type MotivoDetencion,
  MOTIVOS_DETENCION,
  type SeccionEntrega,
} from "@/lib/dominio/censo";
import { PETICION_DEL_BASE, TOPE_RAZON_DEL_BASE } from "@/lib/dominio/censo/peticion-del-base";
import { fechaEnZona, paredEnZona } from "@/lib/dominio/fechas";
import { ahoraDelServidor } from "@/lib/dominio/reloj";
import {
  valor,
  type Respuestas,
  DESPUES,
  OTRA,
  type ContextoOtroServicio,
  SERVICIOS_INTERCONSULTA,
  MOTIVOS_OTRO_SERVICIO,
  fechasProximas,
  HORAS_TERCER_NIVEL,
  type ContextoSalida,
  COMPLICACIONES,
  type ContextoEgreso,
  diasDelEgreso,
  horaDelDia,
  diaElegido,
  diaEnPalabras,
  textoHoraEgreso,
  AHORA_EGRESO,
  motivoHoraEgreso,
  salePeseAlPrioritario,
  minusculaInicial,
  egresoSinRevision,
  pendientesDelEgreso,
  egresoPorMotivo,
  CAUSAS_ALTA_DEMORADA,
  ETIQUETA_SIN_CIRUGIA,
  type MotivoSinCirugia,
  ESTADOS_DE_SALIDA,
  EN_CONDICIONES,
  VER_PENDIENTES,
  MISMA,
  preguntaMaterial,
  preguntaAmbulancia,
  medioSugerido,
} from "@/lib/dominio/censo/salidas";
import {
  conElMotivo,
  LARGO_CAUSA_EGRESO,
  motivoElegido,
  motivosDeLaAlerta,
  OTRA_CAUSA,
} from "@/lib/dominio/censo/egreso-con-cirugia";

// Lo que no depende de la pantalla vive en src/lib/dominio/censo/salidas.ts; aquí se reexporta.
export {
  OTRA,
  DESPUES,
  RESUMEN,
  valor,
  SERVICIOS_INTERCONSULTA,
  MOTIVOS_OTRO_SERVICIO,
  liberaCama,
  destinoElegido,
  fechasProximas,
  HORAS_TERCER_NIVEL,
  instanteMerida,
  COMPLICACIONES,
  MOTIVOS_SALIDA_EVOLUCION,
  planOtroServicio,
  planTercerNivel,
  planSalida,
  textoGuardarSalida,
  TIPOS_EGRESO_INICIAL,
  EGRESOS_PESE_AL_PRIORITARIO,
  salePeseAlPrioritario,
  notaPrioritarioAlEgreso,
  sinCirugiaDelEgreso,
  pendientesDelEgreso,
  AHORA_EGRESO,
  egresoPrecargado,
  egresoSinRevision,
  textoHoraEgreso,
  diasDelEgreso,
  horaDelDia,
  motivoHoraEgreso,
  egresoDeclarado,
  minusculaInicial,
  camaDestinoElegida,
  planEgreso,
  egresaDeVerdad,
  preguntaAmbulancia,
  textoConfirmarEgreso,
  textoMedio,
  CAUSAS_ALTA_DEMORADA,
  MOTIVOS_SIN_CIRUGIA,
  esMotivoSinCirugia,
  ESTADOS_DE_SALIDA,
  egresoPorMotivo,
  ETIQUETA_SIN_CIRUGIA,
  EN_CONDICIONES,
  VER_PENDIENTES,
  MISMA,
  preguntaMaterial,
  planDetencion,
  camaElegida,
  parrafosEntrega,
  cuando,
} from "@/lib/dominio/censo/salidas";
export type {
  Respuestas,
  ContextoOtroServicio,
  ContextoSalida,
  OperacionSalida,
  PendienteParaEgreso,
  ContextoEgreso,
  TipoEgresoInicial,
  PlanEgreso,
  MotivoSinCirugia,
  PlanDetencion,
} from "@/lib/dominio/censo/salidas";

export interface OpcionPaso {
  valor: string;
  titulo: string;
  descripcion?: string;
  icono?: NombreIcono;
  color?: ColorSistema;
  sugerida?: boolean;
  /** Guarda en ese toque, sin resumen (p. ej. "No hay ambulancia" → alta demorada). */
  inmediata?: boolean;
}

export interface PasoSalida {
  id: string;
  seccion?: string;
  pregunta: string;
  ayuda?: string;
  opciones?: readonly OpcionPaso[];
  /** Opciones cortas (horas, camas) en cuadrícula de 4. */
  rejilla?: boolean;
  /**
   * Selección múltiple (un toque marca o desmarca; "Continuar" sigue). La respuesta son los
   * valores separados por SEP.
   */
  multiple?: boolean;
  entrada?: {
    tipo: "texto" | "hora" | "fecha";
    etiqueta: string;
    placeholder?: string;
    mayusculas?: boolean;
    /** Tope de caracteres a la vista («5/8»; la cama: `LARGO_MAXIMO_CAMA`, 0500). */
    contador?: number;
    /** Se puede seguir vacío (nota opcional). */
    opcional?: boolean;
    /**
     * Lo escrito no sirve (p. ej. una hora futura o anterior al ingreso): el motivo, que se lee
     * bajo el campo, y «Continuar» no avanza. null si está bien.
     */
    validar?: (v: string, a: Respuestas) => string | null;
  };
  /** Botón "Después": vale DESPUES y queda como pendiente. */
  despues?: string;
  /** Texto del resumen con DESPUES cuando NO deja pendiente (p. ej. "Sin anotar"). */
  textoDespues?: string;
  /** Etiqueta del renglón en el resumen. */
  resumen: string;
  formato?: (v: string, a: Respuestas) => string;
  /** Texto del resumen de lo escrito en «Otra…» (p. ej. "05:30" → "hoy 05:30"). */
  formatoOtra?: (escrito: string, a: Respuestas) => string;
  /** No tiene renglón propio en el resumen (lo dice el renglón del paso del que depende). */
  sinResumen?: boolean;
  /** Lo que se elige depende de qué día u hora es: antes, la hora se confirma (`useCuidarDia`). */
  dia?: boolean;
  /** Al cambiar la respuesta de ese paso, lo ya escrito en este se queda (se vuelve a pasar por él). */
  conserva?: string;
  /** Paso del que depende (al corregir desde el resumen, se vuelve a pasar por este). */
  depende?: string;
  /** Enlace discreto al pie (p. ej. "No es alta: cambiar tipo de egreso"). */
  enlacePie?: { texto: string; paso: string };
  /** Segundo enlace discreto al pie (p. ej. «Egresó antes: cambiar la hora» sin resumen). */
  otroEnlacePie?: { texto: string; paso: string };
}

/** Texto de una respuesta para el resumen. */
export function textoRespuesta(p: PasoSalida, a: Respuestas): string {
  const v = a[p.id];
  if (v === undefined) return "—";
  if (v === DESPUES) return p.textoDespues ?? "Después · queda pendiente";
  if (v === OTRA) {
    const escrito = a[`${p.id}_txt`]?.trim();
    return escrito ? (p.formatoOtra?.(escrito, a) ?? escrito) : "—";
  }
  if (p.formato) return p.formato(v, a);
  if (p.multiple)
    return (
      v
        .split(",")
        .filter(Boolean)
        .map((x) => p.opciones?.find((o) => o.valor === x)?.titulo ?? x)
        .join(", ") || "—"
    );
  return p.opciones?.find((o) => o.valor === v)?.titulo ?? v;
}

/** Dependencias para el motor (cerradura transitiva de `depende`). */
export function dependenciasDe(pasos: readonly PasoSalida[]): Record<string, string[]> {
  const deps: Record<string, string[]> = {};
  const padre = new Map(pasos.map((p) => [p.id, p.depende]));
  for (const p of pasos) {
    let d = p.depende;
    const vistos = new Set<string>();
    while (d && !vistos.has(d)) {
      vistos.add(d);
      (deps[d] ??= []).push(p.id);
      d = padre.get(d);
    }
  }
  return deps;
}

/** ¿Está contestado lo que el resumen necesita? (entradas de texto vacías no cuentan). */
export function faltaContestar(pasos: readonly PasoSalida[], a: Respuestas): PasoSalida | null {
  for (const p of pasos) {
    const v = a[p.id];
    if (p.entrada?.opcional) continue;
    if (v === undefined || (p.entrada && v !== DESPUES && !v.trim())) return p;
    if (p.multiple && !v.split(",").filter(Boolean).length) return p;
  }
  return null;
}

const otraOpcion = (titulo = "Otra"): OpcionPaso => ({
  valor: OTRA,
  titulo,
  icono: "lapiz",
  color: "gris",
});

function pasoTexto(
  id: string,
  pregunta: string,
  etiqueta: string,
  resumen: string,
  placeholder?: string,
): PasoSalida {
  return {
    id: `${id}_txt`,
    pregunta,
    entrada: { tipo: "texto", etiqueta, placeholder },
    resumen,
    depende: id,
  };
}

// ── Pasos reutilizables (grave, otro servicio, traslado) ──────────────────
export function pasosGrave(a: Respuestas, pre = "", depende?: string): PasoSalida[] {
  const id = `${pre}gm`;
  const pasos: PasoSalida[] = [
    {
      id,
      pregunta: "¿Por qué está grave?",
      ayuda: "Sale arriba en Resumen de piso y siempre en la entrega de guardia.",
      resumen: "Grave por",
      depende,
      opciones: [
        ...MOTIVOS_GRAVE.map((m) => ({
          valor: m,
          titulo: m,
          icono: "atencion" as const,
          color: "rojo" as const,
        })),
        otraOpcion("Otro motivo"),
      ],
    },
  ];
  if (a[id] === OTRA)
    pasos.push(pasoTexto(id, "Escribe el motivo", "Motivo", "Grave por", "Motivo breve"));
  return pasos;
}

const ICONO_SERVICIO: Record<string, NombreIcono> = {
  cardiologia: "corazon",
  "medicina interna": "estetoscopio",
  "terapia intensiva": "actividad",
  "cirugia general": "tijeras",
  neurocirugia: "actividad",
  anestesiologia: "estetoscopio",
};
const sinAcentos = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/**
 * «¿Manejo conjunto o pasa a su cargo?» (Ángel, 4 dic; 0556): la primera pregunta de la acción
 * «Otro servicio». Manejo conjunto sigue con los pasos de abajo (se queda en el censo, con la
 * marca); «Pasa a su cargo» es un egreso por cambio de servicio: guarda en ese toque llevando al
 * egreso con el tipo ya elegido.
 */
export function pasoCargoOtroServicio(conjuntoActual?: string | null): PasoSalida {
  return {
    id: "cargo",
    pregunta: "¿Manejo conjunto o pasa a su cargo?",
    ayuda: conjuntoActual
      ? `Ahora: manejo conjunto con ${conjuntoActual}.`
      : "Si pasa a su cargo, sale del censo de Ortopedia.",
    resumen: "Otro servicio",
    opciones: [
      {
        valor: "conjunto",
        titulo: "Manejo conjunto",
        descripcion: "Se queda en el censo de Ortopedia",
        icono: "personas",
        color: "morado",
      },
      {
        valor: "pasa",
        titulo: "Pasa a su cargo",
        descripcion: "Egreso por cambio de servicio · sale del censo",
        icono: "salir",
        color: "naranja",
        inmediata: true,
      },
    ],
    formato: (v) => (v === "conjunto" ? "Manejo conjunto" : "Pasa a su cargo"),
  };
}

/**
 * "Pasa a otro servicio / manejo conjunto" (decisión del 30 nov, §5): servicio (catálogo de
 * interconsultas u "Otro" escrito), motivo corto y cama: "Conserva su cama" o una del otro
 * servicio (escrita o "No sé la cama"). Con cama del otro servicio, la de Ortopedia se libera.
 */
export function pasosOtroServicio(
  a: Respuestas,
  pre = "",
  depende?: string,
  c: ContextoOtroServicio = {},
): PasoSalida[] {
  const os = `${pre}os`;
  const om = `${pre}om`;
  const ou = `${pre}ou`;
  const lista = c.servicios?.length ? c.servicios : SERVICIOS_INTERCONSULTA;
  const servicio = valor(a, os);
  const pasos: PasoSalida[] = [
    {
      id: os,
      pregunta: "¿Con qué servicio?",
      ayuda: "Manejo conjunto: sigue en el censo de Ortopedia, con la marca.",
      resumen: "Manejo conjunto con",
      depende,
      opciones: [
        ...lista.map((s) => ({
          valor: s,
          titulo: s,
          icono: ICONO_SERVICIO[sinAcentos(s)] ?? ("edificio" as const),
          color: "morado" as const,
        })),
        otraOpcion("Otro servicio"),
      ],
    },
  ];
  if (a[os] === OTRA)
    pasos.push(pasoTexto(os, "¿Qué servicio?", "Servicio", "Servicio", "Nombre del servicio"));
  pasos.push({
    id: om,
    pregunta: "¿Por qué?",
    ayuda: "Obligatorio. Desde hoy pedirá la actualización diaria.",
    resumen: "Motivo",
    depende,
    opciones: [
      ...MOTIVOS_OTRO_SERVICIO.map((m) => ({ valor: m, titulo: m })),
      otraOpcion("Otro motivo"),
    ],
  });
  if (a[om] === OTRA)
    pasos.push(pasoTexto(om, "Escribe el motivo", "Motivo", "Motivo", "Motivo breve"));
  const deServicio = servicio ? `de ${servicio}` : "del otro servicio";
  pasos.push({
    id: ou,
    pregunta: "¿Y su cama?",
    resumen: "Cama",
    depende,
    opciones: [
      {
        valor: "conserva",
        titulo: "Conserva su cama",
        descripcion: c.camaActual
          ? c.camaAjena
            ? `Sigue en ${c.camaActual}`
            : `Cama ${c.camaActual} · sigue contando en Ortopedia`
          : c.camaAjena
            ? "Sigue sin cama anotada"
            : "Sigue esperando cama",
        icono: "cama",
        color: "azul",
        sugerida: true,
      },
      {
        valor: OTRA,
        titulo: `Pasa a una cama ${deServicio}`,
        descripcion:
          c.camaActual && !c.camaAjena
            ? `Su cama ${c.camaActual} de Ortopedia se libera ahora`
            : "Escribe la cama o «No sé la cama»",
        icono: "edificio",
        color: "morado",
      },
    ],
    formato: (v) =>
      v === "conserva" ? (c.camaActual ? `Conserva la ${c.camaActual}` : "Conserva su cama") : v,
  });
  if (a[ou] === OTRA)
    pasos.push({
      id: `${ou}_txt`,
      pregunta: `¿Qué cama ${deServicio}?`,
      ayuda: "Escríbela como la anota ese servicio.",
      entrada: {
        tipo: "texto",
        etiqueta: "Cama",
        placeholder: "p. ej. MI-214",
        mayusculas: true,
        contador: LARGO_MAXIMO_CAMA,
      },
      despues: "No sé la cama",
      textoDespues: "Sin cama · queda pendiente anotarla",
      resumen: "Cama nueva",
      depende: ou,
      formato: (v) => `Cama ${v.toUpperCase()}`,
    });
  return pasos;
}

/** Los que se pintan como alerta y hoja propias (EgresoConCirugia.tsx); los demás, en el embudo de siempre. */
export const PASOS_DE_LA_ALERTA = ["qx", "qx_otra", "qx_causa"] as const;

/**
 * Egreso de quien tiene cirugía programada (1475): el motivo dice qué egreso es, así que ni «¿Cómo egresa?» ni «¿Por qué se va sin
 * operarse?» se preguntan; cómo se va se elige en la hoja. Lo demás (unidad, servicio, pendientes, hora), igual que siempre.
 */
export function pasosEgresoConCirugia(
  a: Respuestas,
  c: ContextoEgreso,
  precargado: Respuestas,
  marcado?: string | null,
): PasoSalida[] {
  const conPrioritario = c.pendientes.some((p) => p.prioritario);
  const pasos: PasoSalida[] = [
    {
      id: "qx",
      pregunta: "¿Cuál es el motivo del egreso?",
      resumen: "Motivo",
      opciones: motivosDeLaAlerta(conPrioritario, marcado),
    },
  ];
  const otra = a.qx === OTRA_CAUSA;
  if (otra)
    pasos.push({
      id: "qx_otra",
      pregunta: "¿Cuál es la causa?",
      resumen: "Causa",
      depende: "qx",
      opciones: [
        {
          valor: "cambio_servicio",
          titulo: "Pasa a otro servicio",
          descripcion: "Sigue en el hospital, a cargo de ellos",
        },
        { valor: "otra", titulo: "Escribir la causa" },
      ],
    });
  if (otra && a.qx_otra === "otra")
    pasos.push({
      id: "qx_causa",
      pregunta: "¿Cuál es la causa?",
      resumen: "Causa",
      depende: "qx_otra",
      entrada: { tipo: "texto", etiqueta: "Causa", contador: LARGO_CAUSA_EGRESO },
    });
  // La hora va aunque falte el motivo: así entra ya contestada («Ahora») y no se pregunta.
  if (!motivoElegido(a)) return [...pasos, ...pasosHoraEgreso(a, c)];
  const motivo = otra ? "qx_otra" : "qx";
  const NO: readonly string[] = ["tipo", "sin_cirugia", "medio", "amb"];
  for (const p of pasosEgreso(conElMotivo(a, c), c, precargado))
    if (!NO.includes(p.id)) pasos.push(p.depende === "tipo" ? { ...p, depende: motivo } : p);
  return pasos;
}

/**
 * "¿A qué unidad?" (traslados: traslado a otra unidad y egreso por traslado): la lista que teclea el
 * jefe en Jefatura › Servicio más "Otra" escrita. Sin lista, se escribe directo. Nunca bloquea:
 * "Sin anotar" sigue sin unidad (no deja pendiente).
 */
export function pasosDestino(
  a: Respuestas,
  unidades: readonly string[],
  pre = "",
  depende?: string,
  pregunta = "¿A qué unidad va?",
): PasoSalida[] {
  const id = `${pre}ud`;
  if (!unidades.length)
    return [
      {
        id,
        pregunta,
        ayuda: "El jefe puede dejar la lista lista en Jefatura › Servicio.",
        entrada: {
          tipo: "texto",
          etiqueta: "Unidad de destino",
          placeholder: "Nombre de la unidad",
        },
        despues: "Sin anotar",
        textoDespues: "Sin anotar",
        resumen: "Unidad de destino",
        depende,
      },
    ];
  const pasos: PasoSalida[] = [
    {
      id,
      pregunta,
      resumen: "Unidad de destino",
      depende,
      despues: "Sin anotar",
      textoDespues: "Sin anotar",
      opciones: [
        ...unidades.map((u) => ({
          valor: u,
          titulo: u,
          icono: "edificio" as const,
          color: "azul" as const,
        })),
        otraOpcion("Otra unidad"),
      ],
    },
  ];
  if (a[id] === OTRA)
    pasos.push(
      pasoTexto(
        id,
        "¿Qué unidad?",
        "Unidad de destino",
        "Unidad de destino",
        "Nombre de la unidad",
      ),
    );
  return pasos;
}

export function pasosTercerNivel(
  a: Respuestas,
  ahora: Date,
  pre = "",
  depende?: string,
  unidades: readonly string[] = [],
  zona?: string | null,
): PasoSalida[] {
  const tf = `${pre}tf`;
  const th = `${pre}th`;
  const fechas = fechasProximas(ahora, zona);
  const pasos: PasoSalida[] = [
    ...pasosDestino(a, unidades, pre, depende, "¿Qué unidad lo recibe?").map((p, i) =>
      i === 0 ? { ...p, seccion: "Traslado a otra unidad" } : p,
    ),
    {
      id: tf,
      pregunta: "¿Qué día lo reciben?",
      resumen: "Fecha",
      depende,
      opciones: [
        ...fechas.map((f) => ({ ...f, icono: "calendario" as const, color: "naranja" as const })),
        otraOpcion("Otra fecha"),
      ],
      dia: true,
      // A la medianoche, lo que era «Hoy» ya no está en la lista.
      formato: (v) => fechas.find((f) => f.valor === v)?.titulo ?? diaEnPalabras(v, ahora, zona),
      formatoOtra: (v) => diaEnPalabras(v, ahora, zona),
    },
  ];
  if (a[tf] === OTRA)
    pasos.push({
      id: `${tf}_txt`,
      pregunta: "¿Qué fecha?",
      entrada: { tipo: "fecha", etiqueta: "Fecha" },
      resumen: "Fecha",
      depende: tf,
    });
  pasos.push({
    id: th,
    pregunta: "¿A qué hora?",
    resumen: "Hora",
    rejilla: true,
    depende,
    opciones: [
      ...HORAS_TERCER_NIVEL.map((h) => ({ valor: h, titulo: h })),
      { valor: OTRA, titulo: "Otra" },
    ],
  });
  if (a[th] === OTRA)
    pasos.push({
      id: `${th}_txt`,
      pregunta: "¿A qué hora?",
      entrada: { tipo: "hora", etiqueta: "Hora" },
      resumen: "Hora",
      depende: th,
    });
  pasos.push({
    id: `${pre}tfo`,
    pregunta: "¿Folio del traslado?",
    ayuda: "Si aún no lo tienes, toca Después y queda como pendiente.",
    entrada: {
      tipo: "texto",
      etiqueta: "Folio",
      placeholder: "p. ej. TR-2026-0512",
      mayusculas: true,
    },
    despues: "Después",
    resumen: "Folio",
    depende,
  });
  return pasos;
}

export function pasosSalida(a: Respuestas, c: ContextoSalida): PasoSalida[] {
  const ev = a.salida === "en_evolucion";
  const pasos: PasoSalida[] = [
    {
      id: "salida",
      pregunta: "¿Cómo sale?",
      resumen: "Salida",
      opciones: [
        {
          valor: "alta",
          titulo: "Alta",
          descripcion: "Se va hoy · se quedó menos de 24 h",
          icono: "puerta",
          color: "verde",
        },
        {
          valor: "prealta",
          titulo: "Prealta",
          descripcion: c.prealtaEstimada
            ? `Se va ${c.prealtaEstimada}, 24 h después de la cirugía`
            : "Se queda 24 h y se va seguro",
          icono: "reloj",
          color: "turquesa",
        },
        {
          valor: "en_evolucion",
          titulo: "En evolución",
          descripcion: "Todavía no se sabe cuándo se va",
          icono: "actividad",
          color: "naranja",
        },
      ],
    },
  ];
  if (ev) {
    pasos.push({
      id: "motivo",
      pregunta: "¿Por qué sigue en evolución?",
      ayuda: "Obligatorio.",
      resumen: "Motivo",
      depende: "salida",
      opciones: [
        {
          valor: "Complicación posquirúrgica",
          titulo: "Complicación",
          icono: "atencion",
          color: "naranja",
        },
        { valor: "Se agravó", titulo: "Se agravó", icono: "actividad", color: "rojo" },
        {
          valor: "A cargo de otro servicio",
          titulo: "A cargo de otro servicio",
          icono: "edificio",
          color: "morado",
        },
        {
          valor: "Espera de traslado a otra unidad",
          titulo: "Traslado a otra unidad",
          icono: "ambulancia",
          color: "naranja",
        },
        {
          valor: PETICION_DEL_BASE,
          titulo: PETICION_DEL_BASE,
          icono: "persona",
          color: "azul",
        },
      ],
    });
    if (a.motivo === PETICION_DEL_BASE)
      pasos.push({
        id: "razon",
        pregunta: "¿Por qué lo pidió?",
        entrada: {
          tipo: "texto",
          etiqueta: "Razón del médico de base",
          placeholder: "La razón, en pocas palabras",
          contador: TOPE_RAZON_DEL_BASE,
        },
        resumen: "Razón",
        depende: "motivo",
      });
    if (a.motivo === "Complicación posquirúrgica") {
      pasos.push({
        id: "comp",
        pregunta: "¿Qué complicación?",
        resumen: "Complicación",
        depende: "motivo",
        despues: "Después",
        opciones: [...COMPLICACIONES.map((s) => ({ valor: s, titulo: s })), otraOpcion()],
      });
      if (a.comp === OTRA) pasos.push(pasoTexto("comp", "¿Cuál?", "Complicación", "Complicación"));
    }
    if (a.motivo === "Se agravó") {
      pasos.push({
        id: "gq",
        pregunta: "¿Lo marcamos como grave?",
        resumen: "Grave",
        depende: "motivo",
        opciones: [
          { valor: "si", titulo: "Sí, marcar grave", icono: "atencion", color: "rojo" },
          { valor: "no", titulo: "No por ahora", icono: "cruz", color: "gris" },
        ],
      });
      if (a.gq === "si") pasos.push(...pasosGrave(a, "s_", "gq"));
    }
    if (a.motivo === "A cargo de otro servicio")
      pasos.push(...pasosOtroServicio(a, "s_", "motivo", c.otroServicio));
    if (a.motivo === "Espera de traslado a otra unidad")
      pasos.push(...pasosTercerNivel(a, c.ahora, "s_", "motivo", c.unidadesDestino, c.zona));
  }
  if (c.sugerirHb)
    pasos.push({
      id: "hb",
      pregunta: "¿Pedimos Hb posquirúrgica?",
      ayuda:
        c.sangradoMl !== null && c.sangradoMl > 100
          ? `Sangró ${c.sangradoMl} ml, más de 100 ml.`
          : "Cirugía mayor: laboratorio de control.",
      resumen: "Hb posquirúrgica",
      opciones: [
        {
          valor: "si",
          titulo: "Sí, agregar pendiente",
          icono: "gota",
          color: "rojo",
          sugerida: true,
        },
        { valor: "no", titulo: "No hace falta", icono: "cruz", color: "gris" },
      ],
      formato: (v) => (v === "si" ? "Se agrega a pendientes" : "No"),
    });
  return pasos;
}

/**
 * Paso de la hora del egreso: «Ahora», hace 30 min, 1 h o 2 h (si no es antes del ingreso) u «Otra
 * hora»: el día (hoy, ayer o antier; un toque) y la hora. Nunca futura ni anterior al ingreso.
 */
function pasosHoraEgreso(a: Respuestas, c: ContextoEgreso): PasoSalida[] {
  const ahora = c.ahora ?? ahoraDelServidor();
  const { zona } = c;
  const horaDeAhora = paredEnZona(ahora, zona).slice(11, 16);
  const ingreso = c.ingresoEn ? Date.parse(c.ingresoEn) : -Infinity;
  const def = a.tipo === "defuncion";
  const relativas = [
    [30, "Hace 30 min"],
    [60, "Hace 1 h"],
    [120, "Hace 2 h"],
  ] as const;
  const dias = diasDelEgreso(ahora, c.ingresoEn, zona);
  const otra = (hhmm: string, x: Respuestas) => {
    const dia = diaElegido(x, ahora, zona, c.ingresoEn);
    const t = dia ? horaDelDia(dia, hhmm, zona) : null;
    return t ? textoHoraEgreso(t.toISOString(), ahora, zona) : hhmm;
  };
  const pasos: PasoSalida[] = [
    {
      id: "hora",
      pregunta: def ? "¿A qué hora fue la defunción?" : "¿A qué hora egresó?",
      ayuda: "Si se registra después, se guarda la hora real. Nunca una hora futura.",
      dia: true,
      resumen: def ? "Hora de la defunción" : "Hora del egreso",
      opciones: [
        {
          valor: AHORA_EGRESO,
          titulo: "Ahora",
          descripcion: horaDeAhora,
          icono: "reloj",
          color: "azul",
          sugerida: true,
        },
        ...relativas
          .map(([min, titulo]) => ({ t: new Date(ahora.getTime() - min * 60_000), titulo }))
          .filter((x) => x.t.getTime() >= ingreso)
          .map(({ t, titulo }) => ({
            valor: t.toISOString(),
            titulo,
            descripcion: textoHoraEgreso(t.toISOString(), ahora, zona),
            icono: "reloj" as const,
            color: "gris" as const,
          })),
        otraOpcion(dias.length > 1 ? "Otra hora · hoy, ayer o antier" : "Otra hora"),
      ],
      formato: (v) =>
        v === AHORA_EGRESO ? `Ahora · ${horaDeAhora}` : textoHoraEgreso(v, ahora, zona),
      formatoOtra: otra,
    },
  ];
  if (a.hora !== OTRA) return pasos;
  const dia = diaElegido(a, ahora, zona, c.ingresoEn);
  // Si solo podía ser hoy no se preguntó; tras la medianoche, la hora ya escrita suele decir el día.
  const pideDia = dias.length > 1 && (!!a.hora_dia || !dia);
  if (pideDia)
    pasos.push({
      id: "hora_dia",
      pregunta: def ? "¿Qué día fue?" : "¿Qué día egresó?",
      ayuda: "Hasta 72 horas atrás.",
      resumen: "Día",
      depende: "hora",
      sinResumen: true,
      dia: true,
      opciones: dias.map((d) => ({ ...d, icono: "calendario" as const, color: "gris" as const })),
    });
  const nombre = dias.find((d) => d.valor === dia);
  const esHoy = dia === fechaEnZona(ahora, zona);
  const deIngreso = c.ingresoEn && fechaEnZona(new Date(c.ingresoEn), zona) === dia;
  pasos.push({
    id: "hora_txt",
    pregunta: def ? "¿A qué hora fue?" : "¿A qué hora egresó?",
    ayuda: [
      nombre
        ? `${nombre.titulo}, ${nombre.descripcion}`
        : dia
          ? diaEnPalabras(dia, ahora, zona)
          : null,
      esHoy ? `hasta las ${horaDeAhora}` : null,
      deIngreso ? `ingresó a las ${paredEnZona(new Date(c.ingresoEn!), zona).slice(11, 16)}` : null,
    ]
      .filter(Boolean)
      .join(" · "),
    entrada: {
      tipo: "hora",
      etiqueta: "Hora",
      // Sin día claro se juzga con el de hoy; si vale para otro, se pregunta cuál.
      validar: (v, x) => {
        const d = diaElegido(x, ahora, zona, c.ingresoEn) ?? fechaEnZona(ahora, zona);
        return motivoHoraEgreso(horaDelDia(d, v, zona), ahora, c.ingresoEn, zona);
      },
    },
    dia: true,
    conserva: "hora_dia",
    resumen: def ? "Hora de la defunción" : "Hora del egreso",
    depende: pideDia ? "hora_dia" : "hora",
    formato: (v, x) => otra(v, x),
  });
  return pasos;
}

/**
 * Pasa a otro servicio (egreso por cambio de servicio, 0556): a qué servicio (precargado si viene
 * del manejo conjunto) y su cama allá: «Se queda en su cama» por omisión (un toque), otra cama de
 * ese servicio escrita (hasta 8) o «No sé la cama». Sin «¿Cómo se va?»: sigue en el hospital.
 */
export function pasosCambioServicio(
  a: Respuestas,
  c: Pick<ContextoEgreso, "servicios" | "camaActual">,
  precargado: Respuestas = {},
): PasoSalida[] {
  const lista: readonly string[] = c.servicios?.length ? c.servicios : SERVICIOS_INTERCONSULTA;
  const precargadoFuera = precargado.cs && !lista.includes(precargado.cs) ? [precargado.cs] : [];
  const pasos: PasoSalida[] = [
    {
      id: "cs",
      pregunta: "¿A qué servicio pasa?",
      ayuda: "Queda a su cargo: sale del censo de Ortopedia.",
      resumen: "Pasa a",
      depende: "tipo",
      opciones: [
        ...[...precargadoFuera, ...lista].map((s) => ({
          valor: s,
          titulo: s,
          icono: ICONO_SERVICIO[sinAcentos(s)] ?? ("edificio" as const),
          color: "morado" as const,
        })),
        otraOpcion("Otro servicio"),
      ],
    },
  ];
  if (a.cs === OTRA)
    pasos.push(pasoTexto("cs", "¿Qué servicio?", "Servicio", "Servicio", "Nombre del servicio"));
  const servicio = valor(a, "cs");
  const deServicio = servicio ? `de ${servicio}` : "del otro servicio";
  const cama = c.camaActual?.trim() || null;
  pasos.push({
    id: "cc",
    pregunta: "¿Y su cama?",
    resumen: "Cama",
    depende: "tipo",
    opciones: [
      ...(cama
        ? [
            {
              valor: "misma",
              titulo: "Se queda en su cama",
              descripcion: `Sigue en la ${cama}`,
              icono: "cama" as const,
              color: "azul" as const,
              sugerida: true,
            },
          ]
        : []),
      {
        valor: OTRA,
        titulo: `Otra cama ${deServicio}`,
        descripcion: "Escribe la cama o «No sé la cama»",
        icono: "edificio",
        color: "morado",
        sugerida: !cama,
      },
    ],
    formato: (v) => (v === "misma" ? `Se queda en la ${cama ?? "suya"}` : v),
  });
  if (a.cc === OTRA)
    pasos.push({
      id: "cc_txt",
      pregunta: `¿Qué cama ${deServicio}?`,
      ayuda: "Escríbela como la anota ese servicio.",
      entrada: {
        tipo: "texto",
        etiqueta: "Cama",
        placeholder: "p. ej. MI-214",
        mayusculas: true,
        contador: LARGO_MAXIMO_CAMA,
      },
      despues: "No sé la cama",
      textoDespues: "Sin anotar",
      resumen: "Cama allá",
      depende: "cc",
      formato: (v) => `Cama ${v.toUpperCase()}`,
    });
  return pasos;
}

/** «Quedarán «sin la foto que pedía»: Curación · Cambiar férula»; undefined si a ninguno le falta. */
export function avisoSinSuFoto(
  pendientes: readonly { texto: string; sinSuFoto?: boolean }[],
): string | undefined {
  const faltan = pendientes.filter((p) => p.sinSuFoto);
  if (!faltan.length) return undefined;
  return `${faltan.length === 1 ? "Quedará" : "Quedarán"} «sin la foto que pedía»: ${faltan.map((p) => p.texto).join(" · ")}`;
}

export function pasosEgreso(
  a: Respuestas,
  c: ContextoEgreso,
  precargado: Respuestas,
): PasoSalida[] {
  const def = a.tipo === "defuncion";
  // Con un prioritario del jefe abierto solo se ofrecen los egresos que no esperan (0602).
  const conPrioritario = c.pendientes.some((p) => p.prioritario);
  const pasos: PasoSalida[] = [
    {
      id: "tipo",
      pregunta: "¿Cómo egresa?",
      ayuda: conPrioritario
        ? "Tiene un prioritario del jefe abierto: no puede irse de alta ni pasar a otro servicio hasta resolverlo."
        : "Sale del censo y cuenta como egreso.",
      resumen: "Tipo de egreso",
      opciones: (
        [
          {
            valor: "alta",
            titulo: "Alta",
            descripcion: "Se va a su casa",
            icono: "puerta",
            color: "verde",
          },
          { valor: "defuncion", titulo: "Defunción", icono: "cruz", color: "gris" },
          { valor: "traslado", titulo: "Traslado a otra unidad", icono: "edificio", color: "azul" },
          {
            valor: "alta_voluntaria",
            titulo: "Alta voluntaria",
            descripcion: "A petición del paciente o familiar",
            icono: "lapiz",
            color: "gris",
          },
          {
            valor: "cambio_servicio",
            titulo: "Pasa a otro servicio",
            descripcion: "Queda a cargo de ellos · sigue en el hospital",
            icono: "edificio",
            color: "morado",
          },
        ] satisfies OpcionPaso[]
      ).filter((o) => !conPrioritario || salePeseAlPrioritario(o.valor)),
    },
  ];
  if (a.tipo === "traslado") pasos.push(...pasosDestino(a, c.unidadesDestino ?? [], "", "tipo"));
  if (a.tipo === "cambio_servicio") pasos.push(...pasosCambioServicio(a, c, precargado));
  // Candado de alta (0421): alta sin operarse con el protocolo abierto pide el motivo; alta
  // voluntaria y traslado ya lo son.
  if (a.tipo === "alta" && c.protocoloPendiente)
    pasos.push({
      ...pasoSinCirugia("tipo", true),
      enlacePie: { texto: "Es alta voluntaria o traslado: cambiar tipo de egreso", paso: "tipo" },
    });
  if (a.tipo && !def && a.tipo !== "cambio_servicio") {
    pasos.push({
      id: "medio",
      pregunta: "¿Cómo se va?",
      ayuda: c.ambulanciaSugerida
        ? `Sugerido por su diagnóstico: ${minusculaInicial(c.diagnostico)}.`
        : undefined,
      resumen: "Medio de egreso",
      depende: "tipo",
      opciones: [
        {
          valor: "propios_medios",
          titulo: "Por sus medios",
          descripcion: "Auto particular",
          icono: "persona",
          color: "gris",
          sugerida: medioSugerido(c) === "propios_medios",
        },
        {
          valor: "ambulancia",
          titulo: "En ambulancia",
          icono: "ambulancia",
          color: "azul",
          sugerida: medioSugerido(c) === "ambulancia",
        },
      ],
      enlacePie:
        precargado.tipo !== undefined && a.tipo === precargado.tipo
          ? {
              texto:
                precargado.tipo === "alta"
                  ? "No es alta: cambiar tipo de egreso"
                  : "Cambiar tipo de egreso",
              paso: "tipo",
            }
          : undefined,
      // Egreso corto (sin resumen donde corregir la hora): la hora real, a la mano.
      otroEnlacePie:
        egresoSinRevision(c.estado, precargado, a) && a.hora === AHORA_EGRESO
          ? { texto: "Egresó antes: cambiar la hora", paso: "hora" }
          : undefined,
    });
    if (preguntaAmbulancia(a, c))
      pasos.push({
        id: "amb",
        pregunta: "¿Ya está la ambulancia?",
        resumen: "Ambulancia",
        depende: "medio",
        opciones: [
          {
            valor: "disponible",
            titulo: "Sí, ya está",
            descripcion: "Se va ahora",
            icono: "cheque",
            color: "verde",
          },
          {
            valor: "no_solicitada",
            titulo: "No, hay que pedirla",
            descripcion: "Alta demorada · queda «Solicitar ambulancia»",
            icono: "reloj",
            color: "gris",
            inmediata: true,
          },
          {
            valor: "solicitada",
            titulo: "Ya se pidió, no hay ambulancia",
            descripcion:
              c.estado === "alta_demorada"
                ? "Se queda en alta demorada · sin ambulancia"
                : "Pasa a alta demorada · sin ambulancia",
            icono: "pausa",
            color: "naranja",
            inmediata: true,
          },
        ],
        formato: (v) => (v === "disponible" ? "Ya está" : v),
      });
  }
  pasos.push(...pasosHoraEgreso(a, c));
  const pendientes = pendientesDelEgreso(a, c);
  if (pendientes.length) {
    pasos.push({
      id: "pend",
      pregunta:
        pendientes.length === 1
          ? "Tiene 1 pendiente abierto"
          : `Tiene ${pendientes.length} pendientes abiertos`,
      // Ángel, 4 dic: cualquier camino al egreso dice que todavía tiene pendientes y los muestra;
      // aquí se cierran. 5 dic (0593): con un prioritario del jefe abierto solo sale por
      // defunción, y ningún egreso deja pendientes sin decidir (la base lo rechaza).
      ayuda: `${TODAVIA_PENDIENTES}: ${pendientes.map((x) => x.texto).join(" · ")}. Antes de egresar, ¿qué pasa con ellos?`,
      resumen: "Pendientes abiertos",
      opciones: [
        {
          valor: "resueltos",
          titulo: "Ya se resolvieron",
          // Se lee antes de tocar, sin otra pregunta: el egreso no se detiene (1315).
          descripcion: avisoSinSuFoto(pendientes),
          icono: "cheque",
          color: "verde",
        },
        { valor: "no_aplican", titulo: "Ya no aplican", icono: "cruz", color: "gris" },
        { valor: "uno_por_uno", titulo: "Revisar uno por uno", icono: "lista", color: "azul" },
      ],
      formato: (v) =>
        ({
          resueltos: "Resueltos",
          no_aplican: "Ya no aplican",
          uno_por_uno: "Revisados uno por uno",
        })[v] ?? v,
    });
    if (a.pend === "uno_por_uno")
      for (const p of pendientes)
        pasos.push({
          id: `pi_${p.id}`,
          pregunta: p.texto,
          ayuda: "Pendiente abierto",
          resumen: p.texto,
          depende: "pend",
          opciones: (["hecho", "no_aplica", "consulta_externa"] as const).map((d) => ({
            valor: d,
            titulo: d === "hecho" ? "Ya se hizo" : ETIQUETA_DECISION[d],
            descripcion:
              d === "hecho" && p.sinSuFoto ? "Quedará «sin la foto que pedía»" : undefined,
            icono: d === "hecho" ? "cheque" : d === "no_aplica" ? "cruz" : "calendario",
            color: d === "hecho" ? "verde" : d === "no_aplica" ? "gris" : "azul",
          })),
        });
  }
  return pasos;
}

export function pasosAltaDemorada(a: Respuestas, conProtocoloPendiente = false): PasoSalida[] {
  const pasos: PasoSalida[] = [];
  // Candado de alta (0421): primero por qué se va sin operarse.
  if (conProtocoloPendiente) {
    pasos.push(pasoSinCirugia());
    if (egresoPorMotivo(a.sin_cirugia)) return pasos;
  }
  pasos.push({
    id: "causa",
    pregunta: "¿Por qué sigue en piso?",
    ayuda: "Ya puede irse; la causa no es médica. Cuenta días-cama perdidos.",
    resumen: "Causa",
    opciones: [
      ...CAUSAS_ALTA_DEMORADA.map((c) => ({ ...c, color: "naranja" as const })),
      otraOpcion("Otra causa"),
    ],
    depende: conProtocoloPendiente ? "sin_cirugia" : undefined,
  });
  if (a.causa === OTRA)
    pasos.push(pasoTexto("causa", "¿Cuál es la causa?", "Causa", "Causa", "Causa breve"));
  return pasos;
}

/**
 * «¿Por qué se va sin operarse?». `soloConservador`: en el egreso de alta (alta voluntaria y
 * traslado son otro tipo de egreso: se cambian arriba). Fuera del egreso, alta voluntaria y
 * traslado guardan en ese toque y siguen al egreso.
 */
export function pasoSinCirugia(depende?: string, soloConservador = false): PasoSalida {
  const opciones: OpcionPaso[] = [
    {
      valor: "manejo_conservador",
      titulo: "Manejo conservador",
      descripcion: "No se opera",
      icono: "estetoscopio",
      color: "verde",
    },
  ];
  if (!soloConservador)
    opciones.push(
      {
        valor: "alta_voluntaria",
        titulo: "Alta voluntaria",
        descripcion: "Sigue al egreso por alta voluntaria",
        icono: "lapiz",
        color: "gris",
        inmediata: true,
      },
      {
        valor: "traslado",
        titulo: "Traslado a otra unidad",
        descripcion: "Sigue al egreso por traslado",
        icono: "edificio",
        color: "azul",
        inmediata: true,
      },
    );
  return {
    id: "sin_cirugia",
    pregunta: "¿Por qué se va sin operarse?",
    ayuda:
      "Tiene el protocolo prequirúrgico abierto. Sus pendientes del protocolo se cierran como «ya no aplica» con este motivo (se puede deshacer).",
    resumen: "Se va sin operarse",
    depende,
    opciones,
    formato: (v) => ETIQUETA_SIN_CIRUGIA[v as MotivoSinCirugia] ?? v,
  };
}

/**
 * «Cambiar estado a mano» se quitó (Ángel, 3 dic, 0422): todos los estados cambian solos, por sus
 * acciones o al leer. «Actualizar hoy» sigue para quien ya puede irse: «Empeoró» lo regresa a en
 * evolución (la base lo hace) y deshacerla devuelve su estado.
 */
export function pasosActualizar(
  aCargoDeOtro: string | null,
  motivoEstado: string | null,
  a: Respuestas = {},
  conProtocoloPendiente = false,
  /** El estado que se ve: si ya puede irse, «Empeoró» lo regresa a en evolución. */
  estado: EstadoVisible = "en_evolucion",
  /**
   * Entrega 6: una revaloración espera a que mejore («en condiciones»). Con ella, la primera
   * opción es «Ya está en condiciones de revalorar» (la pelota vuelve a nosotros: mandarla).
   */
  esperaCondiciones: string | null = null,
  /**
   * Los pendientes vivos que no son del protocolo (Ángel, 4 dic): con alguno, «Ya puede irse» no
   * pasa a listo para alta; avisa que todavía tiene pendientes y los muestra.
   */
  pendientesVivos: readonly string[] = [],
): PasoSalida[] {
  const yaPuedeIrse = ESTADOS_DE_SALIDA.includes(estado);
  const conPendientes = !conProtocoloPendiente && pendientesVivos.length > 0;
  // En manejo conjunto (0556) también puede irse de alta de Ortopedia (Ángel, 4 dic) y, además,
  // «Regresa a Ortopedia» (termina el manejo conjunto, con su cama).
  const valores: ValorActualizacion[] = [
    ...(yaPuedeIrse
      ? (["sigue_igual", "mejoro", "empeoro"] as const)
      : (["sigue_igual", "mejoro", "empeoro", "puede_irse"] as const)),
    ...(aCargoDeOtro ? (["regresa_ortopedia"] as const) : []),
  ];
  const icono: Record<ValorActualizacion, NombreIcono> = {
    sigue_igual: "pausa",
    mejoro: "grafica",
    empeoro: "actividad",
    puede_irse: "sello",
    regresa_ortopedia: "entrar",
  };
  const color: Record<ValorActualizacion, ColorSistema> = {
    sigue_igual: "gris",
    mejoro: "verde",
    empeoro: "naranja",
    puede_irse: "verde",
    regresa_ortopedia: "azul",
  };
  return [
    {
      id: "u",
      pregunta: aCargoDeOtro ? "¿En qué va hoy?" : "¿Cómo sigue hoy?",
      ayuda:
        aCargoDeOtro ??
        (yaPuedeIrse
          ? `${ETIQUETA_ESTADO[estado]} · si empeoró, regresa a en evolución`
          : motivoEstado
            ? `En evolución · ${motivoEstado}`
            : "En evolución"),
      resumen: "Hoy",
      opciones: [
        ...(esperaCondiciones
          ? [
              {
                valor: EN_CONDICIONES,
                titulo: "Ya está en condiciones de revalorar",
                descripcion: esperaCondiciones,
                icono: "estetoscopio" as NombreIcono,
                color: "verde" as ColorSistema,
                inmediata: true,
              },
            ]
          : []),
        ...valores.map((v) => ({
          valor: v,
          titulo: ETIQUETA_VALOR_ACTUALIZACION[v],
          descripcion:
            v === "puede_irse"
              ? conPendientes
                ? TODAVIA_PENDIENTES
                : "Pasa a «listo para alta»"
              : v === "empeoro" && yaPuedeIrse
                ? "Regresa a «en evolución»"
                : v === "regresa_ortopedia"
                  ? "Elige su cama de Ortopedia"
                  : undefined,
          icono: icono[v],
          color: color[v],
          // «Ya puede irse» con el protocolo abierto pregunta antes por qué (candado, 0421).
          inmediata: !(v === "puede_irse" && (conProtocoloPendiente || conPendientes)),
        })),
      ],
    },
    ...(a.u === "puede_irse" && conProtocoloPendiente ? [pasoSinCirugia("u")] : []),
    ...(a.u === "puede_irse" && conPendientes ? [pasoTodaviaPendientes(pendientesVivos)] : []),
  ];
}

/** El aviso de «Ya puede irse» con pendientes vivos: los muestra; no guarda nada. */
export function pasoTodaviaPendientes(pendientes: readonly string[]): PasoSalida {
  return {
    id: "pendientes_vivos",
    pregunta: TODAVIA_PENDIENTES,
    ayuda: `${pendientes.join(" · ")}. ${PRIMERO_SE_CIERRAN}`,
    resumen: "Tiene pendientes",
    depende: "u",
    opciones: [
      {
        valor: VER_PENDIENTES,
        titulo: "Ver sus pendientes",
        descripcion: "Ciérralos o cancélalos en su ficha",
        icono: "lista",
        color: "naranja",
        inmediata: true,
      },
    ],
  };
}

export function pasosCama(
  a: Respuestas,
  libres: readonly string[],
  ahora: string,
  ajena = false,
): PasoSalida[] {
  if (ajena) {
    // Cama de otro servicio: se escribe como la anota ese servicio (no es del catálogo).
    const pasos: PasoSalida[] = [
      {
        id: "c",
        pregunta: "¿En qué cama del otro servicio está?",
        ayuda: `Ahora: ${ahora}`,
        resumen: "Cama",
        opciones: [
          {
            valor: OTRA,
            titulo: "Escribir la cama",
            descripcion: "Como la anota ese servicio",
            icono: "lapiz",
            color: "morado",
          },
          {
            valor: "__espera",
            titulo: "No sé la cama",
            descripcion: "Queda «Sin cama» y pendiente de anotarla",
            icono: "reloj-arena",
            color: "gris",
            inmediata: true,
          },
        ],
      },
    ];
    if (a.c === OTRA)
      pasos.push({
        id: "c_txt",
        pregunta: "¿Qué cama?",
        entrada: {
          tipo: "texto",
          etiqueta: "Cama",
          placeholder: "p. ej. MI-214",
          mayusculas: true,
          contador: LARGO_MAXIMO_CAMA,
        },
        resumen: "Cama",
        depende: "c",
      });
    return pasos;
  }
  const pasos: PasoSalida[] = [
    {
      id: "c",
      pregunta: "¿A qué cama?",
      ayuda: `Ahora: ${ahora}${libres.length ? " · camas libres del piso" : ""}`,
      resumen: "Cama",
      rejilla: true,
      opciones: [
        ...libres.map((c) => ({ valor: c, titulo: c, inmediata: true })),
        { valor: OTRA, titulo: "Otra" },
        { valor: "__espera", titulo: "Espera cama", inmediata: true },
      ],
    },
  ];
  if (a.c === OTRA)
    pasos.push({
      id: "c_txt",
      pregunta: "¿Qué cama?",
      ayuda: "Otra cama del piso o de otro servicio (p. ej. MI-214).",
      entrada: {
        tipo: "texto",
        etiqueta: "Cama",
        placeholder: "p. ej. 214 o MI-214",
        mayusculas: true,
        contador: LARGO_MAXIMO_CAMA,
      },
      resumen: "Cama",
      depende: "c",
    });
  return pasos;
}
/**
 * "Regresa a Ortopedia" (decisión del 30 nov, §5): una cama libre del catálogo de Ortopedia, o
 * "Se queda en la misma" si conservó su cama de Ortopedia. Además "Otra" escrita y "En espera".
 */
export function pasosRegresa(
  a: Respuestas,
  libres: readonly string[],
  c: { cama: string | null; camaAjena: boolean; servicio: string | null },
): PasoSalida[] {
  const misma = !c.camaAjena && c.cama;
  const pasos: PasoSalida[] = [
    {
      id: "c",
      pregunta: "¿A qué cama regresa?",
      ayuda: [
        c.servicio ? `Ahora con ${c.servicio}` : null,
        c.camaAjena ? (c.cama ? `en ${c.cama}` : "sin cama anotada") : null,
        libres.length ? "camas libres de Ortopedia" : null,
      ]
        .filter(Boolean)
        .join(" · "),
      resumen: "Cama",
      rejilla: true,
      opciones: [
        ...(misma
          ? [{ valor: MISMA, titulo: `Se queda en la ${c.cama}`, inmediata: true, sugerida: true }]
          : []),
        ...libres.map((x) => ({ valor: x, titulo: x, inmediata: true })),
        { valor: OTRA, titulo: "Otra" },
        { valor: "__espera", titulo: "Espera cama", inmediata: true },
      ],
    },
  ];
  if (a.c === OTRA)
    pasos.push({
      id: "c_txt",
      pregunta: "¿Qué cama de Ortopedia?",
      entrada: {
        tipo: "texto",
        etiqueta: "Cama",
        placeholder: "p. ej. 214",
        mayusculas: true,
        contador: LARGO_MAXIMO_CAMA,
      },
      resumen: "Cama",
      depende: "c",
    });
  return pasos;
}

/** Lo elegido en "Regresa a Ortopedia": la misma, una cama o en espera (null). */
export function camaDeRegreso(
  a: Respuestas,
  inmediata?: OpcionPaso | null,
): { misma: true } | { misma: false; cama: string | null } {
  const v = inmediata && inmediata.valor !== OTRA ? inmediata.valor : a.c;
  if (v === MISMA) return { misma: true };
  if (v === "__espera") return { misma: false, cama: null };
  const cama = (v === OTRA ? (a.c_txt ?? "") : (v ?? "")).trim().toUpperCase();
  return { misma: false, cama: cama || null };
}

/** El paso «¿Requiere material?», Sí / No, un toque (las mismas opciones que el ingreso). */
export function pasoMaterial(depende?: string): PasoSalida {
  return {
    // Mismo id que el paso del ingreso: sus opciones son #o-material-si / #o-material-no.
    id: "material",
    pregunta: "¿Requiere material de osteosíntesis?",
    resumen: "Material",
    depende,
    opciones: [
      {
        valor: "si",
        titulo: "Sí requiere material",
        descripcion: "Nace el pendiente «Elegir material de osteosíntesis»",
        icono: "clip",
        color: "azul",
      },
      { valor: "no", titulo: "No requiere material", icono: "cruz", color: "gris" },
    ],
  };
}

// ── ¿Va a requerir cirugía? (pregunta pendiente del ingreso por otro servicio) ──
/**
 * Con «Sí» queda para cirugía y, si su material no está contestado, sigue «¿Requiere material?»
 * (un toque más; contestarlo guarda). Con «No», guarda en ese toque.
 */
export function pasosRequiereCirugia(
  a: Respuestas = {},
  materialContestado: boolean | null = null,
): PasoSalida[] {
  const material = preguntaMaterial(materialContestado);
  const pasos: PasoSalida[] = [
    {
      id: "r",
      pregunta: "¿Va a requerir cirugía?",
      ayuda: "Quedó pendiente al ingresar por otro servicio.",
      resumen: "Cirugía",
      opciones: [
        {
          valor: "si",
          titulo: "Sí, se va a operar",
          descripcion: "Entra al protocolo prequirúrgico",
          icono: "tijeras",
          color: "azul",
          inmediata: !material,
        },
        {
          valor: "no",
          titulo: "No",
          descripcion: "Seguimiento con actualización diaria",
          icono: "actividad",
          color: "gris",
          inmediata: true,
        },
      ],
    },
  ];
  if (material && a.r === "si") pasos.push(pasoMaterial("r"));
  return pasos;
}

// ── Programar cirugía: «Algo lo detiene» (0451) ───────────────────────────────
const ICONO_DETENCION: Record<MotivoDetencion, { icono: NombreIcono; color: OpcionPaso["color"] }> =
  {
    material: { icono: "bisturi", color: "azul" },
    piel_infeccion: { icono: "vendaje", color: "naranja" },
    otro: { icono: "lapiz", color: "gris" },
  };

/**
 * Opcional, para quien programa (el protocolo ya está completo; nadie lo confirma): qué lo detiene.
 * Material guarda en ese toque y lo deja en Listos con su leyenda; piel o
 * infección pide qué se va a hacer y «Otro», qué lo detiene: esos lo sacan de Listos.
 */
export function pasosDetener(a: Respuestas): PasoSalida[] {
  const pasos: PasoSalida[] = [
    {
      id: "motivo",
      pregunta: "¿Qué lo detiene?",
      ayuda: "Ya se puede programar. Esto es para quien programa.",
      resumen: "Lo detiene",
      opciones: MOTIVOS_DETENCION.map((m) => ({
        valor: m.motivo,
        titulo: m.titulo,
        descripcion: m.sub,
        ...ICONO_DETENCION[m.motivo],
        inmediata: !m.pideTexto,
      })),
      formato: (v) => MOTIVOS_DETENCION.find((m) => m.motivo === v)?.titulo ?? v,
    },
  ];
  if (a.motivo === "piel_infeccion")
    pasos.push(
      pasoTexto(
        "motivo",
        "¿Qué se va a hacer?",
        "Qué se va a hacer",
        "Se va a hacer",
        "p. ej. curación diaria de la flictena",
      ),
    );
  if (a.motivo === "otro")
    pasos.push(
      pasoTexto(
        "motivo",
        "¿Qué lo detiene?",
        "Qué lo detiene",
        "Otro",
        "p. ej. espera de sangre cruzada",
      ),
    );
  return pasos;
}

export const PORTADA_ENTREGA: Record<
  SeccionEntrega,
  { titulo: string; para: string; vacio: string; icono: NombreIcono; color: ColorSistema }
> = {
  graves: {
    titulo: "Graves",
    para: "Todos los graves del servicio, primero: por qué está grave y qué vigilar.",
    vacio: "Nadie está grave.",
    icono: "atencion",
    color: "rojo",
  },
  ingresos: {
    titulo: "Ingresos de la guardia",
    para: "Los que llegaron desde las 07:00: qué traen, qué se les hizo y qué les falta.",
    vacio: "Nadie ingresó en esta guardia.",
    icono: "entrar",
    color: "azul",
  },
  posoperados: {
    titulo: "Posoperados",
    para: "Los operados ayer: qué cirugía, cómo salieron y su salida.",
    vacio: "Nadie se operó ayer.",
    icono: "tijeras",
    color: "indigo",
  },
  por_operar: {
    titulo: "Por operar",
    para: "Entraron a quirófano y su cirugía sigue sin cerrar.",
    vacio: "Ninguna cirugía sin cerrar.",
    icono: "tijeras",
    color: "indigo",
  },
  programados: {
    titulo: "Se operan hoy",
    para: "Todos los que tienen fecha para hoy. Si su valoración dejó recomendaciones, van escritas en la tarjeta.",
    vacio: "Nadie se opera hoy.",
    icono: "calendario",
    color: "verde",
  },
  altas: {
    titulo: "Altas",
    para: "Amanecieron en alta: ya pueden irse hoy.",
    vacio: "Nadie amaneció en alta.",
    icono: "puerta",
    color: "verde",
  },
  prealtas: {
    titulo: "Prealtas",
    para: "Evolucionan bien y probablemente se van en menos de 24 h.",
    vacio: "Sin prealtas.",
    icono: "reloj",
    color: "turquesa",
  },
  laboratorios: {
    titulo: "Laboratorios de la guardia",
    para: "Resultados capturados a mano en esta guardia; no entran al semáforo.",
    vacio: "Sin laboratorios nuevos en la guardia.",
    icono: "matraz",
    color: "azul",
  },
  fuera: {
    titulo: "Fuera de la unidad",
    para: "Quién está fuera ahora (con su cama apartada o liberada) y quién salió y regresó en esta guardia.",
    vacio: "Nadie salió de la unidad.",
    icono: "salir",
    color: "gris",
  },
  detenidos: {
    titulo: "Egresos detenidos",
    para: "Ya podrían irse pero siguen en piso por una causa no médica.",
    vacio: "Nadie detenido.",
    icono: "pausa",
    color: "naranja",
  },
};
