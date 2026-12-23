"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Boton, EstadoVacio, IndicadorActividad } from "@/componentes/ui";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { estrenarQuirofanoAccion } from "@/lib/servidor/quirofano/configuracion";
import { RUTA_SERVICIOS_PRIMERA_VEZ } from "./secciones";

/**
 * Primera visita a la configuración de un hospital sin quirófano: lo estrena con lo de fábrica
 * (turnos, preparación de 45 min, catálogo de servicios marcado; Q1 `fn_estrenar_quirofano`,
 * idempotente) y lleva a elegir los servicios del hospital. Lo dice en llano mientras tanto.
 */
export function Estreno() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const hecho = useRef(-1);

  useEffect(() => {
    if (hecho.current === intento) return;
    hecho.current = intento;
    let vivo = true;
    void estrenarQuirofanoAccion()
      .catch(
        siFallaLaAccion(() => ({
          ok: false as const,
          error: "No hubo conexión. Vuelve a intentarlo.",
          codigo: null,
        })),
      )
      .then((r) => {
        if (!vivo) return;
        if (r.ok) {
          router.replace(RUTA_SERVICIOS_PRIMERA_VEZ);
          router.refresh();
        } else setError(r.error);
      });
    return () => {
      vivo = false;
    };
  }, [intento, router]);

  if (error)
    return (
      <EstadoVacio
        icono="atencion"
        titulo="No se pudo estrenar el quirófano"
        descripcion={error}
        accion={
          <Boton
            variante="gris"
            onClick={() => {
              setError(null);
              setIntento((n) => n + 1);
            }}
          >
            Volver a intentar
          </Boton>
        }
      />
    );
  return (
    <div role="status" className="cq-estreno">
      <IndicadorActividad />
      <p>
        <b>Estrenando el quirófano de tu hospital</b>
        <span>
          Con lo de fábrica: tres turnos, 45 min de preparación y los servicios de siempre.
        </span>
      </p>
    </div>
  );
}
