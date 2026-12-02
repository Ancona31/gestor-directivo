/**
 * Reglas puras de Hoy en el piso (opción B): quién ve «No se entregó», qué le toca a quien mira en
 * la entrega, pendientes por tipo sin los tipos en cero, caderas esperando cirugía y el buscador.
 * Sin React ni red.
 */

// ── Entrega de guardia ────────────────────────────────────────────────────────

/** Lo mínimo de la guardia del momento (app.guardia_en + app.estado_entrega). */
export interface GuardiaParaHoy {
  relevo?: {
    entrega: EquipoParaHoy;
    recibe: EquipoParaHoy;
  } | null;
  entrega?: {
    entrega: { id: string; nombre: string } | null;
    recibe: { id: string; nombre: string } | null;
    cierra?: "entrega" | "recibe" | null;
    puedo_cerrar: boolean;
    vencida?: boolean;
    cerrada: unknown | null;
  } | null;
}

interface EquipoParaHoy {
  guardia: { id: string; nombre: string } | null;
  cubren: { id: string }[];
  faltan: { id: string }[];
}

const integra = (eq: EquipoParaHoy | undefined, miId: string) =>
  Boolean(eq && (eq.cubren.some((c) => c.id === miId) || eq.faltan.some((c) => c.id === miId)));

/** El equipo del relevo de una guardia (por id), si es la que entrega o la que recibe. */
function equipoDe(g: GuardiaParaHoy, guardiaId: string | undefined): EquipoParaHoy | undefined {
  if (!guardiaId || !g.relevo) return undefined;
  return [g.relevo.entrega, g.relevo.recibe].find((e) => e.guardia?.id === guardiaId);
}

/**
 * ¿Quien mira ve «No se entregó»? Solo el jefe y la guardia a la que le tocaba cerrarla
 * (entrevista del 2 dic, punto 5). Los demás no ven ese aviso.
 */
export function veNoSeEntrego(
  g: GuardiaParaHoy | null | undefined,
  quien: { esJefe: boolean; miId: string | null },
): boolean {
  if (quien.esJefe) return true;
  const e = g?.entrega;
  if (!e || !quien.miId) return false;
  const toca = e.cierra === "recibe" ? e.recibe : e.entrega;
  return integra(equipoDe(g!, toca?.id), quien.miId);
}

/** Qué me toca en la entrega de ahora: cerrarla, recibirla o nada. */
export function miPapelEnLaEntrega(
  g: GuardiaParaHoy | null | undefined,
  miId: string | null,
): "entregar" | "recibir" | null {
  const e = g?.entrega;
  if (!e || e.cerrada) return null;
  if (e.puedo_cerrar) return "entregar";
  if (!miId) return null;
  return integra(equipoDe(g!, e.recibe?.id), miId) && e.cierra !== "recibe" ? "recibir" : null;
}

// ── Pendientes por tipo ───────────────────────────────────────────────────────

/** Tipos de pendiente con algo abierto, del que más tiene al que menos. Los de cero no se muestran. */
export function gruposConPendientes<T extends { conteo: number }>(grupos: readonly T[]): T[] {
  return grupos.filter((g) => g.conteo > 0).sort((a, b) => b.conteo - a.conteo);
}

// ── Caderas esperando cirugía ─────────────────────────────────────────────────

export interface CaderaEsperando {
  estanciaId: string;
  cama: string | null;
  nombre: string;
  horas: number;
  nivel: "verde" | "amarillo" | "rojo";
}

/**
 * Pacientes con reloj de meta corriendo (cadera: misma definición que censo, ficha y tablero,
 * `relojMeta` con `inicioRelojMeta`), sin entrar a quirófano. Del que más lleva al que menos.
 */
export function caderasEsperando(
  pacientes: readonly {
    estancia_id: string;
    cama: string | null;
    paciente: { nombre: string };
    relojMeta: { horas: number; nivel: "verde" | "amarillo" | "rojo"; detenido: boolean } | null;
  }[],
): CaderaEsperando[] {
  return pacientes
    .filter((p) => p.relojMeta && !p.relojMeta.detenido)
    .map((p) => ({
      estanciaId: p.estancia_id,
      cama: p.cama,
      nombre: p.paciente.nombre,
      horas: Math.floor(p.relojMeta!.horas),
      nivel: p.relojMeta!.nivel,
    }))
    .sort((a, b) => b.horas - a.horas);
}

// ── Buscador de paciente ──────────────────────────────────────────────────────

/** Minúsculas y sin acentos. */
export function normalizar(t: string): string {
  return t
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

export interface Buscable {
  estancia_id: string;
  cama: string | null;
  paciente: { nombre: string; nss: string | null; nss_completo?: string | null };
}

/**
 * Pacientes que coinciden con lo tecleado: cama (exacta primero), NSS (con 4 dígitos o más) o
 * nombre (todas las palabras, sin acentos, en cualquier orden). Hasta `max`, la mejor coincidencia
 * primero.
 */
export function buscarPacientes<T extends Buscable>(
  pacientes: readonly T[],
  texto: string,
  max = 8,
): T[] {
  const q = normalizar(texto);
  if (!q) return [];
  const digitos = q.replace(/[\s-]/g, "");
  const palabras = q.split(/\s+/).filter(Boolean);
  const puntuados: { p: T; w: number }[] = [];
  for (const p of pacientes) {
    const cama = normalizar(p.cama ?? "");
    const nombre = normalizar(p.paciente.nombre);
    const nss = (p.paciente.nss_completo ?? p.paciente.nss ?? "").replace(/\D/g, "");
    let w: number | null = null;
    if (cama && cama === q) w = 0;
    else if (/^\d{4,}$/.test(digitos) && nss.includes(digitos)) w = 1;
    else if (cama && cama.startsWith(q)) w = 2;
    else if (palabras.every((x) => nombre.split(/\s+/).some((n) => n.startsWith(x)))) w = 3;
    else if (palabras.every((x) => nombre.includes(x))) w = 4;
    if (w !== null) puntuados.push({ p, w });
  }
  return puntuados
    .sort(
      (a, b) =>
        a.w - b.w ||
        (a.p.cama ?? "~").localeCompare(b.p.cama ?? "~", "es", { numeric: true }) ||
        a.p.paciente.nombre.localeCompare(b.p.paciente.nombre, "es"),
    )
    .slice(0, max)
    .map((x) => x.p);
}
