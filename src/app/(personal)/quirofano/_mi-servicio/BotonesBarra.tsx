"use client";

import { useState } from "react";
import { Hoja, Icono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { RUTA_QUIROFANO_COLEGIADA } from "@/lib/navegacion/bloques";
import type { SinCierreBd } from "@/lib/datos/quirofano/cierre";
import type { Urgencia } from "@/lib/dominio/quirofano/urgencias";
import { ListaSinCierre } from "../cierre/_cierre/SinCierre";
import { UrgenciasDeLaGuardia } from "../_urgencias/UrgenciasDeLaGuardia";

/**
 * Botones compactos de la barra de «Mi servicio» (QY, «el tablero manda»): lo que antes eran
 * tarjetas grandes sobre el tablero ahora es un botón con su número que abre su hoja.
 */

/**
 * «Urgencias N» (Q3C): abre la lista de la guardia con «Solicitar urgencia», «Paquete», «Cerrar a
 * mano» y las de guardias anteriores sin cerrar. En el teléfono va flotando abajo.
 */
export function BotonUrgencias({
  zona,
  guardiaTexto,
  urgencias,
  sinCerrar,
}: {
  zona: string;
  guardiaTexto: string;
  urgencias: Urgencia[];
  sinCerrar: Urgencia[];
}) {
  const [abierta, setAbierta] = useState(false);
  const abiertas = urgencias.filter((u) => u.estado === "programada").length + sinCerrar.length;
  return (
    <>
      <button
        type="button"
        className="qy-pill"
        data-tono="urgencia"
        aria-haspopup="dialog"
        aria-expanded={abierta}
        onClick={() => setAbierta(true)}
        data-boton-urgencias=""
        aria-label={`Urgencias de la guardia: ${urgencias.length}${sinCerrar.length ? `; ${sinCerrar.length} de guardias anteriores sin cerrar` : ""}`}
      >
        Urgencias <b className="qy-cuenta">{urgencias.length}</b>
        {abiertas ? <i className="qy-punto-av" aria-hidden="true" /> : null}
      </button>
      <Hoja
        abierto={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Urgencias de la guardia"
        descripcion={guardiaTexto}
      >
        <UrgenciasDeLaGuardia
          zona={zona}
          guardiaTexto={guardiaTexto}
          urgencias={urgencias}
          sinCerrar={sinCerrar}
          enHoja
        />
      </Hoja>
    </>
  );
}

/** «N sin cierre» (Q3B, jefe y suplente): solo si hay; abre la lista con su «Cerrar». */
export function BotonSinCierre({ lista, zona }: { lista: readonly SinCierreBd[]; zona: string }) {
  const [abierta, setAbierta] = useState(false);
  if (!lista.length) return null;
  const texto = lista.length === 1 ? "1 sin cierre" : `${lista.length} sin cierre`;
  return (
    <>
      <button
        type="button"
        className="qy-pill"
        data-tono="rojo"
        aria-haspopup="dialog"
        aria-expanded={abierta}
        onClick={() => setAbierta(true)}
        data-sin-cierre=""
        aria-label={`${lista.length === 1 ? "1 cirugía" : `${lista.length} cirugías`} sin cierre registrado`}
      >
        <Icono nombre="atencion" tamano={14} />
        {texto}
      </button>
      <Hoja
        abierto={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Sin cierre registrado"
        descripcion="Pasaron más de 6 horas de su fin sin registrar cómo terminó."
      >
        <ListaSinCierre lista={lista} zona={zona} />
      </Hoja>
    </>
  );
}

/**
 * «Colegiada» (jefe y suplente, decisión del 17-dic): en el teléfono no hay otra entrada al tablero
 * colegiado (no está en las pestañas ni en «Más»); va flotando junto a «Por programar» y
 * «Urgencias». En la computadora no sale: la barra lateral ya la tiene.
 */
export function BotonColegiada() {
  return (
    <EnlaceTransicion
      href={RUTA_QUIROFANO_COLEGIADA}
      transicion="avanzar"
      className="qy-pill"
      data-boton-colegiada=""
    >
      Colegiada
    </EnlaceTransicion>
  );
}
