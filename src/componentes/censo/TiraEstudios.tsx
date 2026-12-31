"use client";

import { useState, useTransition } from "react";
import { clases, Icono, IndicadorActividad } from "@/componentes/ui";
import { textoAdjunto, type Adjunto } from "@/lib/dominio/censo";
import { leerAdjuntosEstancia } from "@/app/(personal)/_piso/acciones-visor-adjuntos";
import { VisorAdjuntos } from "./VisorAdjuntos";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { soloLeer } from "@/lib/navegacion/fila";

export interface PropsTiraEstudios {
  /**
   * Los adjuntos ya leídos (solo datos). Si no se pasan, la tira pide la lista a la base al
   * primer toque, con `estanciaId`.
   */
  adjuntos?: readonly Adjunto[];
  /** Estancia del paciente (para leer la lista bajo demanda). */
  estanciaId?: string;
  /**
   * Conteo que ya trae la fila del censo (`censo_adjuntos_conteo`): con él la tira se dibuja sin
   * pedir nada hasta que se toca.
   */
  conteo?: { estudios: number; documentos: number };
  /** Solo estudios de imagen (p. ej. en la entrega de guardia). Por omisión, también documentos. */
  soloEstudios?: boolean;
  /** Anular desde el visor (la base lo exige al jefe). */
  esJefe?: boolean;
  className?: string;
}

/**
 * Tira compacta de estudios: chips "Ver imagen · Rx · Cadera derecha AP" que abren el visor.
 * No descarga ninguna imagen hasta que se toca un chip (nada de miniaturas de todos los
 * pacientes): con `adjuntos` muestra un chip por estudio; con solo `estanciaId` + `conteo`
 * muestra "Ver estudios (2)" y lee la lista al tocar.
 */
export function TiraEstudios({
  adjuntos,
  estanciaId,
  conteo,
  soloEstudios = false,
  esJefe = false,
  className,
}: PropsTiraEstudios) {
  const [cargados, setCargados] = useState<readonly Adjunto[] | null>(adjuntos ?? null);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, iniciar] = useTransition();

  const lista = (adjuntos ?? cargados ?? []).filter(
    (a) => !a.anulado_en && (!soloEstudios || a.tipo === "estudio"),
  );
  const total = conteo ? conteo.estudios + (soloEstudios ? 0 : conteo.documentos) : null;

  function cargarYAbrir() {
    if (!estanciaId) return;
    iniciar(async () => {
      const r = await soloLeer(leerAdjuntosEstancia, estanciaId).catch(
        siFallaLaAccion(() => ({
          ok: false as const,
          error: "No se pudo abrir. Revisa la conexión.",
        })),
      );
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setError(null);
      setCargados(r.valor);
      const primero = r.valor.find((a) => !a.anulado_en && (!soloEstudios || a.tipo === "estudio"));
      if (primero) setAbierto(primero.id);
    });
  }

  const chip =
    "boton-resorte inline-flex h-8 max-w-full items-center gap-1.5 rounded-full bg-relleno px-3 text-pie font-medium text-texto";

  if (!adjuntos && !cargados) {
    if (total === 0) return null;
    return (
      <div className={clases("flex flex-wrap items-center gap-1.5", className)}>
        <button type="button" onClick={cargarYAbrir} className={chip} disabled={cargando}>
          {cargando ? <IndicadorActividad /> : <Icono nombre="radiografia" tamano={14} />}
          <span className="truncate">
            Ver {soloEstudios ? "estudios" : "estudios y documentos"}
            {total ? ` (${total})` : ""}
          </span>
        </button>
        {error ? <span className="text-pie text-rojo-texto">{error}</span> : null}
      </div>
    );
  }

  if (lista.length === 0) return null;
  return (
    <>
      <ul role="list" className={clases("flex list-none flex-wrap gap-1.5 pl-0", className)}>
        {lista.map((a) => (
          <li key={a.id} className="max-w-full">
            <button type="button" onClick={() => setAbierto(a.id)} className={chip}>
              <Icono nombre={a.tipo === "estudio" ? "radiografia" : "documento"} tamano={14} />
              <span className="truncate">
                {a.tipo === "estudio" ? "Ver imagen" : "Ver documento"} · {textoAdjunto(a)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <VisorAdjuntos
        adjuntos={lista}
        abierto={abierto}
        alCerrar={() => setAbierto(null)}
        alCambiar={setAbierto}
        esJefe={esJefe}
        alAnular={(a) => setCargados((l) => (l ?? []).filter((x) => x.id !== a.id))}
      />
    </>
  );
}
