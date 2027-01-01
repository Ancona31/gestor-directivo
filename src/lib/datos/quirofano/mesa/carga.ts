/**
 * Todo lo que pinta la pantalla de la mesa de la colegiada (P1) de una vez, con el cliente de la
 * sesión: la semana (o el día) que se pide, la cola de quien mira, su bandeja, el mes si se ve el
 * mes y la huella de Quirófano en vivo (leída ANTES que los datos). La unidad y el rol los pone la
 * base; aquí solo se elige qué semana abrir. Nulo para quien no ve la colegiada.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerEstadoColegiada } from "@/lib/datos/quirofano/colegiada";
import { huellaDeLoLeido } from "@/lib/datos/en-vivo";
import { leerHuellaDeQuirofano } from "@/lib/datos/quirofano/en-vivo";
import { diaSemana, esFecha, inicioDeMes, lunesDe, sumarDias } from "@/lib/dominio/quirofano/dia";
import type {
  AvisoMesa,
  BandejaMesa,
  DiaMes,
  ItemCola,
  LecturaMesa,
} from "@/lib/dominio/quirofano/mesa/tipos";
import type { LecturaCirugias } from "@/lib/dominio/quirofano/mesa/cirugias";
import type { LecturaOficial } from "@/lib/dominio/quirofano/mesa/oficial";
import { leerAvisosMesa } from "./avisos";
import { leerOficial } from "./oficial";
import {
  leerBandejaMesa,
  leerCirugiasMesa,
  leerColaMesa,
  leerMesaMes,
  leerMesaSemana,
} from "./lecturas";

export type VistaMesa = "semana" | "dia" | "mes" | "todos" | "compromisos";
export const VISTAS_MESA: readonly VistaMesa[] = ["semana", "dia", "mes", "todos", "compromisos"];

export interface PedidoMesa {
  vista?: string | null;
  /** Cualquier día de la semana que se quiere ver («AAAA-MM-DD»). */
  semana?: string | null;
  /** El día abierto en la vista Día. */
  dia?: string | null;
  /** Cualquier día del mes que se quiere ver en la vista Mes. */
  mes?: string | null;
}

export interface CargaMesa {
  lectura: LecturaMesa;
  cola: ItemCola[];
  bandeja: BandejaMesa;
  /** Los avisos sin leer de quien mira. */
  avisos: AvisoMesa[];
  /** La programación oficial que toca, solo a moderadores (la franja «Liberar la de mañana»). */
  oficial: LecturaOficial | null;
  /**
   * «Todas las cirugías» de esa semana, leídas a la vez que la mesa pero SIN esperarlas: la mesa se
   * pinta y la lista llega detrás, así que al tocarla ya está. Quién ve qué lo decide la base (el
   * moderador, todos los servicios; un jefe, el suyo). null: quien mira no tiene esa lista.
   */
  cirugias: Promise<LecturaCirugias | null> | null;
  /** Solo en la vista Mes. */
  mes: DiaMes[] | null;
  /** Primer día del mes que se ve (vista Mes). */
  mesInicio: string;
  vista: VistaMesa;
  dia: string;
  hoy: string;
  /** Zona horaria de la unidad (la manda la base). */
  zona: string | null;
  huella: string | null;
  /** El rango que vigila la huella en vivo. */
  desde: string;
  hasta: string;
}

const BANDEJA_VACIA: BandejaMesa = { porAutorizar: [], mePiden: [], propuestas: [] };

/**
 * La semana con que abre: la que se pidió; si no, la que reparte la colegiada vigente (si aún no
 * terminó); si no, la de hoy (en domingo, la que empieza mañana).
 */
export function semanaInicial(
  pedida: string | null | undefined,
  hoy: string,
  vigente: { desde: string; hasta: string } | null,
): string {
  if (pedida && esFecha(pedida)) return lunesDe(pedida);
  if (vigente && vigente.hasta >= hoy) return lunesDe(vigente.desde > hoy ? vigente.desde : hoy);
  return lunesDe(diaSemana(hoy) === 0 ? sumarDias(hoy, 1) : hoy);
}

export async function cargarMesa(
  cliente: ClienteSupabase,
  pedido: PedidoMesa,
): Promise<CargaMesa | null> {
  const estado = await leerEstadoColegiada(cliente).catch(() => null);
  if (!estado || !estado.estrenado) return null;
  const hoy = estado.hoy;
  const vista: VistaMesa = VISTAS_MESA.includes(pedido.vista as VistaMesa)
    ? (pedido.vista as VistaMesa)
    : "semana";
  const lunes = semanaInicial(pedido.semana ?? pedido.dia, hoy, estado.vigente);
  const dia =
    pedido.dia && esFecha(pedido.dia) && lunesDe(pedido.dia) === lunes
      ? pedido.dia
      : hoy >= lunes && hoy <= sumarDias(lunes, 6)
        ? hoy
        : lunes;
  const mesInicio = inicioDeMes(pedido.mes && esFecha(pedido.mes) ? pedido.mes : dia);
  const desde = vista === "mes" ? lunesDe(mesInicio) : lunes;
  const hasta = vista === "mes" ? sumarDias(desde, 41) : sumarDias(lunes, 6);
  const huella = await leerHuellaDeQuirofano(cliente, desde, hasta);
  const cirugias =
    estado.moderador || estado.servicioHospitalId
      ? leerCirugiasMesa(cliente, { lunes }).catch(() => null)
      : null;
  const [lectura, cola, bandeja, avisos, oficial, mes] = await Promise.all([
    leerMesaSemana(cliente, { lunes }),
    leerColaMesa(cliente, {}).catch(() => [] as ItemCola[]),
    leerBandejaMesa(cliente).catch(() => BANDEJA_VACIA),
    leerAvisosMesa(cliente).catch(() => [] as AvisoMesa[]),
    estado.moderador ? leerOficial(cliente).catch(() => null) : null,
    vista === "mes" ? leerMesaMes(cliente, { mes: mesInicio }) : Promise.resolve(null),
  ]);
  if (!lectura) return null;
  return {
    lectura,
    cola,
    bandeja,
    avisos,
    oficial,
    cirugias,
    mes,
    mesInicio,
    vista,
    dia,
    hoy,
    zona: estado.zona || null,
    huella: huellaDeLoLeido(cliente, huella),
    desde,
    hasta,
  };
}
