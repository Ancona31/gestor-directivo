"use client";

import { useState } from "react";
import { Hoja } from "@/componentes/ui";
import type { CirugiaMesa, LecturaMesa, PeticionMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { AvisosMesa } from "../autorizar/AvisosMesa";
import { BandejaPorAutorizar } from "../autorizar/BandejaPorAutorizar";
import { MePiden } from "./MePiden";

/**
 * «Me piden» (jefe: lugares que le piden, lo que le propone el moderador) o «Por autorizar»
 * (moderador: la misma bandeja de pantalla grande). Arriba, los avisos de la mesa.
 */
export function HojaPendientes({
  abierta,
  lectura,
  alAbrirCirugia,
  alCerrar,
  ...jefe
}: {
  abierta: boolean;
  lectura: LecturaMesa;
  mePiden: PeticionMesa[];
  propuestas: CirugiaMesa[];
  ocupado: boolean;
  alResponder: (p: PeticionMesa, acepta: boolean) => void;
  alResponderPropuesta: (c: CirugiaMesa, acepta: boolean) => void;
  alAbrirCirugia: (programacionId: string) => void;
  alCerrar: () => void;
}) {
  const moderador = lectura.rol === "moderador";
  // Los avisos y la bandeja se leen la primera vez que se abre (y desde ahí, con cada refresco).
  const [vista, setVista] = useState(false);
  if (abierta && !vista) setVista(true);
  return (
    <Hoja
      abierto={abierta}
      alCerrar={alCerrar}
      titulo={moderador ? "Por autorizar" : "Me piden"}
      descripcion={moderador ? "Cambios después del cierre" : undefined}
      estiloTitulo="grande"
      detentes={["media", "completa"]}
      tamano="mediano"
    >
      <div className="mt-hoja" data-hoja-pendientes="">
        {vista ? <AvisosMesa lectura={lectura} /> : null}
        {moderador ? (
          vista ? (
            <BandejaPorAutorizar lectura={lectura} alAbrirCirugia={alAbrirCirugia} />
          ) : null
        ) : (
          <MePiden lectura={lectura} {...jefe} />
        )}
      </div>
    </Hoja>
  );
}
