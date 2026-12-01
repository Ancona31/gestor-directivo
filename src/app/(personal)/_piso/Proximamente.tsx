"use client";

import { useRouter } from "next/navigation";
import { Boton, EstadoVacio, Pantalla } from "@/componentes/ui";

/**
 * Embudos del paciente que todavía no existen. Hoy todos los que la app enlaza tienen su ruta
 * fija (ingresar, protocolo, salida, egreso, actualizar, programar, estado, cama, grave, fuera,
 * otro servicio, regresa…), que Next prefiere a esta; aquí solo llega una dirección escrita a mano.
 * Al enlazar un embudo nuevo antes de construirlo, se anota aquí con su título.
 */
export const EMBUDOS: Record<string, { titulo: string; lote: string }> = {};

/**
 * Destino claro y sin romper para un embudo que aún no está: dice qué es, cuándo llega y regresa
 * a donde estaba. No guarda nada.
 */
export function Proximamente({ clave, paciente }: { clave: string; paciente?: string | null }) {
  const router = useRouter();
  const e = EMBUDOS[clave] ?? { titulo: "Próximamente", lote: "Esta pantalla aún no existe." };
  const volver = () => {
    if (window.history.length > 1) router.back();
    else router.push(paciente ? `/censo?paciente=${paciente}` : "/hoy");
  };
  return (
    <Pantalla
      titulo={e.titulo}
      izquierda={
        <Boton variante="vidrio" tamano="compacto" onClick={volver}>
          Cerrar
        </Boton>
      }
    >
      <EstadoVacio
        icono="reloj"
        titulo="Próximamente"
        descripcion={`${e.lote} Mientras, no se cambió nada: el paciente sigue igual en el censo.`}
        accion={
          <Boton variante="tintado" onClick={volver}>
            Regresar
          </Boton>
        }
      />
    </Pantalla>
  );
}
