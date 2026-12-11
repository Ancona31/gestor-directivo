"use client";

import { useState } from "react";
import {
  etiquetaColegiada,
  NOMBRE_GRUPO_COLEGIADA,
  type GrupoColegiada,
} from "@/lib/acceso/colegiada";
import { cuantasDeGrupo } from "@/lib/acceso/formulario-personas";
import { agregarALaColegiadaYEnviar } from "@/lib/servidor/envio-codigos";
import { AgregarYEnviar } from "../_acceso/AgregarYEnviar";
import type { DatosHoja } from "../_acceso/HojaCodigos";
import { GrupoAjustes, RenglonCampo, RenglonSegmentos } from "../_piso/AjustesDelPendiente";
import type { PersonaColegiada } from "./Moderacion";

const GRUPOS = [
  { valor: "colegiada_medico", titulo: "Médico" },
  { valor: "colegiada_asistente", titulo: "Asistente" },
] as const;

/**
 * «Agregar personas» de la colegiada (maqueta acceso-telegram.html, sección 6A): el moderador agrega
 * y envía igual que la jefatura. Un renglón por persona con su teléfono; el grupo (Médico o
 * Asistente) y el servicio de origen, uno para toda la lista, debajo. La revisión, el envío y el
 * resultado son los de _acceso/AgregarYEnviar.tsx.
 */
export function AgregarPersonas({
  abierto,
  alCerrar,
  existentes,
  telegram,
  datosHoja,
}: {
  abierto: boolean;
  alCerrar: () => void;
  existentes: PersonaColegiada[];
  telegram: boolean;
  datosHoja: DatosHoja;
}) {
  const [grupo, setGrupo] = useState<GrupoColegiada>("colegiada_medico");
  const [origen, setOrigen] = useState("");
  const origenLimpio = origen.replace(/\s+/g, " ").trim() || null;

  return (
    <AgregarYEnviar
      abierta={abierto}
      alCerrar={alCerrar}
      existentes={existentes.filter((p) => p.estado !== "baja").map((p) => p.nombre)}
      telegram={telegram}
      datosHoja={datosHoja}
      camposAbajo
      describirGrupo={(n) => {
        const cuantas =
          grupo === "colegiada_medico"
            ? cuantasDeGrupo(n, "médico", "médicos")
            : cuantasDeGrupo(n, "asistente", "asistentes");
        return origenLimpio ? `${cuantas} · ${origenLimpio}` : cuantas;
      }}
      enviar={(personas, porTelegram) =>
        agregarALaColegiadaYEnviar(personas, grupo, origenLimpio, porTelegram)
      }
      tiraDe={(p) => ({
        persona: p.personaId,
        nombre: p.nombre,
        grupo: NOMBRE_GRUPO_COLEGIADA[grupo],
        linea: `${NOMBRE_GRUPO_COLEGIADA[grupo]} · ${etiquetaColegiada(origenLimpio)}`,
        codigo: p.codigo ?? "",
        venceEn: p.venceEn ?? "",
      })}
      campos={
        <GrupoAjustes>
          <RenglonSegmentos
            etiqueta="Grupo"
            opciones={GRUPOS}
            elegida={grupo}
            alElegir={(v) => v && setGrupo(v as GrupoColegiada)}
          />
          <RenglonCampo
            etiqueta="Servicio de origen (opcional)"
            placeholder="Anestesiología, Urología, enfermería…"
            value={origen}
            autoComplete="off"
            onChange={(e) => setOrigen(e.currentTarget.value)}
          />
        </GrupoAjustes>
      }
      pieCampos={
        <p className="px-4 text-pie text-texto-secundario">
          Es el mismo para toda la lista. Si alguien viene de otro servicio, cámbialo después en «⋯
          › Cambiar datos».
        </p>
      }
    />
  );
}
