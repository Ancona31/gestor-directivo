import { useId } from "react";
import { clases } from "@/componentes/ui";
import { formatoPesos } from "@/lib/material/contratos";
import { corta } from "@/lib/material/cotejo";
import type { EjemploExcel } from "@/lib/material/ejemplos-excel";
import { Grupo } from "./piezas";

/** Lo que cabe del texto de una celda ajena sin empujar lo demás. */
const CELDA_MAX = 24;

/**
 * Hasta tres renglones del propio archivo: «Venía así» (las celdas con su encabezado) y «Quedó así» (la
 * clave, con los ceros que puso la app subrayados y contados), y con qué se va a comparar.
 */
export function EjemplosExcel({
  ejemplos,
  sinDescripcion,
  sinPrecio,
}: {
  ejemplos: readonly EjemploExcel[];
  /** La columna falta por señalar: se dice en el renglón. */
  sinDescripcion: boolean;
  sinPrecio: boolean;
}) {
  const idTitulo = useId();
  return (
    <section aria-labelledby={idTitulo} className="flex flex-col gap-2">
      <h4
        id={idTitulo}
        className="px-1 pt-1 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase"
      >
        Así se leen tus renglones
      </h4>
      <Grupo>
        {ejemplos.length === 0 ? (
          <p className="px-4 py-4 text-subencabezado text-texto-secundario">
            Con estas columnas no sale ningún renglón con clave.
          </p>
        ) : (
          <ul role="list" className="flex list-none flex-col pl-0">
            {ejemplos.map((e) => (
              <Ejemplo
                key={e.renglon.fila}
                e={e}
                sinDescripcion={sinDescripcion}
                sinPrecio={sinPrecio}
              />
            ))}
          </ul>
        )}
      </Grupo>
      <p className="px-1 text-pie text-texto-secundario">
        Las claves se comparan con el catálogo nacional de trauma, ortopedia y columna; nada se
        guarda hasta aplicar.
      </p>
    </section>
  );
}

function Ejemplo({
  e,
  sinDescripcion,
  sinPrecio,
}: {
  e: EjemploExcel;
  sinDescripcion: boolean;
  sinPrecio: boolean;
}) {
  const { renglon } = e;
  return (
    <li className="flex flex-col gap-2 px-4 py-3 [&+&]:border-t [&+&]:border-separador">
      <span className="text-pie text-texto-secundario [overflow-wrap:anywhere]">
        Fila {renglon.fila} · hoja «{corta(e.hoja, 40)}»
      </span>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-pie text-texto-secundario">Venía así</dt>
          <dd className="flex flex-wrap gap-x-4 gap-y-1">
            {e.celdas.map((c, i) => (
              <span key={i} className="flex min-w-0 flex-col">
                <span className="text-pie text-texto-secundario [overflow-wrap:anywhere]">
                  {corta(c.encabezado, CELDA_MAX)}
                  <span className="sr-only">: </span>
                </span>
                <span className="text-cuerpo text-texto tabular-nums [overflow-wrap:anywhere]">
                  {corta(c.valor, CELDA_MAX) || "Vacía"}
                </span>
              </span>
            ))}
          </dd>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-pie text-texto-secundario">Quedó así</dt>
          <dd className="flex flex-col">
            {e.trozos ? (
              <>
                <b className="text-cuerpo text-texto tabular-nums">
                  <span className="sr-only">{renglon.clave}</span>
                  <span aria-hidden="true">
                    {e.trozos.map((t, i) => (
                      <span
                        key={i}
                        className={clases(
                          t.agregado && "text-acento underline decoration-2 underline-offset-4",
                        )}
                      >
                        {t.texto}
                      </span>
                    ))}
                  </span>
                </b>
                {e.ceros ? (
                  <span className="text-pie text-acento">
                    {e.ceros === 1 ? "Se agregó 1 cero" : `Se agregaron ${e.ceros} ceros`}
                  </span>
                ) : null}
                {e.terminacion ? (
                  <span className="text-pie text-texto-secundario">
                    «{e.terminacion}» es su terminación: con otra, es otra pieza
                  </span>
                ) : null}
              </>
            ) : (
              <b className="text-cuerpo text-naranja-texto">No es una clave válida</b>
            )}
          </dd>
        </div>
      </dl>
      <div className="flex items-start gap-3 text-subencabezado">
        <span
          className={clases(
            "min-w-0 flex-1 [overflow-wrap:anywhere]",
            sinDescripcion ? "text-naranja-texto" : "text-texto",
          )}
        >
          {sinDescripcion
            ? "Descripción sin reconocer"
            : corta(renglon.descripcion || "Sin descripción", 90)}
        </span>
        <span
          className={clases(
            "shrink-0 tabular-nums",
            sinPrecio ? "text-naranja-texto" : "text-texto",
          )}
        >
          {sinPrecio
            ? "Precio sin reconocer"
            : renglon.precio !== null
              ? formatoPesos(renglon.precio)
              : "Sin precio"}
        </span>
      </div>
    </li>
  );
}
