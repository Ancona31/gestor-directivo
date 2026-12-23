import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { clases, Icono, Pantalla } from "@/componentes/ui";
import { leerEntregasRecientes } from "@/lib/datos/entregas-recientes";
import { cuandoCorto, type EntregaTablero } from "@/lib/dominio/tablero";
import { RUTA_ENTREGAS_ANTERIORES } from "@/lib/navegacion/bloques";
import { capturaDeLaPeticion, leerQuien } from "../../_piso/datos";
import { ErrorCarga } from "../../_piso/Estados";
import { plural } from "../../_piso/formato";
import { CargandoPiso, MarcoPiso } from "../../_piso/MarcoPiso";

export const metadata: Metadata = { title: "Entregas anteriores" };

/** Cuántas entregas se listan (dos semanas de relevos de las 07:00, con holgura). */
const CUANTAS = 20;

/**
 * Entregas de guardia anteriores, con su detalle: de qué guardia a cuál, cuándo, cuántos pacientes
 * en cuántas secciones, si la cerró quien recibía y el acuse «Recibido» (0330). Antes solo el
 * tablero del jefe enseñaba la última y la anterior; al quedar el tablero como visión global (2 dic,
 * puntos 28–31) se consultan aquí, desde la celda de la entrega de Resumen de piso, para todo el
 * personal (RLS del servicio). Solo lectura: el flujo de la entrega sigue en /hoy/entrega.
 */
export default function PaginaEntregasAnteriores() {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_ENTREGAS_ANTERIORES} quien={null}>
          <CargandoPiso titulo="Entregas anteriores" />
        </MarcoPiso>
      }
    >
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const quien = await leerQuien();
  return (
    <MarcoPiso activo={RUTA_ENTREGAS_ANTERIORES} quien={quien}>
      <Lista />
    </MarcoPiso>
  );
}

async function Lista() {
  let entregas: EntregaTablero[] | null = null;
  try {
    const { cliente } = await capturaDeLaPeticion();
    entregas = await leerEntregasRecientes(cliente, CUANTAS);
  } catch (e) {
    unstable_rethrow(e);
  }
  if (!entregas)
    return (
      <Pantalla titulo="Entregas anteriores">
        <ErrorCarga mensaje="No se pudieron leer las entregas. Revisa la conexión y vuelve a intentarlo." />
      </Pantalla>
    );
  const ahora = new Date();
  return (
    <Pantalla
      titulo="Entregas anteriores"
      subtitulo={
        entregas.length
          ? `Las últimas ${plural(entregas.length, "entrega", "entregas")} de guardia, la más reciente primero`
          : undefined
      }
    >
      <div className="flex flex-col gap-4 pb-6">
        {entregas.length ? (
          <ol
            role="list"
            aria-label="Entregas de guardia"
            className="esquina-continua list-none overflow-hidden rounded-grupo bg-superficie pl-0"
          >
            {entregas.map((e, i) => (
              <li
                key={`${e.en}-${i}`}
                data-entrega-anterior={e.en}
                className="flex items-start gap-3 border-separador px-4 py-3 not-first:border-t"
              >
                <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-[8px] bg-[var(--color-sistema-indigo)] text-white">
                  <Icono nombre="portapapeles" tamano={15} grosor={2.2} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <b className="text-encabezado font-semibold text-texto">
                      {e.de} <span className="text-texto-secundario">→</span> {e.a}
                    </b>
                    <span className="text-pie text-texto-secundario tabular-nums">
                      {cuandoCorto(e.en, ahora)}
                    </span>
                  </span>
                  <span className="text-subencabezado text-texto-secundario">
                    {plural(e.pacientes, "paciente", "pacientes")}
                    {e.secciones ? ` en ${plural(e.secciones, "sección", "secciones")}` : ""} ·
                    cerrada{e.cerroQuienRecibe ? " por quien recibía" : ""}
                  </span>
                  <span
                    data-acuse-entrega={e.recibida ? "recibida" : "sin-acuse"}
                    className={clases(
                      "flex items-center gap-1.5 text-subencabezado",
                      e.recibida ? "text-texto" : "text-texto-secundario",
                    )}
                  >
                    <Icono
                      nombre={e.recibida ? "cheque" : "reloj"}
                      tamano={13}
                      grosor={2.4}
                      className="shrink-0"
                    />
                    {e.acuse}
                  </span>
                  {/* Lo que la guardia dejó abierto al entregar (p3). */}
                  {e.pendientesDejados.length ? (
                    <details data-pendientes-dejados={e.pendientesDejados.length} className="mt-1">
                      <summary className="cursor-pointer text-subencabezado font-semibold text-acento">
                        {plural(
                          e.pendientesDejados.length,
                          "pendiente quedó abierto",
                          "pendientes quedaron abiertos",
                        )}
                      </summary>
                      <ul role="list" className="mt-1 flex list-none flex-col gap-1 pl-0">
                        {e.pendientesDejados.map((p) => (
                          <li key={p.id} className="text-subencabezado text-texto">
                            <span className="font-semibold tabular-nums">
                              {p.cama ?? "Sin cama"}
                            </span>{" "}
                            · {p.nombre} · {p.texto}
                            {p.guardia ? (
                              <span className="text-texto-secundario"> · Guardia {p.guardia}</span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="esquina-continua rounded-grupo bg-superficie px-4 py-3 text-subencabezado text-texto-secundario">
            Aún no se ha entregado ninguna guardia en este servicio.
          </p>
        )}
        <p className="px-4 text-pie text-texto-secundario">
          Cada entrega guarda quién la recibió y a qué hora («Recibido»). El recorrido de los
          pacientes se hace en Entrega de guardia, en su horario.
        </p>
      </div>
    </Pantalla>
  );
}
