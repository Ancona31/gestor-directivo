"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { Aviso, Boton, Pantalla } from "@/componentes/ui";
import { noSabemosSi } from "@/lib/dominio/quirofano/mesa/textos";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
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
  const [saliendo, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const salir = () =>
    iniciar(async () => {
      setError(null);
      await salirJefe().catch((e: unknown) => {
        // Salir bien llega como una redirección: esa sigue su camino.
        unstable_rethrow(e);
        siFallaLaAccion(() => setError(noSabemosSi("se cerró tu sesión")))(e);
      });
    });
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
        {error ? (
          <Aviso tono="error" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
        {conCuentaPropia ? (
          <Boton variante="plano" ancho="completo" cargando={saliendo} onClick={salir}>
            Salir
          </Boton>
        ) : null}
      </div>
    </Pantalla>
  );
}
