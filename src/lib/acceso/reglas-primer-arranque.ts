// Reglas del primer arranque (0091) sin dependencias de Node: también las usa el formulario.

/** La pantalla de instalación inicial (solo existe en un despliegue vacío con el código). */
export const RUTA_PRIMER_ARRANQUE = "/instalar";

/** Recuperación de emergencia del jefe titular (RECUPERACION_CODIGO, un solo uso). */
export const RUTA_RECUPERAR_JEFE = "/recuperar-jefe";

/** Freno de intentos: por IP y para todo el sistema (aunque cambien de IP). */
export const LIMITE_POR_IP = { maximo: 5, ventanaSegundos: 15 * 60 } as const;
export const LIMITE_GLOBAL = { maximo: 30, ventanaSegundos: 60 * 60 } as const;

export const LARGO_MINIMO_CONTRASENA = 12;

/** "Traumatología y Ortopedia" → "traumatologia-y-ortopedia" (clave del servicio). */
export function claveDeServicio(nombre: string): string {
  return nombre
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

export interface DatosPrimerArranque {
  unidad: string;
  servicio: string;
  jefe: string;
  correo: string;
  contrasena: string;
  otraVez: string;
}

const espacios = (t: string) => t.trim().replace(/\s+/g, " ");

/** Valida lo que teclea el dueño; devuelve el primer problema o null. */
export function problemaPrimerArranque(d: DatosPrimerArranque): string | null {
  const unidad = espacios(d.unidad);
  const servicio = espacios(d.servicio);
  const jefe = espacios(d.jefe);
  if (unidad.length < 3 || unidad.length > 120) return "Escribe el nombre del hospital.";
  if (servicio.length < 3 || servicio.length > 120) return "Escribe el nombre del servicio.";
  if (!claveDeServicio(servicio)) return "El nombre del servicio necesita letras o números.";
  if (jefe.length < 5 || jefe.length > 120) return "Escribe tu nombre completo.";
  const correo = d.correo.trim();
  if (correo.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo))
    return "Escribe un correo válido.";
  if (d.contrasena.length < LARGO_MINIMO_CONTRASENA)
    return `La contraseña debe tener al menos ${LARGO_MINIMO_CONTRASENA} caracteres.`;
  if (d.contrasena !== d.otraVez) return "Las dos contraseñas no coinciden.";
  return null;
}

export function limpiarPrimerArranque(d: DatosPrimerArranque) {
  const servicio = espacios(d.servicio);
  return {
    unidad: espacios(d.unidad),
    servicio,
    clave: claveDeServicio(servicio),
    jefe: espacios(d.jefe),
    correo: d.correo.trim().toLowerCase(),
    contrasena: d.contrasena,
  };
}
