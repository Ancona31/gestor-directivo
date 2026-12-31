"use client";

import { useEffect, useRef, useState } from "react";
import { clases, EnlaceTransicion, Icono, type NombreIcono } from "@/componentes/ui";
import { useVisible } from "@/componentes/censo/fotos/imagenes";
import { useMiniatura } from "@/componentes/censo/fotos/useMiniatura";
import { VisorFotos } from "@/componentes/censo/fotos/Galeria";
import type { Adjunto, SolicitudPendiente } from "@/lib/dominio/censo";
import { cuadrosDeFotos } from "@/lib/dominio/evolucion-fotos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { fotosDelPendienteAccion } from "../../_piso/acciones-adjuntos";
import { BotonesNoSalio, NoSalioLaHoja } from "../../_piso/formatos/HojaRecienImpresa";
import { usePiso } from "../../_piso/contexto";
import { soloLeer } from "@/lib/navegacion/fila";

/** Lo que hace el círculo, y el primer botón de la tarjeta abierta: lo mismo, con el mismo nombre. */
export interface PasoDePendiente {
  /** «Completar», «Imprimir», «Capturar»… */
  verbo: string;
  /** El de adentro del círculo; sin él, el círculo vacío que se palomea. */
  icono?: NombreIcono;
  href?: string;
  transicion?: "avanzar" | "presentar";
  /** Marca para las pruebas: a dónde lleva. */
  marca: "completar" | "resolver" | "embudo" | "ficha";
  alTocar?: () => void;
}

const BOTON =
  "boton-resorte inline-flex min-h-toque min-w-0 items-center justify-center gap-1.5 rounded-[0.875rem] px-1.5 whitespace-nowrap text-subencabezado font-semibold";
const GRIS = "flex-[1_1_auto] bg-relleno text-acento";

/**
 * La tarjeta de un pendiente, abierta ahí mismo (maqueta aprobada, 26 dic: opción A): sus fotos y tres
 * botones: Completar (o Imprimir, o Capturar) · Foto · Asignar.
 */
export function PanelDePendiente({
  id,
  pendienteId,
  texto,
  fotos,
  paso,
  alFoto,
  alAsignar,
  mas,
  compacto,
  solicitud,
  recien = false,
  alNoSalio,
}: {
  id: string;
  pendienteId: string;
  texto: string;
  /** Cuántas tiene, según la lista. */
  fotos: number;
  paso: PasoDePendiente | null;
  /** Abre la cámara (en el toque: el navegador lo exige). */
  alFoto?: () => void;
  /** Solo a quien asigna: el jefe y el médico de base. */
  alAsignar?: () => void;
  /** Lo menos común, discreto: la galería y la nota. */
  mas: { etiqueta: string; marca: string; alTocar: () => void }[];
  /** En las columnas de la computadora la tarjeta casi no tiene orilla: el último botón deja la suya. */
  compacto?: boolean;
  /** Su impresión, si quien mira la puede regresar: «No se imprimió» y «Dejar pendiente». */
  solicitud?: SolicitudPendiente | null;
  /** Recién impresa: van a la vista, sin preguntar «¿No salió la hoja?». */
  recien?: boolean;
  alNoSalio?: (reabrir: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // En una tarjeta que se desplaza por dentro, lo recién abierto podía quedar debajo de la orilla.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const principal = clases(
    BOTON,
    "flex-[1.3_1_auto] bg-acento-solido text-sobre-acento @max-[15.5rem]:basis-full",
  );
  return (
    <div
      ref={ref}
      id={id}
      role="group"
      aria-label={`Acciones: ${texto}`}
      data-panel-pendiente=""
      className={clases(
        "@container flex animate-aparecer scroll-mb-28 flex-col lg:scroll-mb-3 gap-2.5 pt-1 pb-3",
        compacto && "pr-2",
      )}
    >
      <Fotos pendienteId={pendienteId} texto={texto} cuantas={fotos} />
      {paso || alFoto || alAsignar ? (
        <div className="flex max-w-md flex-wrap gap-1.5">
          {paso ? (
            paso.href ? (
              <EnlaceTransicion
                href={paso.href}
                transicion={paso.transicion}
                data-paso={paso.marca}
                aria-label={`${paso.verbo}: ${texto}`}
                className={principal}
              >
                {paso.verbo}
              </EnlaceTransicion>
            ) : (
              <button
                type="button"
                data-paso={paso.marca}
                aria-label={`${paso.verbo}: ${texto}`}
                onClick={paso.alTocar}
                className={principal}
              >
                {paso.verbo}
              </button>
            )
          ) : null}
          {alFoto ? (
            <button
              type="button"
              data-foto=""
              aria-label={`Foto: ${texto}`}
              onClick={alFoto}
              className={clases(BOTON, GRIS)}
            >
              <Icono nombre="camara" tamano={18} grosor={2} className="shrink-0" />
              Foto
            </button>
          ) : null}
          {alAsignar ? (
            <button
              type="button"
              data-asignar=""
              aria-label={`Asignar: ${texto}`}
              onClick={alAsignar}
              className={clases(BOTON, GRIS)}
            >
              <Icono nombre="persona-mas" tamano={18} grosor={2} className="shrink-0" />
              Asignar
            </button>
          ) : null}
        </div>
      ) : null}
      {solicitud && alNoSalio ? (
        recien ? (
          <BotonesNoSalio texto={texto} alElegir={alNoSalio} />
        ) : (
          <NoSalioLaHoja solicitud={solicitud} texto={texto} alElegir={alNoSalio} />
        )
      ) : null}
      {mas.length ? (
        <div className="-mt-1 -mb-1.5 flex flex-wrap gap-x-4">
          {mas.map((m) => (
            <button
              key={m.marca}
              type="button"
              data-evidencia={m.marca}
              aria-label={`${m.etiqueta}: ${texto}`}
              onClick={m.alTocar}
              className="boton-resorte min-h-toque rounded-full pr-2 text-left text-pie font-semibold text-acento"
            >
              {m.etiqueta}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Fotos({
  pendienteId,
  texto,
  cuantas,
}: {
  pendienteId: string;
  texto: string;
  cuantas: number;
}) {
  const piso = usePiso();
  const [leidas, setLeidas] = useState<{ fotos: Adjunto[]; error: boolean } | null>(null);
  const [visor, setVisor] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const { versionFotos } = piso;
  useEffect(() => {
    if (!cuantas) return;
    let vigente = true;
    void soloLeer(fotosDelPendienteAccion, pendienteId)
      .catch(fallaDeAccionCallada)
      .then((r) => {
        if (vigente) setLeidas({ fotos: r?.ok ? r.valor : [], error: !r?.ok });
      });
    return () => {
      vigente = false;
    };
  }, [pendienteId, cuantas, versionFotos, intento]);
  if (!cuantas) return null;
  if (leidas?.error)
    return (
      <p
        role="status"
        className="flex flex-wrap items-center gap-x-2 text-pie text-texto-secundario"
      >
        No se pudieron leer las fotos.
        <button
          type="button"
          onClick={() => setIntento((n) => n + 1)}
          className="boton-resorte min-h-toque rounded-full px-2 font-semibold text-acento"
        >
          Reintentar
        </button>
      </p>
    );
  const cuadros = cuadrosDeFotos(leidas?.fotos ?? [], {});
  return (
    <>
      <ul
        aria-label="Fotos"
        aria-busy={!leidas}
        data-fotos-pendiente={leidas ? cuadros.length : undefined}
        className="flex list-none flex-wrap gap-2 pl-0"
      >
        {leidas
          ? cuadros.map((c, i) => (
              <li key={c.clave}>
                <Miniatura
                  adjunto={c.adjunto}
                  nombre={`Foto ${i + 1}`}
                  detalle={c.quien}
                  alAbrir={() => setVisor(c.clave)}
                />
              </li>
            ))
          : Array.from({ length: Math.min(cuantas, 6) }, (_, i) => (
              <li key={i} aria-hidden="true" className="size-16 rounded-xl bg-relleno" />
            ))}
      </ul>
      <VisorFotos
        cuadros={cuadros}
        abierto={visor}
        nombre={texto}
        alCerrar={() => setVisor(null)}
        alCambiar={setVisor}
        esJefe={piso.esJefe}
        alAnular={() => {
          setVisor(null);
          setIntento((n) => n + 1);
          piso.avisar({
            titulo: "Foto anulada",
            mensaje: texto,
            icono: "deshacer",
            tono: "acento",
          });
        }}
      />
    </>
  );
}

/** La foto; si se guardó como documento (PDF), su número. */
function Miniatura({
  adjunto,
  nombre,
  detalle,
  alAbrir,
}: {
  adjunto: Adjunto;
  nombre: string;
  detalle: string;
  alAbrir: () => void;
}) {
  const [ref, visible] = useVisible<HTMLButtonElement>();
  const { src } = useMiniatura(adjunto, visible);
  return (
    <button
      ref={ref}
      type="button"
      onClick={alAbrir}
      aria-label={`Ver ${nombre.toLowerCase()} · ${detalle}`}
      className="boton-resorte grid size-16 place-items-center overflow-hidden rounded-xl bg-relleno text-pie font-semibold text-texto-secundario"
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- imagen en memoria (data:)
        <img src={src} alt="" className="size-16 object-cover" />
      ) : (
        nombre
      )}
    </button>
  );
}
