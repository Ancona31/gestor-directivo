"use client";

import { useState, useTransition } from "react";
import { Avatar, Aviso, Boton, FilaLista, Lista } from "@/componentes/ui";
import { hace } from "@/lib/acceso/colegiada";
import { nombreCorto } from "@/lib/acceso/nombres";
import { etiquetaProveedor } from "@/lib/acceso/proveedor";
import { RUTA_MI_ACCESO } from "@/lib/acceso/rutas-acceso";
import { iniciales } from "@/lib/dominio/plantilla";
import { cerrarEquipoDelAvisoProveedor, marcarAvisoProveedor } from "@/lib/servidor/proveedores";

export interface AvisoProveedor {
  id: string;
  tipo: string;
  titulo: string;
  cuerpo: string | null;
  creado: string;
  /** Equipo nuevo: la sesión de ese equipo (para «Cerrar ese equipo»). */
  sesionId: string | null;
}

/**
 * Vista del proveedor de material (sesión de ámbito 'proveedor', 0819): nunca ve Piso ni la
 * colegiada. Su saludo con su empresa, sus avisos (equipo nuevo, código de PIN dado), el hueco que
 * llena Quirófano (`[data-reservado-quirofano]`) y la entrada a «Mi acceso».
 */
export function VistaProveedor({
  nombre,
  empresa,
  avisos,
}: {
  nombre: string;
  empresa: string | null;
  avisos: AvisoProveedor[];
}) {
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
                iniciar(async () => {
                  const r = await marcarAvisoProveedor(a.id);
                  if (!r.ok) setError(r.error);
                })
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
                  iniciar(async () => {
                    const r = await cerrarEquipoDelAvisoProveedor(a.id, a.sesionId!);
                    if (r.ok)
                      setHecho("Cerramos ese equipo. Cambia tu PIN por si alguien lo conoce.");
                    else setError(r.error);
                  })
                }
              >
                Cerrar ese equipo
              </Boton>
            ) : null}
          </div>
        }
      >
        {equipoNuevo
          ? `Entraste desde un equipo nuevo (${hace(a.creado, ahora)}). ¿No fuiste tú?`
          : `${a.cuerpo ?? ""} (${hace(a.creado, ahora)})`}
      </Aviso>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-8 pb-8">
      <header className="flex flex-col items-center gap-3 pt-2 text-center">
        <Avatar texto={iniciales(nombre)} semilla={nombre} tamano="grande" />
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-titulo-1 text-balance break-words text-texto">
            Hola, {nombreCorto(nombre)}
          </h1>
          <p className="text-subencabezado text-balance break-words text-texto-secundario">
            {etiquetaProveedor(empresa)}
          </p>
        </div>
      </header>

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

      {/* Hueco reservado: aquí pone Quirófano las solicitudes de material (plan técnico §9.2). */}
      <section
        data-reservado-quirofano=""
        aria-label="Solicitudes de material"
        className="esquina-continua rounded-grupo bg-superficie px-6 py-8 text-center shadow-tarjeta"
      >
        <p className="text-subencabezado text-balance text-texto-secundario">
          Aquí verás las solicitudes de material.
        </p>
      </section>

      <Lista titulo="Tu acceso">
        <FilaLista
          href={RUTA_MI_ACCESO}
          icono="candado"
          colorIcono="gris"
          titulo="Mi acceso"
          detalle="Tu PIN, tu huella o cara y tus equipos"
        />
      </Lista>
    </div>
  );
}
