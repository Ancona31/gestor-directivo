"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icono } from "@/componentes/ui";
import { msHastaLiberar } from "@/lib/dominio/quirofano/mesa/oficial";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import type { AvisoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { marcarAvisosMesaAccion } from "@/lib/servidor/quirofano/mesa/extemporanea";
import { useAvisosMesa } from "../autorizar/usar-avisos";
import "./oficial.css";

/**
 * El aviso de las 14:00, arriba de la mesa y solo a moderadores: «Libera la programación de mañana»
 * con lo que falta; «Revisar» abre la pantalla. Sale con los avisos de la mesa (`app.mesa_avisos`),
 * aparece solo al dar la hora y se va al liberar; la × lo quita por hoy.
 */
export function AvisoOficial({
  clave,
  zona,
  inicial,
  quieto,
}: {
  clave: string;
  zona: string | null;
  /** Los avisos que ya leyó el servidor con la mesa. */
  inicial?: AvisoMesa[];
  /** Se está arrastrando una cirugía: ni aparece ni se va hasta soltarla. */
  quieto?: boolean;
}) {
  const ruta = usePathname();
  const [hora, setHora] = useState(0);
  const [quitado, setQuitado] = useState<string | null>(null);
  const [avisos] = useAvisosMesa(inicial, `${clave}|${hora}`, quieto);
  useEffect(() => {
    const t = window.setTimeout(() => setHora((n) => n + 1), msHastaLiberar(new Date(), zona));
    return () => window.clearTimeout(t);
  }, [zona, hora]);
  const a = avisos.find((x) => x.tipo === "mesa_oficial" && x.id !== quitado);
  if (!a) return null;
  return (
    <div className="po-aviso" role="status" data-aviso-oficial="">
      <Link href={`${ruta}/oficial${a.dia ? `?dia=${a.dia}` : ""}`}>
        <Icono nombre="campana" tamano={22} />
        <span>
          <b>{a.titulo}</b>
          <small>{a.cuerpo}</small>
        </span>
        <em>Revisar</em>
      </Link>
      <button
        type="button"
        aria-label="Quitar el aviso por hoy"
        onClick={() => {
          setQuitado(a.id);
          void marcarAvisosMesaAccion({ ids: [a.id] }).catch(fallaDeAccionCallada);
        }}
      >
        <Icono nombre="cruz" tamano={14} />
      </button>
    </div>
  );
}
