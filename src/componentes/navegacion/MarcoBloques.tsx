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
import { BarraLateralBloques, type PersonaMarco } from "./BarraLateralBloques";
import { BarraSuperior } from "./BarraSuperior";
import { PildoraBloque } from "./PildoraBloque";

export type { PersonaMarco } from "./BarraLateralBloques";

export interface PropsMarcoBloques {
  /** Ruta de la pantalla: decide la vista (Inicio, bloque o Configuración) y el destino elegido. */
  activo: string;
  /** null mientras carga (aún no se sabe quién es). */
  persona: PersonaMarco | null;
  servicio?: string | null;
  /** Fecha y hora para la barra superior del jefe ("Lunes 30 nov · 13:40"). */
  fecha?: ReactNode;
  /** Renglón de la persona ya armado (en streaming). */
  filaPersona?: ReactNode;
  /** Número junto al engrane (jefe). */
  contador?: ReactNode;
  /** Valores a la derecha de los destinos de Configuración, por href. */
  cuentas?: Partial<Record<string, ReactNode>>;
  rutaMiAcceso: string;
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
 * Marco de la navegación por bloques (maqueta navegacion-bloques.html), una pieza para todos los
 * tamaños:
 *  - escritorio y tableta: barra lateral de vidrio con los destinos de la vista activa y, solo el
 *    jefe, la barra superior con Inicio y el selector de bloques.
 *  - teléfono: pestañas del bloque (Hoy · Censo · Ingresar · Más); el jefe además tiene la
 *    píldora de bloque arriba, y en Inicio y Configuración no hay pestañas. Quirófano lleva su barra
 *    (`BarraQuirofano`) con lo que cada persona puede ver.
 * Ambiente azul del piso; una sola capa de vidrio por barra.
 */
export function MarcoBloques({
  activo,
  persona,
  servicio = null,
  fecha = null,
  filaPersona,
  contador,
  cuentas,
  rutaMiAcceso,
  denso = false,
  pantallaCompleta = false,
  children,
}: PropsMarcoBloques) {
  const vista = vistaDeRuta(activo);
  const esJefe = persona?.esJefe ?? false;
  // Quirófano tiene su propia barra (Mi servicio, Colegiada, Solicitudes, Más), según quién mira.
  const enQuirofano = vista.tipo === "bloque" && vista.bloque.clave === "quirofano";
  const pestanas = pantallaCompleta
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
      <a
        href="#contenido"
        className="sr-only z-50 rounded-full bg-acento-solido px-4 py-2 text-sobre-acento focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Saltar al contenido
      </a>
      {/* Franja de la hora del sistema (app instalada): lo que se desplaza pasa por debajo. */}
      <div aria-hidden="true" data-franja-sistema="" className="franja-sistema" />

      <BarraLateralBloques
        activo={activo}
        servicio={servicio}
        persona={persona}
        contador={contador}
        cuentas={cuentas}
        rutaMiAcceso={rutaMiAcceso}
        filaPersona={filaPersona}
      />

      <div
        data-escena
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
          // del sistema y, en escritorio del jefe, de su barra superior (que ya la incluye).
          "[--alto-barra-superior:var(--zona-superior)] [--relleno-superior:var(--zona-superior)]",
          esJefe &&
            "md:[--alto-barra-superior:calc(var(--zona-superior)+3.375rem)] md:[--relleno-superior:0px]",
        )}
      >
        {esJefe ? <BarraSuperior activo={activo} fecha={fecha} /> : null}
        <ProveedorMarco
          valor={{
            conBarraSuperior: esJefe,
            // Sin jefatura no hay selector en Piso; en Quirófano, para regresar.
            pildoraTelefono:
              esJefe || (persona && enQuirofano) ? (
                <PildoraBloque activo={activo} personal={!esJefe} />
              ) : null,
            // Botón de volver de las pantallas interiores, por la ruta (no por el historial).
            volver: padreDeRuta(activo),
          }}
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
