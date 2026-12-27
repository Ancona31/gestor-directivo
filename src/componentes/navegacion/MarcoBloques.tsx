import type { ReactNode } from "react";
import {
  ActivadorToque,
  BarraPestanas,
  clases,
  MarcaAutoria,
  ProveedorMarco,
} from "@/componentes/ui";
import { BarraQuirofano } from "@/componentes/quirofano/telefono/BarraQuirofano";
import {
  BLOQUE_DEL_PERSONAL,
  padreDeRuta,
  pestanasDeQuirofano,
  vistaDeRuta,
} from "@/lib/navegacion/bloques";
import { pildoraDeRuta } from "@/lib/navegacion/barra-modulos";
import { AnunciaMarco } from "./estado-del-marco";
import type { PersonaMarco } from "./persona";

export type { PersonaMarco } from "./persona";

export interface PropsMarcoBloques {
  /** Ruta de la pantalla: decide la vista (Inicio, bloque o Configuración) y el destino elegido. */
  activo: string;
  /** null mientras carga (aún no se sabe quién es). */
  persona: PersonaMarco | null;
  /** La pantalla es solo de la jefatura: se sabe desde la espera, antes de saber quién es. */
  soloJefatura?: boolean;
  servicio?: string | null;
  /** Fecha y hora para la barra superior del jefe ("Lunes 30 nov · 13:40"). */
  fecha?: ReactNode;
  /** Número junto al engrane (jefe). */
  contador?: ReactNode;
  /** Valores a la derecha de los destinos de Configuración, por href. */
  cuentas?: Partial<Record<string, ReactNode>>;
  /** Escritorio denso (tablas a todo lo ancho). */
  denso?: boolean;
  /**
   * En el teléfono, la pantalla es toda del contenido: sin pestañas (modo pendientes). En
   * escritorio y tableta, la barra lateral sigue.
   */
  pantallaCompleta?: boolean;
  children: ReactNode;
}

/**
 * Marco de cada pantalla: su espacio, sus pestañas del teléfono y lo que las barras del layout
 * necesitan saber (quién mira y sus números). La barra lateral y la de módulos NO se pintan aquí:
 * hay una sola de cada una, en el layout del personal (`BarrasDeNavegacion`), y por eso no se mueven
 * al cambiar de pantalla. Aquí solo se les deja su lugar (globals.css, `[data-marco]`).
 *  - teléfono: pestañas del bloque (Hoy · Censo · Ingresar · Más); en Inicio y Configuración no hay.
 *    Quirófano lleva su barra (`BarraQuirofano`) con lo que cada persona puede ver.
 * Ambiente azul del piso; una sola capa de vidrio por barra.
 */
export function MarcoBloques({
  activo,
  persona,
  soloJefatura = false,
  servicio = null,
  fecha = null,
  contador,
  cuentas,
  denso = false,
  pantallaCompleta = false,
  children,
}: PropsMarcoBloques) {
  const vista = vistaDeRuta(activo);
  const esJefe = persona?.esJefe ?? soloJefatura;
  // Quirófano tiene su propia barra (Mi servicio, Colegiada, Solicitudes, Más), según quién mira.
  const enQuirofano = vista.tipo === "bloque" && vista.bloque.clave === "quirofano";
  // Administrativo es una sola pantalla: sin pestañas (la píldora regresa a los demás módulos).
  const sinPestanas = vista.tipo === "bloque" && vista.bloque.pestanas.length === 0;
  const pestanas =
    pantallaCompleta || sinPestanas
      ? null
      : enQuirofano
        ? persona
          ? pestanasDeQuirofano(persona.tipo, esJefe)
          : []
        : esJefe
          ? vista.tipo === "bloque"
            ? vista.bloque.pestanas
            : null
          : BLOQUE_DEL_PERSONAL.pestanas;

  return (
    <div
      data-ambiente={vista.tipo === "bloque" ? "clinico" : "administrativo"}
      data-vista={vista.tipo === "bloque" ? vista.bloque.clave : vista.tipo}
      className="lienzo-ambiente flex min-h-dvh flex-col"
    >
      <ActivadorToque />
      {persona ? (
        <AnunciaMarco
          persona={persona}
          servicio={servicio}
          fecha={fecha}
          contador={contador}
          cuentas={cuentas}
        />
      ) : null}
      {/* Franja de la hora del sistema (app instalada): lo que se desplaza pasa por debajo. */}
      <div aria-hidden="true" data-franja-sistema="" className="franja-sistema" />

      <div
        data-escena
        data-marco=""
        data-jefe={esJefe ? "" : undefined}
        id="contenido"
        className={clases(
          // El espacio de la barra lateral (abierta o plegada): globals.css, --reserva-barra-lateral.
          "flex flex-1 flex-col md:pb-8 md:pl-(--reserva-barra-lateral)",
          // En el teléfono la marca de autoría (h-7, 1.75rem) va al final del contenido y ocupa
          // parte del relleno inferior: el alto total no cambia (sin desplazamiento nuevo).
          pestanas ? "pb-[calc(env(safe-area-inset-bottom)+var(--alto-pestanas))]" : "pb-1",
          enQuirofano ? "[--alto-pestanas:3.5rem]" : "[--alto-pestanas:4.75rem]",
          denso && "md:pb-2",
          // Lo pegajoso del contenido (barra de herramientas del censo) queda debajo de la franja
          // del sistema y, en escritorio del jefe, de su barra superior (que ya la incluye):
          // globals.css le deja su lugar a la que pinta el layout.
          "[--alto-barra-superior:var(--zona-superior)] [--relleno-superior:var(--zona-superior)]",
        )}
      >
        <ProveedorMarco
          esJefe={persona || soloJefatura ? esJefe : null}
          pildora={pantallaCompleta ? null : pildoraDeRuta(activo)}
          // Botón de volver de las pantallas interiores, por la ruta (no por el historial).
          volver={padreDeRuta(activo)}
        >
          {children}
        </ProveedorMarco>
        {/* Teléfono: al final del contenido, después del último elemento (en escritorio va al
            fondo de la barra lateral). */}
        {pantallaCompleta ? null : <MarcaAutoria lugar="contenido" />}
      </div>

      {pestanas && enQuirofano ? <BarraQuirofano destinos={pestanas} activo={activo} /> : null}
      {pestanas && !enQuirofano ? <BarraPestanas destinos={pestanas} activo={activo} /> : null}
    </div>
  );
}
