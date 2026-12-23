"use client";

import { useState } from "react";
import { MaterialUsadoDe } from "@/app/(personal)/_material/MaterialUsadoDe";
import { Hoja } from "@/componentes/ui";
import type { FaltaMaterialUsado } from "@/lib/datos/material/usado";
import { fechaCorta } from "@/lib/dominio/quirofano/dia";
import "./datos-ficha.css";

/** Las cirugías cerradas a las que les falta el material usado: cada una se completa ahí mismo. */
export function ListaFaltaUsado({
  lista,
  alGuardar,
}: {
  lista: readonly FaltaMaterialUsado[];
  alGuardar: () => void;
}) {
  return (
    <ul role="list" className="msd-usado" data-falta-usado="">
      {lista.map((x) => (
        <li key={x.cirugiaId}>
          <p>
            <b>{x.paciente}</b>
            <small>{[x.procedimiento, fechaCorta(x.dia)].filter(Boolean).join(" · ")}</small>
          </p>
          <MaterialUsadoDe cirugiaId={x.cirugiaId} alGuardar={alGuardar} />
        </li>
      ))}
    </ul>
  );
}

/** «Falta material usado N»: solo si hay; abre la lista. */
export function BotonFaltaUsado({
  lista,
  alGuardar,
}: {
  lista: readonly FaltaMaterialUsado[];
  alGuardar: () => void;
}) {
  const [abierta, setAbierta] = useState(false);
  if (!lista.length && !abierta) return null;
  return (
    <>
      <button
        type="button"
        className="qy-pill"
        data-tono="naranja"
        aria-haspopup="dialog"
        aria-expanded={abierta}
        onClick={() => setAbierta(true)}
        data-boton-falta-usado=""
      >
        Falta material usado <b className="qy-cuenta">{lista.length}</b>
      </button>
      <Hoja abierto={abierta} alCerrar={() => setAbierta(false)} titulo="Falta material usado">
        {lista.length ? (
          <ListaFaltaUsado lista={lista} alGuardar={alGuardar} />
        ) : (
          <p className="text-subencabezado text-texto-secundario">Ya no falta ninguno.</p>
        )}
      </Hoja>
    </>
  );
}
