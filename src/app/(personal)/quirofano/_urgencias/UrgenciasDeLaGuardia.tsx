"use client";

import { useState } from "react";
import { BurbujaIcono, Icono, clases, clasesBoton } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { RUTA_CIERRE, RUTA_URGENCIA } from "@/lib/navegacion/bloques";
import {
  estadoUrgenciaEnLlano,
  horaEnZona,
  type Urgencia,
} from "@/lib/dominio/quirofano/urgencias";
import { tipoVisible } from "@/lib/dominio/quirofano/sangre";
import { codigoConTexto } from "@/lib/dominio/quirofano/cie";
import { InsigniaMaterial } from "@/componentes/material";
import { MaterialEnCola } from "../../_material/MaterialEnCola";
import { ImprimirPaquete } from "./ImprimirPaquete";

/**
 * «Urgencias de la guardia» en «Mi servicio» (quirofano-dia.md §5; maqueta, «Hoy en quirófano»):
 * la entrada a «Solicitar urgencia» (cualquiera del servicio) y, en dos renglones por urgencia, la
 * hora en que entró, el paciente, la cirugía, el motivo, «Paquete» y, mientras siga abierta, «Cerrar a
 * mano» (el mismo cierre que abre el QR, Q3B; cualquiera del servicio). Las de guardias anteriores
 * que siguen sin cerrar, aparte y plegadas. Poco texto: el detalle va en las burbujas.
 * No reserva sala ni hora: es un registro de la petición.
 */
export function UrgenciasDeLaGuardia({
  zona,
  guardiaTexto,
  urgencias,
  sinCerrar,
  enHoja = false,
}: {
  zona: string;
  guardiaTexto: string;
  urgencias: Urgencia[];
  sinCerrar: Urgencia[];
  /** Dentro de la hoja del botón «Urgencias» de «Mi servicio» (QY): sin título propio. */
  enHoja?: boolean;
}) {
  const [verAnteriores, setVerAnteriores] = useState(enHoja);
  return (
    <section
      aria-label="Urgencias de la guardia"
      className={clases(
        "esquina-continua overflow-hidden rounded-grupo bg-superficie",
        enHoja ? "" : "mb-5",
      )}
      data-urgencias-guardia=""
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
        {enHoja ? (
          <span className="min-w-[9rem] flex-1 text-pie text-texto-secundario">
            {urgencias.length ? `${urgencias.length} en esta guardia` : "Ninguna en esta guardia"}
          </span>
        ) : null}
        <span
          hidden={enHoja}
          aria-hidden="true"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-rojo-suave text-rojo-texto"
        >
          <Icono nombre="ambulancia" tamano={18} grosor={2.2} />
        </span>
        <h2 hidden={enHoja} className="min-w-[11rem] flex-1 text-cuerpo font-semibold text-texto">
          Urgencias de la guardia{" "}
          <BurbujaIcono
            titulo={guardiaTexto}
            texto="De las 07:00 a las 07:00. La de madrugada cuenta en la guardia que empezó el día anterior. No aparta sala: es un registro."
            datos={{ "data-burbuja-de": "guardia" }}
          >
            <span className="text-texto-secundario tabular-nums">· {urgencias.length}</span>
          </BurbujaIcono>
        </h2>
        <EnlaceTransicion
          href={RUTA_URGENCIA}
          transicion="avanzar"
          className={clasesBoton({ variante: "peligro", tamano: "compacto" }) + " gap-1 px-3.5"}
          data-solicitar-urgencia=""
        >
          <Icono nombre="mas" tamano={17} />
          Solicitar urgencia
        </EnlaceTransicion>
      </header>
      {urgencias.length ? (
        <ul className="list-none pl-0" data-lista-urgencias="">
          {urgencias.map((u) => (
            <Renglon key={u.id} u={u} zona={zona} />
          ))}
        </ul>
      ) : null}
      {sinCerrar.length ? (
        <div className="border-t border-separador">
          <button
            type="button"
            aria-expanded={verAnteriores}
            onClick={() => setVerAnteriores((v) => !v)}
            className="flex min-h-11 w-full items-center gap-2 px-4 text-left text-pie font-semibold text-naranja-texto"
            data-urgencias-sin-cerrar=""
          >
            <Icono nombre="atencion" tamano={15} grosor={2.2} />
            <span className="flex-1">
              Siguen sin cerrar de guardias anteriores · {sinCerrar.length}
            </span>
            <Icono
              nombre="chevron-derecha"
              tamano={14}
              className={clases(
                "transition-transform duration-(--duracion-rapida)",
                verAnteriores ? "rotate-90" : "",
              )}
            />
          </button>
          {verAnteriores ? (
            <ul className="list-none pl-0">
              {sinCerrar.map((u) => (
                <Renglon key={u.id} u={u} zona={zona} conGuardia />
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/**
 * El material de la urgencia: su estado mientras siga abierta y, a un toque, verlo, imprimir su vale o
 * cambiarlo. Sin material, solo «Elegir material» por si se necesita después.
 */
function MaterialDeUrgencia({ u, abierta }: { u: Urgencia; abierta: boolean }) {
  const m = u.materialPedido;
  if (!m || (!abierta && u.estado !== "realizada")) return null;
  return (
    <div className="mto-urgencia" data-material-urgencia={m.estado}>
      {abierta && m.estado !== "no_requiere" ? <InsigniaMaterial {...m} /> : null}
      <MaterialEnCola
        destino={{ cirugiaId: u.cirugiaId }}
        estado={m.estado}
        puede={abierta ? "urgencia" : false}
        paciente={u.paciente.nombre}
        operacion={u.procedimiento.texto ?? ""}
        diagnostico={u.diagnostico.texto ?? ""}
        cie9={u.procedimiento.cie9}
        // La acción ya refresca la página, y con ella la lista.
        alCambiar={() => undefined}
      />
    </div>
  );
}

function Renglon({
  u,
  zona,
  conGuardia = false,
}: {
  u: Urgencia;
  zona: string;
  conGuardia?: boolean;
}) {
  const hora = horaEnZona(u.entradaEn, zona);
  const abierta = u.estado === "programada";
  const detalle = [
    codigoConTexto(u.diagnostico.cie10, u.diagnostico.texto, null),
    u.cirujano ? `Cirujano: ${u.cirujano.nombre}` : null,
    u.sangre ? `Sangre: ${u.sangre.paquetes} · ${tipoVisible(u.sangre.tipo)}` : "Sin sangre",
    u.material ? `Material: ${u.material.nombre}` : null,
    u.paciente.cama ? `Cama ${u.paciente.cama}` : "Urgencias",
    u.paciente.provisional && !u.paciente.nss ? "Sin NSS por ahora" : null,
    `Folio ${u.folio}`,
    `Registró: ${u.solicito.nombre}`,
  ].filter((x): x is string => Boolean(x));
  return (
    <li
      className="relative flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-separador px-4 py-2"
      data-urgencia={u.cirugiaId}
    >
      <span className="flex w-12 shrink-0 flex-col text-subencabezado font-semibold text-texto tabular-nums">
        {hora}
        <small className="text-[0.6875rem] font-medium text-texto-secundario">
          {conGuardia ? u.guardia.slice(5).split("-").reverse().join("/") : "Entró"}
        </small>
      </span>
      <div className="flex min-w-[9rem] flex-1 basis-[9rem] flex-col">
        <span className="text-cuerpo font-semibold break-words text-texto">
          {u.paciente.nombre}
        </span>
        <span className="text-pie break-words text-texto-secundario">
          {codigoConTexto(u.procedimiento.cie9, u.procedimiento.texto, null) || "—"}
        </span>
        <MaterialDeUrgencia u={u} abierta={abierta} />
      </div>
      <span className="ml-auto flex shrink-0 items-center gap-2">
        <BurbujaIcono
          titulo={`Urgencia · ${u.motivoTexto}`}
          lista={detalle}
          datos={{ "data-burbuja-de": "urgencia" }}
        >
          <span
            className={clases(
              "inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[0.75rem] font-semibold",
              abierta ? "bg-rojo-suave text-rojo-texto" : "bg-relleno text-texto-secundario",
            )}
          >
            <span className="hidden whitespace-nowrap sm:inline">
              {u.motivo === "otro" ? "Otro" : u.motivoTexto}
            </span>
            <span className="sm:hidden">
              <Icono nombre="info" tamano={14} grosor={2.2} />
            </span>
            {abierta ? null : (
              <span className="hidden md:inline">· {estadoUrgenciaEnLlano(u.estado)}</span>
            )}
          </span>
        </BurbujaIcono>
        <ImprimirPaquete
          cirugiaId={u.cirugiaId}
          folio={u.folio}
          conSangre={Boolean(u.sangre)}
          disparador={
            <button
              type="button"
              aria-label={`Paquete de ${u.paciente.nombre}`}
              className={clasesBoton({ variante: "tintado", tamano: "compacto" }) + " gap-1 px-3"}
              data-paquete={u.cirugiaId}
            >
              <Icono nombre="imprimir" tamano={15} grosor={2.2} />
              <span className="hidden sm:inline">Paquete</span>
            </button>
          }
        />
        {abierta ? (
          <EnlaceTransicion
            href={`${RUTA_CIERRE}/${u.cirugiaId}`}
            transicion="avanzar"
            aria-label={`Cerrar a mano la cirugía de ${u.paciente.nombre}`}
            className={clasesBoton({ variante: "gris", tamano: "compacto" }) + " px-3"}
            data-cerrar-urgencia={u.cirugiaId}
          >
            Cerrar<span className="hidden lg:inline">&nbsp;a mano</span>
          </EnlaceTransicion>
        ) : null}
      </span>
    </li>
  );
}
