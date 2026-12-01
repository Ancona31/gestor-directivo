/**
 * Configuración de los turnos de atención de la jefatura (0031). Misma validación que
 * app.turnos_atencion_validos: {} = sin turnos; si no, días ISO, horario y cupo.
 */
import { DIAS_SEMANA } from "./plantilla";

export interface ConfigTurnos {
  dias: number[];
  abre: string;
  cierra: string;
  cupo: number;
}

const HORA = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
/** Cierre: además de las horas del día, "24:00" (hasta el fin del día; entrevista 4). */
const HORA_CIERRE = /^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$/;

/** Valores para la primera vez que el jefe los enciende (los cambia en la misma pantalla). */
export const TURNOS_INICIALES: ConfigTurnos = {
  dias: [1, 2, 3, 4, 5],
  abre: "08:00",
  cierra: "12:00",
  cupo: 20,
};

export function errorConfigTurnos(c: ConfigTurnos): string | null {
  if (c.dias.length === 0) return "Elige al menos un día.";
  if (
    new Set(c.dias).size !== c.dias.length ||
    c.dias.some((d) => !Number.isInteger(d) || d < 1 || d > 7)
  )
    return "Días no válidos.";
  if (!HORA.test(c.abre) || !HORA_CIERRE.test(c.cierra)) return "Escribe la hora como 08:00.";
  if (c.abre >= c.cierra) return "La hora de cierre debe ser después de la de apertura.";
  if (!Number.isInteger(c.cupo) || c.cupo < 1 || c.cupo > 500) return "El cupo va de 1 a 500.";
  return null;
}

/** Lee lo guardado en configuracion_servicio.turnos_atencion; null = sin turnos. */
export function leerConfigTurnos(valor: unknown): ConfigTurnos | null {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return null;
  const v = valor as Record<string, unknown>;
  if (!Array.isArray(v.dias) || typeof v.abre !== "string" || typeof v.cierra !== "string")
    return null;
  if (typeof v.cupo !== "number") return null;
  const c: ConfigTurnos = {
    dias: v.dias.filter((d): d is number => typeof d === "number"),
    abre: v.abre,
    cierra: v.cierra,
    cupo: v.cupo,
  };
  return errorConfigTurnos(c) ? null : c;
}

/** Forma canónica para guardar: días ordenados, sin claves extra. */
export function configParaGuardar(c: ConfigTurnos): ConfigTurnos {
  return { dias: [...c.dias].sort((a, b) => a - b), abre: c.abre, cierra: c.cierra, cupo: c.cupo };
}

/** "Lun a vie", "Lun, mié y vie", "Todos los días". */
export function describirDias(dias: readonly number[]): string {
  const orden = [...new Set(dias)].sort((a, b) => a - b);
  if (orden.length === 7) return "Todos los días";
  if (orden.length === 0) return "Sin días";
  const corto = (d: number) => DIAS_SEMANA[d - 1].corto;
  const seguidos = orden.every((d, i) => i === 0 || d === orden[i - 1] + 1);
  if (seguidos && orden.length >= 3)
    return `${corto(orden[0])} a ${corto(orden.at(-1)!).toLowerCase()}`;
  const nombres = orden.map((d, i) => (i === 0 ? corto(d) : corto(d).toLowerCase()));
  return nombres.length === 1
    ? nombres[0]
    : `${nombres.slice(0, -1).join(", ")} y ${nombres.at(-1)}`;
}

export function describirTurnos(c: ConfigTurnos | null): string {
  if (!c) return "Sin turnos";
  return `${describirDias(c.dias)} · ${c.abre}–${c.cierra} · ${c.cupo} turnos`;
}
