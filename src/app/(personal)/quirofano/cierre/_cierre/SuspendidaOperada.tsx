"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Aviso, Boton, Icono } from "@/componentes/ui";
import type { SuspendidaOperadaBd } from "@/lib/datos/quirofano/cierre";
import { fechaDiaMes } from "@/lib/dominio/quirofano/dia";
import { SIN_SABER_SI_SE_GUARDO } from "@/lib/dominio/quirofano/sin-respuesta";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { deshacerSuspendidaOperadaAccion } from "@/lib/servidor/quirofano/cierre";
import "./cierre.css";

const MATERIAL = {
  regreso: "También regresó su material",
  otro: "Su material no regresó: ya se pidió otro",
} as const;

/**
 * La suspendida que salió sola de Suspendidas al operarla de urgencia (pedido 154, 1525), con «Deshacer».
 * Sale al terminar de cerrar y al volver a abrir la ya cerrada; `cirugiaId` es la urgencia.
 */
export function SuspendidaOperada({
  cirugiaId,
  suspendida: s,
}: {
  cirugiaId: string;
  suspendida: SuspendidaOperadaBd | null;
}) {
  const router = useRouter();
  const [, iniciar] = useTransition();
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<{ detalle: string | null } | null>(null);
  if (!s && !hecho) return null;

  async function deshacer() {
    setEnviando(true);
    setError(null);
    const r = await deshacerSuspendidaOperadaAccion(cirugiaId).catch(fallaDeAccionCallada);
    setEnviando(false);
    if (!r || !r.ok) return setError(r ? r.mensaje : SIN_SABER_SI_SE_GUARDO);
    setHecho({ detalle: r.material ? MATERIAL[r.material] : null });
    iniciar(() => router.refresh());
  }

  const texto = hecho
    ? "Regresó a Suspendidas"
    : `Salió de Suspendidas la del ${fechaDiaMes(s!.fecha)}`;
  const detalle = hecho
    ? hecho.detalle
    : `Es la misma operación y el mismo lado.${s!.material ? ` Se canceló su material: ${s!.material}` : ""}`;
  return (
    <div
      className="mt-3 flex flex-col gap-3"
      data-suspendida-operada={hecho ? "deshecha" : "cerrada"}
    >
      <div className="cz-grp" role="status">
        <div className="cz-set">
          <span className="cz-mi" data-tono={hecho ? "gris" : undefined}>
            <Icono nombre={hecho ? "deshacer" : "cheque"} tamano={16} />
          </span>
          <span className="cz-k">
            {texto}
            {detalle ? <small>{detalle}</small> : null}
          </span>
        </div>
      </div>
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}
      {hecho ? null : (
        <Boton
          variante="gris"
          tamano="grande"
          ancho="completo"
          cargando={enviando}
          disabled={enviando}
          data-deshacer-suspendida=""
          onClick={() => void deshacer()}
        >
          Deshacer
        </Boton>
      )}
    </div>
  );
}
