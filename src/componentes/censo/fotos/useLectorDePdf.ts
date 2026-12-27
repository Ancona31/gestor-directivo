"use client";

import { useEffect, useState } from "react";
import { avisarVersionNueva, esClienteDesactualizado } from "@/lib/navegacion/version-nueva";

type Pieza = typeof import("../DocumentoPdf");
let bajada: Pieza | null = null;

/** Lo que se espera sin enseñar nada: con buena red, el lector llega antes. */
const ESPERA_MS = 300;

/**
 * El lector de PDF, que se baja la primera vez que se abre un documento: la ficha no pesa más por
 * tenerlo. `tarda` dice que ya hay que enseñar la espera (o que no llegó: `error`).
 */
export function useLectorDePdf(hacefalta: boolean, intento: number) {
  const [pieza, setPieza] = useState<Pieza | null>(bajada);
  const [estado, setEstado] = useState<{ tarda: boolean; error: string | null }>(NADA);
  const falta = hacefalta && pieza === null;
  useEffect(() => {
    if (!falta) return;
    let vigente = true;
    const espera = window.setTimeout(() => setEstado({ tarda: true, error: null }), ESPERA_MS);
    import("../DocumentoPdf").then(
      (m) => {
        bajada = m;
        if (vigente) setPieza(m);
      },
      (e: unknown) => {
        if (!vigente) return;
        clearTimeout(espera);
        if (navigator.onLine && esClienteDesactualizado(e)) avisarVersionNueva();
        setEstado({
          tarda: true,
          error: "No se pudo abrir el archivo. Revisa la conexión y reintenta.",
        });
      },
    );
    return () => {
      vigente = false;
      clearTimeout(espera);
      setEstado(NADA);
    };
  }, [falta, intento]);
  return { Documento: pieza?.default, ...estado };
}

const NADA = { tarda: false, error: null };
