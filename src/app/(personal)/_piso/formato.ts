import type { ColorSistema, NombreIcono } from "@/componentes/ui";
import { GRUPO_PENDIENTE, type GrupoPendiente, type TipoPendiente } from "@/lib/dominio/censo";

/**
 * Formato de fechas y cifras del piso, y el mosaico de cada grupo de pendientes. Sin "use client":
 * lo usan las piezas del cliente (piezas.tsx lo reexporta) y los componentes del servidor.
 */
// ── Formato ────────────────────────────────────────────────────────────────────
const ZONA = "America/Merida";

export function hora(iso: string): string {
  return new Date(iso).toLocaleTimeString("es-MX", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: ZONA,
  });
}

/** "28 nov" */
export function fechaCorta(iso: string): string {
  const fecha = iso.length === 10 ? new Date(`${iso}T12:00:00`) : new Date(iso);
  return fecha
    .toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: ZONA })
    .replace(".", "");
}

/** "Domingo 29 nov · 13:40" */
export function fechaLarga(iso: string): string {
  const d = new Date(iso);
  const dia = d.toLocaleDateString("es-MX", { weekday: "long", timeZone: ZONA });
  return `${dia.charAt(0).toUpperCase()}${dia.slice(1)} ${fechaCorta(iso)} · ${hora(iso)}`;
}

export function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

// ── Pendientes por tipo ────────────────────────────────────────────────────────
export const ICONO_GRUPO: Record<
  GrupoPendiente | "sin_actualizar_hoy",
  { icono: NombreIcono; color: ColorSistema }
> = {
  laboratorios: { icono: "matraz", color: "azul" },
  hb_posquirurgica: { icono: "gota", color: "rosa" },
  rayos_x: { icono: "radiografia", color: "gris" },
  ecg: { icono: "electro", color: "rosa" },
  vpo: { icono: "estetoscopio", color: "morado" },
  vpa: { icono: "estetoscopio", color: "indigo" },
  tercer_nivel: { icono: "enviar", color: "naranja" },
  interconsultas: { icono: "portapapeles", color: "turquesa" },
  quirofano: { icono: "bisturi", color: "verde" },
  curaciones: { icono: "vendaje", color: "naranja" },
  sangre: { icono: "gota", color: "rosa" },
  preguntas: { icono: "pregunta", color: "turquesa" },
  ambulancia: { icono: "ambulancia", color: "naranja" },
  otro_servicio: { icono: "edificio", color: "morado" },
  programar: { icono: "calendario", color: "verde" },
  otros: { icono: "documento", color: "gris" },
  sin_actualizar_hoy: { icono: "reloj", color: "amarillo" },
};

/**
 * El mosaico de un pendiente: el de su grupo, salvo los donadores, que comparten grupo («Donadores
 * y transfusión») con transfundir pero no su gota: llevan personas (n1, Ángel 6-dic: «Transfundir»
 * y «Donadores» con iconos distintos).
 */
export function iconoDePendiente(tipo: TipoPendiente): { icono: NombreIcono; color: ColorSistema } {
  if (tipo === "donadores") return { icono: "personas", color: "rojo" };
  return ICONO_GRUPO[GRUPO_PENDIENTE[tipo]];
}

/**
 * Cuántos hay en una lista de Hoy en el piso. En las de un tipo de pendiente, un paciente con
 * varios estudios ocupa varios renglones: «28 pendientes de 20 pacientes», no «28 pacientes»
 * (defecto D12). Si cada renglón es un paciente, o la lista no es de pendientes, «N pacientes».
 */
export function cuentaLista(
  filas: readonly { clave: string; estanciaId?: string | null }[],
  dePendientes: boolean,
): string {
  if (!dePendientes) return plural(filas.length, "paciente", "pacientes");
  const pacientes = new Set(filas.map((f) => f.estanciaId ?? f.clave)).size;
  const p = plural(pacientes, "paciente", "pacientes");
  return pacientes === filas.length
    ? p
    : `${plural(filas.length, "pendiente", "pendientes")} de ${p}`;
}

/** «Rayos X pendientes»; «Preguntas pendientes del ingreso» ya lo dice: sin repetirlo (D3). */
export function tituloListaPendientes(etiqueta: string): string {
  return /\bpendientes\b/i.test(etiqueta) ? etiqueta : `${etiqueta} pendientes`;
}
