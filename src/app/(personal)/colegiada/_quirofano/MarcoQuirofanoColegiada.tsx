import type { ReactNode } from "react";
import { EnlaceTransicion, Icono, Pantalla } from "@/componentes/ui";
import { RUTA_COLEGIADA } from "@/lib/acceso/colegiada";
import type { ContextoAcceso } from "@/lib/datos/acceso";
import { RUTA_QUIROFANO_COLEGIADA } from "@/lib/navegacion/bloques";
import { grupoQuirofano, RUTA_CONFIGURACION_MESA_COLEGIADA } from "@/lib/navegacion/configuracion";
import { leerQuien } from "../../_piso/datos";
import { MarcoPiso } from "../../_piso/MarcoPiso";

/** ¿Quien mira tiene jefatura (jefe o suplente con su cuenta)? Entonces tiene la app completa. */
export const conJefatura = (contexto: Pick<ContextoAcceso, "grupo">) =>
  contexto.grupo === "jefe" || contexto.grupo === "suplente";

/**
 * El marco de las pantallas de /colegiada (correcciones de Ángel, 19-dic: «no tengo manera de
 * regresar a la aplicación»). Quien tiene jefatura (el jefe que además modera) las ve dentro de la
 * app, como cualquier pantalla de Quirófano: barra de arriba con Inicio y los bloques, la barra
 * lateral con «Colegiada» marcada y, en el teléfono, la píldora del bloque. La gente de la colegiada
 * (nombre y PIN) y el moderador sin jefatura no tienen más app que /colegiada: su pantalla va sola y
 * cada sub-pantalla lleva «‹ Colegiada».
 */
export async function MarcoDeLaColegiada({
  contexto,
  ancho = "max-w-5xl",
  children,
}: {
  contexto: Pick<ContextoAcceso, "grupo">;
  ancho?: "max-w-3xl" | "max-w-4xl" | "max-w-5xl" | "max-w-6xl";
  children: ReactNode;
}) {
  if (conJefatura(contexto)) {
    const quien = await leerQuien();
    return (
      <MarcoPiso activo={RUTA_QUIROFANO_COLEGIADA} quien={quien}>
        {children}
      </MarcoPiso>
    );
  }
  return (
    <main className={`mx-auto flex w-full ${ancho} flex-1 flex-col gap-6 py-2`}>{children}</main>
  );
}

/**
 * Una sub-pantalla de la colegiada (personas, actas, configuración): el encabezado estándar de la
 * app (`Pantalla`: «‹ Colegiada» y el título grande que se pliega al desplazar) y el contenido con
 * las piezas de la configuración del quirófano (`.cq`).
 */
export function MarcoQuirofanoColegiada({
  titulo,
  actual,
  children,
}: {
  titulo: string;
  actual: "personas" | "actas" | "configuracion";
  children: ReactNode;
}) {
  return (
    <Pantalla
      titulo={titulo}
      ancho="amplio"
      volver={{ href: RUTA_COLEGIADA, etiqueta: "Colegiada" }}
    >
      <div className="qx cq flex flex-col gap-3 pb-10" data-colegiada-quirofano={actual}>
        {children}
      </div>
    </Pantalla>
  );
}

/** Los accesos de Quirófano en la pantalla del moderador de /colegiada (E4C). */
export function AccesosQuirofanoModerador({ jefatura = false }: { jefatura?: boolean }) {
  const enlaces = [
    {
      href: `${RUTA_COLEGIADA}/personas`,
      texto: "Personas",
      sub: "La lista de la colegiada: sus códigos de acceso, quién programa y quién recibe el enlace",
      icono: "personas" as const,
    },
    {
      href: `${RUTA_COLEGIADA}/actas`,
      texto: "Actas y enlace público",
      sub: "Imprimir el acta, el anexo y compartir la programación",
      icono: "documento" as const,
    },
    {
      // Con jefatura, directo a Configuración › Quirófano › Colegiada (un solo lugar).
      href: jefatura ? grupoQuirofano("colegiada").href : RUTA_CONFIGURACION_MESA_COLEGIADA,
      texto: "Configuración de la colegiada",
      sub: "Horarios de los turnos, espacios por turno, salas y quién las usa, apoyo e iconos",
      icono: "engrane" as const,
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
