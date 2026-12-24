import { clases, EnlaceTransicion, IconoRecuadro } from "@/componentes/ui";
import {
  faltaDelPrimerTiempo,
  detalleHilo,
  detalleSolicitud,
  enEsperaDelHilo,
  duracionCorta,
  haceCuanto,
  rutaFichaPendiente,
  pasoDe,
  textoPendiente,
  textoUmbral,
  type GrupoPendiente,
  type PendienteAntiguo,
  type PendientesAntiguos,
} from "@/lib/dominio/censo";
import { TextoCama } from "@/componentes/censo/TextoCama";
import { ICONO_GRUPO, plural } from "./formato";

/**
 * Pendientes más antiguos del servicio (docs/decisiones/2026-11-30-historial-de-pendientes.md,
 * "alerta de 72 horas"). Desde el 2 dic (punto 31) viven en Resumen de piso, para todo el personal:
 * el renglón junto a los pendientes por tipo y la vista completa (/hoy/pendientes). Los que pasan
 * del umbral van en el color de atención del sistema (naranja: piden acción; el rojo queda para
 * graves y riesgo), en negritas, sin animación ni insignias.
 */

/** "3 con más de 72 h" · "Ninguno con más de 72 h". */
export function textoEnAlerta(a: Pick<PendientesAntiguos, "enAlerta" | "umbralHoras">): string {
  return a.enAlerta
    ? `${a.enAlerta} con más de ${textoUmbral(a.umbralHoras)}`
    : `Ninguno con más de ${textoUmbral(a.umbralHoras)}`;
}

/** Renglón: cama, paciente y pendiente; abajo quién lo pidió; a la derecha cuánto lleva. */
export function RenglonAntiguo({
  p,
  ahora,
  conGrupo = false,
}: {
  p: PendienteAntiguo;
  ahora: string;
  /** Mosaico del tipo a la izquierda (vista completa). */
  conGrupo?: boolean;
}) {
  const texto = textoPendiente(p);
  const lleva = duracionCorta(p.nacio_en, ahora);
  const hace = haceCuanto(p.nacio_en, ahora);
  const g = ICONO_GRUPO[p.grupo as GrupoPendiente] ?? ICONO_GRUPO.otros;
  const enProceso =
    Date.parse(p.nacio_en) - Date.parse(p.proceso_desde) >= 60_000
      ? `en proceso desde hace ${duracionCorta(p.proceso_desde, ahora)}`
      : null;
  return (
    <li
      className="renglon-tablero relative [--sangria:14px]"
      data-pendiente-antiguo={p.pendiente_id}
    >
      <EnlaceTransicion
        href={rutaFichaPendiente(p)}
        transicion="avanzar"
        aria-label={`${texto}, ${p.cama ? `cama ${p.cama}` : "sin cama"}, ${p.nombre}. Lleva ${lleva}${p.alerta ? ", pasa del umbral" : ""}.`}
        className="flex min-h-11 w-full items-center gap-2.5 px-3.5 py-[6px] text-[0.875rem] text-texto active:bg-relleno [@media(hover:hover)]:hover:bg-relleno-suave"
      >
        {conGrupo ? (
          <IconoRecuadro
            icono={g.icono}
            color={g.color}
            className="size-5! rounded-[6px]! [&_svg]:size-3"
          />
        ) : null}
        <TextoCama
          cama={p.cama ?? "—"}
          className="w-11 shrink-0 text-texto-secundario tabular-nums"
          tamanos={{ normal: "text-[0.8125rem]", media: "text-[11px]", chica: "text-[9.5px]" }}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{texto}</span>
          <small className="block truncate text-[0.75rem] text-texto-secundario">
            {[
              p.nombre,
              // Su tiempo (0401): «Falta pedir» o «Solicitud impresa · folio … · R2 Tun».
              // En espera de su hilo (0462), qué dijo el valorador: no «falta pedir».
              pasoDe(p) === "pedir"
                ? faltaDelPrimerTiempo(p)
                : p.solicitud
                  ? detalleSolicitud(p.solicitud, p.tipo)
                  : p.hilo && enEsperaDelHilo(p.hilo)
                    ? detalleHilo(p.hilo)
                    : null,
              p.creado_por?.nombre ? `Lo pidió ${p.creado_por.nombre}` : "Automático",
              p.del_jefe ? "Del jefe" : null,
              enProceso,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </span>
        <span
          data-alerta={p.alerta ? "" : undefined}
          className={clases(
            "shrink-0 text-right text-[0.8125rem] whitespace-nowrap tabular-nums",
            p.alerta ? "font-bold text-naranja-texto" : "text-texto-secundario",
          )}
        >
          {hace}
        </span>
      </EnlaceTransicion>
    </li>
  );
}

export const textoTotal = (n: number) =>
  plural(n, "pendiente sin resolver", "pendientes sin resolver");
