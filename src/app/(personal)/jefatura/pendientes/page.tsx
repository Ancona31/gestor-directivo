import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { clases, EnlaceTransicion, Pantalla } from "@/componentes/ui";
import { leerPendientesAntiguos } from "@/lib/datos/censo";
import {
  armarAntiguos,
  ETIQUETA_GRUPO,
  filtrarAntiguos,
  type GrupoPendiente,
  type PendientesAntiguos,
} from "@/lib/dominio/censo";
import { RUTA_INICIO_JEFE, RUTA_PENDIENTES_ANTIGUOS } from "@/lib/navegacion/bloques";
import { ErrorCarga } from "../../_piso/Estados";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { RenglonAntiguo, textoEnAlerta, textoTotal } from "../_componentes/PendientesAntiguos";
import { jefeDeLaPeticion } from "../datos";

export const metadata: Metadata = { title: "Pendientes más antiguos · Gestor Directivo" };

/**
 * Vista completa de los pendientes sin resolver de todo el servicio, del más viejo al más nuevo
 * ("Ver todos" de la tarjeta del tablero). Solo el jefe: la base lo exige (app.pendientes_antiguos,
 * 0142) y el proxy manda a los demás a la entrada. Filtro por tipo con enlaces (sin estado en el
 * navegador); cada renglón abre la ficha del paciente en ese pendiente.
 */
export default function PaginaPendientesAntiguos({
  searchParams,
}: PageProps<"/jefatura/pendientes">) {
  return (
    <MarcoJefatura activo={RUTA_INICIO_JEFE}>
      <Suspense fallback={<CargandoPantalla titulo="Pendientes más antiguos" />}>
        <Contenido searchParams={searchParams} />
      </Suspense>
    </MarcoJefatura>
  );
}

async function Contenido({
  searchParams,
}: Pick<PageProps<"/jefatura/pendientes">, "searchParams">) {
  const params = await searchParams;
  let a: PendientesAntiguos | null = null;
  try {
    const { cliente } = await jefeDeLaPeticion();
    a = armarAntiguos(await leerPendientesAntiguos(cliente));
  } catch (e) {
    unstable_rethrow(e);
  }
  // En escritorio la barra superior ya lleva "Inicio": el volver es solo del teléfono.
  const volver = { href: RUTA_INICIO_JEFE, etiqueta: "Inicio", soloTelefono: true };
  if (!a)
    return (
      <Pantalla titulo="Pendientes más antiguos" volver={volver}>
        <ErrorCarga mensaje="No se pudieron leer los pendientes. Revisa la conexión y vuelve a intentarlo." />
      </Pantalla>
    );
  const pedido = typeof params.grupo === "string" ? params.grupo : "todos";
  const grupo = a.grupos.includes(pedido as GrupoPendiente) ? (pedido as GrupoPendiente) : "todos";
  const lista = filtrarAntiguos(a.lista, grupo);
  const enAlerta = lista.filter((p) => p.alerta).length;
  return (
    <Pantalla
      titulo="Pendientes más antiguos"
      volver={volver}
      subtitulo={
        <span>
          {textoTotal(a.lista.length)} ·{" "}
          <span
            className={clases(a.enAlerta ? "font-semibold text-naranja-texto" : undefined)}
            data-conteo-alerta={a.enAlerta}
          >
            {textoEnAlerta(a)}
          </span>
        </span>
      }
    >
      <div className="flex flex-col gap-4 pb-6">
        {a.grupos.length > 1 ? (
          <nav aria-label="Filtrar por tipo" className="-mx-1 flex flex-wrap gap-2 px-1">
            {(["todos", ...a.grupos] as const).map((g) => {
              const activo = g === grupo;
              const n = g === "todos" ? a.lista.length : filtrarAntiguos(a.lista, g).length;
              return (
                <EnlaceTransicion
                  key={g}
                  href={
                    g === "todos"
                      ? RUTA_PENDIENTES_ANTIGUOS
                      : `${RUTA_PENDIENTES_ANTIGUOS}?grupo=${g}`
                  }
                  transicion="pestana"
                  aria-current={activo ? "true" : undefined}
                  className={clases(
                    "boton-resorte inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-subencabezado font-semibold",
                    activo ? "bg-acento-solido text-sobre-acento" : "bg-relleno text-texto",
                  )}
                >
                  {g === "todos" ? "Todos" : ETIQUETA_GRUPO[g]}
                  <span
                    className={clases(
                      "tabular-nums",
                      activo ? "opacity-85" : "text-texto-secundario",
                    )}
                  >
                    {n}
                  </span>
                </EnlaceTransicion>
              );
            })}
          </nav>
        ) : null}

        <section
          aria-label={
            grupo === "todos" ? "Todos los pendientes sin resolver" : ETIQUETA_GRUPO[grupo]
          }
          className="esquina-continua overflow-hidden rounded-grupo bg-superficie"
        >
          {grupo !== "todos" ? (
            <p
              className={clases(
                "px-3.5 pt-3 pb-1 text-[0.78125rem]",
                enAlerta ? "font-semibold text-naranja-texto" : "text-texto-secundario",
              )}
            >
              {textoEnAlerta({ enAlerta, umbralHoras: a.umbralHoras })}
            </p>
          ) : null}
          {lista.length ? (
            <ul role="list" className="list-none pl-0">
              {lista.map((p) => (
                <RenglonAntiguo key={p.pendiente_id} p={p} ahora={a.generadoEn} conGrupo />
              ))}
            </ul>
          ) : (
            <p className="px-4 py-3 text-subencabezado text-texto-secundario">
              Nada pendiente en el servicio.
            </p>
          )}
        </section>
        <p className="px-4 text-pie text-texto-secundario">
          La antigüedad cuenta desde que se pidió cada pendiente: deshacer o volver a pedirlo
          enseguida no la reinicia. El umbral se cambia en Configuración › Servicio.
        </p>
      </div>
    </Pantalla>
  );
}
