"use client";

import { useId, useState, type ReactNode } from "react";
import {
  clases,
  EnlaceTransicion,
  Icono,
  IconoRecuadro,
  type ColorSistema,
  type NombreIcono,
} from "@/componentes/ui";
import type { EntregaTablero } from "@/lib/dominio/tablero";
import { RUTA_ENTREGAS_ANTERIORES } from "@/lib/navegacion/bloques";
import { avisoDeSolicitudes, RUTA_BANDEJA } from "@/lib/acceso/registro";
import { RUTA_PARTE } from "@/lib/navegacion/configuracion";
import type { AvisosAcceso as DatosAvisos } from "../datos";
import { AvisosAcceso } from "./AvisosAcceso";
import { FallaLectura } from "./FallaLectura";
import { MisPrioritarios } from "./MisPrioritarios";
import { resumenMisPrioritarios, type LecturaPrioritarios } from "@/lib/dominio/prioritarios";
import { duracionCorta, rutaDecision, type ValoracionDelJefe } from "@/lib/dominio/censo";

/**
 * «Solo tú lo resuelves» (maqueta tablero-del-servicio.html v2, acomodo 1): la franja de lo que solo
 * el jefe resuelve. Cada celda resume y, al tocarla, abre debajo su lista con los botones de
 * siempre («Desbloquear», «Revisar», «Listo»): la acción queda a dos toques. Una celda a la vez.
 * En escritorio las celdas van en una fila; en el teléfono, en renglones.
 *
 * Celdas: «Mis prioritarios» (0380, primera: abiertos con su estado y acciones, y los hechos del
 * día), «Decisiones de cirugía» (entrega 5: «No es candidato a cirugía» y los «no se pudo» que se
 * le pasaron; cada renglón abre su pregunta), avisos de acceso, altas recientes y la entrega de guardia (si hoy no se entregó o hubo
 * entregas no hechas en el mes, con el acuse de la última). Una celda en cero no se pinta.
 */

export type ClaveCelda =
  "solicitudes" | "prioritarios" | "decisiones" | "accesos" | "completas" | "altas" | "entrega";

export interface EntregaDeLaZona {
  /**
   * La guardia pasada no se ha entregado (0581): la nota con «Dar por entregada» y «Pedir que la
   * entreguen», o null. Abre la celda de la entrega aunque no haya nada más.
   */
  sinEntregar?: ReactNode | null;
  /** La nota es roja (hay residentes que la deben); si no, la cierra el jefe a mano. */
  sinEntregarRoja?: boolean;
  /** «No se entregó · le tocaba a la Guardia A» de hoy, o null si no aplica. */
  noSeEntregoHoy: string | null;
  /** «Entregas no hechas este mes: Guardia A 2 · Guardia C 1», o null si ninguna. */
  cuentaMes: string | null;
  /** Total del mes (para el resumen de la celda). */
  totalMes: number;
  /** Las dos últimas entregas (la más reciente primero) con su acuse. */
  ultimas: EntregaTablero[];
  /** «hoy 07:40» por cada una (calculado con la hora de la lectura). */
  cuando: string[];
}

interface Celda {
  clave: ClaveCelda;
  icono: NombreIcono;
  color: ColorSistema;
  titulo: string;
  detalle: string;
  /** Título en el color de atención: algo ya pasó de su límite. */
  atencion?: boolean;
  panel: ReactNode;
  /** La celda lleva directo a otra pantalla («Revisar», un toque) en vez de abrir su lista. */
  href?: string;
}

export function ZonaJefe({
  accesos,
  cuando,
  entrega,
  fallaEntregas,
  prioritarios = null,
  decisiones = [],
  ahora,
}: {
  /** «No es candidato a cirugía» y «no se pudo» que esperan al jefe (la más vieja primero). */
  decisiones?: readonly ValoracionDelJefe[];
  /** «Mis prioritarios» (app.prioritarios_del_jefe); null si no se pudo leer (la celda no sale). */
  prioritarios?: LecturaPrioritarios | null;
  /** Hora de la lectura (ISO), para «hace N min». */
  ahora?: string;
  /** null: no se pudieron leer los avisos (la franja lo dice con «Reintentar»). */
  accesos: DatosAvisos | null;
  /** «hoy 07:12» por id de aviso y «hasta las 13:50» por PIN. */
  cuando: Record<string, string>;
  entrega: EntregaDeLaZona;
  fallaEntregas: boolean;
}) {
  const [abierta, setAbierta] = useState<ClaveCelda | null>(null);
  const id = useId();

  const celdas: Celda[] = [];
  // Registro con enlace (1004): «3 personas esperan tu autorización». Arriba de todo; «Revisar»
  // lleva directo a la bandeja (un toque). Se quita sola cuando la bandeja queda vacía.
  const aviso = accesos
    ? avisoDeSolicitudes(accesos.solicitudes, ahora ? new Date(ahora) : new Date())
    : null;
  if (aviso)
    celdas.push({
      clave: "solicitudes",
      icono: "persona-mas",
      color: "azul",
      titulo: aviso.titulo,
      detalle: aviso.detalle,
      panel: null,
      href: RUTA_BANDEJA,
    });
  // Luego, «Mis prioritarios» (0380): solo si hay abiertos o hechos hoy.
  if (prioritarios) {
    const hora = ahora ?? prioritarios.generadoEn;
    const r = resumenMisPrioritarios(prioritarios, hora);
    if (r.hay)
      celdas.push({
        clave: "prioritarios",
        icono: "bandera",
        color: "rojo",
        titulo: r.titulo,
        detalle: r.detalle,
        atencion: r.atencion,
        panel: <MisPrioritarios lectura={prioritarios} ahora={hora} />,
      });
  }
  if (decisiones.length) {
    const hora = ahora ? new Date(ahora) : null;
    const masVieja = decisiones[0]!;
    celdas.push({
      clave: "decisiones",
      icono: "bisturi",
      color: "rojo",
      titulo:
        decisiones.length === 1
          ? "Decisiones de cirugía · 1"
          : `Decisiones de cirugía · ${decisiones.length}`,
      detalle: `${masVieja.cama ?? masVieja.nombre} · ${masVieja.texto}`,
      panel: (
        <ul role="list" className="flex list-none flex-col pl-0">
          {decisiones.map((d) => (
            <li key={d.pendienteId}>
              <EnlaceTransicion
                href={rutaDecision(d)}
                transicion="presentar"
                data-decision-jefe={d.modo ?? "decidir"}
                className="flex min-h-11 items-center gap-2.5 px-3.5 py-2 active:bg-relleno"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[0.90625rem] font-semibold text-texto">
                    {d.cama ? `${d.cama} · ` : ""}
                    {d.nombre}
                  </span>
                  <span className="line-clamp-2 text-[0.8125rem] text-texto-secundario">
                    {d.texto}
                    {d.desde && hora ? ` · hace ${duracionCorta(d.desde, hora)}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-[0.8125rem] font-semibold text-acento">Decidir</span>
                <Icono
                  nombre="chevron-derecha"
                  tamano={13}
                  grosor={2.4}
                  className="shrink-0 text-texto-terciario"
                />
              </EnlaceTransicion>
            </li>
          ))}
        </ul>
      ),
    });
  }
  if (accesos) {
    const nAcceso = accesos.avisos.length + accesos.pinesSinAviso.length;
    if (nAcceso) {
      const partes = [
        accesos.pinesBloqueados
          ? accesos.pinesBloqueados === 1
            ? "PIN bloqueado"
            : `${accesos.pinesBloqueados} PIN bloqueados`
          : null,
        accesos.dispositivosNuevos
          ? accesos.dispositivosNuevos === 1
            ? "dispositivo nuevo"
            : `${accesos.dispositivosNuevos} dispositivos nuevos`
          : null,
      ].filter(Boolean);
      celdas.push({
        clave: "accesos",
        icono: "candado",
        color: "naranja",
        titulo: nAcceso === 1 ? "1 aviso de acceso" : `${nAcceso} avisos de acceso`,
        detalle: partes.join(" · ") || "por revisar",
        panel: (
          <>
            <AvisosAcceso avisos={accesos.avisos} pines={accesos.pinesSinAviso} cuando={cuando} />
            <PieEnlace href={RUTA_PARTE.personas}>Personas y acceso en Configuración</PieEnlace>
          </>
        ),
      });
    }
    if (accesos.completas.length)
      celdas.push({
        clave: "completas",
        icono: "bisturi",
        color: "azul",
        titulo:
          accesos.completas.length === 1
            ? "1 suspendida con sus estudios"
            : `${accesos.completas.length} suspendidas con sus estudios`,
        detalle: "por reprogramar",
        panel: <AvisosAcceso avisos={accesos.completas} pines={[]} cuando={cuando} />,
      });
    if (accesos.otros.length) {
      // «Alta del paciente de la cama 311» (0083): la cama, para el resumen de la celda.
      const camas = accesos.otros.map((a) => a.titulo.match(/cama (\S+)$/)?.[1]).filter(Boolean);
      celdas.push({
        clave: "altas",
        icono: "salir",
        color: "verde",
        titulo:
          accesos.otros.length === 1
            ? "1 alta reciente"
            : `${accesos.otros.length} altas recientes`,
        detalle: camas.length
          ? `${camas.length === 1 ? "cama" : "camas"} ${unir(camas as string[])} · por enterar`
          : "por enterar",
        panel: <AvisosAcceso avisos={accesos.otros} pines={[]} cuando={cuando} />,
      });
    }
  }
  if (entrega.sinEntregar || entrega.noSeEntregoHoy || entrega.cuentaMes) {
    const [ultima, anterior] = entrega.ultimas;
    celdas.push({
      clave: "entrega",
      icono: "portapapeles",
      color: "indigo",
      titulo: entrega.sinEntregar
        ? "Guardia sin entregar"
        : entrega.noSeEntregoHoy
          ? "No se entregó la guardia"
          : "Entregas no hechas",
      atencion: Boolean(entrega.sinEntregarRoja || entrega.noSeEntregoHoy),
      detalle: [
        entrega.sinEntregar
          ? entrega.sinEntregarRoja
            ? "no se ha entregado"
            : "la cierras tú"
          : entrega.noSeEntregoHoy?.replace(/^No se entregó · /, ""),
        entrega.totalMes ? `${entrega.totalMes} este mes` : null,
      ]
        .filter(Boolean)
        .join(" · "),
      panel: (
        <div className="flex flex-col gap-1.5 px-3.5 pt-1 pb-2.5 text-[0.8125rem] text-texto-secundario">
          {entrega.sinEntregar ?? null}
          {entrega.noSeEntregoHoy ? (
            <p data-entrega-estado="no-entregada" className="font-semibold text-naranja-texto">
              {entrega.noSeEntregoHoy}
            </p>
          ) : null}
          {entrega.cuentaMes ? <p data-entregas-no-hechas="">{entrega.cuentaMes}</p> : null}
          {fallaEntregas ? (
            <FallaLectura que="la entrega de guardia" />
          ) : ultima ? (
            <>
              <p data-ultima-entrega="" className="text-texto">
                <span className="text-texto-secundario">Última · {entrega.cuando[0]} · </span>
                {ultima.de} → {ultima.a} · {ultima.pacientes}{" "}
                {ultima.pacientes === 1 ? "paciente" : "pacientes"}
              </p>
              <p
                data-acuse-entrega={ultima.recibida ? "recibida" : "sin-acuse"}
                className="flex items-center gap-1.5"
              >
                <Icono
                  nombre={ultima.recibida ? "cheque" : "reloj"}
                  tamano={13}
                  grosor={2.4}
                  className="shrink-0"
                />
                {ultima.acuse}
              </p>
              {anterior ? (
                <p>
                  Anterior · {entrega.cuando[1]} · {anterior.de} → {anterior.a} ·{" "}
                  {anterior.recibida ? "recibida" : "sin acuse"}
                </p>
              ) : null}
            </>
          ) : (
            <p>Aún no se ha entregado ninguna guardia en este servicio.</p>
          )}
          <PieEnlace href={RUTA_ENTREGAS_ANTERIORES} sinRelleno>
            Entregas anteriores
          </PieEnlace>
        </div>
      ),
    });
  }

  const elegida = celdas.find((c) => c.clave === abierta) ?? null;
  return (
    <section aria-label="Solo tú lo resuelves" data-zona-jefe="" className="flex flex-col gap-1.5">
      <h2 className="flex items-baseline gap-2 px-1 text-[1.0625rem] font-bold tracking-[-0.02em] text-texto md:text-[0.9375rem]">
        Solo tú lo resuelves
        {celdas.length ? (
          <small className="text-[0.8125rem] font-normal text-texto-secundario md:text-[0.78125rem]">
            {celdas.length === 1 ? "1 cosa" : `${celdas.length} cosas`}
          </small>
        ) : null}
      </h2>
      <div className="esquina-continua overflow-hidden rounded-[18px] bg-superficie shadow-tarjeta md:rounded-[14px]">
        {!accesos ? <FallaLectura que="los avisos de acceso" className="px-3.5 py-2" /> : null}
        {celdas.length ? (
          <ul
            role="list"
            className={clases(
              "grid list-none grid-cols-1 pl-0",
              celdas.length >= 3
                ? "md:grid-cols-3"
                : celdas.length === 2
                  ? "md:grid-cols-2"
                  : "md:grid-cols-1",
            )}
          >
            {celdas.map((c, i) => {
              const activa = c.clave === abierta;
              if (c.href)
                return (
                  <li
                    key={c.clave}
                    className={clases(
                      "relative min-w-0 bg-acento-suave/55",
                      i > 0 &&
                        "shadow-[inset_0_0.5px_0_var(--color-separador)] md:shadow-[inset_0.5px_0_0_var(--color-separador)]",
                    )}
                  >
                    <EnlaceTransicion
                      href={c.href}
                      transicion="avanzar"
                      data-celda-jefe={c.clave}
                      aria-label={`Revisar: ${c.titulo}`}
                      className="flex min-h-[50px] w-full items-center gap-2.5 px-3.5 py-2.5 text-left active:bg-relleno md:min-h-0 md:px-3 md:py-2"
                    >
                      <IconoRecuadro
                        icono={c.icono}
                        color={c.color}
                        className="size-6! rounded-[7px]! [&_svg]:size-3.5 md:size-[22px]! md:rounded-[6px]!"
                      />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-[0.96875rem] font-semibold text-pretty text-texto md:text-[0.84375rem]">
                          {c.titulo}
                        </span>
                        <span className="line-clamp-2 text-[0.8125rem] text-texto-secundario md:text-[0.75rem]">
                          {c.detalle}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-full bg-acento-solido px-3 py-1.5 text-[0.84375rem] font-semibold text-sobre-acento md:py-1 md:text-[0.78125rem]">
                        Revisar
                      </span>
                    </EnlaceTransicion>
                  </li>
                );
              return (
                <li
                  key={c.clave}
                  className={clases(
                    "relative min-w-0",
                    i > 0 &&
                      "shadow-[inset_0_0.5px_0_var(--color-separador)] md:shadow-[inset_0.5px_0_0_var(--color-separador)]",
                  )}
                >
                  <button
                    type="button"
                    data-celda-jefe={c.clave}
                    aria-expanded={activa}
                    aria-controls={`${id}-panel`}
                    onClick={() => setAbierta(activa ? null : c.clave)}
                    className={clases(
                      "flex min-h-[50px] w-full items-center gap-2.5 px-3.5 py-2.5 text-left md:min-h-0 md:px-3 md:py-2",
                      activa ? "bg-relleno-suave" : "active:bg-relleno",
                    )}
                  >
                    <IconoRecuadro
                      icono={c.icono}
                      color={c.color}
                      className="size-6! rounded-[7px]! [&_svg]:size-3.5 md:size-[22px]! md:rounded-[6px]!"
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span
                        className={clases(
                          "truncate text-[0.96875rem] font-semibold md:text-[0.84375rem]",
                          c.atencion ? "text-naranja-texto" : "text-texto",
                        )}
                      >
                        {c.titulo}
                      </span>
                      <span className="truncate text-[0.8125rem] text-texto-secundario md:text-[0.75rem]">
                        {c.detalle}
                      </span>
                    </span>
                    <Icono
                      nombre={activa ? "chevron-arriba" : "chevron-abajo"}
                      tamano={14}
                      grosor={2.4}
                      className="shrink-0 text-texto-terciario"
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : accesos ? (
          <p className="flex items-center gap-2 px-3.5 py-2.5 text-[0.84375rem] text-texto-secundario">
            <Icono nombre="cheque" tamano={14} grosor={2.4} />
            Nada por resolver: sin avisos de acceso, altas por enterar ni entregas sin hacer.
          </p>
        ) : null}
        {elegida ? (
          <div
            id={`${id}-panel`}
            role="region"
            aria-label={elegida.titulo}
            data-panel-jefe={elegida.clave}
            className="pt-1.5 pb-1 shadow-[inset_0_0.5px_0_var(--color-separador)]"
          >
            {elegida.panel}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function PieEnlace({
  href,
  children,
  sinRelleno = false,
}: {
  href: string;
  children: ReactNode;
  sinRelleno?: boolean;
}) {
  return (
    <EnlaceTransicion
      href={href}
      transicion="avanzar"
      className={clases(
        "inline-flex items-center gap-0.5 self-start text-[0.78125rem] font-semibold text-acento",
        !sinRelleno && "mx-3.5 mt-1 mb-1.5",
      )}
    >
      {children}
      <Icono nombre="chevron-derecha" tamano={12} grosor={2.4} />
    </EnlaceTransicion>
  );
}

function unir(xs: string[]): string {
  return xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`;
}
