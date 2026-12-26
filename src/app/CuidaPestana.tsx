"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useState } from "react";
import { Aviso, Boton } from "@/componentes/ui";
import { rutaDeAcceso } from "@/lib/acceso/rutas-acceso";
import {
  enPantalla,
  hayQueDecirQueSeBorro,
  olvidarSeBorro,
  revisar,
  terminoLaSesion,
  vaciarPestana,
  vigilarPestana,
} from "@/lib/navegacion/pestana";
import { sinMotivo } from "@/lib/acceso/sin-sesion";
import { taparPantalla } from "./(personal)/_acceso/CubiertaSesion";

/**
 * En el marco de las pantallas con sesión: la pestaña es de quien está (lib/navegacion/pestana.ts).
 * En las de acceso todavía no se enseña lo de nadie.
 */
export function CuidaPestana() {
  const ruta = usePathname();
  useLayoutEffect(() => vigilarPestana(taparPantalla), []);
  useLayoutEffect(() => {
    if (ruta === "/elige-nombre") vaciarPestana();
    else if (!rutaDeAcceso(ruta)) enPantalla();
  }, [ruta]);
  return rutaDeAcceso(ruta) ? <AvisoSeBorro /> : null;
}

/** En lo público: si la sesión terminó, lo que este documento enseñó se quita con una carga completa. */
export function PestanaSinSesion() {
  const ruta = usePathname();
  useLayoutEffect(() => vigilarPestana(taparPantalla), []);
  useEffect(() => {
    const aqui = sinMotivo(window.location.href);
    if (!aqui) return revisar();
    window.history.replaceState(window.history.state, "", aqui);
    terminoLaSesion(aqui);
  }, [ruta]);
  return <AvisoSeBorro />;
}

/** Salió en otra pestaña y en esta había algo a medias: se borró, y se dice. */
function AvisoSeBorro() {
  const [hay, setHay] = useState(false);
  useEffect(() => {
    if (hayQueDecirQueSeBorro()) queueMicrotask(() => setHay(true));
  }, []);
  if (!hay) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--zona-superior)+0.5rem)] z-[55] flex flex-col items-center px-4">
      <div data-se-borro="" className="pointer-events-auto w-full max-w-sm rounded-grupo shadow-lg">
        <Aviso
          tono="atencion"
          anunciar="urgente"
          titulo="Saliste en otra pestaña"
          accion={
            <Boton
              variante="tintado"
              tamano="compacto"
              onClick={() => {
                olvidarSeBorro();
                setHay(false);
              }}
            >
              Entendido
            </Boton>
          }
        >
          Lo que tenías a medias en esta se borró.
        </Aviso>
      </div>
    </div>
  );
}
