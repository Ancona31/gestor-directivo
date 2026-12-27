"use client";

import { useState, useTransition } from "react";
import { Aviso, Boton, useZona } from "@/componentes/ui";
import { hace } from "@/lib/acceso/colegiada";
import type { AvisoProveedor } from "@/lib/datos/proveedor";
import { cerrarEquipoDelAvisoProveedor, marcarAvisoProveedor } from "@/lib/servidor/proveedores";
import { guardarAccion } from "@/lib/navegacion/acciones";

/** Los avisos de su acceso (0819): equipo nuevo y código de PIN dado. Son de Acceso, sin cambios. */
export function AvisosDeAcceso({ avisos }: { avisos: AvisoProveedor[] }) {
  const zona = useZona();
  const [ahora] = useState(() => new Date());
  const [ocupado, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);

  function aviso(a: AvisoProveedor) {
    const equipoNuevo = a.tipo === "equipo_nuevo";
    return (
      <Aviso
        key={a.id}
        tono="atencion"
        titulo={equipoNuevo ? "Equipo nuevo" : a.titulo}
        accion={
          <div className="flex flex-wrap gap-2">
            <Boton
              variante="secundario"
              tamano="compacto"
              disabled={ocupado}
              onClick={() =>
                guardarAccion(
                  iniciar,
                  {
                    nombre: "Marcar el aviso",
                    accion: marcarAvisoProveedor,
                    args: () => [a.id],
                    repetible: false,
                  },
                  (r) => {
                    if (!r.ok) setError(r.error);
                  },
                )
              }
            >
              Fui yo
            </Boton>
            {equipoNuevo && a.sesionId ? (
              <Boton
                variante="peligro-tintado"
                tamano="compacto"
                disabled={ocupado}
                onClick={() =>
                  guardarAccion(
                    iniciar,
                    {
                      nombre: "Cerrar ese equipo",
                      accion: cerrarEquipoDelAvisoProveedor,
                      args: () => [a.id, a.sesionId!],
                      repetible: false,
                    },
                    (r) => {
                      if (r.ok)
                        setHecho("Cerramos ese equipo. Cambia tu PIN por si alguien lo conoce.");
                      else setError(r.error);
                    },
                  )
                }
              >
                Cerrar ese equipo
              </Boton>
            ) : null}
          </div>
        }
      >
        {equipoNuevo
          ? `Entraste desde un equipo nuevo (${hace(a.creado, ahora, zona)}). ¿No fuiste tú?`
          : `${a.cuerpo ?? ""} (${hace(a.creado, ahora, zona)})`}
      </Aviso>
    );
  }

  if (!hecho && !error && !avisos.length) return null;
  return (
    <div className="flex flex-col gap-3" data-no-imprimir="">
      {hecho ? (
        <Aviso tono="exito" anunciar="cortes">
          {hecho}
        </Aviso>
      ) : null}
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}

      {avisos.length ? (
        <section aria-label="Avisos" className="flex flex-col gap-3">
          {avisos.map(aviso)}
        </section>
      ) : null}
    </div>
  );
}
