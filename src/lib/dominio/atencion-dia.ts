/**
 * «Pacientes» de un vistazo: cómo van los turnos de hoy, cuándo son los que siguen y quién está listo para operarse y no
 * tiene fecha (docs/especificacion/atencion-a-pacientes.md §5). Puro.
 */
import {
  diaCompleto,
  horarioCorto,
  proximoDia,
  sinTurnosHoy,
  type Atencion,
  type TurnoAfuera,
} from "./atencion";
import { diasEntre } from "./guardias";
import type { FilaColaExterna } from "./quirofano/solicitud-externa";
import type { PacientePisoBd } from "./quirofano/tablero/adaptador";

export type EstadoDeCasilla = "paso" | "no_llego" | "contigo" | "espera" | "extra" | "libre";
export interface CasillaDelDia {
  numero: number;
  estado: EstadoDeCasilla;
  turno: TurnoAfuera | null;
}

/** Con un límite muy grande, los libres del final no se dibujan; cuántos son se dice aparte. */
const A_LA_VISTA = 60;

const estadoDe = (t: TurnoAfuera): EstadoDeCasilla =>
  t.cierre ?? (t.llamado ? "contigo" : t.fueraDeCupo ? "extra" : "espera");

/** Un lugar por turno: los dados, en su orden, y después los que quedan. */
export function casillasDelDia(
  a: Pick<Atencion, "turnos" | "pasaron" | "quedan" | "siguiente">,
): CasillaDelDia[] {
  const dados = [...a.pasaron, ...a.turnos]
    .sort((x, y) => x.numero - y.numero)
    .map((turno) => ({ numero: turno.numero, estado: estadoDe(turno), turno }));
  const primero = Math.max(a.siguiente, (dados.at(-1)?.numero ?? 0) + 1);
  const libres = Math.max(0, Math.min(a.quedan, A_LA_VISTA - dados.length));
  return [
    ...dados,
    ...Array.from({ length: libres }, (_, i) => ({
      numero: primero + i,
      estado: "libre" as const,
      turno: null,
    })),
  ];
}

const NOMBRES: Record<EstadoDeCasilla, (n: number) => string> = {
  paso: (n) => (n === 1 ? "ya pasó" : "ya pasaron"),
  no_llego: (n) => (n === 1 ? "no llegó" : "no llegaron"),
  contigo: () => "contigo",
  espera: (n) => (n === 1 ? "espera" : "esperan"),
  extra: () => "fuera de cupo",
  libre: (n) => (n === 1 ? "libre" : "libres"),
};
export const nombreDeCasilla = (e: EstadoDeCasilla) => NOMBRES[e](1);

/** Cuántos hay de cada uno: «2 ya pasaron», «1 no llegó». Los que no hay, no salen. */
export function cuentaDelDia(
  a: Pick<Atencion, "turnos" | "pasaron" | "quedan">,
): { estado: EstadoDeCasilla; texto: string }[] {
  const dados = [...a.pasaron, ...a.turnos].map(estadoDe);
  return (Object.keys(NOMBRES) as EstadoDeCasilla[]).flatMap((estado) => {
    const n = estado === "libre" ? a.quedan : dados.filter((e) => e === estado).length;
    return n > 0 ? [{ estado, texto: `${n} ${NOMBRES[estado](n)}` }] : [];
  });
}

export const esperanAfuera = (a: Pick<Atencion, "turnos">) =>
  a.turnos.filter((t) => !t.llamado).length;

/** «Hay 2 turnos de personas sin expediente aquí»; null, ninguno de los que esperan. */
export function avisoSinExpediente(a: Pick<Atencion, "turnos">): string | null {
  const n = a.turnos.filter((t) => t.sinExpediente).length;
  if (!n) return null;
  return n === 1
    ? "Hay 1 turno de una persona sin expediente aquí"
    : `Hay ${n} turnos de personas sin expediente aquí`;
}

/** Lo de arriba de la tarjeta. `lugares` null: no hay número que enseñar. */
export function comoVaElDia(a: Atencion): {
  lugares: number | null;
  titulo: string;
  detalle: string;
} {
  const esperan = esperanAfuera(a);
  if (!a.config) return { lugares: null, titulo: "Sin horario de turnos", detalle: "" };
  const horario = `Se dan ${horarioCorto(a.config)}.`;
  const no = sinTurnosHoy(a);
  if (no)
    return {
      lugares: null,
      titulo: no === "Ya no hay turnos hoy" ? "Ya no hay lugares hoy" : no,
      detalle: esperan
        ? `${esperan === 1 ? "Falta 1" : `Faltan ${esperan}`} por pasar.`
        : a.dados
          ? "Nadie espera."
          : "",
    };
  return {
    lugares: a.quedan,
    titulo: `${a.quedan === 1 ? "lugar libre" : "lugares libres"} de ${a.cupo}`,
    detalle: esperan ? horario : `Nadie espera. ${horario}`,
  };
}

/** «Mañana, jueves 31: de 8:00 a 11:00, 20 lugares.»; null, sin horario o no hay ninguno cerca. */
export function siguienteDia(a: Atencion): string | null {
  const dia = proximoDia(a);
  if (!a.config || !dia) return null;
  const { fecha, faltan } = dia;
  const largo = diaCompleto(fecha);
  const corto = faltan < 7 ? largo.replace(/ de .*/, "") : largo;
  const cual = faltan === 1 ? `Mañana, ${corto.charAt(0).toLowerCase()}${corto.slice(1)}` : corto;
  const cupo = a.dias[fecha] ?? a.config.cupo;
  return `${cual}: ${horarioCorto(a.config)}, ${cupo} ${cupo === 1 ? "lugar" : "lugares"}.`;
}

/** Está en la lista de espera de Quirófano y no le falta nada. */
export interface Listo {
  /** Con lo que se programa: la estancia o la cirugía. */
  id: string;
  nombre: string;
  dias: number;
  /** «Piso, cama 7» o «Consulta externa». */
  de: string;
}

/**
 * Los que ya se pueden programar, primero quien lleva más días. Fuera los detenidos, los que pasan con el protocolo
 * incompleto o laboratorios alterados, los de estudios vencidos y los que no tienen pedido su material; y los que ya salen arriba en la lista.
 */
export function listosSinFecha(
  piso: readonly PacientePisoBd[],
  externa: readonly FilaColaExterna[],
  a: Pick<Atencion, "hoy" | "turnos" | "casa" | "suspendidos">,
): Listo[] {
  const yaSalen = new Set(
    [...a.turnos.map((t) => t.caso), ...a.casa, ...a.suspendidos].flatMap((c) =>
      c?.cirugia?.id ? [c.cirugia.id] : [],
    ),
  );
  return [
    ...piso
      .filter((p) => !p.detenido && !p.sin_protocolo && !p.labs_alterados)
      .filter((p) => !yaSalen.has(p.estancia_id) && !yaSalen.has(p.cirugia_id ?? ""))
      .map((p) => ({
        id: p.estancia_id,
        nombre: p.paciente,
        dias: p.dias_estancia,
        de: p.cama ? `Piso, cama ${p.cama}` : "Piso",
      })),
    ...externa
      .filter((f) => f.vence_en_dias > 0 && !(f.requiere_material && !f.material_estado))
      .filter((f) => !yaSalen.has(f.id))
      .map((f) => ({
        id: f.id,
        nombre: f.paciente,
        dias: Math.max(0, diasEntre(f.enviada_el, a.hoy)),
        de: "Consulta externa",
      })),
  ].sort((x, y) => y.dias - x.dias || x.nombre.localeCompare(y.nombre, "es"));
}
