import type { ReactNode } from "react";
import { EnlaceTransicion, Icono } from "@/componentes/ui";
import { RUTA_COLEGIADA } from "@/lib/acceso/colegiada";

/**
 * Marco de las pantallas de Quirófano dentro de /colegiada (E4C): «Colegiada» para volver, el título
 * en su propio renglón y el contenido con las piezas de la configuración del quirófano (`.cq`).
 */
export function MarcoQuirofanoColegiada({
  titulo,
  actual,
  children,
}: {
  titulo: string;
  actual: "personas" | "actas" | "configuracion" | "autorizar";
  children: ReactNode;
}) {
  return (
    <div className="qx cq flex flex-col gap-3" data-colegiada-quirofano={actual}>
      <EnlaceTransicion
        href={RUTA_COLEGIADA}
        transicion="volver"
        className="inline-flex min-h-9 items-center gap-1 self-start rounded-full pr-3 text-cuerpo text-acento"
      >
        <Icono nombre="chevron-derecha" tamano={20} grosor={2.6} className="rotate-180" />
        Colegiada
      </EnlaceTransicion>
      <h1 className="text-titulo-1 text-balance text-texto">{titulo}</h1>
      <div className="pb-10">{children}</div>
    </div>
  );
}

/** Los accesos de Quirófano en la pantalla del moderador de /colegiada (E4C). */
export function AccesosQuirofanoModerador() {
  const enlaces = [
    {
      href: `${RUTA_COLEGIADA}/personas`,
      texto: "Personas",
      sub: "La lista de la colegiada: sus códigos de acceso, quién programa y quién recibe el enlace",
      icono: "personas" as const,
    },
    {
      href: `${RUTA_COLEGIADA}/autorizar`,
      texto: "Por autorizar y programación oficial",
      sub: "Lo que piden después del cierre, el cierre de la junta y la oficial de la semana",
      icono: "bandeja" as const,
    },
    {
      href: `${RUTA_COLEGIADA}/actas`,
      texto: "Actas y enlace público",
      sub: "Imprimir el acta, el anexo y compartir la programación",
      icono: "documento" as const,
    },
    {
      href: `${RUTA_COLEGIADA}/configuracion`,
      texto: "Configuración de la colegiada",
      sub: "Horarios de los turnos, espacios por turno, salas, servicios de apoyo e iconos",
      icono: "ajustes" as const,
    },
  ];
  return (
    <nav aria-label="Colegiada en Quirófano" className="cq-grupo">
      {enlaces.map((e) => (
        <EnlaceTransicion key={e.href} href={e.href} transicion="avanzar" className="cq-fila">
          <Icono nombre={e.icono} tamano={20} className="text-acento" />
          <span className="cq-k">
            <b>{e.texto}</b>
            <small>{e.sub}</small>
          </span>
          <Icono nombre="chevron-derecha" tamano={16} className="ml-auto text-texto-terciario" />
        </EnlaceTransicion>
      ))}
    </nav>
  );
}
