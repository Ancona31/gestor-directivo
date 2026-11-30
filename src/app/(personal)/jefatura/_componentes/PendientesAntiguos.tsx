import {
  clases,
  EnlaceTransicion,
  Icono,
  type ColorSistema,
  type NombreIcono,
} from "@/componentes/ui";
import {
  duracionCorta,
  rutaFichaPendiente,
  textoPendiente,
  textoUmbral,
  type GrupoPendiente,
  type PendienteAntiguo,
  type PendientesAntiguos,
} from "@/lib/dominio/censo";
import { RUTA_PENDIENTES_ANTIGUOS } from "@/lib/navegacion/bloques";
import { ICONO_GRUPO, plural } from "../../_piso/formato";
import { Ir, Mosaico, TarjetaTablero } from "./piezas-tablero";

/**
 * Pendientes más antiguos del servicio (docs/decisiones/2026-11-30-historial-de-pendientes.md,
 * "alerta de 72 horas"). Tarjeta del tablero del jefe y renglones de la vista completa. Los que
 * pasan del umbral van en el color de atención del sistema (naranja: requieren acción del jefe;
 * el rojo queda para graves y riesgo), en negritas, sin animación ni insignias.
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
        {conGrupo ? <Mosaico icono={g.icono} color={g.color} /> : null}
        <span className="w-11 shrink-0 text-[0.8125rem] text-texto-secundario tabular-nums">
          {p.cama ?? "—"}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate">
            <span className="font-semibold">{texto}</span>
            <span className="text-texto-secundario"> · {p.nombre}</span>
          </span>
          <small className="block truncate text-[0.75rem] text-texto-secundario">
            {[
              p.creado_por?.nombre ? `Lo pidió ${p.creado_por.nombre}` : "Nació solo",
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
          hace {lleva}
        </span>
      </EnlaceTransicion>
    </li>
  );
}

/** Tarjeta del tablero: los N más viejos, con el conteo de los que pasan del umbral. */
export function TarjetaPendientesAntiguos({
  antiguos,
  cuantos = 5,
}: {
  antiguos: PendientesAntiguos;
  cuantos?: number;
}) {
  const a = antiguos;
  return (
    <TarjetaTablero
      titulo="Pendientes más antiguos"
      etiqueta="Pendientes más antiguos"
      ir={
        <Ir
          href={RUTA_PENDIENTES_ANTIGUOS}
          transicion="avanzar"
          etiqueta="Ver todos los pendientes antiguos"
        >
          Ver todos
        </Ir>
      }
    >
      <p
        data-conteo-alerta={a.enAlerta}
        className={clases(
          "-mt-1 px-3.5 pb-1.5 text-[0.78125rem]",
          a.enAlerta ? "font-semibold text-naranja-texto" : "text-texto-secundario",
        )}
      >
        {textoEnAlerta(a)}
      </p>
      {a.lista.length ? (
        <ul role="list" className="list-none pl-0">
          {a.lista.slice(0, cuantos).map((p) => (
            <RenglonAntiguo key={p.pendiente_id} p={p} ahora={a.generadoEn} />
          ))}
        </ul>
      ) : (
        <p className="px-3.5 pb-2 text-[0.8125rem] text-texto-secundario">
          Nada pendiente en el servicio.
        </p>
      )}
    </TarjetaTablero>
  );
}

/** Renglón del teléfono (lista "Del servicio"). */
export function RenglonTelefonoAntiguos({
  antiguos,
  clase,
}: {
  antiguos: PendientesAntiguos;
  clase: string;
}) {
  const a = antiguos;
  const masViejo = a.lista[0];
  const icono: NombreIcono = "reloj";
  const color: ColorSistema = a.enAlerta ? "naranja" : "gris";
  return (
    <li className="renglon-tablero relative">
      <EnlaceTransicion href={RUTA_PENDIENTES_ANTIGUOS} transicion="avanzar" className={clase}>
        <Mosaico icono={icono} color={color} />
        <span className="min-w-0 flex-1">
          <span className="block">Pendientes más antiguos</span>
          <small
            className={clases(
              "block truncate text-[0.75rem]",
              a.enAlerta ? "font-semibold text-naranja-texto" : "text-texto-secundario",
            )}
          >
            {masViejo
              ? `${textoEnAlerta(a)} · el más viejo hace ${duracionCorta(masViejo.nacio_en, a.generadoEn)}`
              : "Nada pendiente"}
          </small>
        </span>
        <Icono nombre="chevron-derecha" tamano={15} className="text-texto-cuaternario" />
      </EnlaceTransicion>
    </li>
  );
}

export const textoTotal = (n: number) =>
  plural(n, "pendiente sin resolver", "pendientes sin resolver");
