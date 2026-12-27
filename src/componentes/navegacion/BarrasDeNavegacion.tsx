"use client";

import { usePathname } from "next/navigation";
import { use, type MouseEvent } from "react";
import {
  conPildora,
  marcoDeRuta,
  pildoraDeRuta,
  rutaDelMarco,
} from "@/lib/navegacion/barra-modulos";
import { RUTA_PASE_VISITA, vistaDeRuta } from "@/lib/navegacion/bloques";
import { BarraLateralBloques } from "./BarraLateralBloques";
import { BarraSuperior } from "./BarraSuperior";
import { useAnunciar, useEstadoDelMarco, type LoAnunciado } from "./estado-del-marco";
import { PildoraBloque } from "./PildoraBloque";

/**
 * La barra lateral y la de módulos (arriba en computadora y tableta; píldora en el teléfono): una sola
 * de cada una, montada en el layout del personal, fuera de lo que se anima al navegar. Al cambiar de
 * pantalla solo cambia lo elegido; ni se mueven ni se vuelven a armar.
 *
 * Quién mira llega del layout (`datos`, sin esperarlo) y de cada pantalla (`AnunciaMarco`), y no se
 * borra mientras la siguiente carga. Dónde van, por la ruta (lib/navegacion/barra-modulos.ts).
 */
export function BarrasDeNavegacion({ datos }: { datos: Promise<LoAnunciado | null> }) {
  const inicial = use(datos);
  useAnunciar(inicial);
  const { anunciado, conMarco, sinMarco } = useEstadoDelMarco();
  const ruta = usePathname();
  const lleva = marcoDeRuta(ruta);
  const actual = anunciado ?? inicial;

  if (lleva === "no" || (lleva === "segun" && !conMarco) || sinMarco > 0) return null;
  if (!actual) return <LugarDeLaLateral />;

  const { persona } = actual;
  const activo = rutaDelMarco(ruta);
  const vista = vistaDeRuta(activo);
  return (
    <div
      data-ambiente={vista.tipo === "bloque" ? "clinico" : "administrativo"}
      data-en-pase={activo.startsWith(RUTA_PASE_VISITA) ? "" : undefined}
      className="contents"
    >
      <a
        href="#contenido"
        onClick={irAlContenido}
        className="sr-only z-50 rounded-full bg-acento-solido px-4 py-2 text-sobre-acento focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Saltar al contenido
      </a>
      <BarraLateralBloques
        // Otra persona, otra barra: nada de lo de la anterior se queda.
        key={persona.id}
        activo={activo}
        servicio={actual.servicio ?? null}
        persona={persona}
        contador={actual.contador}
        cuentas={actual.cuentas}
        entrega={inicial?.entrega}
      />
      {persona.esJefe ? <BarraSuperior activo={activo} fecha={actual.fecha} /> : null}
      {conPildora(pildoraDeRuta(activo), persona.esJefe) ? (
        <PildoraBloque activo={activo} personal={persona.esJefe ? null : persona} />
      ) : null}
    </div>
  );
}

/** Next conserva ocultas las pantallas anteriores, cada una con su #contenido: se va a la visible. */
function irAlContenido(e: MouseEvent) {
  const visible = [...document.querySelectorAll<HTMLElement>("[data-escena]")].find(
    (x) => x.getClientRects().length > 0,
  );
  if (!visible) return;
  e.preventDefault();
  visible.tabIndex = -1;
  visible.focus();
}

/** Mientras se sabe quién mira: el lugar de la barra lateral, vacío. */
export function LugarDeLasBarras() {
  return marcoDeRuta(usePathname()) === "si" ? <LugarDeLaLateral /> : null;
}

function LugarDeLaLateral() {
  return (
    <div
      aria-hidden="true"
      data-barra-lateral=""
      data-lugar=""
      className="vidrio vidrio-pestanas esquina-continua fixed z-30 hidden w-(--ancho-barra-lateral) rounded-[1.375rem] md:block"
    />
  );
}
