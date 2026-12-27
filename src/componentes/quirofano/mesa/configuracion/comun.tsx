"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BurbujaIcono, Icono, Notificacion } from "@/componentes/ui";
import type { SalaConfigurada } from "@/lib/dominio/quirofano/mesa/configuracion";
import type { ConfiguracionMesa as Config } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { leerConfiguracionCompletaAccion } from "@/lib/servidor/quirofano/mesa/configuracion";
import { useChoque } from "../../useChoque";

/**
 * Lo común de las dos piezas de la configuración del quirófano que leen la mesa (S5): «Salas y
 * horario» (horario del hospital, reglas y salas) y «Colegiada» (servicios de apoyo, iconos y
 * siglas). Cada una guarda al momento y vuelve a leer; los avisos breves llevan «Deshacer» cuando el
 * cambio se puede revertir.
 */
export interface DatosConfiguracionMesa {
  config: Config | null;
  salas: SalaConfigurada[];
}

interface Aviso {
  n: number;
  titulo: string;
  mensaje?: string;
  tono: "verde" | "rojo" | "naranja";
  deshacer?: () => void;
}

/** Aviso breve; con `deshacer`, lleva la acción «Deshacer». */
export type AvisarMesa = (
  titulo: string,
  tono?: Aviso["tono"],
  mensaje?: string,
  deshacer?: () => void,
) => void;

/** Guardar y deshacer sin pisar lo de otra persona (`useChoque`); la tarjeta va con el aviso. */
export type SinPisar = Pick<ReturnType<typeof useChoque>, "guardar" | "deshacer">;

export interface PropsSeccion {
  config: Config;
  editable: boolean;
  alGuardar(): Promise<void>;
  avisar: AvisarMesa;
  sinPisar: SinPisar;
}

export function Ayuda({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <BurbujaIcono titulo={titulo} texto={texto} className="cm-ayuda">
      <Icono nombre="info" tamano={14} />
    </BurbujaIcono>
  );
}

/**
 * Los datos que se ven (los que pintó el servidor al abrir), la relectura tras cada cambio propio y
 * cuando el servidor pinta otros (otra sesión cambió algo), y el aviso breve. Todo pasa por la misma
 * relectura: lo que pintó el servidor pudo leerse ANTES del último cambio de aquí y llegar después;
 * tomarlo tal cual regresaba la pantalla a lo de antes.
 */
export function useConfiguracionMesa(inicial: DatosConfiguracionMesa): {
  datos: DatosConfiguracionMesa;
  recargar(): Promise<void>;
  avisar: AvisarMesa;
  sinPisar: SinPisar;
  aviso: ReactNode;
} {
  const [datos, setDatos] = useState(inicial);
  const [actual, setActual] = useState<Aviso | null>(null);
  const [visible, setVisible] = useState(false);
  const { tarjeta, ...sinPisar } = useChoque(datos.config?.zona);
  const turno = useRef(0);
  const n = useRef(0);

  const recargar = useCallback(async () => {
    const mio = ++turno.current;
    const d = await leerConfiguracionCompletaAccion().catch(fallaDeAccionCallada);
    if (d?.config && mio === turno.current) setDatos(d);
  }, []);
  const pintada = useRef(inicial);
  useEffect(() => {
    if (pintada.current === inicial) return;
    pintada.current = inicial;
    void recargar();
  }, [inicial, recargar]);
  const avisar = useCallback<AvisarMesa>((titulo, tono = "verde", mensaje, deshacer) => {
    n.current += 1;
    setActual({ n: n.current, titulo, mensaje, tono, deshacer });
    setVisible(true);
  }, []);

  const notificacion = actual ? (
    <Notificacion
      key={actual.n}
      visible={visible}
      alCerrar={() => setVisible(false)}
      titulo={actual.titulo}
      mensaje={actual.mensaje}
      tono={actual.tono}
      icono={actual.tono === "verde" ? "cheque" : "atencion"}
      duracion={actual.deshacer ? 7000 : actual.tono === "verde" ? 3500 : 6000}
      accion={
        actual.deshacer
          ? {
              etiqueta: "Deshacer",
              alElegir: () => {
                setVisible(false);
                actual.deshacer?.();
              },
            }
          : undefined
      }
    />
  ) : null;
  const aviso = (
    <>
      {notificacion}
      {tarjeta}
    </>
  );
  return { datos, recargar, avisar, sinPisar, aviso };
}
