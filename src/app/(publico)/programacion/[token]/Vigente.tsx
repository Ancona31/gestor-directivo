"use client";

import { useCallback, useRef, useState } from "react";
import type { ProgramacionPublica as Datos } from "@/lib/dominio/quirofano/acta-colegiada";
import { Aviso, SinPrograma } from "../../_publico/SinPrograma";
import { useVigente } from "../../_publico/useVigente";
import { INICIO, ProgramacionPublica, type VistaPublica } from "./ProgramacionPublica";

const SIN_OPCIONES = {};

/**
 * La programación de la colegiada solo mientras su enlace abre (`useVigente`). Lo que se estaba viendo vive aquí:
 * al taparse y volver, sigue en la misma cirugía.
 */
export function Vigente({ token }: { token: string }) {
  const { leida, tapada, sinRed, comprobar } = useVigente<Datos>(
    token,
    "/api/quirofano/programacion",
    useRef(SIN_OPCIONES),
  );
  const [ver, setVer] = useState<VistaPublica>(INICIO);
  const alVer = useCallback((d: Partial<VistaPublica>) => setVer((v) => ({ ...v, ...d })), []);
  const semanas = leida?.estado === "publicada" ? leida.semanas : [];
  const seVe = semanas.length > 0 && !tapada;

  if (seVe) return <ProgramacionPublica semanas={semanas} ver={ver} alVer={alVer} />;
  if (leida?.estado === "sin_autorizar" && !tapada)
    return (
      <Aviso
        clase="pp-vacio"
        estado="sin_autorizar"
        icono="candado"
        titulo="La colegiada de esta semana aún no está autorizada"
      >
        <p>Cuando se autorice, aparece aquí sola.</p>
      </Aviso>
    );
  return <SinPrograma leida={leida} sinRed={sinRed} comprobar={comprobar} clase="pp-vacio" />;
}
