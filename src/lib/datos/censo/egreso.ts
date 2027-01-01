/**
 * Lo que necesita el egreso de un paciente (servidor): lo mismo para su página y para abrirlo sobre la ficha (1475).
 */
import {
  leerCensoDelDia,
  leerServiciosInterconsulta,
  type CensoDeAlgunos,
  type PacienteSuelto,
} from "@/lib/datos/censo";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerCirugiasDelEgreso, type LoDeSuCirugia } from "@/lib/datos/censo/egreso-con-cirugia";
import { leerVigente } from "@/lib/datos/censo/vigente";
import { losQueEsperanSuFoto } from "@/lib/datos/censo/estudios-de-imagen";
import {
  camaAjena,
  dondeEspera,
  esPiezaDelProtocolo,
  formatoDiagnostico,
  fueraSinCama,
  motivoPorCorregir,
  protocoloPendiente,
  type FilaCenso,
  type Vigente,
} from "@/lib/dominio/censo";
import { marcaDeSerie } from "@/lib/dominio/pendientes-recurrentes";
import {
  salePeseAlPrioritario,
  TIPOS_EGRESO_INICIAL,
  type ContextoEgreso,
  type IdentidadSalida,
  type PacienteSalida,
  type TipoEgresoInicial,
} from "@/lib/dominio/censo/salidas";

/** Catálogo de interconsultas; si falla o está vacío, el embudo usa los de fábrica. */
export async function serviciosDe(cliente: ClienteSupabase) {
  try {
    return await leerServiciosInterconsulta(cliente);
  } catch {
    return [];
  }
}

export function identidad(f: FilaCenso): IdentidadSalida {
  return {
    estanciaId: f.estancia_id,
    nombre: f.paciente.nombre,
    cama: f.cama,
    camaAjena: camaAjena(f),
    fueraSinCama: fueraSinCama(f) ? (f.fuera?.cama_liberada ?? "") : null,
    espera: f.espera_cama
      ? {
          lugar: dondeEspera(f.espera_cama),
          desde: f.espera_cama.desde,
          aproximada: f.espera_cama.aproximada ?? false,
        }
      : null,
    diagnostico: formatoDiagnostico(f.diagnostico),
  };
}

/** Lo mínimo del paciente que ven todos los embudos, con el espacio de borradores de quien captura. */
export function pacienteDeSalida(f: PacienteSuelto, personalId: string | null): PacienteSalida {
  return {
    ...identidad(f),
    estado: f.estadoEfectivo,
    estadoMotivo: f.estado_motivo,
    motivo: motivoPorCorregir(f),
    estadoVisto: { estado: f.estado, motivo: f.estado_motivo ?? null },
    graveVisto: { grave: f.grave === true, motivo: f.grave_motivo ?? null },
    espacio: `salidas:${personalId ?? "jefe"}`,
    protocoloPendiente: protocoloPendiente(f),
    // Entrega 6: una revaloración espera a que mejore → «Ya está en condiciones de revalorar».
    esperaCondiciones: f.pendientes.some((x) => x.tipo === "en_condiciones")
      ? "Se reabre la valoración: falta mandar la revaloración"
      : null,
    // Ángel, 4 dic: «Ya puede irse» con pendientes vivos los muestra en lugar de guardarse.
    pendientesVivos: f.pendientes.flatMap((x, i) =>
      esPiezaDelProtocolo(x.tipo, f.operado) || marcaDeSerie(x.datos)
        ? []
        : [f.pendientesTexto[i] ?? x.descripcion ?? x.tipo],
    ),
  };
}

/** Con qué se abre: `?tipo=`, `?servicio=` y `?se_fue=1` de su dirección. */
export interface PedidoDeEgreso {
  /** «Alta voluntaria» del menú «Más» (o «se va sin operarse»): el egreso con ese tipo ya elegido. */
  tipoInicial: TipoEgresoInicial | null;
  /** «Pasa a su cargo» (otro servicio, 0556): el egreso por cambio de servicio, con su servicio. */
  servicioInicial: string | null;
  /** «Ya se fue» de una alta demorada guardada (p20): la ambulancia ya estuvo, no se pregunta. */
  yaSeFue: boolean;
}
export const pedidoDeEgreso = (b: Record<string, unknown> | undefined): PedidoDeEgreso => ({
  tipoInicial: TIPOS_EGRESO_INICIAL.find((t) => t === b?.tipo) ?? null,
  servicioInicial:
    typeof b?.servicio === "string" && b.servicio.trim() ? b.servicio.trim().slice(0, 100) : null,
  yaSeFue: b?.se_fue === "1",
});

export type DatosDelEgreso = { contexto: ContextoEgreso } & LoDeSuCirugia;
/** Un prioritario del jefe sigue abierto: no sale. `sinSuFoto`: los que se pidieron con foto y aún no la tienen. */
export interface BloqueoDelEgreso {
  bloqueo: { prioritarios: string[]; sinSuFoto: string[] };
}
/** Lo que se abre sobre la ficha (`/api/censo/egreso`). */
export type EgresoSobreLaFicha = DatosDelEgreso & { p: PacienteSalida; ahora: Vigente | null };

export async function leerEgreso(
  cliente: ClienteSupabase,
  censo: Pick<CensoDeAlgunos, "config">,
  f: PacienteSuelto,
  { tipoInicial, servicioInicial, yaSeFue }: PedidoDeEgreso,
): Promise<DatosDelEgreso | BloqueoDelEgreso> {
  const texto = (x: (typeof f.pendientes)[number], i: number) =>
    f.pendientesTexto[i] ?? x.descripcion ?? x.tipo;
  // «Con foto» y sin ella (1315): se dice en la hoja, y en el prioritario, por qué sigue abierto.
  const sinSuFoto = await losQueEsperanSuFoto(cliente, f.pendientes);
  const prioritarios = f.pendientes.flatMap((x, i) => (x.prioritario ? [texto(x, i)] : []));
  if (prioritarios.length && !salePeseAlPrioritario(tipoInicial))
    return {
      bloqueo: {
        prioritarios,
        sinSuFoto: f.pendientes.flatMap((x, i) =>
          x.prioritario && sinSuFoto.has(x.id) ? [texto(x, i)] : [],
        ),
      },
    };
  const { cirugias, previsto } = await leerCirugiasDelEgreso(cliente, f.estancia_id);
  return {
    cirugias,
    previsto,
    contexto: {
      estado: f.estadoEfectivo,
      ambulanciaSugerida: f.ambulanciaSugerida,
      diagnostico: formatoDiagnostico(f.diagnostico),
      unidadesDestino: censo.config.unidades_destino,
      ingresoEn: f.ingreso_en,
      // La vuelta de un pendiente que se repite (0599) no se decide: termina con el egreso
      // (salvo que el jefe la haya marcado prioritaria, que sigue mandando).
      pendientes: f.pendientes.flatMap((x, i) =>
        marcaDeSerie(x.datos) && !x.prioritario
          ? []
          : [
              {
                id: x.id,
                texto: texto(x, i),
                protocolo: esPiezaDelProtocolo(x.tipo, f.operado),
                prioritario: !!x.prioritario,
                sinSuFoto: sinSuFoto.has(x.id),
              },
            ],
      ),
      protocoloPendiente: protocoloPendiente(f),
      tipoInicial,
      // Pasa a otro servicio: el del manejo conjunto si lo hay; su cama de ahora.
      servicioInicial: servicioInicial ?? f.manejo_conjunto?.servicio ?? null,
      servicios:
        tipoInicial === "cambio_servicio" || cirugias.length
          ? await serviciosDe(cliente)
          : undefined,
      camaActual: f.cama,
      yaSeFue,
      ambulanciaPedida: previsto !== null,
    },
  };
}

/** Todo lo que se abre sobre la ficha; null si ya no está en el censo o si algo no lo deja salir. */
export async function leerEgresoSobreLaFicha(
  cliente: ClienteSupabase,
  estanciaId: string,
  personalId: string | null,
  pedido: PedidoDeEgreso,
): Promise<EgresoSobreLaFicha | null> {
  // Antes que el censo: si algo cambia entre las dos lecturas, se avisa de más y no de menos.
  const ahora = await leerVigente(cliente, estanciaId, null);
  const censo = await leerCensoDelDia(cliente, new Date(), { estancias: [estanciaId] });
  const f = censo.pacientes.find((x) => x.estancia_id === estanciaId);
  const e = f ? await leerEgreso(cliente, censo, f, pedido) : null;
  return f && e && !("bloqueo" in e) ? { ...e, ahora, p: pacienteDeSalida(f, personalId) } : null;
}
