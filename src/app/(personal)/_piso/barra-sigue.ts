/**
 * Estado de la barra «Sigue» (paquetes 1 y 2 de la mesa de Piso; entrevista del 2-dic, puntos 4 y
 * 7): lo que se acaba de hacer, con «Deshacer», y UN botón con lo siguiente de ese paciente.
 *
 * Vive fuera de las pantallas (en el marco del personal) porque los embudos terminan regresando
 * a donde estaba la persona: el embudo guarda, deja aquí lo hecho y regresa; la barra se pinta en
 * la pantalla a la que se volvió. Lo siguiente lo dice la ficha que esté a la vista (registra su
 * `siguientePaso`); sin ficha, «Volver a Hoy».
 *
 * Además lleva lo mínimo de navegación para saber si hay a dónde regresar dentro de la app (al
 * abrir un embudo por su dirección, «regresar» no debe salir de la app).
 */
import { useSyncExternalStore } from "react";
import type { ColorSistema, NombreIcono } from "@/componentes/ui";
import { RUTA_DESBLOQUEAR } from "@/lib/acceso/rutas-acceso";
import type { AccionPrincipal, SiguientePaso } from "@/lib/dominio/censo";
import type { PreguntaDeChoque } from "@/componentes/censo/TarjetaDeChoque";
import { olvidarVistos } from "./vistos";

export interface HechoSigue {
  titulo: string;
  detalle?: string;
  icono?: NombreIcono;
  color?: ColorSistema;
  /** Paciente al que se le hizo (para ofrecer su siguiente paso). */
  estanciaId?: string | null;
  /**
   * Acciones que se acaban de hacer: mientras llegan los datos nuevos, el siguiente paso puede
   * seguir diciéndolas («Actualizar hoy» recién actualizado); no se ofrecen.
   */
  excluir?: readonly AccionPrincipal[];
  /**
   * «Deshacer». Devuelve null si se deshizo, el error en texto, o lo que hay ahora si alguien ya lo cambió: entonces se
   * enseña en su tarjeta («Ya no se puede deshacer», 1419).
   */
  deshacer?: {
    etiqueta?: string;
    hacer: () => Promise<string | null | PreguntaDeChoque>;
  } | null;
  /** Texto tras deshacer («Sigue en el censo»). */
  /** Como función, si depende de lo que contestó la base al deshacer. */
  textoDeshecho?: string | (() => string);
  /**
   * Lo siguiente cuando ya se sabe sin esperar los datos nuevos (p. ej. «Egresar» tras marcar la
   * salida como alta). Vale si la ficha a la vista no ofrece otro paso.
   */
  sugerido?: { texto: string; ruta: string } | null;
  /** Segunda acción discreta, en texto (p. ej. «Volvió a otra cama»). */
  otra?: { etiqueta: string; href: string } | null;
  /** Botones con ícono junto a «Deshacer» («Foto», «Agregar comentario»). */
  conIcono?: readonly {
    etiqueta: string;
    texto?: string;
    icono: NombreIcono;
    alElegir: () => void;
  }[];
  /**
   * «Imprimir solicitud» (ronda del 2 dic, puntos 5–7): último paso opcional tras completar un
   * pendiente de pedir estudios. Nunca bloquea: el pendiente ya quedó cerrado.
   */
  imprimir?: { etiqueta: string; alElegir: () => void } | null;
}

export interface Mostrado extends HechoSigue {
  /** Cambia con cada aviso nuevo (reinicia el tiempo y el estado de «Deshacer»). */
  id: number;
}

// ── Lo hecho ───────────────────────────────────────────────────────────────────
let actual: Mostrado | null = null;
let siguienteId = 1;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

export function mostrarSigue(h: HechoSigue) {
  actual = { ...h, id: siguienteId++ };
  avisar();
}

export function cerrarSigue(id?: number) {
  if (id !== undefined && actual?.id !== id) return;
  actual = null;
  avisar();
}

export function useHechoSigue(): Mostrado | null {
  return useSyncExternalStore(
    (f) => {
      oyentes.add(f);
      return () => oyentes.delete(f);
    },
    () => actual,
    () => null,
  );
}

// ── Lo siguiente, según la ficha a la vista ────────────────────────────────────
export interface PasoVisible {
  paso: SiguientePaso;
  /** Embudo del paso; null si se resuelve en la ficha (`alTocar`). */
  ruta: string | null;
  alTocar?: () => void;
}

const pasos = new Map<string, PasoVisible>();
let versionPasos = 0;
const oyentesPasos = new Set<() => void>();

/** La ficha a la vista dice cuál es el siguiente paso de su paciente (y lo quita al irse). */
export function registrarPaso(estanciaId: string, p: PasoVisible | null) {
  if (p) pasos.set(estanciaId, p);
  else pasos.delete(estanciaId);
  versionPasos++;
  oyentesPasos.forEach((f) => f());
}

export function usePasoVisible(estanciaId: string | null | undefined): PasoVisible | null {
  useSyncExternalStore(
    (f) => {
      oyentesPasos.add(f);
      return () => oyentesPasos.delete(f);
    },
    () => versionPasos,
    () => 0,
  );
  return estanciaId ? (pasos.get(estanciaId) ?? null) : null;
}

/** Texto del botón: «Sigue: Electrocardiograma», «Sigue: Egresar»… */
export function textoSigue(p: SiguientePaso): string {
  const t = p.accion === "resolver_pendientes" ? p.texto.replace(/^Resolver: /, "") : p.texto;
  return `Sigue: ${t}`;
}

// ── Navegación dentro de la app ────────────────────────────────────────────────
let rutas: string[] = [];

/** La anota el marco del personal en cada cambio de ruta. */
export function anotarRuta(ruta: string) {
  if (rutas.at(-1) === ruta) return;
  if (ruta === RUTA_DESBLOQUEAR || ruta === "/elige-nombre") olvidarVistos();
  rutas = [...rutas.slice(-19), ruta];
}

/** Pantallas a las que «regresar» tiene sentido (no el desbloqueo ni el acceso). */
const REGRESABLES = /^\/(hoy|censo|jefatura)(\/|$)/;

/**
 * ¿Se llegó a esta pantalla desde otra de la app a la que valga regresar (Hoy, el censo, la
 * jefatura)? Tras un bloqueo, la anterior es el desbloqueo: no se regresa ahí.
 */
export function hayRutaPrevia(): boolean {
  const previa = rutas.at(-2);
  return previa !== undefined && REGRESABLES.test(previa);
}

/**
 * ¿Este documento solo ha enseñado el desbloqueo? Entonces el navegador no guarda en memoria
 * ninguna pantalla de quien estaba antes (el bloqueo y «Terminar» llegan ahí con carga completa).
 * Si no se sabe, false.
 */
export function soloSeVioElDesbloqueo(): boolean {
  return rutas.length > 0 && rutas.every((r) => r === RUTA_DESBLOQUEAR);
}

// ── «Sigue igual» de un toque, marcado aquí antes de que lleguen los datos ─────
const marcadosSigueIgual = new Set<string>();
let versionMarcados = 0;
const oyentesMarcados = new Set<() => void>();

export function marcarSigueIgual(estanciaId: string, marcado: boolean) {
  if (marcado) marcadosSigueIgual.add(estanciaId);
  else marcadosSigueIgual.delete(estanciaId);
  versionMarcados++;
  oyentesMarcados.forEach((f) => f());
}

export function useMarcadoSigueIgual(estanciaId: string): boolean {
  useSyncExternalStore(
    (f) => {
      oyentesMarcados.add(f);
      return () => oyentesMarcados.delete(f);
    },
    () => versionMarcados,
    () => 0,
  );
  return marcadosSigueIgual.has(estanciaId);
}
