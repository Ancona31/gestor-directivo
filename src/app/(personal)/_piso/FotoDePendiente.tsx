"use client";

/**
 * Foto de un pendiente (docs/decisiones/2026-11-30-fotos-recorte-y-valoraciones.md): OPCIONAL y sin
 * bloquear, y siempre ligada a su pendiente.
 *  - VPO, VPA y electrocardiograma: la foto pasa por el recorte (propone la hoja), se arma un PDF
 *    de una página y queda como documento del paciente (0120).
 *  - Tele de tórax y radiografía de control: la foto COMPLETA va como estudio de imagen (Rx por
 *    omisión, editable; "Recortar" en la vista previa), en "Agregar estudio" (0135).
 *  - Curación (u1, 0650; Ángel, 6 dic: «sí [puede llevar foto] pero no debe de ser obligatorio»):
 *    como documento, igual que la de una vuelta de serie. Se ofrece en el aviso de «Resuelto» y en
 *    el detalle del completado; cerrar sin foto sigue siendo un toque.
 * Se pide desde el aviso de "Resuelto" ("Foto", 9 s) y desde el lugar fijo (FotosDePendientes:
 * pestaña "Estudios y labs", tarjeta de valoraciones, renglón del pendiente en la ficha y en Hoy en
 * el piso), también después de resuelto. Se ve en "Estudios y labs" y en la entrega de guardia
 * como los demás adjuntos.
 *
 * La entrada de la cámara se crea en el momento del toque, dentro del <dialog> abierto si lo hay
 * (lo de fuera de un diálogo modal queda inerte), para que la cámara abra en el mismo gesto.
 * Si el guardado falla, una tarjeta dice por qué (con referencia), conserva la foto y ofrece
 * Reintentar; nada se pierde en silencio.
 */
import { forwardRef, useImperativeHandle, useState } from "react";
import { Aviso, Boton, Modal } from "@/componentes/ui";
import { RecorteDocumento } from "@/componentes/fotos/RecorteDocumento";
import { useFotoComoPdf } from "@/componentes/fotos/useFotoComoPdf";
import {
  ETIQUETA_PENDIENTE,
  esPendienteConFoto,
  fotoEsEstudio,
  type TipoPendiente,
  type TipoPendienteConFoto,
} from "@/lib/dominio/censo";
import { SubirEstudio } from "./Adjuntos";

/** Pendientes que ofrecen tomar la foto del estudio o la valoración. */
export const pendienteConFoto = (t: TipoPendiente): t is TipoPendienteConFoto =>
  esPendienteConFoto(t);

/** A qué se le toma foto desde aquí: los de lugar fijo y, opcional al cerrarla, la curación (0650). */
export type TipoObjetivoFoto = TipoPendienteConFoto | "curacion";

/** Ofrece «Foto» al completarlo y en su detalle: los de lugar fijo y la curación (u1, 0650). */
export const fotoAlCompletar = (t: TipoPendiente): t is TipoObjetivoFoto =>
  pendienteConFoto(t) || t === "curacion";

/** La foto completa va como estudio de imagen (Rx); las demás, recortadas como documento. */
const esEstudio = (t: TipoObjetivoFoto): t is TipoPendienteConFoto =>
  t !== "curacion" && fotoEsEstudio(t);

export interface ObjetivoFoto {
  pendienteId: string;
  estanciaId: string;
  tipo: TipoObjetivoFoto;
  /** Nombre del paciente, para los avisos. */
  paciente?: string;
}

export interface ControlFotoPendiente {
  /** Abre la cámara (debe llamarse dentro del toque: el navegador lo exige). */
  tomar: (o: ObjetivoFoto) => void;
}

/** Título del documento: el nombre del pendiente ("Valoración preanestésica (VPA)"). */
export const tituloFotoPendiente = (tipo: TipoPendiente) => ETIQUETA_PENDIENTE[tipo];

/** Abreviatura para títulos cortos. */
export const cortoPendiente = (t: TipoObjetivoFoto) =>
  t === "curacion"
    ? "Curación"
    : t === "ecg"
      ? "ECG"
      : t === "rx_lesion"
        ? "Rx de la lesión"
        : t === "rx_torax"
          ? "Tele de tórax"
          : t === "rx_control"
            ? "Rx de control"
            : t.toUpperCase();

let entradaVigente: HTMLInputElement | null = null;

/** Abre la cámara con una entrada creada en el momento, dentro del diálogo abierto si lo hay. */
export function abrirCamara(alElegir: (f: File) => void) {
  entradaVigente?.remove();
  const i = document.createElement("input");
  i.type = "file";
  i.accept = "image/*";
  i.setAttribute("capture", "environment");
  i.className = "sr-only";
  i.tabIndex = -1;
  i.setAttribute("aria-hidden", "true");
  i.dataset.entrada = "foto-pendiente";
  i.addEventListener("change", () => {
    const f = i.files?.[0];
    i.remove();
    if (entradaVigente === i) entradaVigente = null;
    if (f && f.type.startsWith("image/")) alElegir(f);
  });
  (document.querySelector("dialog[open]") ?? document.body).appendChild(i);
  entradaVigente = i;
  i.click();
}

export const FotoDePendiente = forwardRef<
  ControlFotoPendiente,
  {
    /** Guardada. `aviso`: si toca avisar aquí (el estudio ya avisa por su cuenta). */
    alGuardar: (o: ObjetivoFoto, aviso: boolean) => void;
    alGuardando: (o: ObjetivoFoto) => void;
  }
>(function FotoDePendiente({ alGuardar, alGuardando }, ref) {
  const [captura, setCaptura] = useState<{ objetivo: ObjetivoFoto; foto: File } | null>(null);
  const [problema, setProblema] = useState(false);

  useImperativeHandle(ref, () => ({
    tomar: (o) => abrirCamara((foto) => setCaptura({ objetivo: o, foto })),
  }));

  if (!captura) return null;
  const { objetivo, foto } = captura;
  const terminar = (ok: boolean) => {
    if (ok) alGuardar(objetivo, !esEstudio(objetivo.tipo));
    setCaptura(null);
    setProblema(false);
  };
  const tipo = objetivo.tipo;
  if (esEstudio(tipo)) {
    return (
      <SubirEstudio
        key={`${objetivo.pendienteId}:${foto.name}:${foto.lastModified}:${foto.size}`}
        abierto
        alCerrar={() => terminar(false)}
        estanciaId={objetivo.estanciaId}
        nombrePaciente={objetivo.paciente ?? ""}
        alSubir={() => alGuardar(objetivo, false)}
        archivoInicial={foto}
        pendiente={{ id: objetivo.pendienteId, tipo }}
      />
    );
  }
  return (
    <GuardarFoto
      key={`${objetivo.pendienteId}:${foto.name}:${foto.lastModified}:${foto.size}`}
      objetivo={objetivo}
      foto={foto}
      problema={problema}
      alProblema={setProblema}
      alGuardando={alGuardando}
      alTerminar={terminar}
    />
  );
});

function GuardarFoto({
  objetivo,
  foto: tomada,
  problema,
  alProblema,
  alGuardando,
  alTerminar,
}: {
  objetivo: ObjetivoFoto;
  foto: File;
  problema: boolean;
  alProblema: (v: boolean) => void;
  alGuardando: (o: ObjetivoFoto) => void;
  alTerminar: (ok: boolean) => void;
}) {
  const subida = useFotoComoPdf(objetivo.estanciaId);
  // La foto sigue en el paso de recorte hasta "Usar así".
  const [foto, setFoto] = useState<File | null>(tomada);
  const titulo = tituloFotoPendiente(objetivo.tipo);

  async function guardar(recortada?: Blob) {
    alGuardando(objetivo);
    const ok = await subida.guardar(
      recortada,
      recortada ? { titulo, pendienteId: objetivo.pendienteId } : undefined,
    );
    if (ok) alTerminar(true);
    else alProblema(true);
  }

  const ocupado = subida.fase === "preparando" || subida.fase === "subiendo";
  return (
    <>
      <RecorteDocumento
        foto={foto}
        titulo={`Recortar · ${cortoPendiente(objetivo.tipo)}`}
        ladoSalida={1600}
        alUsar={(b) => {
          setFoto(null);
          void guardar(b);
        }}
        alCancelar={() => alTerminar(false)}
      />
      <Modal
        abierto={problema}
        alCerrar={() => {
          if (!ocupado) alTerminar(false);
        }}
        titulo="No se guardó la foto"
        descripcion={`${titulo}${objetivo.paciente ? ` · ${objetivo.paciente}` : ""}`}
        tamano="chico"
        cerrarConVelo={false}
        acciones={
          <>
            {subida.error?.reintentable !== false ? (
              <Boton onClick={() => void guardar()} cargando={ocupado} textoCargando="Guardando…">
                Reintentar
              </Boton>
            ) : null}
            <Boton variante="gris" onClick={() => alTerminar(false)} disabled={ocupado}>
              Descartar la foto
            </Boton>
          </>
        }
      >
        <div className="flex flex-col gap-2 pb-1">
          <Aviso
            tono={subida.error?.reintentable === false ? "error" : "atencion"}
            anunciar="urgente"
          >
            {subida.error?.texto ?? "No se pudo guardar la foto."}
          </Aviso>
          <p className="px-1 text-pie text-texto-secundario">
            La foto se conserva aquí hasta que la guardes o la descartes; el pendiente no cambia.
          </p>
        </div>
      </Modal>
    </>
  );
}
