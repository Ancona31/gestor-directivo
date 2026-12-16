/**
 * Embudos de salida (maqueta aprobada docs/maquetas/embudos-salida.html, v2): qué se pregunta,
 * en qué orden y qué operaciones del censo resultan. Puro (sin React ni red), con pruebas.
 *
 * Cada embudo es una lista de pasos que depende de lo contestado (`Respuestas`, texto por paso).
 * Una opción "Otra…" vale `OTRA` y abre el paso `<id>_txt` para escribirla; "Después" vale
 * `DESPUES` y deja un pendiente. Las reglas clínicas (ambulancia sugerida, Hb posquirúrgica,
 * motivo obligatorio en evolución…) son las del dominio y de la base; aquí no se reescriben.
 */
import type { ColorSistema, NombreIcono } from "@/componentes/ui";
import {
  camaAjena,
  fueraSinCama,
  dondeEspera,
  tiempoEsperaDe,
  ETIQUETA_DECISION,
  ETIQUETA_EGRESO,
  ETIQUETA_ESTADO,
  PRIMERO_SE_CIERRAN,
  TODAVIA_PENDIENTES,
  formatoDiagnostico,
  duracionCorta,
  horaCorta,
  type SalidaDeUnidad,
  queYDonde,
  ETIQUETA_MEDIO_EGRESO,
  ETIQUETA_VALOR_ACTUALIZACION,
  ETIQUETA_VIA,
  MOTIVOS_GRAVE,
  motivoManejoConjunto,
  textoLaboratorio,
  textoPendiente,
  type DecisionPendiente,
  type EstadoVisible,
  type FilaCenso,
  type MedioEgreso,
  type SalidaOperado,
  type SeccionEntrega,
  type TipoEgreso,
  type TipoPendiente,
  type ValorActualizacion,
} from "@/lib/dominio/censo";
import { LARGO_MAXIMO_CAMA, MOTIVOS_DETENCION, type MotivoDetencion } from "@/lib/dominio/censo";
import { instanteDesdeParedMerida, paredMerida } from "@/lib/dominio/fechas";

export const OTRA = "__otra";
export const DESPUES = "__despues";
export const RESUMEN = "resumen";

export type Respuestas = Readonly<Record<string, string | undefined>>;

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
  /** Paso del que depende (al corregir desde el resumen, se vuelve a pasar por este). */
  depende?: string;
  /** Enlace discreto al pie (p. ej. "No es alta: cambiar tipo de egreso"). */
  enlacePie?: { texto: string; paso: string };
  /** Segundo enlace discreto al pie (p. ej. «Egresó antes: cambiar la hora» sin resumen). */
  otroEnlacePie?: { texto: string; paso: string };
}

/** Respuesta efectiva: la escrita si se eligió "Otra…". */
export function valor(a: Respuestas, k: string): string | undefined {
  const v = a[k];
  if (v === OTRA) return a[`${k}_txt`]?.trim() || undefined;
  return v;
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

export const SERVICIOS_INTERCONSULTA = [
  "Medicina Interna",
  "Terapia intensiva",
  "Cardiología",
  "Cirugía general",
] as const;
export const MOTIVOS_OTRO_SERVICIO = [
  "Manejo conjunto",
  "Infarto",
  "Tromboembolia pulmonar",
  "Desaturación",
  "Insuficiencia cardiaca descompensada",
  "Sepsis",
] as const;

export interface ContextoOtroServicio {
  /** Servicios del catálogo de interconsultas (vacío: los de fábrica). */
  servicios?: readonly string[];
  /** Su cama de ahora (para "Conserva su cama"). */
  camaActual?: string | null;
  /** Ya está en cama de otro servicio. */
  camaAjena?: boolean;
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

/** ¿Este "pasa a otro servicio" libera la cama de Ortopedia? */
export function liberaCama(a: Respuestas, c: ContextoOtroServicio, pre = ""): string | null {
  return a[`${pre}ou`] === OTRA && c.camaActual && !c.camaAjena ? c.camaActual : null;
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

/** La unidad elegida o escrita (undefined si quedó para después). */
export function destinoElegido(a: Respuestas, pre = ""): string | undefined {
  const v = a[`${pre}ud`];
  if (v === undefined || v === DESPUES) return undefined;
  return valor(a, `${pre}ud`)?.trim() || undefined;
}

/** Fechas de un toque para el traslado a otra unidad: hoy y los tres días siguientes (Mérida). */
export function fechasProximas(ahora: Date): { valor: string; titulo: string }[] {
  const dia = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Merida" }); // AAAA-MM-DD
  const bonita = (d: Date) =>
    d.toLocaleDateString("es-MX", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "America/Merida",
    });
  return [0, 1, 2, 3].map((n) => {
    const d = new Date(ahora.getTime() + n * 86_400_000);
    const pre = n === 0 ? "Hoy · " : n === 1 ? "Mañana · " : "";
    return { valor: dia(d), titulo: `${pre}${bonita(d)}` };
  });
}

export const HORAS_TERCER_NIVEL = ["07:00", "08:00", "09:00", "10:00", "12:00"] as const;

export function pasosTercerNivel(
  a: Respuestas,
  ahora: Date,
  pre = "",
  depende?: string,
  unidades: readonly string[] = [],
): PasoSalida[] {
  const tf = `${pre}tf`;
  const th = `${pre}th`;
  const fechas = fechasProximas(ahora);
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
      formato: (v) => fechas.find((f) => f.valor === v)?.titulo ?? v,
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

/** "2026-11-30" + "08:00" → instante ISO en hora de Mérida (UTC−6, sin horario de verano). */
export function instanteMerida(fecha: string, hora: string): string {
  return new Date(`${fecha}T${hora}:00-06:00`).toISOString();
}

// ── Salida del operado ─────────────────────────────────────────────────────────
export const COMPLICACIONES = [
  "Infección de sitio quirúrgico",
  "Sangrado",
  "Trombosis",
  "Lesión neurovascular",
  "Falla de material",
] as const;

/** Motivos de un toque de "en evolución" en la salida (subconjunto de MOTIVOS_EN_EVOLUCION). */
export const MOTIVOS_SALIDA_EVOLUCION = [
  "Complicación posquirúrgica",
  "Se agravó",
  "A cargo de otro servicio",
  "Espera de traslado a otra unidad",
] as const;

export interface ContextoSalida {
  /** app.fn_salida_operado sugiere Hb (cirugía mayor o sangrado > 100 ml, sin Hb posterior). */
  sugerirHb: boolean;
  sangradoMl: number | null;
  cirugiaMayor: boolean;
  /** "mañana 14:20" (24 h después de la salida de quirófano); la base fija el reloj. */
  prealtaEstimada: string | null;
  ahora: Date;
  /** Lista de unidades de destino del jefe (traslado a otra unidad). */
  unidadesDestino?: readonly string[];
  /** Servicios y cama para "A cargo de otro servicio". */
  otroServicio?: ContextoOtroServicio;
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
      ],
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
      pasos.push(...pasosTercerNivel(a, c.ahora, "s_", "motivo", c.unidadesDestino));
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

/** Operaciones de la salida, en orden. La primera es siempre la salida (con su motivo). */
export type OperacionSalida =
  | { tipo: "salida"; salida: SalidaOperado; motivo?: string }
  | { tipo: "pendiente"; pendiente: TipoPendiente }
  | { tipo: "pendiente_libre"; texto: string }
  | { tipo: "grave"; motivo: string }
  | { tipo: "otro_servicio"; servicio: string; motivo: string; conserva: boolean; cama?: string }
  | { tipo: "tercer_nivel"; fecha: string; folio?: string; destino?: string };

export function planOtroServicio(
  a: Respuestas,
  pre = "",
): Extract<OperacionSalida, { tipo: "otro_servicio" }> {
  const ou = a[`${pre}ou`];
  const txt = a[`${pre}ou_txt`];
  return {
    tipo: "otro_servicio",
    servicio: valor(a, `${pre}os`) ?? "",
    motivo: valor(a, `${pre}om`) ?? "",
    conserva: ou !== OTRA,
    cama: ou === OTRA && txt && txt !== DESPUES ? txt.trim().toUpperCase() : undefined,
  };
}

export function planTercerNivel(a: Respuestas, pre = ""): OperacionSalida[] {
  const fecha = valor(a, `${pre}tf`) ?? "";
  const hora = valor(a, `${pre}th`) ?? "08:00";
  const folio = a[`${pre}tfo`];
  const ops: OperacionSalida[] = [
    {
      tipo: "tercer_nivel",
      fecha: instanteMerida(fecha, hora),
      folio: folio && folio !== DESPUES ? folio.trim().toUpperCase() : undefined,
      destino: destinoElegido(a, pre),
    },
  ];
  if (!folio || folio === DESPUES)
    ops.push({ tipo: "pendiente_libre", texto: "Capturar folio del traslado" });
  return ops;
}

export function planSalida(a: Respuestas, c: ContextoSalida): OperacionSalida[] {
  const salida = a.salida as SalidaOperado;
  const ops: OperacionSalida[] = [];
  if (salida === "en_evolucion") {
    const m = a.motivo ?? "";
    const comp = a.comp && a.comp !== DESPUES ? valor(a, "comp") : undefined;
    ops.push({ tipo: "salida", salida, motivo: comp ? `${m}: ${comp}` : m });
    if (m === "Complicación posquirúrgica" && (!a.comp || a.comp === DESPUES))
      ops.push({ tipo: "pendiente_libre", texto: "Registrar la complicación" });
    if (m === "Se agravó" && a.gq === "si")
      ops.push({ tipo: "grave", motivo: valor(a, "s_gm") ?? "" });
    if (m === "A cargo de otro servicio") ops.push(planOtroServicio(a, "s_"));
    if (m === "Espera de traslado a otra unidad") ops.push(...planTercerNivel(a, "s_"));
  } else {
    ops.push({ tipo: "salida", salida });
  }
  if (c.sugerirHb && a.hb === "si") ops.push({ tipo: "pendiente", pendiente: "hb_posquirurgica" });
  return ops;
}

export function textoGuardarSalida(a: Respuestas): string {
  return a.salida === "alta"
    ? "Guardar · Alta"
    : a.salida === "prealta"
      ? "Guardar · Prealta"
      : "Guardar · En evolución";
}

// ── Egreso ─────────────────────────────────────────────────────────────────────
export interface PendienteParaEgreso {
  id: string;
  texto: string;
  /** Del protocolo prequirúrgico: si se va sin operarse, se cierra solo (no se pregunta). */
  protocolo?: boolean;
  /**
   * Prioritario del jefe (0380): bloquea el alta y el cambio de servicio. La defunción, el alta
   * voluntaria y el traslado a otra unidad salen y la base lo cierra sola (con la nota de su tipo) y
   * avisa al jefe; no se pregunta (0593; 0602, Ángel, 6 dic).
   */
  prioritario?: boolean;
}

export interface ContextoEgreso {
  estado: EstadoVisible;
  ambulanciaSugerida: boolean;
  /** "Fractura de cadera" para la línea "Sugerido por su diagnóstico". */
  diagnostico: string;
  pendientes: readonly PendienteParaEgreso[];
  /** Lista de unidades de destino del jefe (egreso por traslado). */
  unidadesDestino?: readonly string[];
  /** Ingreso a piso (ISO): la hora del egreso no puede ser anterior. */
  ingresoEn?: string;
  /** Reloj del embudo (al abrirlo): las horas relativas y «Ahora» salen de aquí. */
  ahora?: Date;
  /** Protocolo prequirúrgico abierto y sin operarse (candado de alta, 0421). */
  protocoloPendiente?: boolean;
  /**
   * Entrada directa con el tipo ya elegido («Alta voluntaria» del menú «Más», 0421; «Pasa a su
   * cargo» de otro servicio, 0556).
   */
  tipoInicial?: TipoEgresoInicial | null;
  /** Pasa a otro servicio: catálogo de interconsultas (vacío: los de fábrica). */
  servicios?: readonly string[];
  /** Su cama de ahora («Se queda en su cama»). */
  camaActual?: string | null;
  /** Pasa a su cargo: el servicio ya elegido (el del manejo conjunto o el de la ruta). */
  servicioInicial?: string | null;
}

/**
 * Tipos de egreso que se abren ya elegidos desde otra acción. Defunción (y alta voluntaria y
 * traslado): también desde el aviso «No puede salir del censo» de un prioritario abierto (0593,
 * 0602), los egresos que no esperan.
 */
export type TipoEgresoInicial = "alta_voluntaria" | "traslado" | "cambio_servicio" | "defuncion";
export const TIPOS_EGRESO_INICIAL: readonly TipoEgresoInicial[] = [
  "alta_voluntaria",
  "traslado",
  "cambio_servicio",
  "defuncion",
];

/**
 * Egresos que no esperan a un prioritario del jefe abierto (Ángel, 6 dic: «Alta voluntaria también
 * debe permitir, así como defunción, y en caso de traslado a otra unidad también; […] no son cosas
 * que podamos decidir nosotros directamente»). Alta y cambio de servicio, no (0593, 0602).
 */
export const EGRESOS_PESE_AL_PRIORITARIO: readonly TipoEgresoInicial[] = [
  "defuncion",
  "alta_voluntaria",
  "traslado",
];

/** ¿Este tipo de egreso sale aunque haya un prioritario del jefe abierto? */
export function salePeseAlPrioritario(tipo: string | null | undefined): boolean {
  return EGRESOS_PESE_AL_PRIORITARIO.some((t) => t === tipo);
}

/** Cómo cierra la base el prioritario de quien sale por ese tipo (0602; la defunción, 0593). */
export function notaPrioritarioAlEgreso(tipo: string | null | undefined): string | null {
  if (tipo === "defuncion") return "ya no aplica (defunción)";
  if (tipo === "alta_voluntaria") return "no se completó (alta voluntaria)";
  if (tipo === "traslado") return "no se completó (traslado a otra unidad)";
  return null;
}

/**
 * ¿Este egreso cierra el protocolo como «se va sin operarse»? Alta voluntaria y traslado, sí (su
 * tipo es el motivo); alta, cuando se eligió «manejo conservador». Devuelve el motivo o null.
 */
export function sinCirugiaDelEgreso(a: Respuestas, c: ContextoEgreso): MotivoSinCirugia | null {
  if (!c.protocoloPendiente) return null;
  if (a.tipo === "alta_voluntaria" || a.tipo === "traslado") return a.tipo;
  if (a.tipo === "alta" && a.sin_cirugia === "manejo_conservador") return "manejo_conservador";
  return null;
}

/**
 * Pendientes que pregunta el egreso: sin los del protocolo si se cierran por «sin operarse», y sin
 * los prioritarios en la defunción, el alta voluntaria y el traslado (la base los cierra sola, 0593,
 * 0602).
 */
export function pendientesDelEgreso(
  a: Respuestas,
  c: ContextoEgreso,
): readonly PendienteParaEgreso[] {
  const sinProtocolo = sinCirugiaDelEgreso(a, c);
  return c.pendientes.filter(
    (p) => !(sinProtocolo && p.protocolo) && !(salePeseAlPrioritario(a.tipo) && p.prioritario),
  );
}

/** Hora del egreso: «Ahora» por omisión (no se pregunta; se corrige desde el resumen). */
export const AHORA_EGRESO = "ahora";

/**
 * Tipo de egreso precargado: el paciente ya está para irse (el tipo es Alta y no se pregunta). La
 * hora va siempre precargada en «Ahora»: el caso común no suma toques.
 */
export function egresoPrecargado(
  estado: EstadoVisible,
  /** Entrada directa con el tipo ya elegido (p. ej. «Alta voluntaria» del menú «Más»). */
  tipo?: TipoEgresoInicial | null,
  /** Pasa a su cargo: el servicio ya se sabe (el del manejo conjunto, o el elegido). */
  servicio?: string | null,
): Respuestas {
  if (tipo === "cambio_servicio" && servicio?.trim())
    return { tipo, cs: servicio.trim(), hora: AHORA_EGRESO };
  if (tipo) return { tipo, hora: AHORA_EGRESO };
  return ["listo_para_alta", "alta_demorada", "prealta"].includes(estado)
    ? { tipo: "alta", hora: AHORA_EGRESO }
    : { hora: AHORA_EGRESO };
}

/**
 * Egreso corto (entrevista del 2-dic, punto 7): un listo para alta (o alta demorada) que se va de
 * alta, con el tipo que ya venía puesto, guarda al contestar la última pregunta, sin «Revisa y
 * confirma»; «Deshacer» va en la barra «Sigue» (la base deshace el egreso hasta el corte). Si se
 * cambia el tipo (defunción, traslado, voluntaria) o el paciente no estaba listo, queda la revisión.
 */
export function egresoSinRevision(
  estado: EstadoVisible,
  precargado: Respuestas,
  a: Respuestas,
): boolean {
  return (
    (estado === "listo_para_alta" || estado === "alta_demorada") &&
    precargado.tipo === "alta" &&
    a.tipo === "alta"
  );
}

/** "hoy 05:30" / "ayer 23:50" / "antier 23:50" / "27/11 23:50" (hora de Mérida) para el resumen. */
export function textoHoraEgreso(iso: string, ahora: Date): string {
  const pared = paredMerida(new Date(iso));
  const dia = pared.slice(0, 10);
  const hhmm = pared.slice(11, 16);
  const [hoy, ayer, antier] = diasHaciaAtras(ahora);
  if (dia === hoy) return `hoy ${hhmm}`;
  if (dia === ayer) return `ayer ${hhmm}`;
  if (dia === antier) return `antier ${hhmm}`;
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)} ${hhmm}`;
}

/** Hoy, ayer y antier (AAAA-MM-DD, calendario de Mérida). */
function diasHaciaAtras(ahora: Date): [string, string, string] {
  const hoy = paredMerida(ahora).slice(0, 10);
  const menos = (n: number) =>
    new Date(Date.parse(`${hoy}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  return [hoy, menos(1), menos(2)];
}

const NOMBRE_DIA = ["Hoy", "Ayer", "Antier"] as const;

/**
 * Días que ofrece «Otra hora» (hasta 72 h atrás, decisión del dueño): hoy, ayer y antier, sin los
 * que terminaron antes del ingreso. Con uno solo (ingresó hoy) no se pregunta el día.
 */
export function diasDelEgreso(
  ahora: Date,
  ingresoEn?: string,
): { valor: string; titulo: string; descripcion: string }[] {
  const ingreso = ingresoEn ? paredMerida(new Date(ingresoEn)).slice(0, 10) : "";
  return diasHaciaAtras(ahora)
    .map((dia, i) => ({
      valor: dia,
      titulo: NOMBRE_DIA[i],
      descripcion: new Date(`${dia}T12:00:00Z`).toLocaleDateString("es-MX", {
        weekday: "long",
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }),
    }))
    .filter((d) => d.valor >= ingreso);
}

/** El día elegido en «Otra hora» (hoy si no se preguntó). */
function diaElegido(a: Respuestas, ahora: Date): string {
  return a.hora_dia ?? paredMerida(ahora).slice(0, 10);
}

/** «Otra hora»: el día elegido + "HH:MM" escrita (hora de Mérida) → instante; null si no es válida. */
export function horaDelDia(dia: string, hhmm: string): Date | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return instanteDesdeParedMerida(`${dia}T${m[1]}:${m[2]}`);
}

/**
 * Por qué la hora escrita no sirve (la base dice lo mismo): futura, anterior al ingreso o de hace
 * más de 72 h. null si sirve.
 */
export function motivoHoraEgreso(t: Date | null, ahora: Date, ingresoEn?: string): string | null {
  if (!t) return "Escribe la hora (HH:MM).";
  if (t.getTime() > ahora.getTime()) return "Esa hora todavía no pasa: nunca una hora futura.";
  if (ingresoEn && t.getTime() < Date.parse(ingresoEn))
    return `Es anterior al ingreso (${textoHoraEgreso(ingresoEn, ahora)}).`;
  if (ahora.getTime() - t.getTime() > 72 * 3_600_000)
    return "No puede ser de hace más de 72 horas.";
  return null;
}

/** Instante declarado (ISO) o null si es «Ahora» (la base pone la hora del servidor). */
export function egresoDeclarado(a: Respuestas, ahora: Date): string | null {
  if (!a.hora || a.hora === AHORA_EGRESO) return null;
  if (a.hora === OTRA)
    return horaDelDia(diaElegido(a, ahora), a.hora_txt ?? "")?.toISOString() ?? null;
  return a.hora;
}

/**
 * Paso de la hora del egreso: «Ahora», hace 30 min, 1 h o 2 h (si no es antes del ingreso) u «Otra
 * hora»: el día (hoy, ayer o antier; un toque) y la hora. Nunca futura ni anterior al ingreso.
 */
function pasosHoraEgreso(a: Respuestas, c: ContextoEgreso): PasoSalida[] {
  const ahora = c.ahora ?? new Date();
  const ingreso = c.ingresoEn ? Date.parse(c.ingresoEn) : -Infinity;
  const def = a.tipo === "defuncion";
  const relativas = [
    [30, "Hace 30 min"],
    [60, "Hace 1 h"],
    [120, "Hace 2 h"],
  ] as const;
  const dias = diasDelEgreso(ahora, c.ingresoEn);
  const otra = (hhmm: string, x: Respuestas) => {
    const t = horaDelDia(diaElegido(x, ahora), hhmm);
    return t ? textoHoraEgreso(t.toISOString(), ahora) : hhmm;
  };
  const pasos: PasoSalida[] = [
    {
      id: "hora",
      pregunta: def ? "¿A qué hora fue la defunción?" : "¿A qué hora egresó?",
      ayuda: "Si se registra después, se guarda la hora real. Nunca una hora futura.",
      resumen: def ? "Hora de la defunción" : "Hora del egreso",
      opciones: [
        {
          valor: AHORA_EGRESO,
          titulo: "Ahora",
          descripcion: paredMerida(ahora).slice(11, 16),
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
            descripcion: textoHoraEgreso(t.toISOString(), ahora),
            icono: "reloj" as const,
            color: "gris" as const,
          })),
        otraOpcion(dias.length > 1 ? "Otra hora · hoy, ayer o antier" : "Otra hora"),
      ],
      formato: (v) =>
        v === AHORA_EGRESO
          ? `Ahora · ${paredMerida(ahora).slice(11, 16)}`
          : textoHoraEgreso(v, ahora),
      formatoOtra: otra,
    },
  ];
  if (a.hora !== OTRA) return pasos;
  if (dias.length > 1)
    pasos.push({
      id: "hora_dia",
      pregunta: def ? "¿Qué día fue?" : "¿Qué día egresó?",
      ayuda: "Hasta 72 horas atrás.",
      resumen: "Día",
      depende: "hora",
      sinResumen: true,
      opciones: dias.map((d) => ({ ...d, icono: "calendario" as const, color: "gris" as const })),
    });
  const dia = diaElegido(a, ahora);
  const nombre = dias.find((d) => d.valor === dia);
  const esHoy = dia === paredMerida(ahora).slice(0, 10);
  const deIngreso = c.ingresoEn && paredMerida(new Date(c.ingresoEn)).slice(0, 10) === dia;
  pasos.push({
    id: "hora_txt",
    pregunta: def ? "¿A qué hora fue?" : "¿A qué hora egresó?",
    ayuda: [
      nombre ? `${nombre.titulo}, ${nombre.descripcion}` : null,
      esHoy ? `hasta las ${paredMerida(ahora).slice(11, 16)}` : null,
      deIngreso ? `ingresó a las ${paredMerida(new Date(c.ingresoEn!)).slice(11, 16)}` : null,
    ]
      .filter(Boolean)
      .join(" · "),
    entrada: {
      tipo: "hora",
      etiqueta: "Hora",
      validar: (v, x) => motivoHoraEgreso(horaDelDia(diaElegido(x, ahora), v), ahora, c.ingresoEn),
    },
    resumen: def ? "Hora de la defunción" : "Hora del egreso",
    depende: dias.length > 1 ? "hora_dia" : "hora",
    formato: (v, x) => otra(v, x),
  });
  return pasos;
}

/**
 * "Fractura de cadera" → "fractura de cadera" dentro de una frase. Siglas ("VPO") y claves CIE-10
 * ("S52.5 - Fractura…": letra y dígito) se dejan como van (defecto D2 de la mesa de Piso).
 */
export const minusculaInicial = (s: string) =>
  /^[A-ZÁÉÍÓÚÑ]{2}|^[A-Z]\d/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1);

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

/** La cama a donde pasa (egreso por cambio de servicio); null si no se sabe. */
export function camaDestinoElegida(
  a: Respuestas,
  c: Pick<ContextoEgreso, "camaActual">,
): string | null {
  if (a.cc === "misma") return c.camaActual?.trim().toUpperCase() || null;
  if (a.cc === OTRA) {
    const t = a.cc_txt;
    return t && t !== DESPUES && t.trim() ? t.trim().toUpperCase() : null;
  }
  return null;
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
          sugerida: !c.ambulanciaSugerida,
        },
        {
          valor: "ambulancia",
          titulo: "En ambulancia",
          icono: "ambulancia",
          color: "azul",
          sugerida: c.ambulanciaSugerida,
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
    if (a.medio === "ambulancia")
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
        { valor: "resueltos", titulo: "Ya se resolvieron", icono: "cheque", color: "verde" },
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
            icono: d === "hecho" ? "cheque" : d === "no_aplica" ? "cruz" : "calendario",
            color: d === "hecho" ? "verde" : d === "no_aplica" ? "gris" : "azul",
          })),
        });
  }
  return pasos;
}

export interface PlanEgreso {
  tipo: TipoEgreso;
  medio?: MedioEgreso;
  ambulancia?: "disponible" | "solicitada" | "no_solicitada";
  pendientes?: "resueltos" | "no_aplican" | "uno_por_uno";
  decisiones?: { pendienteId: string; decision: DecisionPendiente }[];
  /** Traslado: unidad de destino. Pasa a otro servicio: el servicio que lo recibe. */
  destino?: string;
  /** Pasa a otro servicio: su cama allá (null: «No sé la cama»). */
  cama?: string | null;
  /** Hora declarada del egreso (ISO); sin ella, «Ahora» (la hora del servidor). */
  egresoEn?: string;
  /** Se va sin operarse con el protocolo abierto: se cierra antes de egresar (0421). */
  sinCirugia?: MotivoSinCirugia;
}

export function planEgreso(a: Respuestas, c: ContextoEgreso): PlanEgreso {
  const tipo = a.tipo as TipoEgreso;
  const def = tipo === "defuncion";
  const pend = a.pend as PlanEgreso["pendientes"];
  const pendientes = pendientesDelEgreso(a, c);
  return {
    tipo,
    sinCirugia: sinCirugiaDelEgreso(a, c) ?? undefined,
    medio: def ? undefined : (a.medio as MedioEgreso | undefined),
    ambulancia: !def && a.medio === "ambulancia" ? (a.amb as PlanEgreso["ambulancia"]) : undefined,
    pendientes: pendientes.length ? pend : undefined,
    decisiones:
      pend === "uno_por_uno"
        ? pendientes
            .filter((p) => a[`pi_${p.id}`])
            .map((p) => ({ pendienteId: p.id, decision: a[`pi_${p.id}`] as DecisionPendiente }))
        : undefined,
    destino:
      tipo === "traslado"
        ? destinoElegido(a)
        : tipo === "cambio_servicio"
          ? valor(a, "cs")
          : undefined,
    cama: tipo === "cambio_servicio" ? camaDestinoElegida(a, c) : undefined,
    egresoEn: egresoDeclarado(a, c.ahora ?? new Date()) ?? undefined,
  };
}

/** Con ambulancia que aún no está, la base NO egresa: queda en alta demorada. */
export const egresaDeVerdad = (p: PlanEgreso) =>
  p.tipo === "defuncion" || p.medio !== "ambulancia" || p.ambulancia === "disponible";

export function textoConfirmarEgreso(a: Respuestas): string {
  if (a.tipo === "defuncion") return "Registrar defunción";
  if (a.tipo === "cambio_servicio") return `Egresar · pasa a ${valor(a, "cs") ?? "otro servicio"}`;
  return `Egresar · ${a.tipo === "traslado" ? "Traslado" : (ETIQUETA_EGRESO[a.tipo as TipoEgreso] ?? "")}`;
}

export const textoMedio = (m: MedioEgreso) => ETIQUETA_MEDIO_EGRESO[m];

// ── Alta demorada, actualizar hoy, grave, cama ─────────────────────────────────
export const CAUSAS_ALTA_DEMORADA = [
  { valor: "Sin ambulancia para traslado", titulo: "Sin ambulancia", icono: "ambulancia" },
  { valor: "Papeleo", titulo: "Papeleo", icono: "documento" },
  { valor: "Familiar no llega", titulo: "Familiar no llega", icono: "persona" },
  { valor: "Espera de material", titulo: "Espera de material", icono: "capas" },
] as const;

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

// ── Candado de alta: ¿por qué se va sin operarse? (0421; Ángel, 3 dic) ────────
/**
 * Con el protocolo prequirúrgico abierto y sin operarse, ningún camino a «ya puede irse» avanza
 * sin elegir por qué: la base lo rechaza (disparador app.candado_alta_sin_operarse) y la pantalla
 * lo pregunta antes. Al elegir, app.fn_se_va_sin_operarse cierra el protocolo como «ya no aplica»
 * con ese motivo; alta voluntaria y traslado siguen al embudo de egreso con ese tipo.
 */
export type MotivoSinCirugia = "manejo_conservador" | "alta_voluntaria" | "traslado";
export const MOTIVOS_SIN_CIRUGIA: readonly MotivoSinCirugia[] = [
  "manejo_conservador",
  "alta_voluntaria",
  "traslado",
];
export const esMotivoSinCirugia = (v: unknown): v is MotivoSinCirugia =>
  MOTIVOS_SIN_CIRUGIA.includes(v as MotivoSinCirugia);

/** Estados de salida (ya puede irse): «Actualizar hoy» no ofrece «Ya puede irse» y sí «Empeoró». */
export const ESTADOS_DE_SALIDA: readonly EstadoVisible[] = [
  "prealta",
  "listo_para_alta",
  "alta_demorada",
];

/** El motivo que lleva al embudo de egreso (alta voluntaria o traslado), o null. */
export function egresoPorMotivo(m: string | undefined): "alta_voluntaria" | "traslado" | null {
  return m === "alta_voluntaria" || m === "traslado" ? m : null;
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

export const ETIQUETA_SIN_CIRUGIA: Record<MotivoSinCirugia, string> = {
  manejo_conservador: "Manejo conservador (no se opera)",
  alta_voluntaria: "Alta voluntaria",
  traslado: "Traslado a otra unidad",
};

// ── Actualizar hoy ─────────────────────────────────────────────────────────────
/** La opción «Ya está en condiciones de revalorar» (no es un valor de la actualización). */
export const EN_CONDICIONES = "en_condiciones";
/**
 * «Ver sus pendientes» (Ángel, 4 dic): «Ya puede irse» con pendientes vivos no se guarda; dice
 * «Este paciente todavía tiene pendientes», los muestra y lleva a cerrarlos o cancelarlos.
 */
export const VER_PENDIENTES = "ver_pendientes";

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

// ── Regresa a Ortopedia (con cama) ─────────────────────────────────────────────
export const MISMA = "__misma";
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

// ── ¿Requiere material de osteosíntesis? (0968) ───────────────────────────────
/**
 * ¿Se pregunta el material al quedar para cirugía? Solo si la estancia no lo tiene contestado
 * (`estancias.requiere_material`: true = Sí, false = No, null = sin contestar).
 */
export const preguntaMaterial = (contestado: boolean | null | undefined) => contestado == null;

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
        descripcion: "Nace el pendiente «Pedir material de osteosíntesis»",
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
      ayuda: "Su protocolo está completo. Esto es para quien programa.",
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

export interface PlanDetencion {
  motivo: MotivoDetencion;
  texto?: string;
}

export function planDetencion(a: Respuestas, inmediata?: string): PlanDetencion {
  const motivo = (inmediata ?? a.motivo) as MotivoDetencion;
  return {
    motivo,
    texto:
      motivo === "piel_infeccion" || motivo === "otro"
        ? a.motivo_txt?.trim() || undefined
        : undefined,
  };
}

/** La cama elegida (null = en espera). */
export function camaElegida(a: Respuestas): string | null {
  if (a.c === "__espera") return null;
  return (valor(a, "c") ?? "").trim().toUpperCase() || null;
}

// ── Entrega de guardia: tarjeta de lectura ────────────────────────────────────
type FilaEntrega = FilaCenso & {
  salidas_guardia?: SalidaDeUnidad[];
  laboratorios_guardia?: { nombre: string; valor: string; unidad: string | null }[];
  cirugia_guardia?: {
    procedimiento: string | null;
    fue_la_planeada: boolean | null;
    sangrado_ml: number | null;
    paciente_estable: boolean | null;
    cirujano: string | null;
  };
  /** Sección «graves» (0330): las otras secciones donde estaría. */
  tambien?: SeccionEntrega[];
  /** Ya egresó (0969): sigue en la entrega de su guardia. */
  egreso?: { egreso_en: string; egreso_tipo: TipoEgreso } | null;
};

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

const sexoTexto = (s: "M" | "F" | null) =>
  s === "F" ? "Femenino" : s === "M" ? "Masculino" : "Paciente";
const fmt1 = (v: number) => v.toFixed(1);

function hora(iso: string): string {
  return new Date(iso).toLocaleTimeString("es-MX", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "America/Merida",
  });
}

function diagnosticoDe(f: FilaCenso): string {
  return formatoDiagnostico(f.diagnostico, "diagnóstico sin capturar");
}

const PROTOCOLO: TipoPendiente[] = [
  "labs_prequirurgicos",
  "labs_tomados",
  "tomar_tsh",
  "ecg",
  "rx_lesion",
  "rx_torax",
  "vpo",
  "vpa",
];
const FALTA_CORTO: Partial<Record<TipoPendiente, string>> = {
  labs_prequirurgicos: "laboratorios prequirúrgicos",
  labs_tomados: "resultado de laboratorios",
  tomar_tsh: "TSH",
  ecg: "ECG",
  rx_lesion: "radiografía de la lesión",
  rx_torax: "tele de tórax",
  vpo: "VPO",
  vpa: "VPA",
};

/** Trae radiografía anotada al ingreso, pero su renglón del protocolo sigue sin marcar. */
function rxDelIngresoSinMarcar(f: FilaCenso): boolean {
  return (
    f.estudios_imagen.includes("radiografia") && f.pendientes.some((x) => x.tipo === "rx_lesion")
  );
}

function tieneTexto(f: FilaCenso): string {
  const l = f.labs;
  const t: string[] = [];
  if (l.hb) t.push(`Hb ${fmt1(l.hb.valor)}`);
  if (l.tp) t.push(`TP ${fmt1(l.tp.valor)} s`);
  if (l.plaquetas) t.push(`plaquetas ${Math.round(l.plaquetas.valor / 1000)} mil`);
  if (l.glucosa) t.push(`glucosa ${Math.round(l.glucosa.valor)}`);
  if (l.tsh) t.push(`TSH ${l.tsh.valor.toFixed(2)}`);
  const e: string[] = [];
  // D13: «Rx» anotada al ingreso con «radiografía de la lesión» todavía abierta se decía dos veces
  // («Tiene: Rx» y «Le falta: radiografía de la lesión»). Mientras su pendiente siga abierto, la
  // radiografía va solo en «Le falta», con la aclaración (rxPorMarcar).
  const rxPorMarcar = rxDelIngresoSinMarcar(f);
  if (f.estudios_imagen.length)
    e.push(
      ...f.estudios_imagen
        .filter((x) => !(rxPorMarcar && x === "radiografia"))
        .map((x) => (x === "radiografia" ? "Rx" : x.toUpperCase())),
    );
  const res = {
    apto: "apta",
    apto_con_recomendaciones: "apta con recomendaciones",
    no_apto: "no apta",
  } as const;
  if (f.valoraciones.vpo) e.push(`VPO ${res[f.valoraciones.vpo.resultado]}`);
  if (f.valoraciones.vpa) e.push(`VPA ${res[f.valoraciones.vpa.resultado]}`);
  return [t.join(", "), e.join(", ")].filter(Boolean).join("; ");
}

/**
 * Párrafos de la tarjeta de lectura (se leen en voz alta), según la sección. Generados de los
 * datos del paciente; la primera línea es sexo y edad.
 */
export function parrafosEntrega(f: FilaEntrega, seccion: SeccionEntrega): string[] {
  if (seccion === "graves") return parrafosGrave(f);
  const p: string[] = [`${sexoTexto(f.paciente.sexo)} de ${f.paciente.edad} años.`];
  // Ya egresó (0969): es de esta guardia aunque ya no esté en el censo; se dice primero.
  const egreso = f.egreso ?? null;
  if (egreso)
    p.push(
      `Ya egresó (${(ETIQUETA_EGRESO[egreso.egreso_tipo] ?? "egreso").toLowerCase()}) ${cuando(egreso.egreso_en)}.`,
    );
  // Espera cama (0193, 0410): dónde y desde cuándo, primero (es lo que el que recibe debe resolver).
  if (f.espera_cama)
    p.push(
      `Espera cama ${dondeEspera(f.espera_cama)} desde ${horaCorta(f.espera_cama.desde).replace(/^(\d)/, "las $1")}${f.espera_cama.aproximada ? ", hora aproximada del ingreso" : ""} (${tiempoEsperaDe(f.espera_cama)}).`,
    );
  // Fuera de la unidad: se dice primero (con su cama apartada, o sin cama si se liberó).
  if (f.fuera)
    p.push(
      `Está fuera de la unidad: ${minusculaInicial(queYDonde(f.fuera))}, desde ${horaCorta(f.fuera.salio_en).replace(/^(\d)/, "las $1")}${fueraSinCama(f) ? ", sin cama" : ""}.`,
    );
  // Manejo conjunto (0556): la marca se dice siempre (no es un pendiente).
  if (f.manejo_conjunto) {
    const motivo = motivoManejoConjunto(f.manejo_conjunto);
    p.push(
      `En manejo conjunto con ${f.manejo_conjunto.servicio}${motivo ? ` (${minusculaInicial(motivo)})` : ""}.`,
    );
  }
  const pend = f.pendientes;
  const otros = pend
    .filter((x) => !PROTOCOLO.includes(x.tipo))
    .map((x) => minusculaInicial(textoPendiente(x)));
  const dx = minusculaInicial(diagnosticoDe(f));
  if (seccion === "ingresos") {
    p.push(
      `Ingresó por ${ETIQUETA_VIA[f.via_ingreso].toLowerCase()} a las ${hora(f.ingreso_en)} con ${dx}.`,
    );
    if (camaAjena(f)) {
      const servicio =
        f.manejo_conjunto?.servicio ??
        (f.via_ingreso === "otro_servicio" ? f.via_ingreso_detalle : null);
      p.push(
        f.cama
          ? `Está en la cama ${f.cama}${servicio ? ` de ${servicio}` : " de otro servicio"}.`
          : `Está en ${servicio ?? "otro servicio"}; falta anotar su cama.`,
      );
    }
    if (f.manejo_inicial) p.push(`${f.manejo_inicial.replace(/\.$/, "")}.`);
    if (f.tratamiento_requerido) p.push(`${f.tratamiento_requerido.replace(/\.$/, "")}.`);
    const ti = tieneTexto(f);
    if (ti) p.push(`Tiene: ${ti}.`);
    const falta = pend
      .filter((x) => PROTOCOLO.includes(x.tipo))
      .map((x) =>
        x.tipo === "rx_lesion" && rxDelIngresoSinMarcar(f)
          ? "marcar la radiografía de la lesión (la trae del ingreso)"
          : (FALTA_CORTO[x.tipo] ?? textoPendiente(x)),
      );
    if (falta.length) p.push(`Le falta: ${falta.join(", ")}.`);
    else if (f.requiere_protocolo === false) p.push("No requiere protocolo prequirúrgico.");
    if (otros.length) p.push(`Pendiente: ${otros.join(", ")}.`);
  } else if (seccion === "posoperados") {
    const c = f.cirugia_guardia;
    const proc = c?.procedimiento ?? f.cirugia?.procedimiento ?? "cirugía";
    p.push(`Se operó ayer: ${minusculaInicial(proc)}${c?.cirujano ? ` (${c.cirujano})` : ""}.`);
    const sangro = c?.sangrado_ml ?? f.cirugia?.sangrado_ml;
    p.push(
      `${c?.paciente_estable === false ? "Salió inestable" : "Sin complicaciones"}${sangro !== null && sangro !== undefined ? `; sangró ${sangro} ml` : ""}.`,
    );
    const s = f.cirugia?.salida;
    if (s || !egreso)
      p.push(
        s
          ? `Salida: ${s.salida === "en_evolucion" ? "en evolución" : s.salida}${s.motivo ? ` (${minusculaInicial(s.motivo)})` : ""}.`
          : "Falta marcar su salida.",
      );
    if (pend.length)
      p.push(`Pendiente: ${pend.map((x) => minusculaInicial(textoPendiente(x))).join(", ")}.`);
  } else if (seccion === "programados") {
    p.push(`${diagnosticoDe(f)}.`);
    p.push(
      `Se opera hoy${f.cirugia?.procedimiento ? `: ${minusculaInicial(f.cirugia.procedimiento)}` : ""}.`,
    );
    if (pend.length)
      p.push(`Pendiente: ${pend.map((x) => minusculaInicial(textoPendiente(x))).join(", ")}.`);
  } else if (seccion === "altas") {
    p.push(`${diagnosticoDe(f)}.`);
    p.push("Amaneció en alta: ya puede irse.");
    p.push(
      pend.length
        ? `Pendiente: ${pend.map((x) => minusculaInicial(textoPendiente(x))).join(", ")}.`
        : "Sin pendientes.",
    );
  } else if (seccion === "prealtas") {
    p.push(`${diagnosticoDe(f)}.`);
    p.push(
      egreso
        ? "Estuvo en prealta en la guardia."
        : f.prealta_hasta
          ? `Evoluciona bien; probablemente se va ${cuando(f.prealta_hasta)}.`
          : "Evoluciona bien; probablemente se va en menos de 24 h.",
    );
    if (pend.length)
      p.push(`Pendiente: ${pend.map((x) => minusculaInicial(textoPendiente(x))).join(", ")}.`);
  } else if (seccion === "fuera") {
    p.push(`${diagnosticoDe(f)}.`);
    if (f.fuera)
      p.push(
        `Lleva fuera ${duracionCorta(f.fuera.salio_en, new Date())}; ${
          !fueraSinCama(f)
            ? "su cama sigue apartada"
            : f.fuera.cama_liberada
              ? `cama liberada (tenía la ${f.fuera.cama_liberada}): al volver hay que asignarle cama`
              : "no tiene cama: al volver hay que asignarle una"
        }.`,
      );
    for (const s of f.salidas_guardia ?? [])
      p.push(
        `Salió a ${minusculaInicial(queYDonde(s))} ${tramoSalida(s)}${s.cerrada_en ? ` (${duracionCorta(s.salio_en, s.cerrada_en)})` : ""}.`,
      );
    if (pend.length)
      p.push(`Pendiente: ${pend.map((x) => minusculaInicial(textoPendiente(x))).join(", ")}.`);
  } else if (seccion === "laboratorios") {
    p.push(`${diagnosticoDe(f)}.`);
    const labs = (f.laboratorios_guardia ?? []).map((l) => textoLaboratorio(l));
    p.push(labs.length ? `Laboratorios: ${labs.join("; ")}.` : "Sin laboratorios nuevos.");
  } else {
    p.push(`${diagnosticoDe(f)}.`);
    p.push(
      `Ya puede irse; sigue en piso: ${minusculaInicial(f.estado_motivo ?? "causa no médica")}.`,
    );
    const d = f.horas_alta_demorada === null ? 0 : Math.floor(f.horas_alta_demorada / 24);
    if (d > 0) p.push(`Lleva ${d} ${d === 1 ? "día-cama perdido" : "días-cama perdidos"}.`);
  }
  return p;
}

/**
 * Un grave (0330): sale una sola vez, en «Graves». Lo de cada sección donde también estaría
 * (ingreso, cirugía de la guardia, alta…), sin repetir renglones; si no cae en ninguna, su
 * diagnóstico y sus pendientes. Por qué está grave lo dice la línea roja de la tarjeta.
 */
function parrafosGrave(f: FilaEntrega): string[] {
  // El motivo de gravedad ya va en rojo arriba del texto (y el chip «Grave»): no se repite.
  const p: string[] = [`${sexoTexto(f.paciente.sexo)} de ${f.paciente.edad} años.`];
  const tambien = (f.tambien ?? []).filter((s) => s !== "graves");
  if (!tambien.length) {
    p.push(`${diagnosticoDe(f)}.`);
    if (f.espera_cama)
      p.push(`Espera cama ${dondeEspera(f.espera_cama)} (${tiempoEsperaDe(f.espera_cama)}).`);
    if (f.fuera)
      p.push(
        `Está fuera de la unidad: ${minusculaInicial(queYDonde(f.fuera))}${fueraSinCama(f) ? ", sin cama" : ""}.`,
      );
    if (f.pendientes.length)
      p.push(
        `Pendiente: ${f.pendientes.map((x) => minusculaInicial(textoPendiente(x))).join(", ")}.`,
      );
    return p;
  }
  const dx = diagnosticoDe(f).toLowerCase();
  const vistos = new Set(p);
  for (const s of tambien)
    for (const t of parrafosEntrega(f, s).slice(1)) {
      // El diagnóstico solo, si otro renglón ya lo dijo (p. ej. «Ingresó … con S72.3 - …»).
      const soloDx = t.toLowerCase() === `${dx}.`;
      if (vistos.has(t) || (soloDx && p.some((x) => x.toLowerCase().includes(dx)))) continue;
      vistos.add(t);
      p.push(t);
    }
  return p;
}

/** "de 10:30 a 12:45" (o "de ayer 23:40 a 01:10"). */
function tramoSalida(s: SalidaDeUnidad): string {
  const a = horaCorta(s.salio_en);
  return s.cerrada_en ? `de ${a} a ${horaCorta(s.cerrada_en)}` : `desde ${a}`;
}

/** "hoy a las 14:20" · "mañana a las 08:00" · "el 2 dic a las 08:00" (Mérida). */
export function cuando(iso: string, ahora = new Date()): string {
  const dia = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Merida" });
  const d = new Date(iso);
  const h = hora(iso);
  if (dia(d) === dia(ahora)) return `hoy a las ${h}`;
  if (dia(d) === dia(new Date(ahora.getTime() + 86_400_000))) return `mañana a las ${h}`;
  return `el ${d.toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: "America/Merida" })} a las ${h}`;
}
