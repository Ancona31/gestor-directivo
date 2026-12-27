"use client";

import { useRouter } from "next/navigation";
import type { ColorSistema, NombreIcono } from "@/componentes/ui";
import { navegarConTransicion } from "@/componentes/ui";
import { desbloquearPin, marcarAvisoJefe, type Resultado } from "../acciones";
import type { AvisoAcceso, PinBloqueado } from "../datos";
import { CLASE_MINI_BOTON, Mosaico, Renglon } from "./piezas-tablero";
import { useCambios } from "./useCambios";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";

const ICONOS: Record<string, { icono: NombreIcono; color: ColorSistema }> = {
  dispositivo_nuevo: { icono: "telefono", color: "gris" },
  rafaga_cambios: { icono: "atencion", color: "rojo" },
  externa_completa: { icono: "calendario", color: "verde" },
  egreso_alta: { icono: "cama", color: "azul" },
  cirugia_egreso: { icono: "calendario", color: "azul" },
  pin_bloqueado: { icono: "candado", color: "naranja" },
  rotante_por_vencer: { icono: "calendario", color: "naranja" },
  recuperacion_jefe: { icono: "candado", color: "rojo" },
  pin_apagado: { icono: "candado", color: "rojo" },
  origen_frenado: { icono: "atencion", color: "naranja" },
  tope_pin_frenados: { icono: "atencion", color: "rojo" },
  pin_persona_frenada: { icono: "candado", color: "naranja" },
  freno_ip_lleno: { icono: "atencion", color: "rojo" },
};

/**
 * Renglones de avisos de acceso (dispositivo nuevo, PIN bloqueado, recuperación…) con su acción:
 * "Revisar" lleva a Dispositivos y lo marca leído, "Desbloquear" quita el bloqueo del PIN al
 * instante (lo mismo que la ficha de la plantilla) y "Listo" lo marca leído.
 */
export function AvisosAcceso({
  avisos,
  pines,
  cuando,
}: {
  avisos: AvisoAcceso[];
  pines: PinBloqueado[];
  /** "hoy 07:12" por id de aviso (y "hasta 13:50" por persona en los PIN sin aviso). */
  cuando: Record<string, string>;
}) {
  const router = useRouter();
  const { guardar, ocupado, avisos: resultado } = useCambios();

  const listo = (id: string) =>
    guardar(
      () => marcarAvisoJefe(id),
      () => null,
    );
  const desbloquear = (personaId: string, nombre: string, avisoId?: string) =>
    guardar(
      async (): Promise<Resultado> => {
        const r = await desbloquearPin(personaId);
        if (r.ok && avisoId) await marcarAvisoJefe(avisoId);
        return r;
      },
      () => ({ mensaje: `Se desbloqueó el PIN de ${nombre}.` }),
    );

  return (
    <>
      {resultado ? <div className="px-3.5 pb-2">{resultado}</div> : null}
      <ul role="list" className="list-none pl-0">
        {avisos.map((a) => {
          const estilo = ICONOS[a.tipo] ?? { icono: "campana", color: "gris" };
          return (
            <Renglon
              key={a.id}
              inicio={<Mosaico icono={estilo.icono} color={estilo.color} />}
              titulo={a.titulo}
              detalle={[a.cuerpo, cuando[a.id]].filter(Boolean).join(" · ")}
              fin={
                a.accion?.tipo === "revisar" ? (
                  <button
                    type="button"
                    disabled={ocupado}
                    className={CLASE_MINI_BOTON}
                    aria-label={`Revisar: ${a.titulo}`}
                    onClick={() => {
                      const href = a.accion?.tipo === "revisar" ? a.accion.href : "/jefatura";
                      void marcarAvisoJefe(a.id).catch(fallaDeAccionCallada);
                      navegarConTransicion(() => router.push(href), "avanzar", href);
                    }}
                  >
                    Revisar
                  </button>
                ) : a.accion?.tipo === "desbloquear" ? (
                  <button
                    type="button"
                    disabled={ocupado}
                    className={CLASE_MINI_BOTON}
                    aria-label={`Desbloquear el PIN de ${a.accion.nombre}`}
                    onClick={() =>
                      a.accion?.tipo === "desbloquear" &&
                      desbloquear(a.accion.personaId, a.accion.nombre, a.id)
                    }
                  >
                    Desbloquear
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={ocupado}
                    className={CLASE_MINI_BOTON}
                    aria-label={`Marcar leído: ${a.titulo}`}
                    onClick={() => listo(a.id)}
                  >
                    Listo
                  </button>
                )
              }
            />
          );
        })}
        {pines.map((p) => (
          <Renglon
            key={`pin-${p.personaId}`}
            inicio={<Mosaico icono="candado" color="naranja" />}
            titulo="PIN bloqueado"
            detalle={[p.nombre, cuando[`pin-${p.personaId}`]].filter(Boolean).join(" · ")}
            fin={
              <button
                type="button"
                disabled={ocupado}
                className={CLASE_MINI_BOTON}
                aria-label={`Desbloquear el PIN de ${p.nombre}`}
                onClick={() => desbloquear(p.personaId, p.nombre)}
              >
                Desbloquear
              </button>
            }
          />
        ))}
      </ul>
    </>
  );
}
