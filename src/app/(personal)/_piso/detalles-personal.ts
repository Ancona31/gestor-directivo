"use client";

import { unstable_isUnrecognizedActionError } from "next/navigation";
import { useEffect, useState } from "react";
import { avisarVersionNueva, esClienteDesactualizado } from "@/lib/navegacion/version-nueva";
import { leerDetallesPersonalAccion } from "./acciones";

/**
 * "R2 · Guardia A" por persona, para acompañar el nombre de un residente en la ficha (quién
 * ingresó, quién cerró un pendiente, tratante temporal). Una lectura ligera compartida por todas
 * las fichas de la página, que se renueva cada 5 minutos (la guardia cambia de día en día). Si no
 * se puede leer, la ficha muestra solo el nombre, como antes.
 */
type Detalles = Readonly<Record<string, string>>;

const VIGENCIA_MS = 5 * 60_000;
let guardado: { en: number; promesa: Promise<Detalles> } | null = null;

function leer(): Promise<Detalles> {
  if (guardado && Date.now() - guardado.en < VIGENCIA_MS) return guardado.promesa;
  const promesa = leerDetallesPersonalAccion().then(
    (r) => (r.ok ? r.valor : {}),
    (e: unknown) => {
      // De un despliegue anterior: el aviso de versión nueva (como cualquier otra lectura).
      if (unstable_isUnrecognizedActionError(e) || esClienteDesactualizado(e)) avisarVersionNueva();
      return {};
    },
  );
  const este = { en: Date.now(), promesa };
  guardado = este;
  // Una lectura fallida no se guarda: la siguiente ficha vuelve a intentar.
  void promesa.then((d) => {
    if (Object.keys(d).length === 0 && guardado === este) guardado = null;
  });
  return promesa;
}

export function useDetallesPersonal(): Detalles {
  const [detalles, setDetalles] = useState<Detalles>({});
  useEffect(() => {
    let vigente = true;
    void leer().then((d) => {
      if (vigente) setDetalles(d);
    });
    return () => {
      vigente = false;
    };
  }, []);
  return detalles;
}
