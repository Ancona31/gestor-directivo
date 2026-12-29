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
 * Evidencia en CUALQUIER pendiente (p9, 0979; Ángel, 16 dic: «que se pueda anexar evidencia
 * fotográfica… cualquier pendiente»): los demás tipos guardan la foto como documento recortado,
 * titulado «Evidencia: <pendiente>». Siempre con cámara Y galería («también debe haber una opción
 * donde se puedan anexar fotos de la galería»): de la galería se pueden elegir varias a la vez y van
 * juntas, una por página, en un solo PDF (sin recorte: ya son fotos hechas); una sola pasa por el
 * recorte como la de la cámara. Las radiografías, una a la vez (son estudio, no documento).
 *
 * La entrada de la cámara o la galería se crea en el momento del toque, dentro del <dialog> abierto
 * si lo hay (lo de fuera de un diálogo modal queda inerte), para que se abra en el mismo gesto.
 * Si el guardado falla, una tarjeta dice por qué (con referencia), conserva la foto y ofrece
 * Reintentar; nada se pierde en silencio.
 */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Aviso, Boton, Modal } from "@/componentes/ui";
import { RecorteDocumento } from "@/componentes/fotos/RecorteDocumento";
import type { Espera } from "./esperados";
import { useFotoComoPdf } from "@/componentes/fotos/useFotoComoPdf";
import { prepararTaller } from "@/lib/archivos/comprimir";
import { alCerrarseLaSesion } from "@/lib/navegacion/sesion-cerrada";
import {
  ETIQUETA_PENDIENTE,
  esPendienteConFoto,
  fotoEsEstudio,
  modoDeRecorte,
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

export interface ObjetivoFoto {
  pendienteId: string;
  estanciaId: string;
  /** Cualquier pendiente (0979); VPO, VPA, ECG, Rx y curación conservan su título y su camino. */
  tipo: TipoPendiente;
  /** El texto del pendiente: titula la evidencia de los demás tipos («Evidencia: …»). */
  texto?: string;
  /** Nombre del paciente, para los avisos. */
  paciente?: string;
  /** Cómo se llama lo que se fotografía («TAC de tobillo»): la hoja y el aviso lo dicen así. */
  nombre?: string;
  /** Al guardarla, el pendiente queda hecho (el círculo de lo que pide foto, y las imágenes). */
  completar?: boolean;
}

/** De dónde sale la foto: la cámara o la galería del dispositivo. */
export type OrigenFoto = "camara" | "galeria";

export interface ControlFotoPendiente {
  /** Abre la cámara o la galería (debe llamarse dentro del toque: el navegador lo exige). */
  tomar: (o: ObjetivoFoto, origen?: OrigenFoto, alElegir?: () => void) => void;
}

/**
 * Título del documento: el nombre del pendiente ("Valoración preanestésica (VPA)"); en los demás
 * (0979), «Evidencia: <texto del pendiente>».
 */
export const tituloFotoPendiente = (tipo: TipoPendiente, texto?: string) =>
  fotoAlCompletar(tipo) || !texto?.trim()
    ? ETIQUETA_PENDIENTE[tipo]
    : `Evidencia: ${texto.trim()}`.slice(0, 80);

/** Abreviatura para títulos cortos. */
export const cortoPendiente = (t: TipoPendiente) =>
  !fotoAlCompletar(t)
    ? "Evidencia"
    : t === "curacion"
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

/** Las radiografías van como estudio (una foto completa); lo demás, como documento. */
const esEstudioDe = (t: TipoPendiente): t is TipoPendienteConFoto =>
  pendienteConFoto(t) && fotoEsEstudio(t);

/** Fotos de la galería que van juntas en un PDF (cuota de 60 MB por internamiento: sobra). */
export const MAX_FOTOS_GALERIA = 10;

let entradaVigente: HTMLInputElement | null = null;

/**
 * El diálogo donde se tocó (el que tiene el foco) o, si no, el último abierto: con varios abiertos
 * (la hoja «Agregar evidencia» sobre el detalle de un pendiente) solo el de arriba no está inerte.
 */
function dialogoArriba(): Element | null {
  const conFoco = document.activeElement?.closest("dialog[open]");
  if (conFoco) return conFoco;
  const abiertos = document.querySelectorAll("dialog[open]:not([data-cerrando])");
  return abiertos[abiertos.length - 1] ?? document.querySelector("dialog[open]");
}

function abrirEntrada(
  { camara, multiple }: { camara: boolean; multiple: boolean },
  alElegir: (f: File[]) => void,
) {
  // Mientras se toma la foto, se deja listo lo que la va a preparar.
  prepararTaller();
  entradaVigente?.remove();
  const i = document.createElement("input");
  i.type = "file";
  i.accept = "image/*";
  if (camara) i.setAttribute("capture", "environment");
  if (multiple) i.multiple = true;
  i.className = "sr-only";
  i.tabIndex = -1;
  i.setAttribute("aria-hidden", "true");
  i.dataset.entrada = camara ? "foto-pendiente" : "galeria-pendiente";
  i.addEventListener("change", () => {
    const fotos = [...(i.files ?? [])].filter((f) => f.type.startsWith("image/"));
    i.remove();
    if (entradaVigente === i) entradaVigente = null;
    if (fotos.length) alElegir(fotos.slice(0, MAX_FOTOS_GALERIA));
  });
  (dialogoArriba() ?? document.body).appendChild(i);
  entradaVigente = i;
  i.click();
}

/** Abre la cámara con una entrada creada en el momento, dentro del diálogo abierto si lo hay. */
export function abrirCamara(alElegir: (f: File) => void) {
  abrirEntrada({ camara: true, multiple: false }, (f) => alElegir(f[0]));
}

/** Abre la galería (o los archivos, en escritorio); con `multiple`, varias fotos a la vez. */
export function abrirGaleria(alElegir: (f: File[]) => void, multiple = false) {
  abrirEntrada({ camara: false, multiple }, alElegir);
}

/** Cámara o galería, según lo que se eligió; la galería da una sola foto. */
export function abrirFoto(origen: OrigenFoto, alElegir: (f: File) => void) {
  if (origen === "galeria") abrirGaleria((f) => alElegir(f[0]));
  else abrirCamara(alElegir);
}

export const FotoDePendiente = forwardRef<
  ControlFotoPendiente,
  {
    /** Guardada, con su archivo (para deshacerla). */
    alGuardar: (o: ObjetivoFoto, archivoId: string | null) => void;
    alGuardando: (o: ObjetivoFoto) => void;
    /** Lo leído puede traer la foto antes de que conteste el guardado. */
    esperar: (o: ObjetivoFoto) => Espera;
  }
>(function FotoDePendiente({ alGuardar, alGuardando, esperar }, ref) {
  const [captura, setCaptura] = useState<{ objetivo: ObjetivoFoto; fotos: File[] } | null>(null);
  const [problema, setProblema] = useState(false);

  // La sesión se bloqueó o cambió de persona: la foto que se estaba guardando se suelta.
  useEffect(
    () =>
      alCerrarseLaSesion(() => {
        setCaptura(null);
        setProblema(false);
      }),
    [],
  );

  useImperativeHandle(ref, () => ({
    tomar: (o, origen = "camara", alElegir) => {
      const elegir = (fotos: File[]) => {
        setCaptura({ objetivo: o, fotos });
        alElegir?.();
      };
      if (origen === "camara") abrirCamara((f) => elegir([f]));
      // La radiografía es un estudio: una foto a la vez. Lo demás, varias juntas en un PDF.
      else abrirGaleria(elegir, !esEstudioDe(o.tipo));
    },
  }));

  if (!captura) return null;
  const { objetivo, fotos } = captura;
  const foto = fotos[0];
  const terminar = (ok: boolean, archivoId: string | null = null) => {
    if (ok) alGuardar(objetivo, archivoId);
    setCaptura(null);
    setProblema(false);
  };
  const tipo = objetivo.tipo;
  const clave = `${objetivo.pendienteId}:${fotos.map((f) => `${f.name}:${f.lastModified}:${f.size}`).join("|")}`;
  if (esEstudioDe(tipo)) {
    return (
      <SubirEstudio
        key={clave}
        abierto
        alCerrar={() => terminar(false)}
        estanciaId={objetivo.estanciaId}
        nombrePaciente={objetivo.paciente ?? ""}
        alSubir={(archivoId) => {
          esperar(objetivo).guardado();
          alGuardar(objetivo, archivoId);
        }}
        archivoInicial={foto}
        pendiente={{ id: objetivo.pendienteId, tipo }}
        titulo={objetivo.nombre ?? ETIQUETA_PENDIENTE[tipo]}
      />
    );
  }
  return (
    <GuardarFoto
      key={clave}
      objetivo={objetivo}
      fotos={fotos}
      problema={problema}
      alProblema={setProblema}
      alGuardando={alGuardando}
      esperar={esperar}
      alTerminar={terminar}
    />
  );
});

function GuardarFoto({
  objetivo,
  fotos,
  problema,
  alProblema,
  alGuardando,
  esperar,
  alTerminar,
}: {
  objetivo: ObjetivoFoto;
  fotos: File[];
  problema: boolean;
  alProblema: (v: boolean) => void;
  alGuardando: (o: ObjetivoFoto) => void;
  esperar: (o: ObjetivoFoto) => Espera;
  alTerminar: (ok: boolean, archivoId?: string | null) => void;
}) {
  const subida = useFotoComoPdf(objetivo.estanciaId);
  const varias = fotos.length > 1;
  // Una foto sigue en el paso de recorte hasta "Usar así"; varias de la galería van directo.
  const [foto, setFoto] = useState<File | null>(varias ? null : fotos[0]);
  const titulo = tituloFotoPendiente(objetivo.tipo, objetivo.nombre ?? objetivo.texto);
  const empezada = useRef(false);

  async function guardar(recortadas?: Blob | readonly Blob[]) {
    alGuardando(objetivo);
    const espera = esperar(objetivo);
    const ok = await subida.guardar(
      recortadas,
      recortadas ? { titulo, pendienteId: objetivo.pendienteId } : undefined,
    );
    if (ok) {
      espera.guardado();
      alTerminar(true, subida.archivoGuardado());
    } else {
      espera.fallo();
      alProblema(true);
    }
  }

  // Varias de la galería: se arman y se suben al elegirlas (sin otro toque).
  useEffect(() => {
    if (!varias || empezada.current) return;
    empezada.current = true;
    void guardar(fotos);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una sola vez, al elegirlas
  }, []);

  const ocupado = subida.fase === "preparando" || subida.fase === "subiendo";
  return (
    <>
      <RecorteDocumento
        foto={foto}
        titulo={`Recortar · ${cortoPendiente(objetivo.tipo)}`}
        // Papel (VPO, VPA, ECG…) en la hoja; la curación (la herida), en el marco recto.
        modoInicial={modoDeRecorte(objetivo.tipo)}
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
        titulo={
          subida.error?.dudoso
            ? `No sabemos si se ${varias ? "guardaron las fotos" : "guardó la foto"}`
            : varias
              ? "No se guardaron las fotos"
              : "No se guardó la foto"
        }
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
              {varias ? "Descartar las fotos" : "Descartar la foto"}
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
            {varias ? "Las fotos se conservan" : "La foto se conserva"} aquí hasta que la guardes o
            la descartes; el pendiente no cambia.
          </p>
        </div>
      </Modal>
    </>
  );
}
