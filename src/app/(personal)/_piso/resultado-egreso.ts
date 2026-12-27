/**
 * Lo que quedó al egresar a quien tenía cirugía programada, y al deshacerlo (1461). Vive fuera de las pantallas, como la barra
 * «Sigue»: el embudo guarda, regresa a donde estaba la persona y la tarjeta se abre ahí.
 */
import { useSyncExternalStore } from "react";
import type { ColorSistema, NombreIcono } from "@/componentes/ui";
import type { LoQueRegreso, RenglonCirugia } from "@/lib/dominio/censo/egreso-con-cirugia";

export interface EgresadoSinCirugia {
  tipo: "egresado";
  /** Qué deshace «Deshacer»: un egreso, o un registro retirado o anulado (1479). */
  deshace: "egreso" | "registro";
  /** Hasta cuándo se puede deshacer; null si quien lo hizo no puede. */
  plazo: string | null;
  estanciaId: string;
  paciente: string;
  /** La que tenía, y si es de otro servicio: para decir si al deshacer la perdió. */
  cama: string | null;
  camaAjena: boolean;
  titulo: string;
  detalle: string | null;
  icono: NombreIcono;
  color: ColorSistema;
  seCancelo: RenglonCirugia[];
  /** La de consulta externa, que no se canceló (1479). */
  conserva?: string | null;
  /** Cuál egreso o registro se deshace; null si no se sabe o no puede. */
  egreso: string | null;
  /** Material que el proveedor ya había confirmado. */
  confirmados: readonly string[];
}

export interface DeRegreso {
  tipo: "regreso";
  paciente: string;
  cama: string | null;
  /** Su cama, si ya la ocupa otro. */
  perdida: string | null;
  cirugia: LoQueRegreso | null;
}

export type ResultadoDeEgreso = EgresadoSinCirugia | DeRegreso;

let actual: ResultadoDeEgreso | null = null;
const oyentes = new Set<() => void>();

export function mostrarResultado(r: ResultadoDeEgreso | null) {
  actual = r;
  oyentes.forEach((f) => f());
}

export function useResultadoDeEgreso(): ResultadoDeEgreso | null {
  return useSyncExternalStore(
    (f) => {
      oyentes.add(f);
      return () => oyentes.delete(f);
    },
    () => actual,
    () => null,
  );
}
