/**
 * Embudos de "Fuera de la unidad" (decisión del 30 nov, última sección), con la misma mecánica que
 * los de salida (flujo-salidas.ts): una pregunta por pantalla, "Otra…" abre un campo, resumen y
 * confirmar. Puro (sin React ni red), con pruebas.
 *
 *   Sale de la unidad: ¿A qué unidad va? (lista del jefe + "Otra") → ¿A qué va? (Estudio,
 *   Interconsulta, Procedimiento, Otro escrito) → ¿A qué hora salió? (Ahora, de un toque, u otra
 *   hora) → ¿Se guarda su cama? (Se guarda / Se libera, sin opción preseleccionada; solo si tiene
 *   cama propia, 0191) → resumen.
 *   Regresó (con otra hora): ¿A qué hora regresó? (Ahora u otra hora); guarda en ese toque. Si su
 *   cama se liberó, además ¿A qué cama regresa? (la que tenía si sigue libre, las libres, o en
 *   espera de cama si no hay).
 */
import {
  ETIQUETA_MOTIVO_SALIDA,
  MOTIVOS_SALIDA,
  horaCorta,
  instanteDeHoraPasada,
  type MotivoSalidaUnidad,
} from "@/lib/dominio/censo";
import type { NombreIcono, ColorSistema } from "@/componentes/ui";
import { OTRA, pasosDestino, valor, type PasoSalida, type Respuestas } from "./flujo-salidas";

export const AHORA = "__ahora";

const ICONO_MOTIVO: Record<MotivoSalidaUnidad, { icono: NombreIcono; color: ColorSistema }> = {
  estudio: { icono: "radiografia", color: "azul" },
  interconsulta: { icono: "estetoscopio", color: "indigo" },
  procedimiento: { icono: "vendaje", color: "turquesa" },
  otro: { icono: "lapiz", color: "gris" },
};

/** "¿A qué hora …?": "Ahora · 14:32" de un toque u otra hora escrita. */
function pasosHora(
  a: Respuestas,
  id: string,
  pregunta: string,
  resumen: string,
  ahora: Date,
  inmediata = false,
  zona?: string | null,
): PasoSalida[] {
  const pasos: PasoSalida[] = [
    {
      id,
      pregunta,
      resumen,
      opciones: [
        {
          valor: AHORA,
          titulo: "Ahora",
          descripcion: horaCorta(ahora, ahora, zona),
          icono: "reloj",
          color: "azul",
          sugerida: true,
          inmediata,
        },
        { valor: OTRA, titulo: "Otra hora", icono: "lapiz", color: "gris" },
      ],
      dia: true,
      formato: (v) => (v === AHORA ? "Ahora" : v),
    },
  ];
  if (a[id] === OTRA)
    pasos.push({
      id: `${id}_txt`,
      pregunta,
      ayuda: "Si es de antes de la medianoche, se toma la de ayer.",
      entrada: { tipo: "hora", etiqueta: "Hora" },
      dia: true,
      resumen,
      depende: id,
    });
  return pasos;
}

export const GUARDA = "guarda";
export const LIBERA = "libera";

/**
 * Sale de la unidad. `unidades`: la lista que teclea el jefe en Configuración › Servicio. `cama`:
 * su cama propia (null si está en espera o en cama de otro servicio: no se pregunta).
 */
export function pasosFuera(
  a: Respuestas,
  unidades: readonly string[],
  ahora: Date,
  cama: string | null = null,
  zona?: string | null,
): PasoSalida[] {
  // El destino es obligatorio (la marca dice "en <destino>"): sin "Sin anotar".
  const pasos: PasoSalida[] = pasosDestino(a, unidades, "", undefined, "¿A qué unidad va?").map(
    (p) => ({
      ...p,
      despues: undefined,
      textoDespues: undefined,
      resumen: "Va a",
      ayuda: p.entrada && !unidades.length ? "Escribe la unidad tal como la dicen." : undefined,
    }),
  );
  pasos.push({
    id: "fm",
    pregunta: "¿A qué va?",
    resumen: "A qué va",
    opciones: MOTIVOS_SALIDA.map((m) => ({
      valor: m === "otro" ? OTRA : m,
      titulo: m === "otro" ? "Otro" : ETIQUETA_MOTIVO_SALIDA[m],
      ...ICONO_MOTIVO[m],
    })),
  });
  if (a.fm === OTRA)
    pasos.push({
      id: "fm_txt",
      pregunta: "¿A qué va?",
      entrada: { tipo: "texto", etiqueta: "Motivo", placeholder: "p. ej. hemodiálisis" },
      resumen: "A qué va",
      depende: "fm",
    });
  pasos.push(...pasosHora(a, "fh", "¿A qué hora salió?", "Salió", ahora, false, zona));
  if (cama)
    // Sin opción preseleccionada: hay hospitales donde tarda uno o dos días en volver.
    pasos.push({
      id: "fc",
      pregunta: "¿Se guarda su cama?",
      ayuda: `Cama ${cama}. Si va a tardar en volver, libérala para otro paciente.`,
      resumen: "Su cama",
      opciones: [
        {
          valor: GUARDA,
          titulo: "Se guarda",
          descripcion: `La ${cama} queda apartada; nadie la ocupa`,
          icono: "cama",
          color: "azul",
        },
        {
          valor: LIBERA,
          titulo: "Se libera",
          descripcion: `La ${cama} queda libre; al volver se le asigna cama`,
          icono: "salir",
          color: "gris",
        },
      ],
      formato: (v) => (v === LIBERA ? `Se libera la ${cama}` : `Se guarda la ${cama}`),
    });
  return pasos;
}

export interface PlanFuera {
  destino: string;
  motivo: MotivoSalidaUnidad;
  motivoTexto?: string;
  /** null = ahora (lo pone la base al guardar). */
  salioEn: string | null;
  /** null = no tiene cama propia (no se preguntó). */
  guardaCama: boolean | null;
}

/** Hora elegida: null con "Ahora"; la más reciente no futura con otra hora. */
export function horaElegida(
  a: Respuestas,
  id: string,
  ahora: Date,
  zona?: string | null,
): string | null {
  if (a[id] !== OTRA) return null;
  return instanteDeHoraPasada(a[`${id}_txt`] ?? "", ahora, zona);
}

export function planFuera(a: Respuestas, ahora: Date, zona?: string | null): PlanFuera {
  const motivo: MotivoSalidaUnidad = a.fm === OTRA ? "otro" : ((a.fm ?? "") as MotivoSalidaUnidad);
  return {
    destino: valor(a, "ud")?.trim() ?? "",
    motivo,
    motivoTexto: motivo === "otro" ? a.fm_txt?.trim() || undefined : undefined,
    salioEn: horaElegida(a, "fh", ahora, zona),
    guardaCama: a.fc === GUARDA ? true : a.fc === LIBERA ? false : null,
  };
}

/** Lo que pasa con su cama, para el resumen y la pantalla "Hecho". */
export function textoCamaAlSalir(cama: string | null, guarda: boolean | null): string | null {
  if (!cama) return null;
  return guarda === false
    ? `Su cama ${cama} queda libre para otro paciente`
    : `Su cama ${cama} queda apartada`;
}

export function textoConfirmarFuera(): string {
  return "Registrar salida";
}

export const ESPERA = "__espera";

/** Para "Regresó" cuando su cama se liberó (0191). */
export interface CamaDeRegreso {
  /** La que tenía (se liberó). */
  liberada: string | null;
  /** Camas libres del piso ahora. */
  libres: readonly string[];
}

/**
 * Regresó (desde la ficha). Sin `pideCama`: la hora y guarda en ese toque ("Regresó antes · otra
 * hora"). Con `pideCama` (su cama se liberó): la hora y luego la cama: primero la que tenía si
 * sigue libre (un toque), luego las libres, y "Espera cama" (si no hay libres, es lo único y
 * se dice claro). No se inventan camas: solo las libres del piso.
 */
export function pasosRegreso(
  a: Respuestas,
  ahora: Date,
  salio: string,
  pideCama: CamaDeRegreso | null = null,
  zona?: string | null,
): PasoSalida[] {
  const pasos = pasosHora(a, "rh", "¿A qué hora regresó?", "Regresó", ahora, !pideCama, zona).map(
    (p, i) => (i === 0 ? { ...p, ayuda: `Salió ${horaCorta(salio, ahora, zona)}.` } : p),
  );
  if (!pideCama) return pasos;
  const suya =
    pideCama.liberada && pideCama.libres.includes(pideCama.liberada) ? pideCama.liberada : null;
  const otras = pideCama.libres.filter((c) => c !== suya);
  const hay = !!suya || otras.length > 0;
  pasos.push({
    id: "rc",
    pregunta: "¿A qué cama regresa?",
    ayuda: hay
      ? [
          pideCama.liberada ? `Su cama ${pideCama.liberada} se liberó` : null,
          suya ? "sigue libre" : pideCama.liberada ? "ya la ocupa otro" : null,
        ]
          .filter(Boolean)
          .join(" y ") + "."
      : "No hay camas libres. Espera cama, como cualquier paciente del servicio sin cama.",
    resumen: "Cama",
    rejilla: hay,
    opciones: [
      ...(suya
        ? [{ valor: suya, titulo: `${suya} · su cama`, sugerida: true, inmediata: true }]
        : []),
      ...otras.map((c) => ({ valor: c, titulo: c, inmediata: true })),
      {
        valor: ESPERA,
        titulo: hay ? "Espera cama" : "Espera cama en urgencias",
        descripcion: hay
          ? undefined
          : "Cuenta su espera hasta que se le asigne; dónde espera se cambia en su ficha",
        icono: hay ? undefined : ("reloj-arena" as const),
        color: hay ? undefined : ("naranja" as const),
        inmediata: true,
      },
    ],
    formato: (v) => (v === ESPERA ? "Espera cama" : `Cama ${v}`),
  });
  return pasos;
}

/** La cama elegida al regresar sin cama: { cama } o { enEspera }; null si no se preguntó. */
export function destinoDeRegreso(
  a: Respuestas,
  inmediata?: { valor: string } | null,
): { cama: string } | { enEspera: true } | null {
  const v = a.rc ?? inmediata?.valor;
  if (v === undefined) return null;
  return v === ESPERA ? { enEspera: true } : { cama: v };
}
