"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useDireccionPropia } from "@/componentes/navegacion/useDireccionPropia";
import { Aviso, Boton, clases, EstadoVacio, Icono, Pantalla } from "@/componentes/ui";
import { tituloMes } from "@/lib/dominio/quirofano/dia";
import {
  mesVecino,
  REPORTES,
  type Celda,
  type ClaveReporte,
  type Reporte,
  type ReportesDelJefe,
} from "@/lib/dominio/reportes-del-jefe";
import { RUTA_REPORTES } from "@/lib/navegacion/bloques";

/** Los cuatro reportes, a un toque: la cifra, la lista (tabla en la computadora) y el Excel con lo mismo. */
export function Reportes({
  reportes: { hoy, mes, reportes },
  inicial,
}: {
  reportes: ReportesDelJefe;
  inicial: ClaveReporte;
}) {
  const router = useRouter();
  const { poner } = useDireccionPropia();
  const [clave, setClave] = useState(inicial);
  const [cambiando, cambiarMes] = useTransition();
  const r = reportes[clave];
  const direccion = (reporte: ClaveReporte, m = mes.slice(0, 7)) =>
    `${RUTA_REPORTES}?reporte=${reporte}${m === hoy.slice(0, 7) ? "" : `&mes=${m}`}`;

  const elegir = (k: ClaveReporte) => {
    setClave(k);
    // Al recargar o volver, el mismo. No vuelve a leer: los cuatro ya están aquí.
    poner(direccion(k));
  };
  const irA = (paso: -1 | 1) =>
    cambiarMes(() => router.replace(direccion(clave, mesVecino(mes, paso)), { scroll: false }));

  return (
    <Pantalla titulo="Reportes" ancho="amplio">
      <div className="flex flex-col gap-4 pb-8">
        <div role="group" aria-label="Reporte" className="grid grid-cols-2 gap-2 lg:flex">
          {REPORTES.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={k === clave}
              onClick={() => elegir(k)}
              className="min-h-toque rounded-md bg-relleno px-1.5 py-2 text-subencabezado leading-tight text-balance font-semibold text-acento tabular-nums active:bg-relleno-fuerte aria-pressed:bg-acento-solido aria-pressed:text-sobre-acento lg:rounded-full lg:px-4"
            >
              {`${reportes[k].titulo}\u00a0${reportes[k].cuenta}`}
            </button>
          ))}
        </div>

        <section
          aria-label={r.titulo}
          aria-busy={cambiando}
          className="esquina-continua rounded-grupo bg-superficie px-4 py-4.5 sm:px-5.5"
        >
          {r.delMes ? (
            <div className="mb-3 flex items-center gap-1">
              <FlechaDeMes hacia="anterior" inactiva={cambiando} alTocar={() => irA(-1)} />
              <b aria-live="polite" className="min-w-37 text-center text-cuerpo font-semibold">
                {tituloMes(mes)}
              </b>
              <FlechaDeMes
                hacia="siguiente"
                inactiva={cambiando || mes.slice(0, 7) >= hoy.slice(0, 7)}
                alTocar={() => irA(1)}
              />
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-4">
            <b className="text-[3.375rem] leading-none font-bold tracking-tighter tabular-nums">
              {r.cuenta}
            </b>
            <p className="min-w-0 flex-1 text-titulo-3">
              {r.que}
              {r.resumen ? (
                <small className="mt-0.5 block text-subencabezado font-normal text-texto-secundario">
                  {r.resumen}
                </small>
              ) : null}
            </p>
            <BajarExcel key={`${clave}${mes}`} clave={clave} mes={r.delMes ? mes : null} />
          </div>
        </section>

        {r.cuenta ? (
          <div className={clases("transition-opacity", cambiando && "opacity-50")}>
            <EnTabla reporte={r} />
            <EnLista reporte={r} />
          </div>
        ) : (
          <EstadoVacio icono="grafica" titulo={r.vacio} />
        )}
      </div>
    </Pantalla>
  );
}

const Texto = ({ celda }: { celda: Celda }) => (
  <>
    {celda.texto}
    {celda.detalle ? (
      <small className="mt-0.5 block text-pie font-normal whitespace-nowrap text-texto-secundario">
        {celda.detalle}
      </small>
    ) : null}
  </>
);

/** Computadora: todas las columnas, las mismas del Excel. */
const EnTabla = ({ reporte: { titulo, columnas, renglones } }: { reporte: Reporte }) => (
  <div className="esquina-continua overflow-x-auto rounded-grupo bg-superficie max-lg:hidden">
    <table className="w-full border-collapse text-subencabezado">
      <caption className="sr-only">{titulo}</caption>
      <thead>
        <tr>
          {columnas.map((c) => (
            <th
              key={c.titulo}
              scope="col"
              className="px-2.5 py-3 text-left text-pie font-semibold text-texto-secundario first:pl-5 last:pr-5"
            >
              {c.titulo}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {renglones.map((x) => (
          <tr key={x.id} className="border-t border-separador align-top">
            {x.celdas.map((celda, i) => (
              <td
                key={columnas[i].titulo}
                className={clases(
                  "px-2.5 py-2.5 first:pl-5 last:pr-5",
                  columnas[i].fija ? "whitespace-nowrap" : "wrap-break-word",
                  columnas[i].fuerte && "text-encabezado font-bold tabular-nums",
                )}
              >
                <Texto celda={celda} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

/** Teléfono: la cifra, quién, qué y por qué. */
const EnLista = ({ reporte: { titulo, renglones } }: { reporte: Reporte }) => (
  <ul
    aria-label={titulo}
    className="esquina-continua divide-y divide-separador overflow-hidden rounded-grupo bg-superficie lg:hidden"
  >
    {renglones.map(({ id, corto }) => (
      <li key={id} className="flex items-start gap-3 px-4 py-3">
        <span className="w-13 flex-none pt-0.5 text-center">
          <b className="block text-titulo-2 leading-none tabular-nums">{corto.numero}</b>
          <small className="text-pie text-texto-secundario">{corto.unidad}</small>
        </span>
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <b className="block text-cuerpo font-semibold">{corto.titulo}</b>
          {corto.detalle ? (
            <small className="mt-0.5 block text-subencabezado text-texto-secundario">
              {corto.detalle}
            </small>
          ) : null}
          <small className="mt-0.5 block text-subencabezado font-medium">{corto.pie}</small>
        </div>
      </li>
    ))}
  </ul>
);

const FlechaDeMes = ({
  hacia,
  inactiva,
  alTocar,
}: {
  hacia: "anterior" | "siguiente";
  inactiva: boolean;
  alTocar: () => void;
}) => (
  <button
    type="button"
    aria-label={`Mes ${hacia}`}
    disabled={inactiva}
    onClick={alTocar}
    className="grid size-toque place-items-center rounded-full bg-relleno text-acento active:bg-relleno-fuerte disabled:opacity-35"
  >
    <Icono
      nombre="chevron-derecha"
      tamano={18}
      grosor={2.4}
      className={hacia === "anterior" ? "rotate-180" : undefined}
    />
  </button>
);

/** Baja el archivo que arma el servidor; si falla, lo dice aquí. */
function BajarExcel({ clave, mes }: { clave: ClaveReporte; mes: string | null }) {
  const [error, setError] = useState<string | null>(null);
  const [bajando, bajar] = useTransition();
  const alTocar = () =>
    bajar(async () => {
      setError(null);
      try {
        const r = await fetch(
          `/api/reportes-del-jefe/excel?reporte=${clave}${mes ? `&mes=${mes.slice(0, 7)}` : ""}`,
          { cache: "no-store" },
        );
        if (!r.ok) return setError(await r.text());
        const url = URL.createObjectURL(await r.blob());
        const a = document.createElement("a");
        a.href = url;
        a.download =
          /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ??
          `${clave}.xlsx`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } catch {
        setError("No hubo conexión. Vuelve a intentarlo.");
      }
    });
  return (
    <>
      <Boton variante="tintado" className="max-sm:w-full" cargando={bajando} onClick={alTocar}>
        Bajar en Excel
      </Boton>
      {error ? (
        <div className="w-full">
          <Aviso tono="error">{error}</Aviso>
        </div>
      ) : null}
    </>
  );
}
