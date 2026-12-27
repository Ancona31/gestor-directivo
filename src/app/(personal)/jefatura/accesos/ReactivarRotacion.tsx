"use client";

import { useId, useState } from "react";
import { Avatar, clases, Hoja, useZona } from "@/componentes/ui";
import { desdeQueVale, problemaPeriodo } from "@/lib/acceso/registro";
import { diaDeGuardiaEn, fechaEn } from "@/lib/dominio/fechas";
import { aLasSiete, fechaCorta, iniciales, periodo } from "@/lib/dominio/plantilla";
import { useCambios } from "../_componentes/useCambios";
import { useGuardadosDePersona } from "../_componentes/useGuardadosDePersona";
import type { GuardiaCatalogo, PersonaFicha } from "../datos";
import { FECHA, TOQUE } from "./AutorizarResidente";

/**
 * «Reactivar rotación» (maqueta del pedido 120): vuelve la misma persona, con su historial y su PIN.
 * Su periodo nuevo y su guardia: tocarla reactiva; «Asignar después», sin guardia. La hoja y el aviso
 * con «Deshacer» viven aquí: los abren la lista de residentes y la ficha.
 */
export function ReactivarRotacion({
  persona,
  foto,
  guardias,
  hoy,
  alCerrar,
}: {
  /** Quien vuelve; null, cerrada. */
  persona: PersonaFicha | null;
  foto: string | null;
  guardias: GuardiaCatalogo[];
  hoy: string;
  alCerrar: () => void;
}) {
  const { guardar, ocupado, avisos, error, limpiar } = useCambios();
  const protegidos = useGuardadosDePersona({
    cambios: { guardar, limpiar },
    guardias,
    anio: Number(hoy.slice(0, 4)),
    hoy,
    cerrarPregunta: alCerrar,
  });
  return (
    <>
      {/* Con la hoja abierta, el error se dice adentro. */}
      {persona ? null : avisos}
      <Hoja
        abierto={persona !== null}
        alCerrar={alCerrar}
        titulo="Reactivar rotación"
        justa
        accionIzquierda={
          <button
            type="button"
            onClick={alCerrar}
            className="min-h-toque px-2 text-cuerpo text-acento active:opacity-50"
          >
            Cancelar
          </button>
        }
      >
        {persona ? (
          <Periodo
            key={persona.id}
            p={persona}
            foto={foto}
            guardias={guardias.filter((g) => g.activa)}
            hoy={hoy}
            ocupado={ocupado}
            error={error}
            guardarAlta={protegidos.reactivar}
          />
        ) : null}
      </Hoja>
      {protegidos.tarjeta}
    </>
  );
}

function Periodo({
  p,
  foto,
  guardias,
  hoy,
  ocupado,
  error,
  guardarAlta,
}: {
  p: PersonaFicha;
  foto: string | null;
  guardias: GuardiaCatalogo[];
  hoy: string;
  ocupado: boolean;
  error: string | null;
  guardarAlta: ReturnType<typeof useGuardadosDePersona>["reactivar"];
}) {
  const id = useId();
  const zona = useZona();
  const anio = Number(hoy.slice(0, 4));
  // Lo visto se congela al abrir la hoja.
  const [guardar] = useState(() => guardarAlta(p));
  const [inicio, setInicio] = useState(hoy);
  const [fin, setFin] = useState("");
  const anterior = p.finRotacion;
  const problema =
    inicio && anterior && inicio <= anterior
      ? `Empieza después del ${fechaCorta(anterior, anio)}, cuando terminó la anterior.`
      : problemaPeriodo(inicio, fin, hoy);
  const falta = ocupado || !inicio || !fin || problema !== null;

  function reactivar(guardia: GuardiaCatalogo | null) {
    // Con el reloj de este momento: la página pudo quedarse abierta toda la noche.
    const ya = new Date();
    const desde = desdeQueVale(diaDeGuardiaEn(ya, zona), inicio);
    guardar(
      { inicio, fin, guardia: guardia?.id ?? null },
      `${p.nombre} vuelve a rotar ${periodo(inicio, fin, anio)}. ${
        guardia
          ? `Entra a la ${guardia.nombre} ${aLasSiete(desde, fechaEn(ya, zona))}.`
          : "Falta su guardia."
      }`,
    );
  }

  return (
    <div className="flex flex-col gap-4 pb-2" data-reactivar-rotacion="">
      <div className="esquina-continua flex items-center gap-3 rounded-grupo bg-superficie px-4 py-3">
        <Avatar texto={iniciales(p.nombre)} semilla={p.id} tamano="chico" foto={foto} />
        <span className="flex min-w-0 flex-col">
          <span className="text-cuerpo font-medium text-texto [overflow-wrap:anywhere]">
            {p.nombre}
          </span>
          <span className="text-pie text-texto-secundario">
            {[
              p.grado,
              anterior &&
                (p.inicioRotacion
                  ? `Rotó ${periodo(p.inicioRotacion, anterior, anio)}`
                  : `Rotó hasta el ${fechaCorta(anterior, anio)}`),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
      </div>
      <div className="esquina-continua flex flex-col gap-3.5 rounded-grupo bg-superficie p-4">
        <div className="grid grid-cols-2 gap-2.5">
          <span className="flex min-w-0 flex-col gap-1">
            <label htmlFor={`${id}-inicio`} className="text-pie text-texto-secundario">
              Rota del
            </label>
            <input
              id={`${id}-inicio`}
              type="date"
              value={inicio}
              disabled={ocupado}
              aria-describedby={`${id}-problema`}
              onChange={(e) => setInicio(e.target.value)}
              className={clases(FECHA, "w-full min-w-0")}
            />
          </span>
          <span className="flex min-w-0 flex-col gap-1">
            <label htmlFor={`${id}-fin`} className="text-pie text-texto-secundario">
              al
            </label>
            <input
              id={`${id}-fin`}
              type="date"
              aria-label="Último día de su rotación"
              value={fin}
              min={inicio > hoy ? inicio : hoy}
              disabled={ocupado}
              aria-invalid={problema !== null}
              aria-describedby={`${id}-problema`}
              onChange={(e) => setFin(e.target.value)}
              className={clases(FECHA, "w-full min-w-0")}
            />
          </span>
          <span
            id={`${id}-problema`}
            role="status"
            className="col-span-2 text-pie text-rojo-texto empty:hidden"
          >
            {problema}
          </span>
        </div>
        {guardias.length ? (
          <div role="group" aria-labelledby={`${id}-guardia`} className="flex flex-col gap-1.5">
            <span id={`${id}-guardia`} className="text-pie text-texto-secundario">
              Reactivar en la guardia
            </span>
            <span className="flex flex-wrap gap-1.5">
              {guardias.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  disabled={falta}
                  onClick={() => reactivar(g)}
                  aria-label={`${g.nombre}: reactivar a ${p.nombre} en esta guardia`}
                  className={clases(TOQUE, "min-w-14 flex-1 bg-verde-suave px-3 text-verde-texto")}
                >
                  {g.nombre}
                </button>
              ))}
              <button
                type="button"
                disabled={falta}
                onClick={() => reactivar(null)}
                aria-label={`Asignar después la guardia de ${p.nombre} y reactivar`}
                className={clases(TOQUE, "flex-[2] bg-relleno px-3 text-texto")}
              >
                Asignar después
              </button>
            </span>
          </div>
        ) : (
          <button
            type="button"
            disabled={falta}
            onClick={() => reactivar(null)}
            className={clases(TOQUE, "bg-verde px-4 text-sobre-verde")}
          >
            Reactivar
          </button>
        )}
        {error ? (
          <p role="alert" className="text-pie text-rojo-texto">
            {error}
          </p>
        ) : null}
      </div>
      <p className="px-4 text-pie text-texto-secundario">
        Vuelve la misma persona, con su historial y su PIN de siempre.
      </p>
    </div>
  );
}
