"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { clases, Icono } from "@/componentes/ui";
import { lugarDelPaciente } from "@/lib/dominio/pendientes-de-hoy";
import {
  etiquetaDeGrupo,
  type GrupoDeVista,
  type VistaPendientes,
} from "@/lib/dominio/pendientes-vista";
import { useRecorrida } from "../../_piso/recien-movido";
import {
  AvanceGrupo,
  CabeceraGrupo,
  CuerpoGrupo,
  DetalleGrupo,
  EnlaceFicha,
  InsigniaGrupo,
} from "./GrupoPendientes";

/**
 * iPad: dos paneles. A la izquierda las camas (o los tipos), con su avance; a la derecha los
 * pendientes de lo elegido, con áreas táctiles grandes y «Cama anterior / siguiente» al pie.
 *
 * Riel angosto: cuando el ancho real del contenido (el `@container` de la pantalla, que ya descuenta
 * la barra lateral abierta o plegada) baja de 46rem, la columna de la izquierda no alcanzaría para
 * leer el nombre (quedaba en 4–5 letras). Ahí pasa a ser un riel de solo números de cama con su
 * color y una barrita de avance; se desplaza por dentro y el detalle gana el ancho. El nombre
 * completo va en el `aria-label` de cada cama. Desde 46rem, la lista completa con nombre y detalle.
 */
export function DosPaneles({
  grupos,
  vista,
  consulta,
  pie,
}: {
  grupos: GrupoDeVista[];
  vista: VistaPendientes;
  /** Lo que la persona filtra o busca: al cambiarlo, sí se pasa a la primera. */
  consulta: string;
  /** Debajo de la lista de la izquierda (Egresados hoy). */
  pie?: ReactNode;
}) {
  const [elegidos, setElegidos] = useState<Record<VistaPendientes, string | null>>({
    cama: null,
    tipo: null,
  });
  const lista = useRef<HTMLElement>(null);
  // La que se ve, aunque nadie la haya tocado: si sale sola (egresó, cambió de tipo), su lugar no lo toma otra.
  const [filtrada, setFiltrada] = useState(consulta);
  if (filtrada !== consulta) setFiltrada(consulta);
  const sigue = elegidos[vista] !== null && grupos.some((x) => x.clave === elegidos[vista]);
  const elegida =
    sigue || (elegidos[vista] !== null && filtrada === consulta)
      ? elegidos[vista]
      : (grupos[0]?.clave ?? null);
  if (elegida !== elegidos[vista]) setElegidos({ ...elegidos, [vista]: elegida });
  const i = grupos.findIndex((g) => g.clave === elegida);
  const g: GrupoDeVista | undefined = grupos[i];
  // «Cama anterior / siguiente» cambian de cama en su lugar si alguien más quitó o metió a la de al lado.
  const mira = `${vista} ${consulta}`;
  const claves = grupos.map((x) => x.clave).join(" ");
  const [vistas, setVistas] = useState({ mira, claves, ajeno: 0 });
  if (vistas.mira !== mira || vistas.claves !== claves)
    setVistas({ mira, claves, ajeno: vistas.ajeno + (vistas.mira === mira ? 1 : 0) });
  const cambios = { ajeno: vistas.ajeno, propio: `${mira} ${elegida}`, ocupado: false };
  const anterior = useRecorrida(grupos[i - 1]?.clave ?? "", cambios);
  const siguiente = useRecorrida(grupos[i + 1]?.clave ?? "", cambios);
  const nombre = (x: GrupoDeVista | undefined) =>
    !x ? "" : x.paciente ? `Cama ${lugarDelPaciente(x.paciente)}` : x.titulo;
  const elegir = (clave: string, arriba = false) => {
    setElegidos((e) => ({ ...e, [vista]: clave }));
    if (arriba) window.scrollTo({ top: 0 });
  };

  // La elegida a la vista dentro de la lista de la izquierda.
  useEffect(() => {
    const el = lista.current?.querySelector<HTMLElement>('[aria-current="true"]');
    el?.scrollIntoView({ block: "nearest" });
  }, [g?.clave]);

  if (!grupos.length) return null;
  return (
    <div
      className="grid grid-cols-[minmax(13rem,19rem)_minmax(0,1fr)] items-start gap-4 @max-[46rem]:grid-cols-[4.5rem_minmax(0,1fr)] @max-[46rem]:gap-3"
      data-dos-paneles=""
    >
      <nav
        ref={lista}
        aria-label={vista === "cama" ? "Camas" : "Tipos de pendiente"}
        className="sticky top-[calc(var(--zona-superior)+4rem)] flex max-h-[calc(100dvh-var(--zona-superior)-5rem)] flex-col overflow-y-auto overscroll-contain"
      >
        <p className="px-1.5 pb-1.5 text-pie text-texto-secundario @max-[46rem]:px-0 @max-[46rem]:text-center">
          {grupos.length} {vista === "cama" ? (grupos.length === 1 ? "cama" : "camas") : "tipos"}
          <span className="@max-[46rem]:hidden"> · toca para ver</span>
        </p>
        <div className="esquina-continua flex flex-col gap-0.5 rounded-grupo bg-superficie p-1.5 @max-[46rem]:gap-1 @max-[46rem]:p-1">
          {grupos.map((x) => {
            const actual = x.clave === g?.clave;
            return (
              <button
                key={x.clave}
                type="button"
                onClick={() => elegir(x.clave)}
                aria-current={actual}
                aria-label={etiquetaDeGrupo(x)}
                data-elegir-grupo={x.clave}
                className={clases(
                  "boton-resorte grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-[14px] px-2 py-2 text-left",
                  "@max-[46rem]:flex @max-[46rem]:flex-col @max-[46rem]:justify-center @max-[46rem]:gap-1.5 @max-[46rem]:px-1",
                  actual
                    ? "bg-acento-suave @max-[46rem]:shadow-[inset_0_0_0_2px_var(--color-acento)]"
                    : "hover:bg-superficie-hundida",
                )}
              >
                <InsigniaGrupo g={x} />
                <BarritaAvance g={x} />
                <span className="min-w-0 @max-[46rem]:hidden">
                  <b
                    className={clases(
                      "block truncate text-subencabezado font-semibold",
                      actual ? "text-acento" : "text-texto",
                    )}
                  >
                    {x.titulo}
                  </b>
                  <span className="block truncate text-pie text-texto-secundario @max-[46rem]:hidden">
                    <DetalleGrupo g={x} />
                  </span>
                </span>
                <span className="contents @max-[46rem]:hidden">
                  <AvanceGrupo g={x} />
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex justify-center @max-[46rem]:hidden">{pie}</div>
      </nav>

      {g ? (
        <section
          aria-label={nombre(g)}
          className="flex min-w-0 flex-col gap-3"
          data-panel-detalle=""
        >
          <div
            className="esquina-continua overflow-hidden rounded-grupo bg-superficie"
            data-grupo-hoy={g.paciente?.estanciaId ?? g.clave}
          >
            <CabeceraGrupo g={g} extra={<EnlaceFicha g={g} />} />
            <CuerpoGrupo key={g.clave} g={g} conPaciente={vista === "tipo"} />
          </div>
          <div className="flex items-center justify-between gap-3">
            {[grupos[i - 1], grupos[i + 1]].map((x, lado) =>
              x ? (
                <button
                  key={lado}
                  type="button"
                  data-cama-vecina=""
                  onClick={() =>
                    (lado === 0 ? anterior : siguiente).ajeno() || elegir(x.clave, true)
                  }
                  className={clases(
                    "boton-resorte inline-flex min-h-12 items-center gap-1 rounded-full bg-superficie px-4 text-subencabezado font-semibold text-acento shadow-[0_0_0_0.5px_var(--color-separador)]",
                    lado === 1 && "ml-auto",
                  )}
                >
                  {lado === 0 ? (
                    <Icono
                      nombre="chevron-derecha"
                      tamano={18}
                      grosor={2.4}
                      className="rotate-180"
                    />
                  ) : null}
                  {nombre(x)}
                  {lado === 1 ? <Icono nombre="chevron-derecha" tamano={18} grosor={2.4} /> : null}
                </button>
              ) : (
                <span key={lado} />
              ),
            )}
          </div>
          {/* En el riel no cabe «Egresados hoy»: va bajo el detalle. */}
          <div className="hidden justify-center @max-[46rem]:flex">{pie}</div>
        </section>
      ) : (
        <p
          role="status"
          data-panel-detalle=""
          className="esquina-continua rounded-grupo bg-superficie px-4 py-6 text-center text-subencabezado text-texto-secundario"
        >
          {vista === "cama"
            ? "Esa cama ya no tiene pendientes aquí. Escoge otra."
            : "Ya no queda ninguno de ese tipo. Escoge otro."}
        </p>
      )}
    </div>
  );
}

/** Solo en el riel: la barra de avance de la cama, sin texto (el texto va en el aria-label). */
function BarritaAvance({ g }: { g: GrupoDeVista }) {
  return (
    <span
      aria-hidden="true"
      className="hidden h-1 w-9 overflow-hidden rounded-full bg-relleno @max-[46rem]:block"
    >
      <span
        className={clases(
          "block h-full rounded-full transition-[width] duration-(--duracion-media) ease-out",
          g.completo ? "bg-verde" : "bg-acento-solido",
        )}
        style={{ width: `${g.avance.porcentaje}%` }}
      />
    </span>
  );
}
