"use client";

/**
 * Foto al completar VPO, VPA o electrocardiograma (docs/decisiones/2026-11-30-fotos-recorte-y-valoraciones.md):
 * OPCIONAL y sin bloquear. Al palomear uno de esos pendientes (ficha o Hoy en el piso), el aviso
 * de "Resuelto" ofrece "Foto" junto a "Deshacer": un toque abre la cámara; la foto pasa por el
 * recorte ("Usar así"), se arma un PDF de una página y queda como documento del paciente LIGADO
 * al pendiente (0120). Se ve en "Estudios y labs" y en la entrega de guardia como los demás
 * adjuntos (ver, descargar y compartir registrado).
 *
 * Toques: sin foto, 1 (como antes). Con foto: ✓ → Foto → disparador de la cámara → Usar así.
 * Si el guardado falla, una tarjeta dice por qué (con referencia), conserva la foto y ofrece
 * Reintentar; nada se pierde en silencio.
 */
import { forwardRef, useImperativeHandle, useRef, useState, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import { Aviso, Boton, Modal } from "@/componentes/ui";
import { RecorteDocumento } from "@/componentes/fotos/RecorteDocumento";
import { useFotoComoPdf } from "@/componentes/fotos/useFotoComoPdf";
import { ETIQUETA_PENDIENTE, type TipoPendiente } from "@/lib/dominio/censo";

/** Pendientes que, al completarse, ofrecen tomar la foto del estudio o la valoración. */
export const PENDIENTES_CON_FOTO: readonly TipoPendiente[] = ["vpo", "vpa", "ecg"];

export interface ObjetivoFoto {
  pendienteId: string;
  estanciaId: string;
  tipo: TipoPendiente;
  /** Nombre del paciente, para los avisos. */
  paciente?: string;
}

export interface ControlFotoPendiente {
  /** Abre la cámara (debe llamarse dentro del toque: el navegador lo exige). */
  tomar: (o: ObjetivoFoto) => void;
}

/** Título del documento: el nombre del pendiente ("Valoración preanestésica (VPA)"). */
export const tituloFotoPendiente = (tipo: TipoPendiente) => ETIQUETA_PENDIENTE[tipo];

export const FotoDePendiente = forwardRef<
  ControlFotoPendiente,
  {
    alGuardar: (o: ObjetivoFoto) => void;
    alGuardando: (o: ObjetivoFoto) => void;
    /**
     * <dialog> abierto donde se mostró el aviso (lista de Hoy en el piso): la entrada de la
     * cámara vive ahí, porque lo de fuera de un diálogo modal queda inerte.
     */
    destinoEntrada?: Element | null;
  }
>(function FotoDePendiente({ alGuardar, alGuardando, destinoEntrada }, ref) {
  const camara = useRef<HTMLInputElement>(null);
  const [objetivo, setObjetivo] = useState<ObjetivoFoto | null>(null);
  const [foto, setFoto] = useState<File | null>(null);
  const [problema, setProblema] = useState(false);

  useImperativeHandle(ref, () => ({
    tomar: (o) => {
      setObjetivo(o);
      camara.current?.click();
    },
  }));

  const elegir = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f && f.type.startsWith("image/")) setFoto(f);
  };

  const entrada = (
    <input
      ref={camara}
      type="file"
      accept="image/*"
      capture="environment"
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      data-entrada="foto-pendiente"
      onChange={elegir}
    />
  );
  return (
    <>
      {destinoEntrada?.isConnected ? createPortal(entrada, destinoEntrada) : entrada}
      {objetivo ? (
        <GuardarFoto
          key={objetivo.pendienteId}
          objetivo={objetivo}
          foto={foto}
          alSoltarFoto={() => setFoto(null)}
          problema={problema}
          alProblema={setProblema}
          alGuardando={alGuardando}
          alTerminar={(ok) => {
            if (ok) alGuardar(objetivo);
            setObjetivo(null);
            setFoto(null);
            setProblema(false);
          }}
        />
      ) : null}
    </>
  );
});

function GuardarFoto({
  objetivo,
  foto,
  alSoltarFoto,
  problema,
  alProblema,
  alGuardando,
  alTerminar,
}: {
  objetivo: ObjetivoFoto;
  foto: File | null;
  alSoltarFoto: () => void;
  problema: boolean;
  alProblema: (v: boolean) => void;
  alGuardando: (o: ObjetivoFoto) => void;
  alTerminar: (ok: boolean) => void;
}) {
  const subida = useFotoComoPdf(objetivo.estanciaId);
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
        titulo={`Recortar · ${objetivo.tipo === "ecg" ? "ECG" : objetivo.tipo.toUpperCase()}`}
        ladoSalida={1600}
        alUsar={(b) => {
          alSoltarFoto();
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
            El pendiente ya quedó resuelto; la foto se conserva aquí hasta que la guardes o la
            descartes.
          </p>
        </div>
      </Modal>
    </>
  );
}
