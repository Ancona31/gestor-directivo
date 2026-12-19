"use client";

import type { ReactNode } from "react";
import { useTransition } from "react";
import { Boton, Pantalla } from "@/componentes/ui";
import { salirJefe } from "@/lib/servidor/jefatura";
import type { Moderador } from "../Moderacion";
import { Moderadores } from "../Moderadores";

/**
 * Pantalla del moderador de /colegiada cuando el quirófano ya está estrenado (integración de la
 * etapa 4, autorizado por Ángel el 16-dic): la lista de personas ya no vive aquí sino en la lista
 * única de Quirófano (/colegiada/personas; la jefatura, en Configuración › Personas), con sus
 * códigos de acceso. Aquí quedan el ciclo, los accesos de Quirófano (Personas primero), el tablero
 * colegiado y los moderadores (pieza de Acceso, sin cambios).
 */
export function ModeradorConPersonas({
  hospital,
  anfitrion,
  moderadores,
  conCuentaPropia,
  izquierda,
  children,
}: {
  hospital: string | null;
  anfitrion: string | null;
  moderadores: Moderador[];
  /** Moderador sin jefatura: esta es su única pantalla, aquí sale «Salir». */
  conCuentaPropia: boolean;
  /**
   * Con jefatura (la pantalla va dentro de la app): «‹ Mesa» en escritorio; en el teléfono, la
   * píldora del bloque (Inicio en dos toques). Sin jefatura, esta es su inicio.
   */
  izquierda?: ReactNode;
  /** Lo de Quirófano: ciclo, accesos (Personas, actas) y tablero colegiado. */
  children: ReactNode;
}) {
  const [, iniciar] = useTransition();
  return (
    <Pantalla
      titulo="Colegiada"
      subtitulo={[anfitrion, hospital].filter(Boolean).join(" · ") || undefined}
      ancho="amplio"
      izquierda={izquierda}
    >
      <div className="flex flex-col gap-8 pb-10">
        {children}
        <Moderadores moderadores={moderadores} />
        {conCuentaPropia ? (
          <Boton variante="plano" ancho="completo" onClick={() => iniciar(() => salirJefe())}>
            Salir
          </Boton>
        ) : null}
      </div>
    </Pantalla>
  );
}
