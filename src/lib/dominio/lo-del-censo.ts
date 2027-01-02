import type { PacienteDelCenso } from "@/lib/datos/censo";
import { camaAjena, faltanDelIngreso, textoCama } from "./censo";
import type { LoDelCenso } from "./pendientes-de-hoy";

/**
 * Lo que ya trae el censo de cada pendiente (su hilo; en «Programar cirugía», qué le falta): se
 * reutiliza en lugar de volver a leerlo, y así la lista y la tarjeta salen de lo mismo.
 */
export function loDelCenso(pacientes: readonly PacienteDelCenso[]): LoDelCenso {
  const abiertos = pacientes.flatMap((p) => p.pendientes.map((x) => ({ p, x })));
  return {
    porCompletar: pacientes.flatMap((p) => {
      const faltan = faltanDelIngreso(p);
      return faltan.length
        ? [
            {
              estanciaId: p.estancia_id,
              nombre: p.paciente.nombre,
              lugar: textoCama(p.cama, camaAjena(p), p.espera_cama, !!p.fuera),
              tratanteId: p.medico_tratante?.id ?? null,
              faltan,
            },
          ]
        : [];
    }),
    hilos: new Map(abiertos.flatMap(({ x }) => (x.hilo ? [[x.id, x.hilo] as const] : []))),
    programar: new Map(
      abiertos.flatMap(({ p, x }) =>
        x.tipo === "programar_cirugia" && p.programar
          ? [[x.id, { estado: p.programar, avisos: p.avisosProtocolo }] as const]
          : [],
      ),
    ),
  };
}
