"use client";

import { useState } from "react";
import { Notificacion } from "@/componentes/ui";
import type { DiaOficial } from "@/lib/dominio/quirofano/mesa/oficial";
import { noSabemosSi } from "@/lib/dominio/quirofano/mesa/textos";
import type { ResultadoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  liberarOficialAccion,
  sacarVersionOficialAccion,
} from "@/lib/servidor/quirofano/mesa/oficial";
import type { PedidoPapel } from "./HojaPapel";

/**
 * Publicar (liberar o una versión nueva), imprimir y compartir, cada uno por su lado (Ángel, 30-dic), igual
 * desde la pantalla de la programación oficial y desde la franja. Publicar solo publica: al terminar lo dice
 * y, si algo falla, lo que pasó y otra lectura (`alCambiar`).
 */
export function useLiberar(alCambiar: () => void) {
  const [ocupado, setOcupado] = useState(false);
  const [papel, setPapel] = useState<(PedidoPapel & { n: number }) | null>(null);
  const [compartir, setCompartir] = useState<{ n: number } | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; mal?: boolean; n: number } | null>(null);

  const avisar = (texto: string, mal = false) =>
    setAviso((a) => ({ texto, mal, n: (a?.n ?? 0) + 1 }));
  const abrirPapel = (p: PedidoPapel) => setPapel((a) => ({ ...p, n: (a?.n ?? 0) + 1 }));

  const abrirCompartir = () => setCompartir((a) => ({ n: (a?.n ?? 0) + 1 }));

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
    avisar("Programación liberada");
    return true;
  }

  async function sacarVersion(dias: readonly DiaOficial[]): Promise<boolean> {
    for (const d of dias) {
      const v = d.versiones[0].version;
      if (!(await correr(() => sacarVersionOficialAccion({ dia: d.fecha, version: v }))))
        return false;
    }
    avisar(
      dias.length > 1
        ? "Versiones nuevas publicadas"
        : `Versión ${dias[0].versiones[0].version + 1} publicada`,
    );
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
