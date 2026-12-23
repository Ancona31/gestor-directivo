import type { CSSProperties, ReactNode } from "react";
import { colorDe, PALETA_SERVICIOS } from "@/lib/dominio/quirofano/colores";
import type { ServicioHospital } from "@/lib/dominio/quirofano/servicios-hospital";

/** El color de un servicio para CSS (`--sc`), claro u oscuro según el tema. */
export function estiloServicio(
  s: Pick<ServicioHospital, "color" | "opera"> | null | undefined,
): CSSProperties | undefined {
  if (!s) return undefined;
  const c = colorDe(s);
  return { "--sc": `light-dark(${c.claro}, ${c.oscuro})` } as CSSProperties;
}

/** Un color de la paleta (para las muestras del editor). */
export function estiloColor(indice: number): CSSProperties {
  const c = PALETA_SERVICIOS[indice];
  return { "--sc": `light-dark(${c.claro}, ${c.oscuro})` } as CSSProperties;
}

/** La abreviatura de un servicio en su color (la que identifica; el color solo ayuda). */
export function Abreviatura({
  servicio,
}: {
  servicio: Pick<ServicioHospital, "abreviatura" | "color" | "opera"> | null | undefined;
}) {
  return (
    <span className="cq-ab" style={estiloServicio(servicio)}>
      {servicio?.abreviatura ?? "?"}
    </span>
  );
}

export function Titulo({ children }: { children: ReactNode }) {
  return <h3 className="cq-titulo">{children}</h3>;
}

export function Pie({ children }: { children: ReactNode }) {
  return <p className="cq-pie">{children}</p>;
}

/** Control de dos o tres opciones (radio), como el de la maqueta. */
export function Segmentos<T extends string>({
  etiqueta,
  opciones,
  valor,
  alCambiar,
  deshabilitado,
}: {
  etiqueta: string;
  opciones: readonly { valor: T; texto: string }[];
  valor: T | null;
  alCambiar: (v: T) => void;
  deshabilitado?: boolean;
}) {
  return (
    <div className="cq-seg" role="radiogroup" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          role="radio"
          aria-checked={valor === o.valor}
          disabled={deshabilitado}
          onClick={() => {
            if (valor !== o.valor) alCambiar(o.valor);
          }}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}

/**
 * Un selector nativo con su valor en llano: en el teléfono el valor se lee completo (da vuelta si es
 * largo, ya no se corta) y todo el renglón abre el selector; en escritorio, el selector de siempre.
 */
export function Valor({ texto, children }: { texto: string; children: ReactNode }) {
  return (
    <span className="cq-valor">
      <span className="cq-valor-t" aria-hidden="true">
        {texto}
      </span>
      {children}
    </span>
  );
}
