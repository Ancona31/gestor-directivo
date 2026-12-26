import type { ReactNode } from "react";
import { Icono, type NombreIcono } from "@/componentes/ui/Icono";

/** Lo que dice la página del día cuando no enseña la programación: lo mismo con su programa o sin él. */
export const AVISOS_DEL_DIA = {
  no_disponible: {
    icono: "candado",
    titulo: "Este enlace ya no está activo",
    texto:
      "La programación de ese día terminó o el enlace se apagó. Pide el nuevo a quien te lo compartió.",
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
export function AvisoDelDia({
  estado,
  children,
}: {
  estado: keyof typeof AVISOS_DEL_DIA;
  children?: ReactNode;
}) {
  const { icono, titulo, texto } = AVISOS_DEL_DIA[estado];
  return (
    <div className="dp-vacio" data-estado-publico={estado} role="status">
      <Icono nombre={icono} tamano={44} />
      <h1>{titulo}</h1>
      {texto ? <p>{texto}</p> : null}
      {children}
    </div>
  );
}
