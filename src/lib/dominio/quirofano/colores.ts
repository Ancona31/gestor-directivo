/**
 * Colores de los servicios del hospital (Q1, 0860): paleta de 12, asignada sola. La abreviatura
 * identifica; el color solo ayuda (quirofano-colegiada.md §2). Con más de 12 servicios el color se
 * repite, pero nunca entre los que comparten sala ese día. Lógica pura.
 *
 * `servicios_hospital.color` guarda el índice (0–11). Los valores claro y oscuro son los de la
 * maqueta aprobada (`docs/maquetas/quirofano-colegiada.html`, `--c1`…`--c12`; texto blanco sobre el
 * claro, casi negro sobre el oscuro). Los servicios de apoyo (que solo asisten) se pintan en gris.
 */

export interface ColorServicio {
  nombre: string;
  claro: string;
  oscuro: string;
}

export const PALETA_SERVICIOS: readonly ColorServicio[] = [
  { nombre: "Azul", claro: "#1d5fd0", oscuro: "#7fb0ff" },
  { nombre: "Verde", claro: "#18793a", oscuro: "#5fd38a" },
  { nombre: "Magenta", claro: "#b8186a", oscuro: "#ff86bd" },
  { nombre: "Naranja", claro: "#b54800", oscuro: "#ffa25e" },
  { nombre: "Morado", claro: "#7a3cc2", oscuro: "#c79bff" },
  { nombre: "Turquesa", claro: "#00727a", oscuro: "#4fd6d6" },
  { nombre: "Rojo", claro: "#c42727", oscuro: "#ff8a80" },
  { nombre: "Café", claro: "#7b5634", oscuro: "#d6ab80" },
  { nombre: "Índigo", claro: "#3a3fae", oscuro: "#a9adff" },
  { nombre: "Oliva", claro: "#557000", oscuro: "#b9d95a" },
  { nombre: "Cielo", claro: "#0a6a9c", oscuro: "#6cc8f5" },
  { nombre: "Ocre", claro: "#8a6500", oscuro: "#f0c75e" },
];

/** Gris de los servicios de apoyo y de «Resaltar mi servicio» (lo demás). */
export const COLOR_APOYO: ColorServicio = { nombre: "Gris", claro: "#68686e", oscuro: "#a1a1a6" };

export const TOTAL_COLORES = PALETA_SERVICIOS.length;

export function esColor(valor: unknown): valor is number {
  return Number.isInteger(valor) && (valor as number) >= 0 && (valor as number) < TOTAL_COLORES;
}

/** El color con que se pinta un servicio: el suyo si opera; gris si solo asiste. */
export function colorDe(servicio: { color: number; opera: boolean }): ColorServicio {
  return servicio.opera && esColor(servicio.color) ? PALETA_SERVICIOS[servicio.color] : COLOR_APOYO;
}

/**
 * El color para un servicio nuevo: el menos usado entre los servicios vivos que operan; si hay
 * empate, el de menor número (espejo de `app.color_libre`).
 */
export function colorLibre(
  servicios: readonly { color: number; opera: boolean; quitado?: boolean }[],
): number {
  const usos = new Array<number>(TOTAL_COLORES).fill(0);
  for (const s of servicios) if (s.opera && !s.quitado && esColor(s.color)) usos[s.color]++;
  let mejor = 0;
  for (let c = 1; c < TOTAL_COLORES; c++) if (usos[c] < usos[mejor]) mejor = c;
  return mejor;
}

/**
 * Colores de los servicios que comparten una sala (o una vista) ese día, sin repetir: cada uno
 * conserva el suyo salvo que ya lo tenga otro anterior en la lista; entonces toma el siguiente
 * libre de la paleta (dando la vuelta). Con más de 12 servicios a la vez se repite (no hay más).
 * Devuelve id → índice de color.
 */
export function coloresSinChoque(
  servicios: readonly { id: string; color: number }[],
): Map<string, number> {
  const out = new Map<string, number>();
  const usados = new Set<number>();
  for (const s of servicios) {
    if (out.has(s.id)) continue;
    const base = esColor(s.color) ? s.color : 0;
    let c = base;
    if (usados.size < TOTAL_COLORES)
      for (let i = 0; i < TOTAL_COLORES; i++) {
        const prueba = (base + i) % TOTAL_COLORES;
        if (!usados.has(prueba)) {
          c = prueba;
          break;
        }
      }
    usados.add(c);
    out.set(s.id, c);
  }
  return out;
}
