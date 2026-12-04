"use client";

/**
 * Dónde espera cama (0410), lo mismo en el ingreso y en la ficha:
 * · SelectorLugarEspera: Urgencias | Recuperación | Otro, un toque (control segmentado).
 * · DetalleEspera: el detalle del lugar. En urgencias, chips de un toque «Camilla», «Pasillo»,
 *   «Choque» y un campo corto para el número o el texto; en recuperación, un campo opcional; en
 *   «otro», el lugar escrito (obligatorio).
 * Topes (0500): el lugar «otro» se lee donde iría la cama, hasta 12; el detalle, hasta 20.
 */
import { CampoEmbudo, ControlSegmentado, clases } from "@/componentes/ui";
import {
  DETALLES_URGENCIAS,
  LARGO_MAXIMO_DETALLE_ESPERA,
  LARGO_MAXIMO_LUGAR_OTRO,
  LUGARES_ESPERA,
  NOMBRE_LUGAR_ESPERA,
  partirDetalleUrgencias,
  unirDetalleUrgencias,
  type LugarEspera,
} from "@/lib/dominio/censo";

export function SelectorLugarEspera({
  valor,
  alCambiar,
}: {
  valor: LugarEspera;
  alCambiar: (l: LugarEspera) => void;
}) {
  return (
    <ControlSegmentado
      etiqueta="Dónde espera cama"
      anchoCompleto
      valor={valor}
      alCambiar={(v) => alCambiar(v as LugarEspera)}
      opciones={LUGARES_ESPERA.map((l) => ({
        valor: l,
        etiqueta: l === "otro" ? "Otro" : NOMBRE_LUGAR_ESPERA[l],
      }))}
    />
  );
}

export function DetalleEspera({
  lugar,
  valor,
  alCambiar,
  alEnter,
  enfocar = false,
  nombreCampo = "esperaDetalle",
}: {
  lugar: LugarEspera;
  valor: string;
  alCambiar: (detalle: string) => void;
  alEnter?: () => void;
  enfocar?: boolean;
  nombreCampo?: string;
}) {
  if (lugar === "otro")
    return (
      <CampoEmbudo
        etiqueta="¿Dónde espera cama?"
        etiquetaVisible
        nombreCampo={nombreCampo}
        valor={valor}
        contador={LARGO_MAXIMO_LUGAR_OTRO}
        placeholder="p. ej. UCI, Hemodinamia"
        enfocar={enfocar}
        alCambiar={alCambiar}
        alEnter={alEnter}
      />
    );
  if (lugar === "recuperacion")
    return (
      <CampoEmbudo
        etiqueta="Detalle (opcional)"
        etiquetaVisible
        nombreCampo={nombreCampo}
        valor={valor}
        contador={LARGO_MAXIMO_DETALLE_ESPERA}
        placeholder="p. ej. Cubículo 2"
        enfocar={enfocar}
        alCambiar={alCambiar}
        alEnter={alEnter}
      />
    );
  const { tipo, resto } = partirDetalleUrgencias(valor);
  return (
    <div className="flex flex-col gap-2">
      <div
        role="group"
        aria-label="Dónde en urgencias (opcional)"
        data-detalle-urgencias=""
        className="flex flex-wrap gap-2"
      >
        {DETALLES_URGENCIAS.map((t) => (
          <button
            key={t}
            type="button"
            data-resorte
            aria-pressed={tipo === t}
            onClick={() => alCambiar(unirDetalleUrgencias(tipo === t ? null : t, resto))}
            className={clases(
              "inline-flex min-h-11 items-center rounded-full px-4 text-subencabezado font-semibold transition-colors",
              tipo === t ? "bg-acento-solido text-sobre-acento" : "bg-relleno text-texto",
            )}
          >
            {t}
          </button>
        ))}
      </div>
      <CampoEmbudo
        etiqueta={tipo ? `Número de ${tipo.toLowerCase()} (opcional)` : "Detalle (opcional)"}
        nombreCampo={nombreCampo}
        valor={resto}
        contador={LARGO_MAXIMO_DETALLE_ESPERA - (tipo ? tipo.length + 1 : 0)}
        placeholder={tipo ? "p. ej. 4" : "Número o texto corto (opcional)"}
        enfocar={enfocar}
        alCambiar={(v) => alCambiar(unirDetalleUrgencias(tipo, v))}
        alEnter={alEnter}
      />
    </div>
  );
}
