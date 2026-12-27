import type { ReactNode } from "react";
import { Boton, Esqueleto, Icono, type NombreIcono } from "@/componentes/ui";
import { AvisoPublico } from "./AvisoPublico";
import type { Vigencia } from "./useVigente";

/** Lo que se ve en un enlace público cuando no hay nada que enseñar. `clase`: la de esa página. */
export function SinPrograma({
  leida,
  sinRed,
  comprobar,
  clase,
}: Pick<Vigencia<{ estado: string }>, "leida" | "sinRed" | "comprobar"> & { clase: string }) {
  if (leida?.estado === "no_disponible" || leida?.estado === "espera")
    return <AvisoPublico clase={clase} estado={leida.estado} />;
  if (sinRed)
    return (
      <AvisoPublico clase={clase} estado="sin_red">
        <Boton variante="gris" onClick={() => void comprobar()}>
          Reintentar
        </Boton>
      </AvisoPublico>
    );
  return leida ? (
    <AvisoPublico clase={clase} estado="comprobando" />
  ) : (
    <Esqueleto forma="bloque" className="mt-8 h-64 w-full" />
  );
}

export function Aviso({
  clase,
  estado,
  icono,
  titulo,
  children,
}: {
  clase: string;
  estado: string;
  icono: NombreIcono;
  titulo: string;
  children?: ReactNode;
}) {
  return (
    <div className={clase} data-estado-publico={estado} role="status">
      <Icono nombre={icono} tamano={44} />
      <h1>{titulo}</h1>
      {children}
    </div>
  );
}
