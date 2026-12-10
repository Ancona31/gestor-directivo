"use client";

import { useId, useState } from "react";
import { clases, Icono } from "@/componentes/ui";
import type { EquipoDelRelevo } from "@/lib/datos/guardias";
import { inicialesDe } from "@/lib/dominio/entrega";
import { textoAusencia } from "@/lib/dominio/plantilla";

/**
 * Quién entrega y quién recibe (ronda del 2 dic, punto 30): en lugar de las dos tablas de nombres,
 * una franja compacta «Guardia B → Guardia C» con un círculo de iniciales por residente (en gris
 * quien falta). Al tocarla se despliegan los nombres completos; al tocarla otra vez se pliega.
 * Solo informa: la entrega es de guardia a guardia y no se elige a nadie.
 */
export function FranjaGuardias({
  entrega,
  recibe,
  fotos = {},
}: {
  entrega: EquipoDelRelevo;
  recibe: EquipoDelRelevo;
  /** Fotos de perfil vigentes (id → URL firmada, un lote por pantalla, 0809); sin foto, iniciales. */
  fotos?: Record<string, string>;
}) {
  const [abierta, setAbierta] = useState(false);
  const id = useId();
  return (
    <div
      data-relevo=""
      data-franja-guardias={abierta ? "abierta" : "plegada"}
      className="esquina-continua overflow-hidden rounded-[18px] bg-superficie shadow-[0_0_0_0.5px_var(--vidrio-canto),0_4px_14px_-10px_var(--sombra-2)]"
    >
      <button
        type="button"
        aria-expanded={abierta}
        aria-controls={id}
        aria-label={`Guardia ${entrega.guardia} entrega a Guardia ${recibe.guardia}. ${
          abierta ? "Ocultar" : "Ver"
        } los nombres`}
        onClick={() => setAbierta((a) => !a)}
        className="boton-resorte flex min-h-14 w-full items-center gap-2 px-3.5 py-2.5 text-left active:bg-relleno"
      >
        {/* En el teléfono, con 5 por guardia, la que recibe pasa al segundo renglón. */}
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1.5">
          <span className="flex items-center gap-2">
            <Equipo equipo={entrega} papel="entrega" fotos={fotos} />
            <Icono
              nombre="flecha-derecha"
              tamano={18}
              grosor={2.4}
              className="shrink-0 text-texto-secundario"
            />
          </span>
          <Equipo equipo={recibe} papel="recibe" fotos={fotos} />
        </span>
        <Icono
          nombre="chevron-abajo"
          tamano={16}
          grosor={2.4}
          className={clases(
            "shrink-0 text-texto-cuaternario transition-transform duration-(--duracion-instante) motion-reduce:transition-none",
            abierta && "rotate-180",
          )}
        />
      </button>
      <div
        id={id}
        className={clases(
          "grid transition-[grid-template-rows] duration-(--duracion-media) ease-(--ease-salida) motion-reduce:transition-none",
          abierta ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        {/* Plegada: fuera del orden de tabulación y del lector (inert) y sin pintarse al terminar
            de plegarse (visibility se anima de forma discreta: cambia al final). */}
        <div
          className={clases(
            "min-h-0 overflow-hidden transition-[visibility] duration-(--duracion-media) motion-reduce:transition-none",
            abierta ? "visible" : "invisible",
          )}
          inert={!abierta}
        >
          <div className="grid gap-3 border-t border-separador px-3.5 pt-2.5 pb-3 sm:grid-cols-2">
            <Nombres equipo={entrega} papel="Entrega" />
            <Nombres equipo={recibe} papel="Recibe" />
          </div>
        </div>
      </div>
    </div>
  );
}

const COLOR = { entrega: "bg-sistema-indigo", recibe: "bg-sistema-azul" } as const;

function Equipo({
  equipo,
  papel,
  fotos,
}: {
  equipo: EquipoDelRelevo;
  papel: "entrega" | "recibe";
  fotos: Record<string, string>;
}) {
  const nadie = !equipo.presentes.length && !equipo.ausentes.length;
  return (
    <span data-franja-equipo={papel} className="flex shrink-0 items-center gap-2">
      <b className="shrink-0 text-subencabezado font-semibold whitespace-nowrap text-texto">
        Guardia {equipo.guardia}
      </b>
      {nadie ? (
        <span className="truncate text-pie text-texto-cuaternario">sin residentes</span>
      ) : (
        // Juntos pero sin encimarse, cada uno con un anillo del color del fondo que los separa: las
        // iniciales ya no quedan tapadas por el siguiente (arreglo visual de la integración del 2 dic).
        <span aria-hidden="true" className="flex">
          {equipo.presentes.map((x) => (
            <Circulo
              key={x.id}
              nombre={x.nombre}
              foto={fotos[x.id]}
              clase={clases(COLOR[papel], "text-white")}
            />
          ))}
          {equipo.ausentes.map((x) => (
            <Circulo
              key={x.id}
              nombre={x.nombre}
              foto={fotos[x.id]}
              ausente
              // Gris opaco: el relleno es translúcido y dejaba ver el círculo de atrás.
              clase="bg-superficie bg-[linear-gradient(var(--color-relleno),var(--color-relleno))] text-texto-cuaternario"
            />
          ))}
        </span>
      )}
    </span>
  );
}

function Circulo({
  nombre,
  clase,
  ausente,
  foto,
}: {
  nombre: string;
  clase: string;
  ausente?: boolean;
  foto?: string;
}) {
  return (
    <span
      data-circulo=""
      data-ausente={ausente ? "" : undefined}
      data-avatar={foto ? "foto" : "iniciales"}
      title={nombre}
      className={clases(
        "relative inline-grid size-7 shrink-0 place-items-center overflow-hidden rounded-full text-[11px] font-bold tracking-[0.02em] ring-2 ring-superficie",
        clase,
      )}
    >
      {inicialesDe(nombre)}
      {foto ? (
        // eslint-disable-next-line @next/next/no-img-element -- URL firmada privada de vida corta (sin optimizador ni caché)
        <img
          src={foto}
          alt=""
          draggable={false}
          decoding="async"
          referrerPolicy="no-referrer"
          className={clases(
            "absolute inset-0 size-full rounded-full object-cover",
            ausente && "opacity-45 grayscale",
          )}
        />
      ) : null}
    </span>
  );
}

/**
 * «Falta · Vacaciones» para quien puede ver el motivo (jefe, su suplente o la propia persona);
 * «Ausente» para los demás: la base no les manda el motivo (0270).
 */
const ausencia = (m: string | null) => (m ? `Falta · ${textoAusencia(m)}` : "Ausente");

function Nombres({ equipo, papel }: { equipo: EquipoDelRelevo; papel: "Entrega" | "Recibe" }) {
  const nadie = !equipo.presentes.length && !equipo.ausentes.length;
  return (
    <div data-equipo={papel === "Entrega" ? "entrega" : "recibe"} data-guardia={equipo.guardia}>
      <p className="mb-1 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
        {papel} · Guardia {equipo.guardia}
      </p>
      <ul role="list" aria-label={`Integrantes de la Guardia ${equipo.guardia}`} className="pl-0">
        {equipo.presentes.map((x) => (
          <li key={x.id} data-integrante="" className="flex items-baseline gap-2 py-0.5">
            {x.grado ? (
              <span className="w-7 shrink-0 text-pie font-semibold text-texto-secundario">
                {x.grado}
              </span>
            ) : null}
            <span className="text-[15px] leading-5 font-semibold text-texto [overflow-wrap:anywhere]">
              {x.nombre}
            </span>
          </li>
        ))}
        {equipo.ausentes.map((x) => (
          <li
            key={x.id}
            data-integrante=""
            data-ausente=""
            className="flex flex-wrap items-baseline gap-x-2 py-0.5"
          >
            {x.grado ? (
              <span className="w-7 shrink-0 text-pie font-semibold text-texto-cuaternario">
                {x.grado}
              </span>
            ) : null}
            <span className="text-[15px] leading-5 font-medium text-texto-cuaternario [overflow-wrap:anywhere]">
              {x.nombre}
            </span>
            <span className="text-pie font-semibold text-naranja-texto">{ausencia(x.motivo)}</span>
          </li>
        ))}
        {nadie ? (
          <li className="py-0.5 text-[15px] text-texto-cuaternario">Sin residentes asignados</li>
        ) : null}
      </ul>
    </div>
  );
}
