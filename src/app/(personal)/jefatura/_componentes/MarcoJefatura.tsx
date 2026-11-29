import { Suspense, type ReactNode } from "react";
import {
  Avatar,
  Esqueleto,
  Insignia,
  MarcoApp,
  Pantalla,
  type DestinoNavegacion,
} from "@/componentes/ui";
import { iniciales } from "@/lib/dominio/plantilla";
import { leerServicio } from "../datos";

export const NOMBRE_APP = "Gestor Directivo";

/** Pantallas del jefe de servicio (sección Jefatura de la barra lateral; pestañas en el teléfono). */
export const destinosJefatura: DestinoNavegacion[] = [
  {
    href: "/jefatura",
    etiqueta: "Inicio",
    icono: "cuadricula",
    seccion: "Jefatura",
    color: "azul",
  },
  {
    href: "/jefatura/plantilla",
    etiqueta: "Plantilla",
    icono: "persona",
    seccion: "Jefatura",
    color: "verde",
  },
  {
    href: "/jefatura/rol",
    etiqueta: "Rol",
    icono: "ordenar",
    seccion: "Jefatura",
    color: "indigo",
  },
  {
    href: "/jefatura/turnos",
    etiqueta: "Turnos",
    icono: "reloj",
    seccion: "Jefatura",
    color: "naranja",
  },
  {
    href: "/jefatura/servicio",
    etiqueta: "Servicio",
    icono: "ajustes",
    seccion: "Configuración",
    color: "gris",
  },
];

async function PieJefatura() {
  const { jefe, servicio } = await leerServicio();
  return (
    <div className="flex flex-col gap-3">
      <Insignia tono="amarillo" intensidad="fuerte" icono="atencion" className="self-start">
        DATOS DE PRUEBA
      </Insignia>
      <div className="flex items-center gap-3 rounded-xl px-2 py-2">
        <Avatar texto={iniciales(jefe.nombre)} semilla={jefe.id} tamano="chico" />
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-subencabezado font-semibold text-texto">
            {jefe.nombre}
          </span>
          <span className="truncate text-pie text-texto-secundario">{servicio}</span>
        </div>
      </div>
    </div>
  );
}

/** Marco de la jefatura: ambiente administrativo, barra lateral y pestañas del jefe. */
export function MarcoJefatura({
  activo,
  denso = false,
  children,
}: {
  activo: string;
  denso?: boolean;
  children: ReactNode;
}) {
  return (
    <MarcoApp
      ambiente="administrativo"
      nombre={NOMBRE_APP}
      destinos={destinosJefatura}
      activo={activo}
      denso={denso}
      pieLateral={
        <Suspense fallback={<Esqueleto forma="linea" lineas={2} />}>
          <PieJefatura />
        </Suspense>
      }
    >
      {children}
    </MarcoApp>
  );
}

/** Lo que se ve mientras llegan los datos de una pantalla de la jefatura. */
export function CargandoPantalla({ titulo }: { titulo: string }) {
  return (
    <Pantalla titulo={titulo}>
      <div className="flex flex-col gap-6" aria-busy="true">
        <Esqueleto forma="bloque" className="h-24 w-full" etiqueta={`Cargando ${titulo}`} />
        <Esqueleto forma="linea" lineas={4} />
      </div>
    </Pantalla>
  );
}
