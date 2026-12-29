"use client";

/**
 * Subir las fotos de la lesión o del control desde donde sea (1129, 1314), cada una con su vista: la
 * proyección que falta (una sola es válida; la otra se agrega después, Ángel) o el estudio de quien
 * ingresó sin él. Las mismas ranuras que el ingreso y el cierre de Quirófano (`RanurasDeEstudio`) y
 * la misma subida (`useFotosDeEstudio`): reserva con su vista → Storage → confirmación. Al final se
 * decide el pendiente con las fotos: si ya estaba cerrado, la base contesta «repetido» y nada
 * cambia; si seguía abierto («Sin estudio»), se cierra. Nunca deja un pendiente nuevo. Si mientras
 * tanto otra persona marcó «No aplica», la foto queda en Estudios y documentos, la hoja lo dice y con
 * un toque se deja como la del renglón.
 */
import { useState } from "react";
import { Aviso, Boton, Hoja } from "@/componentes/ui";
import { RanurasDeEstudio, type FotoTomada } from "@/componentes/fotos/RanurasDeEstudio";
import { useFotosDeEstudio } from "@/componentes/fotos/useFotosDeEstudio";
import {
  ETIQUETA_VISTA,
  resumenDeVistas,
  tipoPedido,
} from "@/lib/dominio/censo/estudios-de-imagen";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import {
  BotonConSuFoto,
  PIDE_FOTO,
  SalidasDeLaFoto,
  useFotosQueYaTiene,
  YaTieneFoto,
  type SalidasDeLaHoja,
} from "./HojaFotoAlRecabar";
import {
  cerrarEstudioConFotosAccion,
  prepararEstudioAccion,
  responderEstudioAccion,
} from "./acciones-adjuntos";

export interface DestinoDeEstudio {
  estanciaId: string;
  /** Null: aún no tiene ese pendiente; nace al guardar, no al abrir la hoja. */
  pendienteId: string | null;
  /** Por omisión, la lesión. */
  tipo?: "rx_lesion" | "rx_control";
  falta?: "ap" | "lateral" | null;
  /** Cómo se llama el pendiente («TAC de tobillo»); sin él, «Fotos del control». */
  nombre?: string;
}

export function HojaEstudioDeImagen({
  destino,
  paciente,
  salidas,
  alCerrar,
  alGuardar,
}: {
  /** Se abrió al recabarlo: además de la foto, «Ya está, sin foto» y «No aplica…». */
  salidas?: SalidasDeLaHoja | null;
  /** El pendiente al que se ligan las fotos (null: cerrada). */
  destino: DestinoDeEstudio | null;
  paciente: string;
  /** `conFotos`: las fotos sí se guardaron, aunque el renglón se quedó en «No aplica». */
  alCerrar: (conFotos: boolean) => void;
  /**
   * Ya subidas y confirmadas: «Rx AP y lateral», y el pendiente que quedó contestado. `cerro`: el que ya
   * existía y quedó hecho con ellas (para «Deshacer»); null si otra persona ya lo había cerrado o nació
   * con las fotos. `subidoEn`: cuándo quedó guardada la última, con el reloj de la base.
   */
  alGuardar: (
    resumen: string,
    pendienteId: string,
    cerro: string | null,
    subidoEn: string | null,
  ) => void;
}) {
  const [fotos, setFotos] = useState<FotoTomada[]>([]);
  const subida = useFotosDeEstudio();
  const [preparando, setPreparando] = useState(false);
  const [errorAlPreparar, setErrorAlPreparar] = useState<string | null>(null);
  /** Otra persona marcó «No aplica» mientras se subían: el pendiente que manda. */
  const [noAplica, setNoAplica] = useState<{ pendienteId: string; resumen: string } | null>(null);
  const [usando, setUsando] = useState(false);
  const ocupado = preparando || usando || subida.fase === "subiendo";
  const tipo = destino?.tipo ?? "rx_lesion";
  const guardadas = useFotosQueYaTiene(salidas?.p.pendienteId ?? null);
  const yaTiene = guardadas ?? 0;

  const soltar = () => {
    for (const f of fotos) URL.revokeObjectURL(f.url);
    setFotos([]);
    setErrorAlPreparar(null);
    setNoAplica(null);
    subida.reiniciar();
  };
  const cerrar = () => {
    if (ocupado) return;
    const conFotos = noAplica !== null;
    soltar();
    alCerrar(conFotos);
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
    let manda: string | null = null;
    let cerro: string | null = null;
    const ok = await subida.subir(
      { estanciaId: destino.estanciaId, pendienteId },
      fotos,
      async (guardado) => {
        const c = await cerrarEstudioConFotosAccion(pendienteId, true, guardado).catch(
          siFallaLaAccion(() => ({ ok: false as const, error: "No hubo conexión." })),
        );
        if (!c.ok) return { ok: false, error: c.error };
        if (c.valor.estado === "cancelado") manda = c.valor.pendienteId;
        else if (!c.valor.repetido && destino.pendienteId) cerro = c.valor.pendienteId;
        return { ok: true };
      },
    );
    if (!ok) return;
    const resumen = resumenDeVistas(fotos);
    if (manda) return setNoAplica({ pendienteId: manda, resumen });
    soltar();
    alGuardar(resumen, pendienteId, cerro, subida.guardadoEn());
  }

  /** «Dejarla»: la imagen sí aplica y queda hecha con la foto recién guardada. */
  async function usar() {
    if (!destino || !noAplica || usando) return;
    setErrorAlPreparar(null);
    setUsando(true);
    const r = await responderEstudioAccion({
      estanciaId: destino.estanciaId,
      tipo,
      aplica: true,
      visto: { pendienteId: noAplica.pendienteId, estado: "cancelado" },
    }).catch(siFallaLaAccion(() => ({ ok: false as const, error: "No hubo conexión." })));
    setUsando(false);
    if (!r.ok) return setErrorAlPreparar(r.error);
    const { resumen } = noAplica;
    soltar();
    alGuardar(resumen, r.valor.pendienteId, null, subida.guardadoEn());
  }

  const titulo = destino?.falta
    ? `Agregar ${ETIQUETA_VISTA[destino.falta]}`
    : (destino?.nombre ??
      (tipo === "rx_control" ? "Fotos del control" : "Fotos del estudio de la lesión"));

  return (
    <Hoja
      abierto={destino !== null}
      alCerrar={cerrar}
      titulo={titulo}
      descripcion={paciente}
      cerrarConGesto={!ocupado && (fotos.length === 0 || noAplica !== null)}
      acciones={
        noAplica ? (
          <>
            <Boton ancho="completo" cargando={usando} onClick={() => void usar()} data-usar-foto="">
              {tipo === "rx_control" ? "Dejarla como el control" : "Dejarla como la lesión"}
            </Boton>
            <Boton variante="gris" ancho="completo" disabled={usando} onClick={cerrar}>
              Queda en «No aplica»
            </Boton>
          </>
        ) : (
          <div className="flex w-full flex-col gap-1">
            {salidas && yaTiene && !fotos.length ? (
              <BotonConSuFoto
                cuantas={yaTiene}
                alElegir={() => salidas.alCerrarConSuFoto(salidas.p)}
              />
            ) : (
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
            )}
            {salidas ? (
              <SalidasDeLaFoto
                {...salidas}
                fotos={guardadas}
                deshabilitado={fotos.length > 0 || ocupado}
              />
            ) : null}
          </div>
        )
      }
    >
      <div className="flex flex-col gap-3">
        {noAplica ? (
          <Aviso
            tono="atencion"
            titulo={`Alguien marcó «No aplica» en ${tipo === "rx_control" ? "el control" : "la lesión"}`}
            anunciar="urgente"
          >
            {fotos.length === 1 ? "Tu foto quedó guardada" : "Tus fotos quedaron guardadas"} en
            Estudios y documentos.
          </Aviso>
        ) : (
          <>
            {yaTiene ? <YaTieneFoto cuantas={yaTiene} /> : null}
            <p className="text-pie text-texto-secundario">
              {tipoPedido(destino?.nombre) === "rx"
                ? "Una sola proyección es válida; la otra se puede agregar después sin que quede pendiente."
                : ""}
              {salidas?.p.exigeFoto && !yaTiene ? ` ${PIDE_FOTO}` : ""}
            </p>
            {destino ? (
              <RanurasDeEstudio
                prefijo="tarjeta"
                fotos={fotos}
                alCambiar={setFotos}
                alAbrir={tipoPedido(destino.nombre)}
              />
            ) : null}
          </>
        )}
        {errorAlPreparar ? <Aviso tono="atencion">{errorAlPreparar}</Aviso> : null}
        {subida.error ? <Aviso tono="atencion">{subida.error.texto}</Aviso> : null}
      </div>
    </Hoja>
  );
}
