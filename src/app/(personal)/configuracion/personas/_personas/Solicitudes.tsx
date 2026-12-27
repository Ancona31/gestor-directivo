"use client";

import { useState, type ReactNode } from "react";
import { Aviso, Notificacion } from "@/componentes/ui";
import { TEXTO_FALTA } from "@/lib/acceso/configuracion-acceso";
import { BandejaSolicitudes } from "../../../jefatura/accesos/BandejaSolicitudes";
import type { LecturaAccesos } from "../../../jefatura/accesos/datos";
import { InvitarConEnlace } from "../../../jefatura/accesos/InvitarConEnlace";

/**
 * Pestaña Solicitudes (entrega 2A): la bandeja «Esperan tu autorización» y la tarjeta «Invitar con
 * un enlace» de Acceso, tal cual (mismos componentes y acciones; solo cambia dónde se montan).
 * Autorizar es un toque en el renglón. Arriba, lo que le falta al acceso fuera de la app (en rojo,
 * como en Accesos); abajo, los avisos de acceso sin leer.
 */
export function Solicitudes({
  lectura,
  avisos,
}: {
  lectura: Pick<
    LecturaAccesos,
    | "faltan"
    | "invitacion"
    | "solicitudes"
    | "personas"
    | "guardias"
    | "origen"
    | "direccion"
    | "titular"
    | "generadoEn"
  >;
  /** Avisos de acceso sin leer (los arma el servidor): van debajo, después de lo que espera. */
  avisos?: ReactNode;
}) {
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { faltan, invitacion, solicitudes, origen, direccion, titular } = lectura;
  const alError = (e: string) => {
    setAviso(null);
    setError(e);
  };
  return (
    <div className="flex flex-col gap-6">
      {faltan.length ? (
        <Aviso tono="error" titulo="Falta configurar el acceso" className="text-pretty">
          <ul className="flex list-none flex-col gap-1.5 pl-0" data-faltas-del-acceso="">
            {faltan.map((f) => (
              <li key={f} data-falta={f}>
                {TEXTO_FALTA[f]}
              </li>
            ))}
          </ul>
        </Aviso>
      ) : null}
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}

      <BandejaSolicitudes
        solicitudes={solicitudes}
        guardias={lectura.guardias}
        servicio={direccion.servicio}
        generadoEn={lectura.generadoEn}
        alError={alError}
        personas={lectura.personas}
      />

      {invitacion ? (
        <InvitarConEnlace
          codigo={invitacion.codigo}
          recibe={invitacion.recibe}
          // Aquí la bandeja va arriba de la tarjeta, con su número: sin el aviso «… más abajo»
          // que la tarjeta pone en Accesos (donde la bandeja va debajo).
          esperan={0}
          origen={origen}
          servicio={direccion.servicio}
          hospital={direccion.hospital}
          titular={titular}
          alAviso={(texto) => {
            setError(null);
            setAviso(texto);
          }}
          alError={alError}
        />
      ) : null}

      {avisos}

      <Notificacion
        visible={aviso !== null}
        alCerrar={() => setAviso(null)}
        titulo={aviso ?? ""}
        icono="cheque"
        tono="verde"
        duracion={2600}
      />
    </div>
  );
}
