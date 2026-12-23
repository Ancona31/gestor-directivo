"use client";

import { useState } from "react";
import { Boton, Icono } from "@/componentes/ui";
import type { AvisoMesa, LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccion } from "@/lib/navegacion/acciones";
import { marcarAvisosMesaAccion } from "@/lib/servidor/quirofano/mesa/extemporanea";
import { useAvisosMesa } from "./usar-avisos";
import "./extemporanea.css";

export interface PropsAvisosMesa {
  lectura: Pick<LecturaMesa, "generadoEn" | "porAutorizar">;
  /** «Ver»: abre la bandeja «Por autorizar» (moderador). */
  alAbrirBandeja?: () => void;
  /** Los que ya leyó el servidor con la mesa. */
  inicial?: AvisoMesa[];
  /** Se está arrastrando una cirugía: nada entra ni sale hasta soltarla. */
  quieto?: boolean;
}

/**
 * Avisos de la mesa dentro de la app (el mecanismo de siempre, `public.notificaciones`; Telegram
 * pausado): al moderador, lo que un jefe pide después del cierre; a quien lo pidió, si se autorizó
 * o no (y por qué). «Listo» lo marca leído. Se vuelven a leer cuando la mesa se refresca.
 */
export function AvisosMesa({ lectura, alAbrirBandeja, inicial, quieto }: PropsAvisosMesa) {
  const [quitados, setQuitados] = useState<string[]>([]);
  const [leidos, recargar] = useAvisosMesa(
    inicial,
    `${lectura.generadoEn}|${lectura.porAutorizar}`,
    quieto,
  );
  const avisos: AvisoMesa[] = leidos.filter(
    // El de las 14:00 tiene su lugar propio, arriba de la mesa (AvisoOficial).
    (a) => a.tipo !== "mesa_oficial" && !quitados.includes(a.id),
  );

  async function listo(ids: string[]) {
    setQuitados((l) => [...l, ...ids]);
    const r = await marcarAvisosMesaAccion({ ids }).catch(fallaDeAccion);
    if (r && !r.ok) {
      setQuitados((l) => l.filter((x) => !ids.includes(x)));
      recargar();
    }
  }

  if (!avisos.length) return null;
  return (
    <section className="mesa-avapp" aria-label="Avisos de la mesa" data-avisos-mesa="">
      {avisos.map((a) => (
        <div
          key={a.id}
          className="mesa-avapp-f"
          role="status"
          data-aviso-mesa=""
          {...(a.porAutorizar ? { "data-por-autorizar": "" } : {})}
        >
          <Icono
            nombre={a.porAutorizar ? "bandeja" : "campana"}
            tamano={20}
            className="mt-0.5 flex-none text-texto-secundario"
          />
          <span className="mesa-avapp-texto">
            <b className="text-subencabezado">{a.titulo}</b>
            {a.cuerpo ? <span className="text-pie text-texto-secundario">{a.cuerpo}</span> : null}
          </span>
          <span className="mesa-avapp-acciones">
            {a.porAutorizar && alAbrirBandeja ? (
              <Boton variante="plano" tamano="compacto" onClick={alAbrirBandeja}>
                Ver
              </Boton>
            ) : null}
            <Boton variante="plano" tamano="compacto" onClick={() => void listo([a.id])}>
              Listo
            </Boton>
          </span>
        </div>
      ))}
    </section>
  );
}
