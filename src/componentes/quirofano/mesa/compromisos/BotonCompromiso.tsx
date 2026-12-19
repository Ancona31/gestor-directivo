"use client";

import { useState } from "react";
import { Boton, Icono } from "@/componentes/ui";
import { ESTADO_COMPROMISO, puedeLevantar } from "@/lib/dominio/quirofano/mesa/junta";
import { diaCorto } from "@/lib/dominio/quirofano/mesa/textos";
import type { CirugiaMesa, LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { useCompromisosMesa } from "./contexto";
import { HojaCompromiso } from "./HojaCompromiso";
import { ServicioApoyo } from "./piezas";

/**
 * «+ Compromiso» de la ficha de la cirugía: solo el moderador (y mientras la junta siga viva); abre
 * `HojaCompromiso` ya ligada a esa cirugía. A quien no modera le dice «Solo lectura · los levanta el
 * moderador» (el lector, nada).
 */
export function BotonCompromiso({
  cirugia,
  lectura,
}: {
  cirugia: CirugiaMesa | null;
  lectura: LecturaMesa;
}) {
  const [abierta, setAbierta] = useState(false);
  if (lectura.rol === "lector") return null;
  if (!puedeLevantar(lectura))
    return (
      <span className="inline-flex items-center gap-1 text-leyenda text-texto-terciario">
        <Icono nombre="candado" tamano={13} />
        {lectura.rol === "moderador" ? "Junta cerrada" : "Solo lectura · los levanta el moderador"}
      </span>
    );
  return (
    <>
      <Boton
        tamano="compacto"
        icono="mas"
        onClick={() => setAbierta(true)}
        data-boton-compromiso={cirugia?.programacionId ?? "general"}
      >
        {cirugia ? "Compromiso" : "Compromiso general"}
      </Boton>
      {abierta ? (
        <HojaCompromiso cirugia={cirugia} lectura={lectura} alCerrar={() => setAbierta(false)} />
      ) : null}
    </>
  );
}

/**
 * La sección «Compromisos» de la ficha (maqueta v6): título, el botón (o «solo lectura») y los de
 * esa cirugía con su servicio, para cuándo, persona y estado. Para montar tal cual en la ficha.
 */
export function CompromisosDeCirugia({
  cirugia,
  lectura,
}: {
  cirugia: CirugiaMesa;
  lectura: LecturaMesa;
}) {
  const { actuales, pasados } = useCompromisosMesa(lectura);
  if (lectura.rol === "lector") return null;
  const vistos = new Set<string>();
  const suyos = [...actuales, ...pasados].filter(
    (k) => k.programacionId === cirugia.programacionId && !vistos.has(k.id) && vistos.add(k.id),
  );
  const porId = new Map(lectura.servicios.map((s) => [s.id, s]));
  return (
    <section className="flex flex-col gap-2" data-compromisos-de-cirugia="">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-pie font-semibold text-texto-secundario">Compromisos</h3>
        <BotonCompromiso cirugia={cirugia} lectura={lectura} />
      </div>
      {suyos.length ? (
        <ul className="flex flex-col overflow-hidden rounded-[14px] bg-relleno-suave">
          {suyos.map((k) => (
            <li
              key={k.id}
              className="flex flex-col gap-1 px-3 py-2.5 [&+&]:shadow-[inset_0_0.5px_0_var(--color-separador)]"
            >
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <ServicioApoyo
                  servicio={porId.get(k.responsableServicioHospitalId) ?? null}
                  tamano={14}
                  className="rounded-full bg-relleno px-2 py-0.5 text-leyenda font-semibold"
                />
                <b className="min-w-0 flex-1 text-pie font-semibold [overflow-wrap:anywhere]">
                  {k.texto}
                </b>
                <span className="text-leyenda font-semibold text-texto-terciario">
                  {ESTADO_COMPROMISO[k.estado]}
                </span>
              </span>
              <span className="text-leyenda text-texto-terciario [overflow-wrap:anywhere]">
                para {diaCorto(k.paraFecha)}
                {k.responsablePersona ? ` · ${k.responsablePersona}` : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-pie text-texto-terciario">Sin compromisos.</p>
      )}
    </section>
  );
}
