"use client";

import { useState, useTransition } from "react";
import { Boton } from "@/componentes/ui";
import { fechaDiaMes } from "@/lib/dominio/quirofano/dia";
import { problemaDeRenovacion } from "@/lib/dominio/quirofano/mis-solicitudes";
import {
  NOMBRE_PUNTO,
  venceEl,
  type PuntoProtocolo,
  type VigenciasMeses,
} from "@/lib/dominio/quirofano/vigencias";
import { SIN_SABER_SI_SE_GUARDO } from "@/lib/dominio/quirofano/sin-respuesta";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { renovarEstudioExterna } from "@/lib/servidor/quirofano/solicitud-externa";
import { PuntoTelefono } from "./PuntoTelefono";

/**
 * La fecha del estudio nuevo de un punto vencido (1264): Hoy, Ayer u otra, y «Guardar». Va en dos
 * toques porque ya guardada no se puede regresar a una anterior. El archivo es opcional y se sube al
 * elegirlo, con o sin fecha.
 */
export function RenovarEstudio({
  cirugiaId,
  punto,
  anterior,
  hoy,
  vigencias,
  cabenArchivos,
  alAdjuntar,
  alGuardar,
}: {
  cirugiaId: string;
  punto: PuntoProtocolo;
  /** La fecha que tenía: la nueva va después. */
  anterior: string;
  hoy: string;
  vigencias: VigenciasMeses;
  cabenArchivos: boolean;
  alAdjuntar: (f: File) => void;
  alGuardar: (texto: string) => void;
}) {
  const [fecha, setFecha] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, guardar] = useTransition();
  const problema = fecha ? problemaDeRenovacion(punto, fecha, anterior, hoy, vigencias) : null;
  const nombre = NOMBRE_PUNTO[punto];
  const venceAntes = venceEl(anterior, vigencias[punto]);

  return (
    <div
      className="esquina-continua overflow-hidden rounded-xl bg-relleno/60"
      data-renovar-estudio={punto}
    >
      <ul role="list" className="list-none pl-0">
        <PuntoTelefono
          punto={punto}
          valor={{ ok: Boolean(fecha), fecha }}
          hoy={hoy}
          desde={anterior}
          estado={
            problema ??
            (fecha
              ? `Del ${fechaDiaMes(fecha)} · vigente hasta el ${fechaDiaMes(venceEl(fecha, vigencias[punto]))}`
              : `El que tienes es del ${fechaDiaMes(anterior)} y ${
                  venceAntes <= hoy ? "venció" : "vence"
                } el ${fechaDiaMes(venceAntes)}. ¿De cuándo es el nuevo?`)
          }
          problema={problema !== null}
          invalido={false}
          cabenArchivos={cabenArchivos}
          elegidos={null}
          alCambiar={(v) => {
            setError(null);
            setFecha(v.fecha);
          }}
          alAgregarArchivos={([f]) => {
            if (f) alAdjuntar(f);
          }}
        />
      </ul>
      {fecha && !problema ? (
        <div className="px-4 pb-3">
          <Boton
            ancho="completo"
            forma="redondeada"
            cargando={guardando}
            data-guardar-estudio={punto}
            onClick={() =>
              guardar(async () => {
                const r = await renovarEstudioExterna(cirugiaId, punto, fecha).catch(
                  siFallaLaAccion(() => ({ ok: false as const, error: SIN_SABER_SI_SE_GUARDO })),
                );
                if (r.ok) alGuardar(`${nombre}: quedó con fecha del ${fechaDiaMes(fecha)}.`);
                else setError(r.error);
              })
            }
          >
            Guardar fecha
          </Boton>
        </div>
      ) : null}
      {error ? (
        <p className="px-4 pb-3 text-pie text-rojo-texto" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
