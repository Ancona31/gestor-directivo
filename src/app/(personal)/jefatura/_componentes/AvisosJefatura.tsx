"use client";

import { Boton, FilaLista, Lista, type NombreIcono } from "@/componentes/ui";
import { fechaHoraMerida } from "@/lib/dominio/fechas";
import { marcarAvisoJefe } from "../acciones";
import type { AvisoJefatura } from "../datos";
import { useCambios } from "./useCambios";

const ICONOS: Record<string, { icono: NombreIcono; color: "naranja" | "rojo" | "azul" | "gris" }> =
  {
    dispositivo_nuevo: { icono: "telefono", color: "naranja" },
    rafaga_cambios: { icono: "atencion", color: "rojo" },
    egreso_alta: { icono: "cama", color: "azul" },
    pin_bloqueado: { icono: "candado", color: "rojo" },
    rotante_por_vencer: { icono: "calendario", color: "naranja" },
    recuperacion_jefe: { icono: "candado", color: "rojo" },
  };

/**
 * Avisos automáticos de acceso (0080–0083): dispositivo nuevo, ráfaga de cambios, alta de un
 * paciente, PIN bloqueado y rotante por vencer. Un toque en "Listo" lo marca leído.
 */
export function AvisosJefatura({ avisos }: { avisos: AvisoJefatura[] }) {
  const { guardar, ocupado, avisos: resultado } = useCambios();
  if (avisos.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {resultado}
      <Lista titulo={`Avisos · ${avisos.length}`}>
        {avisos.map((a) => {
          const estilo = ICONOS[a.tipo] ?? { icono: "campana", color: "gris" };
          return (
            <FilaLista
              key={a.id}
              icono={estilo.icono}
              colorIcono={estilo.color}
              titulo={a.titulo}
              detalle={[a.cuerpo, fechaHoraMerida(new Date(a.creado))].filter(Boolean).join(" · ")}
              accesorio={
                <Boton
                  variante="gris"
                  tamano="compacto"
                  disabled={ocupado}
                  aria-label={`Marcar leído: ${a.titulo}`}
                  onClick={() =>
                    guardar(
                      () => marcarAvisoJefe(a.id),
                      () => null,
                    )
                  }
                >
                  Listo
                </Boton>
              }
            />
          );
        })}
      </Lista>
    </div>
  );
}
