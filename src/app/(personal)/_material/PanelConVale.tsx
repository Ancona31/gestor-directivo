"use client";

import { useRef, useState } from "react";
import { PanelPedirMaterial, rutaDelVale, ValeDeMaterial } from "@/componentes/material";
import { SIN_CONEXION } from "@/componentes/material/fuentes";
import { Boton, Icono } from "@/componentes/ui";
import type { DestinoMaterial, MaterialPedido } from "@/lib/datos/material/pedido";
import { folioDeVale, type PedidoMaterial } from "@/lib/material/pedido";
import { fallaDeAccionCallada, siFallaLaAccion } from "@/lib/navegacion/acciones";
import { leerPedido, marcarValeImpreso, pedirMaterial } from "./acciones";
import { fuentesDePedir } from "./fuentes";
import { useReleerPantalla } from "./useReleerPantalla";

/** De quién es el pedido y su operación (los sistemas de esa operación salen primero). */
export interface ParaQuien {
  paciente: string;
  operacion?: string;
  diagnostico?: string;
  cie9?: string | null;
  /** @deprecated Ya no cambia nada: en toda la app se guarda y luego se ofrece imprimir. */
  modo?: "guardar";
}

/**
 * El panel de pedir sobre un pedido ya leído. «Guardar y luego imprimir» (Ángel, 23-dic): al guardar, el
 * mismo panel dice que quedó y ofrece «Imprimir solicitud»; nada se abre solo.
 */
export function PanelConVale({
  destino,
  pedido,
  abierto,
  alCerrar,
  alPedir,
  alFallar,
  releePantalla = true,
  alImprimir,
  paciente,
  operacion = "",
  diagnostico = "",
  cie9 = null,
}: ParaQuien & {
  destino: DestinoMaterial;
  pedido: PedidoMaterial;
  abierto: boolean;
  alCerrar: () => void;
  /**
   * Ya se pidió (o se cambió). El panel sigue abierto, ofreciendo imprimir: hay que dejarlo montado
   * hasta `alCerrar`.
   */
  alPedir: (guardado: MaterialPedido) => void;
  /** No se guardó, o no se supo (sin red): conviene volver a leer el pedido, por si ya es otro. */
  alFallar?: () => void;
  /** Ya guardado, relee la pantalla por detrás. `false`: de eso se encarga quien lo usa. */
  releePantalla?: boolean;
  /** La solicitud salió a imprimir (ya quedó registrado). */
  alImprimir?: () => void;
}) {
  const [guardado, setGuardado] = useState<MaterialPedido | null>(null);
  const respuesta = useRef<MaterialPedido | null>(null);
  const releer = useReleerPantalla();
  // Al volver a abrirlo empieza otra vez en el pedido.
  const [antes, setAntes] = useState(abierto);
  if (abierto !== antes) {
    setAntes(abierto);
    if (abierto) setGuardado(null);
  }
  return (
    <PanelPedirMaterial
      abierto={abierto}
      alCerrar={alCerrar}
      paciente={paciente}
      alDejar={async () => {
        const r = await leerPedido(destino).catch(siFallaLaAccion(SIN_CONEXION));
        alFallar?.();
        return r.ok ? r.valor : null;
      }}
      descripcion={[paciente, operacion].filter(Boolean).join(" · ")}
      cie9={cie9}
      contexto={`${diagnostico} ${operacion}`}
      dia={pedido.dia}
      pedido={pedido}
      fuentes={fuentesDePedir(pedido.esJefe)}
      alGuardar={async (carga, version, clave, visto) => {
        const r = await pedirMaterial(destino, carga, version, clave, visto).catch(
          siFallaLaAccion(SIN_CONEXION),
        );
        if (r.ok) respuesta.current = r.valor;
        else if (!("choque" in r && r.choque)) alFallar?.();
        return r;
      }}
      alGuardado={() => {
        const g = respuesta.current;
        if (!g) return;
        setGuardado(g);
        alPedir(g);
        if (releePantalla) releer();
      }}
      despues={
        guardado
          ? {
              titulo: "Material guardado",
              contenido: (
                <div className="mto pb-2" data-material-guardado={guardado.folio} role="status">
                  <p className="mto-nota mt-0!">
                    <Icono nombre="exito" tamano={17} />
                    <span>
                      Quedó guardado en el paciente. Solicitud{" "}
                      <span className="whitespace-nowrap">{folioDeVale(guardado.folio)}</span>.
                    </span>
                  </p>
                </div>
              ),
              acciones: (
                <>
                  <Boton tamano="grande" onClick={alCerrar}>
                    Listo
                  </Boton>
                  <ValeDeMaterial
                    ruta={rutaDelVale(destino)}
                    paciente={paciente}
                    alImprimir={() => {
                      void marcarValeImpreso(destino).catch(fallaDeAccionCallada);
                      alImprimir?.();
                    }}
                    disparador={
                      <Boton tamano="grande" variante="gris">
                        <Icono nombre="imprimir" tamano={17} className="mr-1.5" />
                        Imprimir solicitud
                      </Boton>
                    }
                  />
                </>
              ),
            }
          : null
      }
    />
  );
}
