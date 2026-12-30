"use client";

/** El egreso con lo que ya se leyó, sobre la ficha: salir es quitarlo de encima (EgresoEnLaFicha.tsx). */
import { useEffect, useMemo, useRef } from "react";
import type { EgresoSobreLaFicha as Datos } from "@/lib/datos/censo/egreso";
import { EgresoDelPaciente } from "./EgresoDelPaciente";
import { SalirDelEmbudo } from "./EmbudosSalida";
import { ProveedorVigente } from "./vigente";

export default function EgresoSobreLaFicha({
  datos,
  alSalir,
}: {
  datos: Datos;
  alSalir: () => void;
}) {
  const { ahora, ...egreso } = datos;
  const salir = useRef(alSalir);
  useEffect(() => {
    salir.current = alSalir;
  });
  const quitar = useMemo(() => () => salir.current(), []);
  return (
    <SalirDelEmbudo value={quitar}>
      <ProveedorVigente de={ahora && { estanciaId: egreso.p.estanciaId, valoracion: null, ahora }}>
        <EgresoDelPaciente {...egreso} />
      </ProveedorVigente>
    </SalirDelEmbudo>
  );
}
