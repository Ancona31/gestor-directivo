import type { ReactNode } from "react";
import { Icono, type NombreIcono } from "@/componentes/ui/Icono";

/** Lo que dice una página pública cuando no enseña la programación: lo mismo con su programa o sin él. */
export const AVISOS_PUBLICOS = {
  no_disponible: {
    icono: "candado",
    titulo: "Este enlace no está activo",
    texto: "Pide el actual a quien te lo compartió.",
  },
  espera: {
    icono: "reloj",
    titulo: "Demasiadas consultas",
    texto: "Espera un minuto. Esta pantalla se vuelve a abrir sola.",
  },
  sin_red: {
    icono: "candado",
    titulo: "Sin conexión",
    texto: "No se pudo comprobar que el enlace siga activo.",
  },
  comprobando: { icono: "candado", titulo: "Comprobando el enlace", texto: null },
} as const satisfies Record<string, { icono: NombreIcono; titulo: string; texto: string | null }>;

/** Sin estado propio: lo dibujan igual el servidor (el adelanto) y la pantalla. */
export function AvisoPublico({
  clase,
  estado,
  children,
}: {
  clase: string;
  estado: keyof typeof AVISOS_PUBLICOS;
  children?: ReactNode;
}) {
  const { icono, titulo, texto } = AVISOS_PUBLICOS[estado];
  return (
    <div className={clase} data-estado-publico={estado} role="status">
      <Icono nombre={icono} tamano={44} />
      <h1>{titulo}</h1>
      {texto ? <p>{texto}</p> : null}
      {children}
    </div>
  );
}
