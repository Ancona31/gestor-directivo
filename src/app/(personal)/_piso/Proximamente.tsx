"use client";

import { useRouter } from "next/navigation";
import { Boton, EstadoVacio, Pantalla } from "@/componentes/ui";

/** Embudos que todavía no existen en esta rama (llegan en otro lote o los hace otro equipo). */
export const EMBUDOS: Record<string, { titulo: string; lote: string }> = {
  ingresar: { titulo: "Ingresar paciente", lote: "Lo construye el equipo de embudos de ingreso." },
  protocolo: {
    titulo: "Completar protocolo",
    lote: "Lo construye el equipo de embudos de ingreso.",
  },
  "entrega-de-guardia": { titulo: "Entrega de guardia", lote: "Llega con los embudos de salida." },
  actualizar: { titulo: "Actualización diaria", lote: "Llega con los embudos de salida." },
  salida: { titulo: "Salida del operado", lote: "Llega con los embudos de salida." },
  egreso: { titulo: "Egreso", lote: "Llega con los embudos de salida." },
  programar: { titulo: "Programar cirugía", lote: "Llega con el bloque quirúrgico." },
  estado: { titulo: "Cambiar estado", lote: "Llega con los embudos de salida." },
  cama: { titulo: "Cambiar de cama", lote: "Llega con los embudos de salida." },
  "tercer-nivel": { titulo: "Traslado a otra unidad", lote: "Llega con los embudos de salida." },
  "otro-servicio": { titulo: "A cargo de otro servicio", lote: "Llega con los embudos de salida." },
};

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
