import { Icono, type NombreIcono } from "@/componentes/ui";
import { textoDeEstado, type EstadoPedido } from "@/lib/material/pedido";
import "./material.css";

export type TonoMaterial = "verde" | "naranja" | "rojo" | "gris";

/** Tono e ícono de cada estado: el mismo en la cola, el bloque, la ficha y la mesa. */
export const ASPECTO: Record<EstadoPedido, { tono: TonoMaterial; icono: NombreIcono }> = {
  confirmado: { tono: "verde", icono: "cheque" },
  solicitado: { tono: "naranja", icono: "reloj" },
  sin_existencia: { tono: "rojo", icono: "cruz" },
  falta_pedir: { tono: "naranja", icono: "atencion" },
  sin_contestar: { tono: "gris", icono: "atencion" },
  no_requiere: { tono: "gris", icono: "menos" },
};

export interface PropsInsigniaMaterial {
  estado: EstadoPedido;
  /** Opción confirmada y su nombre: «Confirmado · opción 2: DCS». */
  opcion?: number | null;
  nombre?: string | null;
  grande?: boolean;
}

/**
 * La insignia de estado del material, para la cola, el bloque y la ficha. Los estados de una lista
 * entera se leen de una vez con `leerEstados` (`src/lib/datos/material/pedido.ts`).
 */
export function InsigniaMaterial({ estado, opcion, nombre, grande }: PropsInsigniaMaterial) {
  const a = ASPECTO[estado];
  return (
    <span
      className="mto-est"
      data-material={estado}
      data-tono={a.tono}
      data-grande={grande || undefined}
    >
      <Icono nombre={a.icono} tamano={12} grosor={2.6} />
      {textoDeEstado(estado, opcion ?? null, nombre ?? null)}
    </span>
  );
}

/** «Falta material usado», para una cirugía cerrada que quedó pendiente. */
export function InsigniaFaltaUsado({ grande }: { grande?: boolean }) {
  return (
    <span className="mto-est" data-tono="naranja" data-grande={grande || undefined}>
      <Icono nombre="atencion" tamano={12} grosor={2.6} />
      Falta material usado
    </span>
  );
}

const TRAZO: Record<EstadoPedido, string | null> = {
  confirmado: "m11 14.8 2.2 2.2 4.3-4.6",
  sin_existencia: "m12 12.5 4.6 4.6m0-4.6L12 17.1",
  falta_pedir: "M14.6 11.6v3M14.6 17.4v.1",
  sin_contestar: "M14.6 11.6v3M14.6 17.4v.1",
  solicitado: null,
  no_requiere: null,
};

/** Lo mismo sin texto, para un bloque chico: una caja con su marca. «No requiere» no lleva nada. */
export function MarcaMaterial({
  estado,
  opcion,
  nombre,
  tamano = 17,
}: Omit<PropsInsigniaMaterial, "grande"> & { tamano?: number }) {
  if (estado === "no_requiere") return null;
  const texto = `Material: ${textoDeEstado(estado, opcion ?? null, nombre ?? null)}`;
  const trazo = TRAZO[estado];
  return (
    <span className="mto-marca" data-tono={ASPECTO[estado].tono} role="img" aria-label={texto}>
      <svg
        viewBox="0 0 20 20"
        width={tamano}
        height={tamano}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M8.5 2.2 14.6 5v4M8.5 2.2 2.4 5v7L8.5 15M2.4 5l6.1 2.8L14.6 5M8.5 7.8V15" />
        {trazo ? (
          <path d={trazo} strokeWidth={2.1} />
        ) : (
          <>
            <circle cx="14.6" cy="14.6" r="3.2" />
            <path d="M14.6 13v1.7l1.1.7" strokeWidth={1.3} />
          </>
        )}
      </svg>
    </span>
  );
}
