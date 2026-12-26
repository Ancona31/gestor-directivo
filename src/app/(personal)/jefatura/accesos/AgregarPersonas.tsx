"use client";

import { useId, useState } from "react";
import { useZona } from "@/componentes/ui";
import { diaYMes } from "@/lib/acceso/cuando";
import { cuantasDeGrupo } from "@/lib/acceso/formulario-personas";
import { fechaEn } from "@/lib/dominio/fechas";
import { agregarPersonasYEnviar } from "@/lib/servidor/envio-codigos";
import { AgregarYEnviar } from "../../_acceso/AgregarYEnviar";
import type { DatosHoja } from "../../_acceso/HojaCodigos";
import { GrupoAjustes, RenglonSegmentos } from "../../_piso/AjustesDelPendiente";
import { noSabemos } from "@/lib/navegacion/acciones";

type Grupo = "medico_base" | "residente";

const GRUPO: Record<Grupo, string> = { medico_base: "Médico de base", residente: "Residente" };
const GRUPOS = [
  { valor: "medico_base", titulo: "Médico de base" },
  { valor: "residente", titulo: "Residente" },
] as const;

/**
 * «Agregar personas» de Jefatura › Accesos (maqueta acceso-telegram.html, sección 1A): arriba el
 * grupo y «Termina el» (etiqueta arriba y control abajo, para que a 360 px nada se encime), luego un
 * renglón por persona con su teléfono. La pantalla común (revisión, envío y resultado) es
 * _acceso/AgregarYEnviar.tsx.
 */
export function AgregarPersonas({
  abierta,
  alCerrar,
  existentes,
  telegram,
  datosHoja,
  grupoInicial = "residente",
}: {
  abierta: boolean;
  alCerrar: () => void;
  /** Nombres que ya se ven en la lista (se marcan en la revisión y no se agregan). */
  existentes: string[];
  telegram: boolean;
  datosHoja: DatosHoja;
  /** El grupo que viene elegido (la pestaña de Configuración que lo abre). Por omisión, residente. */
  grupoInicial?: Grupo;
}) {
  const id = useId();
  const [grupo, setGrupo] = useState<Grupo>(grupoInicial);
  const [fin, setFin] = useState("");
  const zona = useZona();
  const hoy = fechaEn(new Date(), zona);
  const finDeGrupo = grupo === "residente" && fin ? fin : null;

  function describir(n: number): string {
    const cuantas =
      grupo === "residente"
        ? cuantasDeGrupo(n, "residente", "residentes")
        : cuantasDeGrupo(n, "médico de base", "médicos de base");
    if (!finDeGrupo) return cuantas;
    const anio = finDeGrupo.slice(0, 4);
    const dia = diaYMes(`${finDeGrupo}T12:00:00Z`, zona);
    return `${cuantas} · ${n === 1 ? "termina" : "terminan"} el ${dia} ${anio}`;
  }

  return (
    <AgregarYEnviar
      abierta={abierta}
      alCerrar={alCerrar}
      existentes={existentes}
      telegram={telegram}
      datosHoja={datosHoja}
      describirGrupo={describir}
      enviar={(personas, porTelegram) =>
        agregarPersonasYEnviar(personas, grupo, finDeGrupo, porTelegram).catch(noSabemos)
      }
      tiraDe={(p) => ({
        persona: p.personaId,
        nombre: p.nombre,
        grupo: GRUPO[grupo],
        codigo: p.codigo ?? "",
        venceEn: p.venceEn ?? "",
        fin: finDeGrupo,
      })}
      campos={
        <GrupoAjustes>
          <RenglonSegmentos
            etiqueta="Grupo"
            opciones={GRUPOS}
            elegida={grupo}
            alElegir={(v) => v && setGrupo(v as Grupo)}
          />
          {grupo === "residente" ? (
            <div className="flex min-w-0 flex-col gap-1.5 px-4 pt-2.5 pb-3">
              <label htmlFor={`${id}-fin`} className="flex flex-col">
                <span className="text-pie text-texto-secundario">Termina el</span>
                <small className="text-pie text-texto-terciario">Opcional, para rotantes</small>
              </label>
              <input
                id={`${id}-fin`}
                type="date"
                value={fin}
                min={hoy}
                onChange={(e) => setFin(e.target.value)}
                className="min-h-11 w-full rounded-[10px] bg-relleno px-3 text-cuerpo text-texto tabular-nums"
              />
            </div>
          ) : null}
        </GrupoAjustes>
      }
      pieCampos={
        <p className="px-4 text-pie text-texto-secundario">
          Ese día su acceso se apaga solo. Matrícula, guardia y lo demás se completan después en su
          ficha, en «Personas y acceso».
        </p>
      }
    />
  );
}
