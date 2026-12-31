"use client";

/**
 * La foto de un pendiente desde la hoja con que se cierra: «¿Quedó hecho?», el cierre de una solicitud,
 * el resultado de un laboratorio y «Primero la foto». Una sola pieza: cuenta las que ya están guardadas
 * (de antes, de otro aparato o de lo que se deshizo) y no las vuelve a pedir, y sube la que se tome.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Aviso, Boton, Icono, Modal } from "@/componentes/ui";
import { RecorteDocumento } from "@/componentes/fotos/RecorteDocumento";
import { useFotoComoPdf } from "@/componentes/fotos/useFotoComoPdf";
import { modoDeRecorte } from "@/lib/dominio/censo";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { fotosGuardadasAccion } from "./acciones-adjuntos";
import { GrupoAjustes, RenglonAccion } from "./AjustesDelPendiente";
import type { PendienteDeHoja } from "./CicloPendiente";
import { abrirCamara, abrirGaleria } from "./FotoDePendiente";
import { soloLeer } from "@/lib/navegacion/fila";

export function useFotoDelPendiente(
  abierta: PendienteDeHoja | null,
  /** Cómo se titula en el expediente: «Evidencia: …», «Reporte: …». */
  titulo: (p: PendienteDeHoja) => string = (p) => `Evidencia: ${p.texto}`,
  /** Contar también las que ya tenía. */
  conLasDeAntes = true,
) {
  // La tomada (en recorte) y cuántas hay ya guardadas; null mientras se leen.
  const [tomada, setTomada] = useState<File | null>(null);
  const [guardadas, setGuardadas] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const subida = useFotoComoPdf(abierta?.estanciaId ?? "");
  const pendienteId = abierta?.pendienteId ?? null;
  const [de, setDe] = useState<string | null>(null);
  if (pendienteId !== de) {
    setDe(pendienteId);
    setTomada(null);
    setGuardadas(conLasDeAntes ? null : 0);
    setError(null);
  }
  useEffect(() => {
    if (!pendienteId || !conLasDeAntes) return;
    let vigente = true;
    void soloLeer(fotosGuardadasAccion, pendienteId)
      .catch(fallaDeAccionCallada)
      .then((r) => {
        // Si no se pudo leer, como si no hubiera: se puede tomar otra, y al cerrar manda la base.
        if (vigente) setGuardadas((n) => (n ?? 0) + (r?.ok ? r.valor : 0));
      });
    return () => {
      vigente = false;
    };
  }, [pendienteId, conLasDeAntes]);

  async function guardar(recortada: Blob | readonly Blob[]) {
    if (!abierta) return;
    setTomada(null);
    setError(null);
    const ok = await subida.guardar(recortada, {
      titulo: titulo(abierta).slice(0, 80),
      pendienteId: abierta.pendienteId,
    });
    if (ok) setGuardadas((n) => (n ?? 0) + 1);
    else setError(subida.error?.texto ?? "No se guardó la foto. Vuelve a intentarlo.");
  }

  return {
    guardadas,
    conFoto: (guardadas ?? 0) > 0,
    subiendo: subida.fase === "preparando" || subida.fase === "subiendo",
    /** En recorte: la hoja se aparta mientras tanto. */
    recortando: tomada !== null,
    error,
    tomada,
    setTomada,
    guardar,
    reiniciar: subida.reiniciar,
  };
}

export type FotoDeLaHoja = ReturnType<typeof useFotoDelPendiente>;

/** Los dos renglones, dentro de un `GrupoAjustes`: la cámara (que dice su estado) y la galería. */
export function RenglonesDeFoto({
  foto,
  etiqueta,
  sinFoto = "Tomarla",
  deshabilitado = false,
  datosFoto = {},
  datosGaleria = {},
}: {
  foto: FotoDeLaHoja;
  etiqueta: string;
  /** Lo que dice cuando aún no hay: «Tomarla», «Sin foto». */
  sinFoto?: string;
  deshabilitado?: boolean;
  datosFoto?: Record<`data-${string}`, string>;
  datosGaleria?: Record<`data-${string}`, string>;
}) {
  const { guardadas, conFoto, subiendo } = foto;
  let estado: ReactNode = (
    <span className="flex items-center gap-1.5 text-acento">
      {sinFoto}
      <Icono nombre="camara" tamano={17} grosor={2.2} />
    </span>
  );
  if (subiendo) estado = "Guardando…";
  else if (guardadas === null) estado = "Leyendo…";
  else if (conFoto)
    estado = (
      <span className="flex items-center gap-1 font-semibold text-verde-texto">
        <Icono nombre="cheque" tamano={16} grosor={2.4} />
        {guardadas > 1 ? `${guardadas} guardadas` : "Guardada"}
      </span>
    );
  return (
    <>
      <RenglonAccion
        etiqueta={etiqueta}
        valor={estado}
        onClick={() => abrirCamara(foto.setTomada)}
        deshabilitado={subiendo || deshabilitado}
        data-foto-guardada={conFoto ? "" : undefined}
        {...datosFoto}
      />
      {/* De la galería (p9): una pasa por el recorte; varias van juntas en un PDF. */}
      <RenglonAccion
        etiqueta="Elegir de la galería"
        valor={
          <span className="flex items-center gap-1.5 text-acento">
            {conFoto ? "Agregar más" : "Fotos"}
            <Icono nombre="cuadricula" tamano={17} grosor={2.2} />
          </span>
        }
        onClick={() =>
          abrirGaleria(
            (fotos) => (fotos.length > 1 ? void foto.guardar(fotos) : foto.setTomada(fotos[0])),
            true,
          )
        }
        deshabilitado={subiendo || deshabilitado}
        {...datosGaleria}
      />
    </>
  );
}

/** El recorte de la foto recién tomada, fuera de la hoja. */
export function RecorteDeFoto({
  foto,
  abierta,
  titulo,
}: {
  foto: FotoDeLaHoja;
  abierta: PendienteDeHoja | null;
  titulo: string;
}) {
  return foto.tomada ? (
    <RecorteDocumento
      foto={foto.tomada}
      titulo={`Recortar · ${titulo}`}
      // Por su tipo: la herida de una curación, en el marco recto; un papel, en la hoja.
      modoInicial={abierta ? modoDeRecorte(abierta.tipo) : undefined}
      ladoSalida={1600}
      alUsar={(b) => void foto.guardar(b)}
      alCancelar={() => foto.setTomada(null)}
    />
  ) : null;
}

/**
 * «Con foto» (1315) en un laboratorio, que se cierra al capturar sus números: primero su foto. Con la
 * foto guardada sigue sola a la captura; si ya la tenía, ni se ve.
 */
export function HojaPrimeroLaFoto({
  abierta,
  alCerrar,
  alSeguir,
}: {
  abierta: PendienteDeHoja | null;
  alCerrar: () => void;
  alSeguir: (p: PendienteDeHoja) => void;
}) {
  const foto = useFotoDelPendiente(abierta, (p) => `Reporte: ${p.descripcion ?? p.texto}`);
  const { conFoto } = foto;
  useEffect(() => {
    if (abierta && conFoto) alSeguir(abierta);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al tener la foto
  }, [abierta, conFoto]);
  return (
    <>
      <Modal
        abierto={abierta !== null && foto.guardadas === 0 && !foto.recortando}
        alCerrar={() => {
          if (!foto.subiendo) alCerrar();
        }}
        titulo={abierta?.texto ?? ""}
        descripcion={abierta?.paciente}
        tamano="chico"
        acciones={
          <Boton variante="gris" onClick={alCerrar} disabled={foto.subiendo}>
            Cerrar
          </Boton>
        }
      >
        <div className="flex flex-col gap-3 pb-1" data-hoja-primero-foto="">
          <GrupoAjustes>
            <RenglonesDeFoto
              foto={foto}
              etiqueta="Foto del reporte"
              datosFoto={{ "data-foto-reporte": "" }}
            />
          </GrupoAjustes>
          <p className="px-1 text-pie text-texto-secundario">
            Se pidió con foto. Después sigue la captura de los resultados.
          </p>
          {foto.error ? (
            <Aviso tono="error" anunciar="urgente">
              {foto.error}
            </Aviso>
          ) : null}
        </div>
      </Modal>
      <RecorteDeFoto foto={foto} abierta={abierta} titulo="reporte" />
    </>
  );
}
