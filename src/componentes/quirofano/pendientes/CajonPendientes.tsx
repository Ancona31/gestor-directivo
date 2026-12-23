"use client";

import { Fragment, useMemo } from "react";
import { Boton, Icono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import {
  ordenarPendientes,
  type PendienteColegiada,
  type PendientesDeServicio,
  type ServicioDelHospital,
} from "@/lib/dominio/quirofano/colegiada/pendientes";
import { Desplazable } from "../Desplazable";
import { estiloServicio, MarcasPendiente } from "./PiezasPendiente";
import { CodigoYTexto } from "../CodigoYTexto";

/** Lo que el tablero sabe de las pendientes: las de su servicio (médico) o las de todos (moderador). */
export type PendientesTablero =
  | { modo: "mias"; servicio: ServicioDelHospital | null; lista: readonly PendienteColegiada[] }
  | { modo: "todos"; grupos: readonly PendientesDeServicio[] };

export const cuantasPendientes = (p: PendientesTablero) =>
  p.modo === "mias" ? p.lista.length : p.grupos.reduce((n, g) => n + g.pendientes.length, 0);

/**
 * El cajón «Mis pendientes» del tablero colegiado (E4K), discreto como «Por programar» de «Mi
 * servicio» (el mismo cajón y el mismo arrastre: cada renglón lleva `data-arrastre="paciente:<id>"`
 * y el cajón se quita solo al sacar la tarjeta). Escritorio: arrastrar a un hueco, o tocar y ver.
 * Teléfono: tocar una y «Elegir hueco». El moderador ve las de todos los servicios, solo para
 * consultar (sin arrastre).
 */
export function CajonPendientes({
  pendientes,
  telefono,
  elegida,
  alElegir,
  alVer,
  alElegirHueco,
  alOcultar,
}: {
  pendientes: PendientesTablero;
  telefono: boolean;
  /** La tocada en el teléfono (muestra «Elegir hueco» y «Ver»). */
  elegida: string | null;
  alElegir: (id: string | null) => void;
  alVer: (p: PendienteColegiada) => void;
  alElegirHueco: (p: PendienteColegiada) => void;
  alOcultar: () => void;
}) {
  const mias = pendientes.modo === "mias";
  const lista = useMemo(
    () => (pendientes.modo === "mias" ? ordenarPendientes(pendientes.lista, "dias") : []),
    [pendientes],
  );
  const renglon = (p: PendienteColegiada, servicio: ServicioDelHospital | null) => {
    const arrastrable = mias && !p.solicitada && !telefono;
    const tocada = elegida === p.id;
    return (
      <div
        key={p.id}
        className="qp-cc"
        role="button"
        tabIndex={0}
        style={estiloServicio(servicio)}
        data-pendiente-cajon={p.id}
        data-arrastre={arrastrable ? `paciente:${p.id}` : undefined}
        data-elegida={tocada ? "" : undefined}
        aria-label={`${p.paciente}, ${p.edad} años. ${p.diagnostico}; ${p.procedimiento}${arrastrable ? "; se puede arrastrar al tablero" : ""}`}
        onClick={() => {
          if (mias && telefono && !p.solicitada) alElegir(tocada ? null : p.id);
          else alVer(p);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (mias && telefono && !p.solicitada) alElegir(tocada ? null : p.id);
            else alVer(p);
          }
        }}
      >
        <span className="qp-cc-n">
          {p.paciente} <span>{p.edad} años</span>
        </span>
        <span className="qp-cc-d">
          <CodigoYTexto codigo={p.diagnosticoCie10} texto={p.diagnostico} />
        </span>
        <span className="qp-cc-d">
          <CodigoYTexto codigo={p.procedimientoCie9} texto={p.procedimiento} />
        </span>
        <MarcasPendiente p={p} />
        {tocada ? (
          <span className="qp-cc-acc">
            <Boton
              tamano="compacto"
              onClick={(e) => {
                e.stopPropagation();
                alElegirHueco(p);
              }}
              data-elegir-hueco=""
            >
              Elegir hueco
            </Boton>
            <Boton
              tamano="compacto"
              variante="gris"
              onClick={(e) => {
                e.stopPropagation();
                alVer(p);
              }}
            >
              Ver
            </Boton>
          </span>
        ) : null}
      </div>
    );
  };

  return (
    <div className="qp-cajon" data-cajon-pendientes={pendientes.modo}>
      <div className="qp-cajon-h">
        <b>{mias ? "Mis pendientes" : "Pendientes de los servicios"}</b>
        <button
          type="button"
          className="qx-cnb qy-ocultar"
          onClick={alOcultar}
          aria-label="Ocultar pendientes"
          data-pista="Ocultar"
          data-ocultar-cajon=""
        >
          <Icono nombre="cruz" tamano={15} />
        </button>
      </div>
      <p className="qp-cajon-nota">
        {mias
          ? telefono
            ? "Toca una cirugía y luego «Elegir hueco»."
            : "Arrástrala a tu tramo, o tócala y elige el hueco."
          : "Lo que cada servicio anotó sin fecha. Solo para consultar."}
      </p>
      <Desplazable
        className="min-h-0 flex-1"
        claseInterior="qp-cajon-lista"
        datos={{ "data-cola-scroll": "" }}
      >
        {pendientes.modo === "mias" ? (
          lista.length ? (
            lista.map((p) => renglon(p, pendientes.servicio))
          ) : (
            <div className="qp-vacio" data-cajon-vacio="">
              <p>No tienes pendientes.</p>
            </div>
          )
        ) : pendientes.grupos.length ? (
          pendientes.grupos.map((g) => (
            <Fragment key={g.servicio.id}>
              <div className="qp-cajon-gt" style={estiloServicio(g.servicio)}>
                <span className="qp-svc">
                  <i aria-hidden="true" />
                </span>
                {g.servicio.nombre} · {g.pendientes.length}
              </div>
              {g.pendientes.map((p) => renglon(p, g.servicio))}
            </Fragment>
          ))
        ) : (
          <div className="qp-vacio">
            <p>Ningún servicio tiene cirugías pendientes.</p>
          </div>
        )}
      </Desplazable>
      {mias ? (
        <div className="qp-cajon-pie">
          <EnlaceTransicion
            href="/colegiada/anotar"
            className="flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-relleno text-subencabezado font-semibold text-acento"
            data-anotar-cirugia=""
          >
            <Icono nombre="mas" tamano={16} />
            Anotar cirugía
          </EnlaceTransicion>
        </div>
      ) : null}
    </div>
  );
}
