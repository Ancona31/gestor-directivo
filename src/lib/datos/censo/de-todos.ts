/**
 * Lo que solo es cierto con todos los pacientes del servicio: su número, con quién comparten cama, los
 * contadores, los graves y las cirugías del día previo. Lo usan la lectura completa y la pantalla que junta
 * un renglón nuevo con los que ya tenía (`renglones.ts`), para que digan siempre lo mismo.
 */
import {
  camasCompartidas,
  contadoresEncabezado,
  sugerirHbPosquirurgica,
} from "@/lib/dominio/censo";
import type { CensoDelDia, CensoDelServicio, Contado, PacienteSuelto } from "./lectura";

/** `pacientes`: todos los del servicio, en el orden de la base. */
export function censoDeTodos(
  servicio: CensoDelServicio,
  contado: Contado,
  pacientes: readonly PacienteSuelto[],
  ahora: Date,
): CensoDelDia {
  const { config } = servicio;
  const comparten = camasCompartidas(pacientes, contado.camas_por_aclarar ?? {});
  const porEstancia = new Map(pacientes.map((p) => [p.estancia_id, p]));
  const base = contado.contadores_base;
  return {
    ...servicio,
    contadores: contadoresEncabezado(
      pacientes,
      {
        ingresos: base.ingresos,
        egresos: base.egresos,
        cirugiasRealizadas: base.cirugias_realizadas,
      },
      contado.ocupacion ?? null,
      ahora,
      config,
    ),
    pacientes: pacientes.map((p, i) => ({
      ...p,
      numero: i + 1,
      comparteCama: comparten.get(p.estancia_id) ?? null,
    })),
    graves: pacientes.filter((p) => p.grave).map((p) => p.estancia_id),
    cirugiasDiaPrevio: contado.cirugias_dia_previo.map((cx) => {
      const p = cx.estancia_id ? porEstancia.get(cx.estancia_id) : undefined;
      return {
        ...cx,
        sugerirHbPosquirurgica: p
          ? sugerirHbPosquirurgica(
              {
                sangradoMl: cx.sangrado_ml,
                mayor: cx.mayor ?? false,
                fin: cx.salida_quirofano ?? cx.entrada_quirofano,
              },
              p.labs,
              config,
            )
          : false,
      };
    }),
  };
}
