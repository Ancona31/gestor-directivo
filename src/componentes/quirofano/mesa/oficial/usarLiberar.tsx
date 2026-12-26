"use client";

import { useState } from "react";
import { Notificacion } from "@/componentes/ui";
import { diaLargo, type DiaOficial } from "@/lib/dominio/quirofano/mesa/oficial";
import { noSabemosSi } from "@/lib/dominio/quirofano/mesa/textos";
import type { ResultadoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  liberarOficialAccion,
  sacarVersionOficialAccion,
} from "@/lib/servidor/quirofano/mesa/oficial";
import type { PedidoCompartir } from "./HojaCompartir";
import type { PedidoPapel } from "./HojaPapel";

/**
 * Liberar y sacar versión, igual desde la pantalla de la programación oficial y desde la franja: de uno
 * en uno, con su papel al terminar, al cerrarlo la hoja del enlace del día y, si algo falla, lo que pasó y otra lectura (`alCambiar`).
 */
export function useLiberar(alCambiar: () => void) {
  const [ocupado, setOcupado] = useState(false);
  const [papel, setPapel] = useState<(PedidoPapel & { n: number }) | null>(null);
  const [compartir, setCompartir] = useState<(PedidoCompartir & { n: number }) | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; mal?: boolean; n: number } | null>(null);

  const avisar = (texto: string, mal = false) =>
    setAviso((a) => ({ texto, mal, n: (a?.n ?? 0) + 1 }));
  const abrirPapel = (p: PedidoPapel) => setPapel((a) => ({ ...p, n: (a?.n ?? 0) + 1 }));

  const abrirCompartir = (p: PedidoCompartir) =>
    setCompartir((a) => ({ ...p, n: (a?.n ?? 0) + 1 }));

  async function correr(accion: () => Promise<ResultadoMesa<object> | null>): Promise<boolean> {
    if (ocupado) return false;
    setOcupado(true);
    const r = await accion().catch(fallaDeAccionCallada);
    setOcupado(false);
    if (r?.ok) {
      alCambiar();
      return true;
    }
    if (r?.choque) {
      // Se dejó lo que puso la otra persona: la tarjeta ya lo dijo.
      alCambiar();
      return false;
    }
    avisar(r?.mensaje ?? noSabemosSi(), true);
    if (r?.codigo === "conflicto" || r?.codigo === "no_existe" || r?.codigo === "regla")
      alCambiar();
    return false;
  }

  async function liberar(dias: string[]): Promise<boolean> {
    if (!(await correr(() => liberarOficialAccion({ dias })))) return false;
    abrirPapel({
      titulo: dias.length > 1 ? "Jornada acumulada" : diaLargo(dias[0]),
      dias,
      solo: true,
      alCerrar: () => abrirCompartir({ dia: dias[0], recien: "Programación liberada" }),
    });
    return true;
  }

  async function sacarVersion(dias: readonly DiaOficial[]): Promise<boolean> {
    for (const d of dias) {
      const v = d.versiones[0].version;
      if (!(await correr(() => sacarVersionOficialAccion({ dia: d.fecha, version: v }))))
        return false;
    }
    const v = dias[0].versiones[0].version + 1;
    abrirPapel({
      titulo: dias.length > 1 ? "Versiones nuevas" : `${diaLargo(dias[0].fecha)} · Versión ${v}`,
      dias: dias.map((d) => d.fecha),
      solo: true,
      alCerrar: () =>
        abrirCompartir({
          dia: dias[0].fecha,
          recien: dias.length > 1 ? "Versiones nuevas liberadas" : `Versión ${v} liberada`,
        }),
    });
    return true;
  }

  const notificacion = aviso ? (
    <Notificacion
      key={`aviso-${aviso.n}`}
      visible
      alCerrar={() => setAviso(null)}
      titulo={aviso.texto}
      icono={aviso.mal ? "atencion" : "exito"}
      tono={aviso.mal ? "naranja" : "verde"}
      duracion={aviso.mal ? 6000 : 3200}
    />
  ) : null;

  return {
    ocupado,
    papel,
    abrirPapel,
    compartir,
    abrirCompartir,
    avisar,
    correr,
    liberar,
    sacarVersion,
    notificacion,
  };
}
