/**
 * Catálogo de servicios del hospital (Q1, 0860–0861): dos grupos (especialidades que operan y
 * servicios de apoyo que asisten), abreviatura única por hospital de 2 a 4 letras y color de la
 * paleta de 12. Lógica pura.
 *
 * `proponerAbreviatura` es espejo de `app.abreviatura_libre`: iniciales de las palabras con
 * significado; si no, las primeras letras de la primera palabra; al final, combinaciones.
 */

/** Un servicio del hospital como lo devuelve `app.configuracion_quirofano()`. */
export interface ServicioHospital {
  id: string;
  nombre: string;
  abreviatura: string;
  color: number;
  /** Especialidad que opera (true) o servicio de apoyo que solo asiste (false). */
  opera: boolean;
  deFabrica: boolean;
  /** Desmarcado (solo lo ve quien configura). */
  quitado: boolean;
  /** Es un servicio que usa la plataforma (no se quita). */
  usaPlataforma: boolean;
  /** Es el servicio dueño del quirófano de la unidad (el anfitrión). */
  anfitrion: boolean;
  /** Es el servicio de quien mira. */
  propio: boolean;
  version: number;
}

export interface ServicioHospitalBd {
  id: string;
  nombre: string;
  abreviatura: string;
  color: number;
  opera: boolean;
  de_fabrica: boolean;
  quitado: boolean;
  usa_plataforma: boolean;
  anfitrion: boolean;
  propio: boolean;
  version: number;
}

export function servicioDeLaBase(s: ServicioHospitalBd): ServicioHospital {
  return {
    id: s.id,
    nombre: s.nombre,
    abreviatura: s.abreviatura,
    color: s.color,
    opera: s.opera,
    deFabrica: s.de_fabrica,
    quitado: s.quitado,
    usaPlataforma: s.usa_plataforma,
    anfitrion: s.anfitrion,
    propio: s.propio,
    version: s.version,
  };
}

/** 2 a 4 letras, la primera mayúscula; se respetan las minúsculas del dueño («TyO», «GyO»; 1185). */
export const PATRON_ABREVIATURA = /^[A-Z][A-Za-z]{1,3}$/;
export const NOMBRE_SERVICIO_MAX = 80;

const sinAcentos = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "");

/** «qx» → «Qx»; «tyO» → «TyO»; «gín» → «Gin». Quita espacios y acentos; la primera, mayúscula. */
export function normalizarAbreviatura(texto: string): string {
  const t = sinAcentos(texto.trim());
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function abreviaturaValida(texto: string): boolean {
  return PATRON_ABREVIATURA.test(normalizarAbreviatura(texto));
}

const VACIAS = new Set(["DE", "DEL", "LA", "LAS", "LOS", "EL", "Y", "E"]);

/** Palabras con significado de un nombre, en mayúsculas y sin acentos. */
function palabras(nombre: string): string[] {
  return sinAcentos(nombre)
    .toUpperCase()
    .replace(/[^A-Z ]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !VACIAS.has(w));
}

/** Una abreviatura libre para un nombre, dadas las que ya usan los servicios vivos del hospital. */
export function proponerAbreviatura(nombre: string, usadas: Iterable<string>): string {
  const ocupadas = new Set(usadas);
  const ws = palabras(nombre);
  const primera = ws[0] ?? "SERVICIO";
  const candidatos: string[] = [];
  if (ws.length >= 2)
    candidatos.push(
      ws
        .map((w) => w[0])
        .join("")
        .slice(0, 4),
    );
  candidatos.push(primera.slice(0, 3), primera.slice(0, 2), primera.slice(0, 4));
  for (const c of candidatos) if (PATRON_ABREVIATURA.test(c) && !ocupadas.has(c)) return c;
  for (let a = 65; a <= 90; a++)
    for (let b = 65; b <= 90; b++) {
      const c = primera[0] + String.fromCharCode(a) + String.fromCharCode(b);
      if (!ocupadas.has(c)) return c;
    }
  throw new Error("No hay abreviatura libre");
}

/**
 * ¿Choca la abreviatura con la de otro servicio vivo? Devuelve el nombre del otro (para «La
 * abreviatura QX ya es de Jefatura de Quirófano») o null.
 */
export function choqueDeAbreviatura(
  abreviatura: string,
  servicios: readonly Pick<ServicioHospital, "id" | "nombre" | "abreviatura" | "quitado">[],
  propioId?: string,
): string | null {
  const a = normalizarAbreviatura(abreviatura);
  return (
    servicios.find(
      (s) => !s.quitado && s.id !== propioId && s.abreviatura.toUpperCase() === a.toUpperCase(),
    )?.nombre ?? null
  );
}

/** Los dos grupos de la pantalla, en el orden del catálogo. */
export function gruposDeServicios<T extends Pick<ServicioHospital, "opera">>(
  servicios: readonly T[],
): { operan: T[]; asisten: T[] } {
  return {
    operan: servicios.filter((s) => s.opera),
    asisten: servicios.filter((s) => !s.opera),
  };
}
