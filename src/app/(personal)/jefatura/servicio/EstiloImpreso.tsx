"use client";

import { ControlSegmentado, Lista } from "@/componentes/ui";
import {
  COLORES,
  DESCRIPCION_ESTILO,
  ESTILO_IMPRESO_FABRICA,
  ESTILOS,
  ETIQUETA_COLOR,
  ETIQUETA_ESTILO,
  ETIQUETA_PAPEL,
  ETIQUETA_TAMANO,
  mismoEstilo,
  PAPELES,
  TAMANOS,
  type EstiloImpreso as Estilo,
} from "@/lib/dominio/censo/opciones-impreso";
import { useCambios } from "../_componentes/useCambios";
import { estiloImpresoAccion } from "./acciones-impreso";

/**
 * «Censo impreso» en Configuración › Servicio (entrevista del 2 dic, punto 36): estilo, color y
 * tamaño con que abre el modal de impresión para todos. Cada quien puede cambiarlos en su papel y
 * la app recuerda su elección; «Como la jefatura» del modal vuelve a esto. Un toque, con aviso y
 * Deshacer. La identidad de la unidad (logo, institución) es otra pantalla.
 */
export function EstiloImpreso({ estilo = ESTILO_IMPRESO_FABRICA }: { estilo?: Estilo }) {
  const { guardar, ocupado, avisos } = useCambios();
  const cambiar = (cambio: Partial<Estilo>) => {
    const nuevo = { ...estilo, ...cambio };
    if (mismoEstilo(nuevo, estilo)) return;
    guardar(
      () => estiloImpresoAccion(mismoEstilo(nuevo, ESTILO_IMPRESO_FABRICA) ? null : nuevo),
      () => ({
        mensaje: `Censo impreso: ${ETIQUETA_ESTILO[nuevo.estilo]}, ${ETIQUETA_COLOR[nuevo.color].toLowerCase()}, ${ETIQUETA_TAMANO[nuevo.tamano].toLowerCase()}, papel ${ETIQUETA_PAPEL[nuevo.papel].toLowerCase()}.`,
        deshacer: () => estiloImpresoAccion(estilo),
      }),
    );
  };
  const fila = (titulo: string, contenido: React.ReactNode) => (
    <div className="flex flex-col gap-1.5 px-4 py-3 escritorio:px-3.5">
      <span className="text-pie font-semibold text-texto-secundario">{titulo}</span>
      {contenido}
    </div>
  );
  return (
    <div className="flex flex-col" data-estilo-impreso="" aria-busy={ocupado || undefined}>
      {avisos}
      <Lista
        titulo="Censo impreso"
        pie={`Con esto abre «Imprimir» para todo el servicio; cada quien puede cambiarlo en su papel y la app recuerda su elección. ${DESCRIPCION_ESTILO[estilo.estilo]} Papel: el que tiene la impresora del servicio (el PDF sale en ese tamaño exacto). De fábrica: Barra, color, compacto, carta.`}
      >
        <li>
          {fila(
            "Papel",
            <ControlSegmentado
              etiqueta="Papel del censo impreso"
              anchoCompleto
              valor={estilo.papel}
              alCambiar={(v) => cambiar({ papel: v as Estilo["papel"] })}
              opciones={PAPELES.map((p) => ({ valor: p, etiqueta: ETIQUETA_PAPEL[p] }))}
            />,
          )}
        </li>
        <li>
          {fila(
            "Estilo",
            <ControlSegmentado
              etiqueta="Estilo del censo impreso"
              anchoCompleto
              valor={estilo.estilo}
              alCambiar={(v) => cambiar({ estilo: v as Estilo["estilo"] })}
              opciones={ESTILOS.map((e) => ({ valor: e, etiqueta: ETIQUETA_ESTILO[e] }))}
            />,
          )}
        </li>
        <li>
          {fila(
            "Se ve en",
            <ControlSegmentado
              etiqueta="Color del censo impreso"
              anchoCompleto
              valor={estilo.color}
              alCambiar={(v) => cambiar({ color: v as Estilo["color"] })}
              opciones={COLORES.map((c) => ({ valor: c, etiqueta: ETIQUETA_COLOR[c] }))}
            />,
          )}
        </li>
        <li>
          {fila(
            "Tamaño",
            <ControlSegmentado
              etiqueta="Tamaño del censo impreso"
              anchoCompleto
              valor={estilo.tamano}
              alCambiar={(v) => cambiar({ tamano: v as Estilo["tamano"] })}
              opciones={TAMANOS.map((t) => ({ valor: t, etiqueta: ETIQUETA_TAMANO[t] }))}
            />,
          )}
        </li>
      </Lista>
    </div>
  );
}
