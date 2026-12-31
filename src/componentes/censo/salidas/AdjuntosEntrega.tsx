"use client";

import { useEffect, useState } from "react";
import { clases, Icono, IndicadorActividad, type NombreIcono } from "@/componentes/ui";
import { leerAdjuntosEstancia } from "@/app/(personal)/_piso/acciones-visor-adjuntos";
import { VisorAdjuntos } from "@/componentes/censo/VisorAdjuntos";
import type { Adjunto } from "@/lib/dominio/censo";
import { gruposDeAdjuntos, type ClaveGrupoAdjuntos } from "@/lib/dominio/entrega";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { soloLeer } from "@/lib/navegacion/fila";

/**
 * Fotos, documentos y radiografías del paciente desde su tarjeta de la entrega (ronda del 2 dic,
 * punto 27). Antes la tarjeta solo tenía «Ver estudios y documentos (N)», que abría el primero;
 * ahora dice qué hay («Radiografías 2 · Fotos 1 · Documentos 1») y cada chip abre el visor de la
 * app en ese grupo, encima de la entrega: al cerrarlo se vuelve al mismo paciente, sin cambiar de
 * paso ni de progreso. Con ‹ › se recorre todo lo adjunto.
 *
 * Solo se piden los datos de la lista (ninguna imagen) cuando la tarjeta se ve, una vez por
 * paciente mientras la entrega esté abierta; cada imagen se descarga al abrirla (URL firmada de
 * 60 s, la apertura queda registrada). Nada se guarda en el navegador.
 */

const ICONO: Record<ClaveGrupoAdjuntos, NombreIcono> = {
  estudios: "radiografia",
  fotos: "camara",
  documentos: "documento",
};

type Lectura = { ok: true; valor: Adjunto[] } | { ok: false; error: string };
const leidas = new Map<string, Promise<Lectura>>();

function leer(estanciaId: string): Promise<Lectura> {
  let p = leidas.get(estanciaId);
  if (!p) {
    p = soloLeer(leerAdjuntosEstancia, estanciaId).catch(
      siFallaLaAccion(
        () => ({ ok: false, error: "No se pudo abrir. Revisa la conexión." }) as const,
      ),
    );
    leidas.set(estanciaId, p);
    // Un error no se queda guardado: «Reintentar» vuelve a pedir.
    void p.then((r) => {
      if (!r.ok) leidas.delete(estanciaId);
    });
  }
  return p;
}

const CHIP =
  "boton-resorte inline-flex h-9 max-w-full items-center gap-1.5 rounded-full bg-relleno pr-3.5 pl-3 text-subencabezado font-semibold text-texto";

export function AdjuntosEntrega({
  estanciaId,
  conteo,
  paciente,
  esJefe = false,
}: {
  estanciaId: string;
  /** Lo que ya trae la fila (censo_adjuntos_conteo): sin nada, no se pide ni se pinta. */
  conteo: { estudios: number; documentos: number } | null | undefined;
  paciente: string;
  esJefe?: boolean;
}) {
  const total = (conteo?.estudios ?? 0) + (conteo?.documentos ?? 0);
  const [lista, setLista] = useState<Adjunto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const [abierto, setAbierto] = useState<string | null>(null);

  useEffect(() => {
    if (total === 0) return;
    let vigente = true;
    void leer(estanciaId).then((r) => {
      if (!vigente) return;
      if (r.ok) {
        setLista(r.valor);
        setError(null);
      } else setError(r.error);
    });
    return () => {
      vigente = false;
    };
  }, [estanciaId, total, intento]);

  if (total === 0) return null;
  const grupos = lista ? gruposDeAdjuntos(lista) : [];
  // En el visor se recorre todo, en el orden de los grupos.
  const todos = grupos.flatMap((g) => g.adjuntos);

  return (
    <section
      data-adjuntos-entrega=""
      aria-label={`Fotos, documentos y radiografías de ${paciente}`}
      className="flex flex-col gap-1.5 border-t border-separador pt-3"
    >
      <h3 className="text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
        En la ficha
      </h3>
      <ul role="list" className="flex list-none flex-wrap gap-1.5 pl-0">
        {error ? (
          <li>
            <button type="button" className={CHIP} onClick={() => setIntento((n) => n + 1)}>
              <Icono nombre="deshacer" tamano={15} grosor={2.2} />
              Reintentar
            </button>
          </li>
        ) : !lista ? (
          <li>
            <span className={clases(CHIP, "text-texto-secundario")} aria-busy="true">
              <IndicadorActividad />
              {total} {total === 1 ? "archivo" : "archivos"}
            </span>
          </li>
        ) : (
          grupos.map((g) => (
            <li key={g.clave} className="max-w-full">
              <button
                type="button"
                data-grupo-adjuntos={g.clave}
                className={CHIP}
                onClick={() => setAbierto(g.adjuntos[0].id)}
                aria-label={`Ver ${g.etiqueta.toLowerCase()} (${g.adjuntos.length})`}
              >
                <Icono nombre={ICONO[g.clave]} tamano={16} grosor={2.1} />
                {g.etiqueta}
                <span className="text-texto-secundario tabular-nums">{g.adjuntos.length}</span>
              </button>
            </li>
          ))
        )}
      </ul>
      {error ? <p className="text-pie text-rojo-texto">{error}</p> : null}
      {todos.length ? (
        <VisorAdjuntos
          adjuntos={todos}
          abierto={abierto}
          alCerrar={() => setAbierto(null)}
          alCambiar={setAbierto}
          esJefe={esJefe}
          alAnular={(a) => setLista((l) => (l ?? []).filter((x) => x.id !== a.id))}
        />
      ) : null}
    </section>
  );
}
