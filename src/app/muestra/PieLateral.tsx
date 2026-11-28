import { Avatar, Insignia } from "@/componentes/ui";

/** Pie de la barra lateral de la muestra: usuario ficticio y aviso de datos de prueba. */
export function PieLateral() {
  return (
    <div className="flex flex-col gap-3">
      <Insignia tono="amarillo" intensidad="fuerte" icono="atencion" className="self-start">
        DATOS FICTICIOS
      </Insignia>
      <div className="flex items-center gap-3 rounded-xl px-2 py-2">
        <Avatar texto="JS" semilla="jefe" tamano="chico" />
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-subencabezado font-semibold text-texto">
            Jefe de Servicio Prueba
          </span>
          <span className="truncate text-pie text-texto-secundario">Servicio de prueba</span>
        </div>
      </div>
    </div>
  );
}
