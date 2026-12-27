"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Notificacion, type NombreIcono } from "@/componentes/ui";
import type { ConfiguracionQuirofano } from "@/lib/datos/quirofano/configuracion";
import { leerConfiguracionQuirofanoAccion } from "@/lib/servidor/quirofano/configuracion";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";

/**
 * La configuración del quirófano que se ve: la que pintó el servidor, puesta al día después de
 * cada cambio propio (una lectura) y cuando el servidor pinta otra (en vivo). Las lecturas que llegan
 * fuera de orden no pisan a una más nueva.
 */
export function useConfiguracion(inicial: ConfiguracionQuirofano) {
  const [config, setConfig] = useState(inicial);
  const turno = useRef(0);
  const recargar = useCallback(async () => {
    const mio = ++turno.current;
    const c = await leerConfiguracionQuirofanoAccion().catch(fallaDeAccionCallada);
    if (c && mio === turno.current) setConfig(c);
  }, []);
  // Lo que pintó el servidor pudo leerse antes del último cambio de aquí y llegar después: se relee.
  const pintada = useRef(inicial);
  useEffect(() => {
    if (pintada.current === inicial) return;
    pintada.current = inicial;
    void recargar();
  }, [inicial, recargar]);
  return { config, setConfig, recargar };
}

export interface DatosAviso {
  titulo: string;
  mensaje?: string;
  tono?: "verde" | "naranja" | "rojo" | "acento";
  icono?: NombreIcono;
  deshacer?: () => void;
}

/** Aviso breve arriba de la pantalla (con «Deshacer» cuando el cambio se puede revertir). */
export function useAviso(): { avisar: (a: DatosAviso) => void; aviso: ReactNode } {
  const [actual, setActual] = useState<(DatosAviso & { n: number }) | null>(null);
  const [visible, setVisible] = useState(false);
  const n = useRef(0);
  const avisar = useCallback((a: DatosAviso) => {
    n.current += 1;
    setActual({ ...a, n: n.current });
    setVisible(true);
  }, []);
  const aviso = actual ? (
    <Notificacion
      key={actual.n}
      visible={visible}
      alCerrar={() => setVisible(false)}
      titulo={actual.titulo}
      mensaje={actual.mensaje}
      tono={actual.tono ?? "verde"}
      icono={
        actual.icono ??
        (actual.tono === "rojo" || actual.tono === "naranja" ? "atencion" : "cheque")
      }
      duracion={actual.deshacer ? 7000 : 4000}
      accion={actual.deshacer ? { etiqueta: "Deshacer", alElegir: actual.deshacer } : undefined}
    />
  ) : null;
  return { avisar, aviso };
}
