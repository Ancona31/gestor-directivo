import type { ReactNode } from "react";
import { Boton, Esqueleto, Icono, type NombreIcono } from "@/componentes/ui";
import type { Vigencia } from "./useVigente";

/** Lo que se ve en un enlace público cuando no hay nada que enseñar. `clase`: la de esa página. */
export function SinPrograma({
  leida,
  sinRed,
  comprobar,
  clase,
}: Pick<Vigencia<{ estado: string }>, "leida" | "sinRed" | "comprobar"> & { clase: string }) {
  if (leida?.estado === "no_disponible")
    return (
      <Aviso
        clase={clase}
        estado="no_disponible"
        icono="candado"
        titulo="Este enlace no está activo"
      >
        <p>Pide el actual a quien te lo compartió.</p>
      </Aviso>
    );
  if (leida?.estado === "espera")
    return (
      <Aviso clase={clase} estado="espera" icono="reloj" titulo="Demasiadas consultas">
        <p>Espera un minuto. Esta pantalla se vuelve a abrir sola.</p>
      </Aviso>
    );
  if (sinRed)
    return (
      <Aviso clase={clase} estado="sin_red" icono="candado" titulo="Sin conexión">
        <p>No se pudo comprobar que el enlace siga activo.</p>
        <Boton variante="gris" onClick={() => void comprobar()}>
          Reintentar
        </Boton>
      </Aviso>
    );
  return leida ? (
    <Aviso clase={clase} estado="comprobando" icono="candado" titulo="Comprobando el enlace" />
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
