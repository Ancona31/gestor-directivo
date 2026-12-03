"use client";

import { usePathname } from "next/navigation";
import { useConsultaMedia } from "@/componentes/calendario/useConsultaMedia";
import {
  copiarTexto,
  EnlaceTransicion,
  Icono,
  Inspector,
  PantallaEmpujada,
} from "@/componentes/ui";
import { RUTA_PASE_VISITA } from "@/lib/navegacion/bloques";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import { camaAjena } from "@/lib/dominio/censo";
import { usePiso } from "./contexto";
import { Ficha, lineaIdentidad, textoCopia } from "./Ficha";
import { LimiteFicha } from "./LimiteFicha";
import { textoCama } from "./piezas";

export const ANCHO_INSPECTOR = 392;
/** Desde aquí la ficha es inspector (lg de Tailwind, el mismo corte que la hoja y el inspector). */
const CONSULTA_ESCRITORIO = "(min-width: 1024px)";

/**
 * La ficha del paciente elegido en sus dos presentaciones: empujada de lado en el teléfono (7A)
 * e inspector a la derecha en escritorio, con la pantalla de atrás visible.
 */
export function PanelFicha({
  p,
  alCerrar,
  volverEtiqueta,
  arriba = 8,
}: {
  p: PacienteDelCenso | null;
  alCerrar: () => void;
  volverEtiqueta: string;
  arriba?: number;
}) {
  const piso = usePiso();
  // Una sola ficha montada: antes vivían las dos (la hoja oculta con CSS en escritorio y el
  // inspector oculto en el teléfono) y cada una leía historial, fotos, labs y adjuntos: el doble
  // de peticiones. Mientras no se sabe el ancho (hidratación), ninguna.
  const escritorio = useConsultaMedia(CONSULTA_ESCRITORIO);
  // «Pase de visita» desde esta cama (p2); dentro del pase no se ofrece.
  const enPase = usePathname()?.startsWith(RUTA_PASE_VISITA) ?? false;
  const pase = (clase: string, tamano: number) =>
    p && !enPase ? (
      <EnlaceTransicion
        href={`${RUTA_PASE_VISITA}?paciente=${p.estancia_id}`}
        transicion="presentar"
        data-pase-desde-ficha=""
        aria-label="Pase de visita desde este paciente"
        title="Pase de visita desde este paciente"
        className={clase}
      >
        <Icono nombre="estetoscopio" tamano={tamano} grosor={2.2} />
      </EnlaceTransicion>
    ) : null;
  const copiar = p ? (
    <span className="flex items-center gap-1.5">
      {pase(
        "boton-resorte relative inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-relleno text-acento after:absolute after:-inset-1.5 after:content-['']",
        15,
      )}
      <button
        type="button"
        onClick={async () => {
          if (await copiarTexto(textoCopia(p)))
            piso.avisar({ titulo: "Datos del paciente copiados", icono: "copiar", tono: "verde" });
        }}
        aria-label="Copiar datos del paciente"
        title="Copiar datos (nombre, NSS, agregado, edad, género, cama, diagnóstico)"
        className="boton-resorte relative inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-relleno text-acento after:absolute after:-inset-1.5 after:content-['']"
      >
        <Icono nombre="copiar" tamano={15} grosor={2.2} />
      </button>
    </span>
  ) : null;

  return (
    <>
      <PantallaEmpujada
        abierto={p !== null && escritorio === false}
        alVolver={alCerrar}
        titulo={p?.paciente.nombre ?? ""}
        volverEtiqueta={volverEtiqueta}
        acciones={
          p ? (
            <span className="flex items-center gap-2">
              {pase(
                "vidrio vidrio-barra boton-resorte texto-sobre-vidrio relative inline-flex size-10 items-center justify-center rounded-full text-acento after:absolute after:-inset-0.5 after:content-['']",
                18,
              )}
              <button
                type="button"
                onClick={async () => {
                  if (await copiarTexto(textoCopia(p)))
                    piso.avisar({
                      titulo: "Datos del paciente copiados",
                      icono: "copiar",
                      tono: "verde",
                    });
                }}
                aria-label="Copiar datos del paciente"
                className="vidrio vidrio-barra boton-resorte texto-sobre-vidrio relative inline-flex size-10 items-center justify-center rounded-full text-acento after:absolute after:-inset-0.5 after:content-['']"
              >
                <Icono nombre="copiar" tamano={18} grosor={2.2} />
              </button>
            </span>
          ) : null
        }
      >
        {p ? (
          <div className="mx-auto max-w-2xl px-4">
            <LimiteFicha clave={p.estancia_id}>
              <Ficha p={p} />
            </LimiteFicha>
          </div>
        ) : null}
      </PantallaEmpujada>

      <Inspector
        abierto={p !== null && escritorio === true}
        alCerrar={alCerrar}
        ancho={ANCHO_INSPECTOR}
        arriba={arriba}
        titulo={p?.paciente.nombre ?? ""}
        subtitulo={
          p
            ? `${textoCama(p.cama, camaAjena(p), p.espera_cama, !!p.fuera)} · ${lineaIdentidad(p)}`
            : ""
        }
        acciones={copiar}
      >
        {p ? (
          <LimiteFicha clave={p.estancia_id}>
            <Ficha p={p} enInspector />
          </LimiteFicha>
        ) : null}
      </Inspector>
    </>
  );
}
