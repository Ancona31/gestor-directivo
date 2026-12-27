/**
 * Lectura del Calendario del servicio: la agenda (1409) y, del tablero de Quirófano, las cirugías y
 * los festivos. El servicio sale de la sesión. De cada cirugía pasa solo lo que se enseña: el nombre
 * del paciente y lo clínico se quedan en el servidor.
 */
import type { Calendario, CirugiaCalendario } from "@/lib/dominio/agenda-calendario";
import type { CirugiaBd } from "@/lib/dominio/quirofano/tablero/adaptador";
import { leerAgenda, leerDeFuera } from "./agenda";
import type { ClienteSupabase } from "./cookies";
import { leerTableroServicio } from "./quirofano/programacion";

function cirugiaDelCalendario(c: CirugiaBd): CirugiaCalendario {
  return {
    id: c.id,
    cirugiaId: c.cirugia_id,
    dia: c.fecha,
    inicio: c.inicio_min,
    duracion: c.duracion_min,
    sala: c.sala,
    salaPropia: c.sala_propia,
    estado: c.estado,
    cirujanoId: c.cirujano_id,
    cirujano: c.cirujano,
    procedimiento: c.procedimiento,
    referencia: c.cama
      ? `Cama ${c.cama}`
      : c.origen === "externa"
        ? "Consulta externa"
        : c.origen === "urgencia"
          ? "Urgencia"
          : "Piso",
  };
}

/** El calendario de un periodo (hasta 62 días); nulo si no se pudo leer la agenda. */
export async function leerCalendario(
  cliente: ClienteSupabase,
  desde: string,
  hasta: string,
): Promise<Calendario | null> {
  const [agenda, tablero, deFuera] = await Promise.all([
    leerAgenda(cliente, desde, hasta),
    leerTableroServicio(cliente, desde, hasta).catch(() => null),
    leerDeFuera(cliente),
  ]);
  if (!agenda) return null;
  return {
    agenda,
    deFuera: deFuera ?? [],
    quirofano: tablero && {
      // El tablero trae un día de más a cada lado.
      cirugias: tablero.cirugias
        .filter((c) => c.fecha >= desde && c.fecha <= hasta)
        .map(cirugiaDelCalendario),
      festivos: tablero.festivos,
      salas: tablero.salas.map((s) => s.nombre),
    },
  };
}
