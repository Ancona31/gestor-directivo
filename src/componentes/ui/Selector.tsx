import { useId, type ReactNode, type SelectHTMLAttributes } from "react";
import { clases } from "./clases";
import { clasesControl, EnvolturaCampo, idsDescripcion } from "./Campo";
import { Icono } from "./Icono";

export interface OpcionSelector {
  valor: string;
  etiqueta: string;
  deshabilitada?: boolean;
}

export interface PropsSelector extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "className" | "children"> {
  etiqueta: ReactNode;
  opciones: OpcionSelector[];
  /** Primera opción vacía, p. ej. "Elige una cama". */
  marcador?: string;
  ayuda?: ReactNode;
  error?: ReactNode;
  obligatorio?: boolean;
  etiquetaOculta?: boolean;
  className?: string;
}

/** Lista desplegable nativa (en el celular abre el selector del sistema). */
export function Selector({
  etiqueta,
  opciones,
  marcador,
  ayuda,
  error,
  obligatorio,
  etiquetaOculta,
  className,
  id: idDado,
  ...resto
}: PropsSelector) {
  const idAuto = useId();
  const id = idDado ?? idAuto;
  return (
    <EnvolturaCampo
      id={id}
      etiqueta={etiqueta}
      ayuda={ayuda}
      error={error}
      obligatorio={obligatorio}
      etiquetaOculta={etiquetaOculta}
      className={className}
    >
      <div className="relative">
        <select
          {...resto}
          id={id}
          required={obligatorio}
          aria-invalid={error ? true : undefined}
          aria-describedby={idsDescripcion(id, ayuda, error)}
          className={clases(clasesControl, "appearance-none pr-10")}
        >
          {marcador !== undefined ? <option value="">{marcador}</option> : null}
          {opciones.map((o) => (
            <option key={o.valor} value={o.valor} disabled={o.deshabilitada}>
              {o.etiqueta}
            </option>
          ))}
        </select>
        <Icono
          nombre="chevron-abajo"
          tamano={18}
          className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-texto-secundario"
        />
      </div>
    </EnvolturaCampo>
  );
}
