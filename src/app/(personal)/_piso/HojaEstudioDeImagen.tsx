"use client";

/**
 * Subir las fotos de la lesión o del control desde donde sea (1129, 1380), cada una con su vista: la
 * proyección que falta (una sola es válida; la otra se agrega después, Ángel) o el estudio de quien
 * ingresó sin él. Las mismas ranuras que el ingreso y el cierre de Quirófano (`RanurasDeEstudio`) y
 * la misma subida (`useFotosDeEstudio`): reserva con su vista → Storage → confirmación. Al final se
 * decide el pendiente con las fotos: si ya estaba cerrado, la base contesta «repetido» y nada
 * cambia; si seguía abierto («Sin estudio»), se cierra. Nunca deja un pendiente nuevo.
 */
import { useState } from "react";
import { Aviso, Boton, Hoja } from "@/componentes/ui";
import { RanurasDeEstudio, type FotoTomada } from "@/componentes/fotos/RanurasDeEstudio";
import { useFotosDeEstudio } from "@/componentes/fotos/useFotosDeEstudio";
import { ETIQUETA_VISTA, resumenDeVistas } from "@/lib/dominio/censo/estudios-de-imagen";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { cerrarEstudioConFotosAccion, prepararEstudioAccion } from "./acciones-adjuntos";

export interface DestinoDeEstudio {
  estanciaId: string;
  /** Null: aún no tiene ese pendiente; nace al guardar, no al abrir la hoja. */
  pendienteId: string | null;
  /** Por omisión, la lesión. */
  tipo?: "rx_lesion" | "rx_control";
  falta?: "ap" | "lateral" | null;
}

export function HojaEstudioDeImagen({
  destino,
  paciente,
  alCerrar,
  alGuardar,
}: {
  /** El pendiente al que se ligan las fotos (null: cerrada). */
  destino: DestinoDeEstudio | null;
  paciente: string;
  alCerrar: () => void;
  /** Ya subidas y confirmadas: «Rx AP y lateral». */
  alGuardar: (resumen: string) => void;
}) {
  const [fotos, setFotos] = useState<FotoTomada[]>([]);
  const subida = useFotosDeEstudio();
  const [preparando, setPreparando] = useState(false);
  const [errorAlPreparar, setErrorAlPreparar] = useState<string | null>(null);
  const ocupado = preparando || subida.fase === "subiendo";
  const tipo = destino?.tipo ?? "rx_lesion";

  const soltar = () => {
    for (const f of fotos) URL.revokeObjectURL(f.url);
    setFotos([]);
    setErrorAlPreparar(null);
    subida.reiniciar();
  };
  const cerrar = () => {
    if (ocupado) return;
    soltar();
    alCerrar();
  };

  async function guardar() {
    if (!destino || !fotos.length) return;
    let id = destino.pendienteId;
    setErrorAlPreparar(null);
    if (!id) {
      setPreparando(true);
      const p = await prepararEstudioAccion(destino.estanciaId, tipo).catch(
        siFallaLaAccion(() => ({ ok: false as const, error: "No hubo conexión." })),
      );
      setPreparando(false);
      if (!p.ok) return setErrorAlPreparar(p.error);
      id = p.valor.pendienteId;
    }
    const pendienteId = id;
    const ok = await subida.subir(
      { estanciaId: destino.estanciaId, pendienteId },
      fotos,
      async () => {
        const c = await cerrarEstudioConFotosAccion(pendienteId).catch(
          siFallaLaAccion(() => ({ ok: false as const, error: "No hubo conexión." })),
        );
        return c.ok ? { ok: true } : { ok: false, error: c.error };
      },
    );
    if (!ok) return;
    const resumen = resumenDeVistas(fotos);
    soltar();
    alGuardar(resumen);
  }

  const titulo = destino?.falta
    ? `Agregar ${ETIQUETA_VISTA[destino.falta]}`
    : tipo === "rx_control"
      ? "Fotos del control"
      : "Fotos del estudio de la lesión";

  return (
    <Hoja
      abierto={destino !== null}
      alCerrar={cerrar}
      titulo={titulo}
      descripcion={paciente}
      cerrarConGesto={!ocupado && fotos.length === 0}
      acciones={
        <Boton
          ancho="completo"
          disabled={!fotos.length || ocupado}
          onClick={() => void guardar()}
          data-guardar-estudio=""
        >
          {preparando
            ? "Subiendo…"
            : ocupado
              ? `Subiendo… ${Math.round(subida.progreso * 100)} %`
              : subida.error?.reintentable
                ? "Reintentar"
                : "Guardar"}
        </Boton>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-pie text-texto-secundario">
          Una sola proyección es válida; la otra se puede agregar después sin que quede pendiente.
        </p>
        {destino ? <RanurasDeEstudio prefijo="tarjeta" fotos={fotos} alCambiar={setFotos} /> : null}
        {errorAlPreparar ? <Aviso tono="atencion">{errorAlPreparar}</Aviso> : null}
        {subida.error ? <Aviso tono="atencion">{subida.error.texto}</Aviso> : null}
      </div>
    </Hoja>
  );
}
