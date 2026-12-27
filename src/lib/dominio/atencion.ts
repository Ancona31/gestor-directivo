/**
 * Atención a pacientes: los turnos de la jefatura y lo que enseña la tele (docs/especificacion/atencion-a-pacientes.md §5
 * y §6). Puro.
 */
import type { NombresDeDatos } from "@/lib/acceso/guardado-datos";
import type { Database } from "@/tipos/bd";
import type { DatosDelServicio } from "./configuracion";
import type { Visto } from "./guardado";
import { sumarDias } from "./guardias";
import { MESES } from "./historial-censos";
import { DIAS_SEMANA } from "./plantilla";
import { errorConfigTurnos, leerConfigTurnos, type ConfigTurnos } from "./turnos";

export type MotivoTurno = Database["public"]["Enums"]["motivo_turno"];

/** A qué viene, como lo lee el jefe. */
export const MOTIVOS: Record<MotivoTurno, string> = {
  otro: "Otro asunto",
  incapacidad: "Incapacidad",
  piso: "Familiar en piso",
  fecha_cirugia: "Busca su fecha",
  suspendida: "Se suspendió su cirugía",
  conflicto: "Queja",
  duda: "Pregunta",
};
/** Los que elige el jefe al agregar un turno. */
export const MOTIVOS_AL_AGREGAR = ["otro", "incapacidad", "piso"] as const;

/** Cómo van los turnos de hoy. */
export interface TurnosDeHoy {
  hoy: string;
  config: ConfigTurnos | null;
  /** Lo que escribió el jefe para cuando se acaban; null, el de fábrica. */
  mensaje: string | null;
  /** Los días próximos en que no se dan turnos aunque toque. */
  cerrados: string[];
  cupo: number;
  quedan: number;
}

export interface TurnoAfuera {
  id: string;
  numero: number;
  nombre: string;
  motivo: MotivoTurno;
  fueraDeCupo: boolean;
  tomado: string;
  /** Desde cuándo está con el jefe; null, espera. */
  llamado: string | null;
}

export interface Atencion extends TurnosDeHoy {
  /** El límite de un solo día, de hoy en adelante. */
  dias: Record<string, number>;
  /** Minutos con el mismo paciente para preguntar «¿Sigues aquí?». */
  avisoMin: number;
  turnos: TurnoAfuera[];
}

export interface EnLaTele {
  numero: number;
  quien: string;
}

/** El anuncio que se escribe solo. */
export interface AnuncioDelDia {
  dibujo: "reloj" | "aviso";
  titulo: string;
  texto: string;
}

/** Todo lo que sale de aquí a la tele. Es la lista completa: ni a qué viene ni nada más del paciente. */
export type LoDeLaTele =
  | { estado: "no_disponible" | "espera" }
  | { estado: "abierta"; ahora: EnLaTele | null; siguen: EnLaTele[]; anuncio: AnuncioDelDia };

type Objeto = Record<string, unknown>;
const objeto = (x: unknown): Objeto =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Objeto) : {};
const lista = (x: unknown): Objeto[] => (Array.isArray(x) ? x.map(objeto) : []);

function leerTurnosDeHoy(o: Objeto): TurnosDeHoy {
  return {
    hoy: String(o.hoy),
    config: leerConfigTurnos(o.config),
    mensaje: typeof o.mensaje === "string" ? o.mensaje : null,
    cerrados: Array.isArray(o.cerrados) ? o.cerrados.map(String) : [],
    cupo: Number(o.cupo),
    quedan: Number(o.quedan),
  };
}

/** Lo que contesta app.atencion_del_dia. */
export function leerAtencion(datos: unknown): Atencion {
  const o = objeto(datos);
  return {
    ...leerTurnosDeHoy(o),
    dias: objeto(o.dias) as Record<string, number>,
    avisoMin: Number(o.aviso_min) || 20,
    turnos: lista(o.turnos).map((t) => ({
      id: String(t.id),
      numero: Number(t.numero),
      nombre: String(t.nombre),
      motivo: t.motivo as MotivoTurno,
      fueraDeCupo: t.fuera_de_cupo === true,
      tomado: String(t.tomado_en),
      llamado: typeof t.llamado_en === "string" ? t.llamado_en : null,
    })),
  };
}

/** Lo que contesta app.tele_de_turnos, solo con lo permitido. */
export function leerTele(datos: unknown): LoDeLaTele {
  const o = objeto(datos);
  if (o.estado !== "abierta")
    return { estado: o.estado === "espera" ? "espera" : "no_disponible" };
  const deLaTele = (t: Objeto): EnLaTele => ({ numero: Number(t.numero), quien: String(t.quien) });
  return {
    estado: "abierta",
    ahora: o.ahora ? deLaTele(objeto(o.ahora)) : null,
    siguen: lista(o.siguen).map(deLaTele),
    anuncio: anuncioDelDia(leerTurnosDeHoy(o)),
  };
}

/** «08:00» → «8:00». */
export const horaCorta = (hora: string): string => hora.replace(/^0(?=\d:)/, "");

const diaDeLaSemana = (fecha: string) => new Date(`${fecha}T00:00:00Z`).getUTCDay() || 7;

/** «Regrese mañana desde las 8:00.»; si mañana no se atiende, el día que sigue. */
export function mensajeDeFabrica({ config, hoy, cerrados }: TurnosDeHoy): string {
  for (let i = 1; config && i <= 60; i++) {
    const fecha = sumarDias(hoy, i);
    const dia = diaDeLaSemana(fecha);
    if (!config.dias.includes(dia) || cerrados.includes(fecha)) continue;
    const nombre = `el ${DIAS_SEMANA[dia - 1].nombre.toLowerCase()}`;
    const cual =
      i === 1
        ? "mañana"
        : i < 7
          ? nombre
          : `${nombre} ${Number(fecha.slice(8))} de ${MESES[Number(fecha.slice(5, 7)) - 1].toLowerCase()}`;
    return `Regrese ${cual} desde ${config.abre.startsWith("01") ? "la" : "las"} ${horaCorta(config.abre)}.`;
  }
  return "Pregunte en jefatura cuándo hay turnos.";
}

/** «Quedan 6 de 20 turnos» o «Ya no hay turnos hoy». */
export function anuncioDelDia(t: TurnosDeHoy): AnuncioDelDia {
  if (t.config && t.quedan > 0)
    return {
      dibujo: "reloj",
      titulo: `${t.quedan === 1 ? "Queda" : "Quedan"} ${t.quedan} de ${t.cupo} turnos`,
      texto: `Pida el suyo en jefatura, ${horarioCorto(t.config)}.`,
    };
  return {
    dibujo: "aviso",
    titulo: "Ya no hay turnos hoy",
    texto: t.mensaje ?? mensajeDeFabrica(t),
  };
}

const horarioCorto = (c: ConfigTurnos) => `de ${horaCorta(c.abre)} a ${horaCorta(c.cierra)}`;

/** El botón del horario: «8:00 a 11:00 · quedan 7 de 20». */
export function resumenDeTurnos(t: TurnosDeHoy): string {
  if (!t.config) return "Sin horario de turnos";
  if (t.cupo === 0) return "Hoy no hay turnos";
  return t.quedan > 0
    ? `${horarioCorto(t.config).slice(3)} · quedan ${t.quedan} de ${t.cupo}`
    : `Ya no hay turnos · ${t.cupo} de ${t.cupo}`;
}

// ── Guardar el horario ────────────────────────────────────────────────────────

/** Lo que cambió en la hoja «Horario de turnos»: cada parte se guarda y choca por su lado. */
export type ParteDelHorario =
  | { que: "horario"; nuevo: DatosDelServicio; visto: Visto<DatosDelServicio>; clave: string }
  | {
      que: "dia";
      fecha: string;
      nuevo: { cupo: number | null };
      visto: Visto<{ cupo: number | null }>;
      clave: string;
    }
  | {
      que: "mensaje";
      nuevo: { mensaje: string | null };
      visto: Visto<{ mensaje: string | null }>;
      clave: string;
    };

export const LARGO_MENSAJE = 80;
const MENSAJE_CORTO = "El mensaje va de 3 a 80 letras.";

export function errorDelHorario(h: {
  config: ConfigTurnos;
  dias: Record<string, number>;
  mensaje: string;
}): string | null {
  const error = errorConfigTurnos(h.config);
  if (error) return error;
  if (Object.values(h.dias).some((n) => !Number.isInteger(n) || n < 0 || n > 500))
    return "El límite de un día va de 0 a 500.";
  const largo = h.mensaje.trim().length;
  return largo > 0 && (largo < 3 || largo > LARGO_MENSAJE) ? MENSAJE_CORTO : null;
}

export const NOMBRES_DEL_DIA: NombresDeDatos = {
  cupo: { nombre: "Turnos ese día", cambio: "El límite de ese día ya cambió" },
};
export const NOMBRES_DEL_MENSAJE: NombresDeDatos = {
  mensaje: { nombre: "Mensaje", cambio: "El mensaje ya cambió" },
};
export const escribirCupo = (_: string, valor: unknown) =>
  typeof valor === "number" ? `${valor} ${valor === 1 ? "turno" : "turnos"}` : "Los de siempre";
export const escribirMensaje = (_: string, valor: unknown) =>
  typeof valor === "string" ? valor : "El de siempre";

// ── La dirección de la tele ───────────────────────────────────────────────────

export const RUTA_TELE = "/tele";
export const esRutaTele = (ruta: string) => ruta === RUTA_TELE || ruta.startsWith(`${RUTA_TELE}/`);

export type AccionTele = "leer" | "abrir" | "cambiar";
export interface EnlaceDeLaTele {
  /** Null: todavía no hay. */
  id: string | null;
  /** Null, con `id`: se hizo con una clave que el servidor ya no tiene; hay que cambiarla. */
  url: string | null;
}
