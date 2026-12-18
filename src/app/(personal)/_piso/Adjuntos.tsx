"use client";

import { useCallback, useEffect, useRef, useState, useTransition, type ChangeEvent } from "react";
import {
  Aviso,
  Boton,
  Campo,
  clases,
  ControlSegmentado,
  Esqueleto,
  FilaLista,
  Icono,
  Lista,
  Modal,
  prefiereMenosMovimiento,
} from "@/componentes/ui";
import { comprimirEstudio, comprimirFoto } from "@/lib/archivos/comprimir";
import { BYTES_MAXIMOS_DOCUMENTO, OBJETIVO_ESTUDIO } from "@/lib/archivos/reglas";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import {
  ETIQUETA_MODALIDAD,
  ETIQUETA_PENDIENTE,
  modoDeRecorte,
  type TipoPendiente,
  textoAdjunto,
  type Adjunto,
  type ModalidadEstudio,
} from "@/lib/dominio/censo";
import { VisorAdjuntos } from "@/componentes/censo/VisorAdjuntos";
import { espacioDeAdjuntos, type EspacioDeAdjuntos } from "@/lib/dominio/evolucion-fotos";
import { RecorteDocumento } from "@/componentes/fotos/RecorteDocumento";
import {
  confirmarAdjuntoAccion,
  leerAdjuntosAccion,
  prepararAdjuntoAccion,
  type DatosAdjunto,
} from "./acciones-adjuntos";
import { usePiso } from "./contexto";
import { useVersionEnVivo } from "./EnVivo";
import { sinRespuesta } from "./HistorialPendientes";
import { fechaCorta } from "./piezas";
import { subirConProgreso, SubidaInterrumpida } from "./subida";

/** Una foto original más grande que esto ni se intenta comprimir (no es una foto del teléfono). */
const BYTES_MAXIMOS_ORIGINAL = 40 * 1024 * 1024;
const MB = 1024 * 1024;
const mb = (b: number) => (b / MB).toLocaleString("es-MX", { maximumFractionDigits: 1 });

/**
 * «Espacio del internamiento» (f1, 0660): «14 de 150 archivos», una barra y «5.2 de 60 MB ·
 * alcanza para unas 130 fotos más». Con 10 archivos o menos, o el 10 % de los MB, avisa con
 * tiempo: «Quedan 9 fotos · Avisa al jefe: puede ampliar el espacio» (antes solo se rechazaba).
 */
function EspacioDelInternamiento({ espacio }: { espacio: EspacioDeAdjuntos }) {
  const pct = Math.round(espacio.ocupado * 100);
  return (
    <section
      aria-label="Espacio del internamiento"
      data-espacio-adjuntos=""
      data-espacio-bajo={espacio.bajo ? "" : undefined}
      className="flex flex-col"
    >
      <h3 className="px-4 pb-1.5 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
        Espacio del internamiento
      </h3>
      <div className="esquina-continua flex flex-col gap-1.5 rounded-grupo bg-superficie px-4 py-3">
        <p className="text-cuerpo text-texto tabular-nums escritorio:text-subencabezado">
          {espacio.textoArchivos}
        </p>
        <div
          role="meter"
          aria-label="Espacio ocupado"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-valuetext={`${espacio.textoArchivos}, ${espacio.textoMb}`}
          className="h-2 overflow-hidden rounded-full bg-relleno"
        >
          <div
            className={clases(
              "h-full rounded-full transition-[width] duration-(--duracion-media) ease-(--ease-salida)",
              espacio.bajo ? "bg-naranja" : "bg-acento-solido",
            )}
            style={{ width: `${Math.max(pct, espacio.ocupado > 0 ? 2 : 0)}%` }}
          />
        </div>
        <p className="text-pie text-texto-secundario tabular-nums" data-espacio-texto="">
          {espacio.textoMb} · {espacio.textoAlcanza}
        </p>
        {espacio.aviso ? (
          <p
            role="status"
            data-espacio-aviso=""
            className="mt-1.5 rounded-xl bg-naranja-suave px-3 py-2.5 text-subencabezado text-naranja-texto"
          >
            <span className="block font-semibold">{espacio.aviso}</span>
            {espacio.lleno
              ? "Avisa al jefe: puede ampliar el espacio o anular algún archivo."
              : "Avisa al jefe: puede ampliar el espacio."}
          </p>
        ) : null}
      </div>
    </section>
  );
}

/**
 * "Estudios y documentos" del paciente (ronda 3): fotos de estudios (Rx, TAC, RM…) y documentos
 * en PDF, guardados en el almacenamiento privado. Se abren con URL firmada de corta vida (cada
 * apertura queda registrada), se comparten con el menú del teléfono o se descargan, previo aviso
 * de privacidad. Nada se guarda en el navegador ni en el service worker.
 */
export function SeccionAdjuntos({ p }: { p: PacienteDelCenso }) {
  const piso = usePiso();
  // En vivo (l1): la lista se vuelve a leer cuando alguien del servicio cambia algo de ESTE paciente.
  const vivo = useVersionEnVivo(p.estancia_id);
  const [adjuntos, setAdjuntos] = useState<Adjunto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<"estudio" | "documento" | null>(null);
  const [visor, setVisor] = useState<string | null>(null);

  // Sin red la acción rechaza: se dice en la lista con «Reintentar» (antes, vacía sin aviso).
  const leer = useCallback(
    () =>
      leerAdjuntosAccion(p.estancia_id).catch(
        (e: unknown) => ({ ok: false, error: sinRespuesta(e) }) as const,
      ),
    [p.estancia_id],
  );
  const cargar = useCallback(async () => {
    const r = await leer();
    if (r.ok) {
      setAdjuntos(r.valor);
      setError(null);
    } else setError(r.error);
  }, [leer]);

  useEffect(() => {
    let vigente = true;
    void leer().then((r) => {
      if (!vigente) return;
      if (r.ok) setAdjuntos(r.valor);
      else setError(r.error);
    });
    return () => {
      vigente = false;
    };
    // versionFotos: una foto de pendiente recién guardada también aparece aquí.
  }, [leer, piso.versionFotos, vivo]);

  const vivos = (adjuntos ?? []).filter((a) => !a.anulado_en);
  const bytes = vivos.reduce((s, a) => s + a.bytes, 0);
  const maxArchivos = piso.cuotaAdjuntos.archivos;
  const maxBytes = piso.cuotaAdjuntos.mb * MB;
  const lleno = vivos.length >= maxArchivos || bytes >= maxBytes;
  // Cuánto espacio queda y para cuántas fotos alcanza (f1, 0660; Ángel, 6 dic: «con el límite de
  // 60 MB por paciente, ¿para cuántas fotos tiene espacio?»).
  const espacio = espacioDeAdjuntos({
    bytesDeCadaUno: vivos.map((a) => a.bytes),
    maxArchivos,
    maxMb: piso.cuotaAdjuntos.mb,
  });

  return (
    // La región «Estudios y documentos» es el bloque de la tarjeta que la contiene.
    <div className="flex flex-col gap-2">
      <Lista titulo={`Estudios y documentos${adjuntos ? ` · ${vivos.length}` : ""}`}>
        {error ? (
          <FilaLista
            titulo={<span className="text-texto-secundario">{error}</span>}
            accesorio={
              <Boton variante="tintado" tamano="compacto" onClick={() => void cargar()}>
                Reintentar
              </Boton>
            }
          />
        ) : !adjuntos ? (
          <li className="px-4 py-3">
            <Esqueleto forma="linea" lineas={2} etiqueta="Cargando estudios y documentos" />
          </li>
        ) : adjuntos.length === 0 ? (
          <FilaLista
            titulo={<span className="text-texto-secundario">Sin estudios ni documentos</span>}
          />
        ) : (
          adjuntos.map((a) => (
            <FilaLista
              key={a.id}
              icono={a.tipo === "estudio" ? "radiografia" : "documento"}
              colorIcono={a.anulado_en ? "gris" : a.tipo === "estudio" ? "azul" : "naranja"}
              titulo={
                <span className={a.anulado_en ? "text-texto-secundario line-through" : undefined}>
                  {textoAdjunto(a)}
                </span>
              }
              detalle={
                a.anulado_en
                  ? `Anulado: ${a.anulado_motivo ?? "sin motivo"}`
                  : [
                      fechaCorta(a.fecha ?? a.subido_en),
                      a.creado_por?.nombre,
                      a.paginas && a.paginas > 1 ? `${a.paginas} págs.` : null,
                      `${Math.max(1, Math.round(a.bytes / 1024))} KB`,
                    ]
                      .filter(Boolean)
                      .join(" · ")
              }
              onClick={a.anulado_en ? undefined : () => setVisor(a.id)}
              etiqueta={`Abrir ${textoAdjunto(a)}`}
            />
          ))
        )}
        <FilaLista
          accion
          titulo="Agregar estudio"
          deshabilitada={lleno}
          onClick={() => setModal("estudio")}
        />
        <FilaLista
          accion
          titulo="Agregar documento"
          deshabilitada={lleno}
          onClick={() => setModal("documento")}
        />
      </Lista>
      {adjuntos ? <EspacioDelInternamiento espacio={espacio} /> : null}

      <SubirEstudio
        abierto={modal === "estudio"}
        alCerrar={() => setModal(null)}
        estanciaId={p.estancia_id}
        nombrePaciente={p.paciente.nombre}
        alSubir={() => void cargar()}
      />
      <SubirDocumento
        abierto={modal === "documento"}
        alCerrar={() => setModal(null)}
        p={p}
        alSubir={() => void cargar()}
      />
      <VisorAdjuntos
        adjuntos={vivos}
        abierto={visor}
        alCerrar={() => setVisor(null)}
        alCambiar={setVisor}
        esJefe={piso.esJefe}
        alAnular={(a) => {
          void cargar();
          piso.avisar({
            titulo: "Adjunto anulado",
            mensaje: textoAdjunto(a),
            icono: "deshacer",
            tono: "acento",
          });
        }}
      />
    </div>
  );
}

// ── Subida con reintento ─────────────────────────────────────────────────────
type Fase = "idle" | "subiendo" | "error" | "listo";

/**
 * Reserva → PUT con progreso → confirmación. Conserva cada paso hecho: si se corta la red, el
 * reintento sigue desde donde quedó (la URL firmada vale 2 h) sin perder lo capturado.
 */
function useSubida(estanciaId: string) {
  const piso = usePiso();
  const [fase, setFase] = useState<Fase>("idle");
  const [progreso, setProgreso] = useState(0);
  const [error, setError] = useState<{ texto: string; reintentable: boolean } | null>(null);
  const preparada = useRef<{ archivoId: string; urlFirmada: string } | null>(null);
  const subido = useRef(false);

  const reiniciar = useCallback(() => {
    preparada.current = null;
    subido.current = false;
    setFase("idle");
    setProgreso(0);
    setError(null);
  }, []);

  const subir = useCallback(
    async (archivo: Blob, datos: DatosAdjunto): Promise<boolean> => {
      setError(null);
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setFase("error");
        setError({
          texto: "Sin conexión. Lo capturado se conserva: reintenta cuando vuelva la señal.",
          reintentable: true,
        });
        return false;
      }
      setFase("subiendo");
      // Paso en curso, para la referencia del error si algo truena fuera de lo previsto (una
      // respuesta inesperada del servidor, el proxy, la red): todo fallo se muestra.
      let paso = "reserva";
      try {
        if (!preparada.current) {
          const r = await prepararAdjuntoAccion(estanciaId, datos);
          if (!r.ok) {
            if (r.sesionVencida) piso.revisar(r);
            setFase("error");
            setError({
              texto: r.cuota
                ? `${r.error}. El jefe puede anular alguno para liberar espacio.`
                : r.error,
              reintentable: !r.cuota && !r.sesionVencida,
            });
            return false;
          }
          preparada.current = r.valor;
        }
        paso = "subida";
        if (!subido.current) {
          await subirConProgreso(preparada.current.urlFirmada, archivo, datos.mime, setProgreso);
          subido.current = true;
        }
        paso = "confirmacion";
        const c = await confirmarAdjuntoAccion(preparada.current.archivoId);
        if (!c.ok) {
          if (c.sesionVencida) piso.revisar(c);
          setFase("error");
          setError({ texto: c.error, reintentable: !c.sesionVencida });
          return false;
        }
        setFase("listo");
        return true;
      } catch (e) {
        setFase("error");
        setError({
          texto:
            e instanceof SubidaInterrumpida || !navigator.onLine
              ? "Se interrumpió la subida. Lo capturado se conserva: toca Reintentar."
              : // "Storage respondió 403": el estado ayuda a saber qué pasó (ref. para soporte).
                `No se pudo guardar. Lo capturado se conserva: toca Reintentar. (ref.: ${paso} · ${
                  (e instanceof Error && /\b\d{3}\b/.exec(e.message)?.[0]) || "sin respuesta"
                })`,
          reintentable: true,
        });
        return false;
      }
    },
    [estanciaId, piso],
  );

  return { fase, progreso, error, subir, reiniciar };
}

function Progreso({ fraccion }: { fraccion: number }) {
  const pct = Math.round(fraccion * 100);
  return (
    <div className="flex flex-col gap-1.5" role="status" aria-live="polite">
      <div
        role="progressbar"
        aria-label="Subiendo"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="h-1.5 w-full overflow-hidden rounded-full bg-relleno"
      >
        <div
          className="h-full rounded-full bg-acento-solido transition-[width] duration-(--duracion-rapida)"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-pie text-texto-secundario tabular-nums">Subiendo… {pct} %</span>
    </div>
  );
}

function ErrorSubida({
  error,
  alReintentar,
  ocupado,
}: {
  error: { texto: string; reintentable: boolean };
  alReintentar: () => void;
  ocupado: boolean;
}) {
  // El aviso va al final de la tarjeta, debajo de la vista previa: en el teléfono quedaba fuera
  // de la vista y parecía que "no pasaba nada" (prueba de Ángel en staging). Se trae a la vista.
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    caja.current?.scrollIntoView({
      block: "nearest",
      behavior: prefiereMenosMovimiento() ? "auto" : "smooth",
    });
  }, [error.texto]);
  return (
    <div ref={caja} className="scroll-mb-4">
      <AvisoSubida error={error} alReintentar={alReintentar} ocupado={ocupado} />
    </div>
  );
}

function AvisoSubida({
  error,
  alReintentar,
  ocupado,
}: {
  error: { texto: string; reintentable: boolean };
  alReintentar: () => void;
  ocupado: boolean;
}) {
  return (
    <Aviso
      tono={error.reintentable ? "atencion" : "error"}
      anunciar="urgente"
      accion={
        error.reintentable ? (
          <Boton variante="tintado" tamano="compacto" onClick={alReintentar} cargando={ocupado}>
            Reintentar
          </Boton>
        ) : undefined
      }
    >
      {error.texto}
    </Aviso>
  );
}

/** Botones para elegir foto: cámara (teléfono) y galería/archivos (también escritorio). */
function ElegirFoto({
  alElegir,
  multiple = false,
  etiquetaCamara = "Tomar foto",
  secundario = false,
}: {
  alElegir: (archivos: File[]) => void;
  multiple?: boolean;
  etiquetaCamara?: string;
  /** Ya hay algo capturado: la acción principal es guardar, no tomar otra foto. */
  secundario?: boolean;
}) {
  const camara = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const tomar = (e: ChangeEvent<HTMLInputElement>) => {
    const archivos = [...(e.target.files ?? [])];
    e.target.value = "";
    if (archivos.length) alElegir(archivos);
  };
  return (
    <div className="flex flex-col gap-2">
      <input
        ref={camara}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-entrada="camara"
        onChange={tomar}
      />
      <input
        ref={galeria}
        type="file"
        accept="image/*"
        multiple={multiple}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-entrada="galeria"
        onChange={tomar}
      />
      <Boton
        icono="camara"
        ancho="completo"
        variante={secundario ? "tintado" : "relleno"}
        onClick={() => camara.current?.click()}
      >
        {etiquetaCamara}
      </Boton>
      <Boton variante="gris" ancho="completo" onClick={() => galeria.current?.click()}>
        Elegir de la galería o de archivos
      </Boton>
      <p className="px-1 text-pie text-texto-secundario">
        Si la cámara no se abre, revisa el permiso del navegador o elige la foto de la galería.
      </p>
    </div>
  );
}

// ── Estudio ──────────────────────────────────────────────────────────────────
/**
 * Foto de un estudio de imagen. Por omisión se guarda la foto COMPLETA (decisión de Ángel:
 * una radiografía en pantalla no se recorta sola); "Recortar" en la vista previa abre el mismo
 * paso de recorte, siempre desde la foto original. Con `pendiente` (tele de tórax, Rx de
 * control), el estudio queda ligado a ese pendiente (0135) y la foto llega ya tomada
 * (`archivoInicial`): el lugar fijo y el aviso de "Resuelto" abren la cámara en el mismo toque.
 */
export function SubirEstudio({
  abierto,
  alCerrar,
  estanciaId,
  nombrePaciente,
  alSubir,
  archivoInicial,
  pendiente,
}: {
  abierto: boolean;
  alCerrar: () => void;
  estanciaId: string;
  nombrePaciente: string;
  alSubir: () => void;
  archivoInicial?: File | null;
  pendiente?: { id: string; tipo: TipoPendiente } | null;
}) {
  const piso = usePiso();
  const [foto, setFoto] = useState<{ blob: Blob; url: string; recortada: boolean } | null>(null);
  // La foto tal como se tomó: de ella parte siempre "Recortar".
  const [original, setOriginal] = useState<File | null>(null);
  const [recortar, setRecortar] = useState<File | null>(null);
  const [comprimiendo, setComprimiendo] = useState(false);
  const [problema, setProblema] = useState<string | null>(null);
  const [modalidad, setModalidad] = useState<ModalidadEstudio>("rx");
  const [descripcion, setDescripcion] = useState(() =>
    pendiente ? ETIQUETA_PENDIENTE[pendiente.tipo] : "",
  );
  const subida = useSubida(estanciaId);
  const [ocupado, iniciar] = useTransition();

  const limpiar = useCallback(() => {
    setFoto((f) => {
      if (f) URL.revokeObjectURL(f.url);
      return null;
    });
    setOriginal(null);
    setProblema(null);
    setDescripcion(pendiente ? ETIQUETA_PENDIENTE[pendiente.tipo] : "");
    setModalidad("rx");
    subida.reiniciar();
  }, [subida, pendiente]);

  /** Comprime y muestra (la foto completa o el recorte enderezado). */
  const comprimir = useCallback(
    async (imagen: Blob, recortada: boolean) => {
      setRecortar(null);
      setComprimiendo(true);
      try {
        const blob = await comprimirEstudio(imagen);
        subida.reiniciar();
        setFoto((f) => {
          if (f) URL.revokeObjectURL(f.url);
          return { blob, url: URL.createObjectURL(blob), recortada };
        });
      } catch {
        setProblema(
          "La foto pesa demasiado aun comprimida (más de 3 MB). Tómala de nuevo, más cerca y con menos fondo.",
        );
      } finally {
        setComprimiendo(false);
      }
    },
    [subida],
  );

  const elegir = useCallback(
    async ([archivo]: File[]) => {
      setProblema(null);
      if (!archivo.type.startsWith("image/")) {
        setProblema("Elige una foto (JPG, PNG o WebP).");
        return;
      }
      if (archivo.size > BYTES_MAXIMOS_ORIGINAL) {
        setProblema("El archivo es demasiado grande para ser una foto. Toma la foto de nuevo.");
        return;
      }
      setOriginal(archivo);
      await comprimir(archivo, false);
    },
    [comprimir],
  );

  // La foto que ya llegó tomada (lugar fijo o aviso de "Resuelto").
  useEffect(() => {
    if (!archivoInicial) return;
    let vigente = true;
    void Promise.resolve().then(() => {
      if (vigente) void elegir([archivoInicial]);
    });
    return () => {
      vigente = false;
    };
    // Solo al llegar otra foto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [archivoInicial]);

  function guardar() {
    if (!foto) return;
    iniciar(async () => {
      const ok = await subida.subir(foto.blob, {
        tipo: "estudio",
        mime: "image/jpeg",
        bytes: foto.blob.size,
        modalidad,
        descripcion: descripcion.trim() || undefined,
        pendienteId: pendiente?.id,
      });
      if (!ok) return;
      piso.avisar({
        titulo: "Estudio guardado",
        mensaje: `${ETIQUETA_MODALIDAD[modalidad]}${descripcion.trim() ? ` · ${descripcion.trim()}` : ""}`,
        icono: "radiografia",
        tono: "verde",
      });
      alSubir();
      limpiar();
      alCerrar();
    });
  }

  const subiendo = subida.fase === "subiendo";
  return (
    <>
      <Modal
        abierto={abierto}
        alCerrar={() => {
          if (subiendo) return;
          alCerrar();
        }}
        titulo="Agregar estudio"
        descripcion={
          pendiente
            ? `${nombrePaciente} · ${ETIQUETA_PENDIENTE[pendiente.tipo]}`
            : `${nombrePaciente} · foto de la radiografía, TAC o resonancia`
        }
        cerrarConVelo={!foto}
        acciones={
          foto ? (
            <>
              <Boton onClick={guardar} cargando={ocupado || subiendo} disabled={comprimiendo}>
                Guardar estudio
              </Boton>
              <Boton variante="gris" onClick={limpiar} disabled={subiendo}>
                Tomar otra
              </Boton>
            </>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-3 pb-1">
          {problema ? (
            <Aviso tono="error" anunciar="urgente">
              {problema}
            </Aviso>
          ) : null}
          {comprimiendo ? (
            <Esqueleto forma="bloque" className="h-48 w-full" etiqueta="Preparando la foto" />
          ) : foto ? (
            <>
              <figure className="flex flex-col gap-1.5">
                {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:) */}
                <img
                  src={foto.url}
                  alt="Vista previa del estudio"
                  className="max-h-[45dvh] w-full rounded-[0.875rem] bg-black object-contain"
                />
                <figcaption className="flex items-center gap-2 px-1 text-pie text-texto-secundario">
                  <span className="flex-1">
                    {foto.recortada ? "Recortada. " : "Foto completa. "}¿Se lee bien?{" "}
                    {Math.round(foto.blob.size / 1024)} KB
                  </span>
                  {original ? (
                    <Boton
                      variante="plano"
                      tamano="compacto"
                      disabled={subiendo}
                      onClick={() => setRecortar(original)}
                    >
                      Recortar
                    </Boton>
                  ) : null}
                </figcaption>
              </figure>
              <ControlSegmentado
                etiqueta="Tipo de estudio"
                valor={modalidad}
                alCambiar={(v) => setModalidad(v as ModalidadEstudio)}
                anchoCompleto
                opciones={[
                  { valor: "rx", etiqueta: "Rx", etiquetaAccesible: "Radiografía" },
                  { valor: "tac", etiqueta: "TAC" },
                  { valor: "rm", etiqueta: "RM", etiquetaAccesible: "Resonancia" },
                  { valor: "otro", etiqueta: "Otro" },
                ]}
              />
              <Campo
                etiqueta="Descripción (opcional)"
                placeholder="Ej. Cadera derecha AP"
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                maxLength={80}
              />
              {subiendo ? <Progreso fraccion={subida.progreso} /> : null}
              {subida.error ? (
                <ErrorSubida error={subida.error} alReintentar={guardar} ocupado={ocupado} />
              ) : null}
            </>
          ) : (
            <ElegirFoto alElegir={(a) => void elegir(a)} />
          )}
        </div>
      </Modal>
      <RecorteDocumento
        foto={recortar}
        titulo="Recortar el estudio"
        // Estudio de imagen (Rx, TAC, RM): abre en el marco recto (Ángel, 18 dic).
        modoInicial={modoDeRecorte("estudio")}
        ladoSalida={OBJETIVO_ESTUDIO.ladoMaximo}
        alUsar={(b) => void comprimir(b, true)}
        alCancelar={() => setRecortar(null)}
      />
    </>
  );
}

// ── Documento ────────────────────────────────────────────────────────────────
interface Pagina {
  id: string;
  blob: Blob;
  url: string;
}

function SubirDocumento({
  abierto,
  alCerrar,
  p,
  alSubir,
}: {
  abierto: boolean;
  alCerrar: () => void;
  p: PacienteDelCenso;
  alSubir: () => void;
}) {
  const piso = usePiso();
  const [paginas, setPaginas] = useState<Pagina[]>([]);
  const [pdf, setPdf] = useState<File | null>(null);
  const [titulo, setTitulo] = useState("");
  const [preparando, setPreparando] = useState(false);
  const [problema, setProblema] = useState<string | null>(null);
  // Fotos por recortar: cada página pasa por el recorte al tomarla (en orden).
  const [cola, setCola] = useState<File[]>([]);
  const subida = useSubida(p.estancia_id);
  const armado = useRef<{ blob: Blob; paginas: number; clave: string } | null>(null);
  const [ocupado, iniciar] = useTransition();
  const entradaPdf = useRef<HTMLInputElement>(null);

  const limpiar = useCallback(() => {
    setPaginas((ps) => {
      for (const x of ps) URL.revokeObjectURL(x.url);
      return [];
    });
    setPdf(null);
    setTitulo("");
    setProblema(null);
    setCola([]);
    armado.current = null;
    subida.reiniciar();
  }, [subida]);

  function agregarFotos(archivos: File[]) {
    setProblema(null);
    setPdf(null);
    const fotos = archivos.filter((a) => a.type.startsWith("image/"));
    if (fotos.length < archivos.length)
      setProblema("Solo se agregan fotos; usa “Elegir PDF” para un PDF.");
    const caben = fotos.filter((f) => f.size <= BYTES_MAXIMOS_ORIGINAL);
    if (caben.length < fotos.length)
      setProblema("Una de las fotos es demasiado grande para ser una foto. Tómala de nuevo.");
    setCola((c) => [...c, ...caben]);
  }

  /** "Usar así" en el recorte de la página: se comprime y se agrega; sigue la siguiente foto. */
  async function agregarPagina(recortada: Blob) {
    setCola((c) => c.slice(1));
    setPreparando(true);
    try {
      const blob = await comprimirFoto(recortada, { ladoMaximo: 1600, calidad: 0.72 });
      armado.current = null;
      subida.reiniciar();
      setPaginas((ps) =>
        [...ps, { id: crypto.randomUUID(), blob, url: URL.createObjectURL(blob) }].slice(0, 50),
      );
    } catch {
      setProblema("No se pudo preparar la página. Vuelve a tomarla.");
    } finally {
      setPreparando(false);
    }
  }

  function mover(i: number, d: -1 | 1) {
    armado.current = null;
    subida.reiniciar();
    setPaginas((ps) => {
      const n = [...ps];
      const j = i + d;
      if (j < 0 || j >= n.length) return ps;
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  }
  function quitar(id: string) {
    armado.current = null;
    subida.reiniciar();
    setPaginas((ps) => {
      const x = ps.find((q) => q.id === id);
      if (x) URL.revokeObjectURL(x.url);
      return ps.filter((q) => q.id !== id);
    });
  }

  /** El PDF que se sube: el elegido o el armado con las fotos (en el navegador). */
  async function armar(): Promise<{ blob: Blob; paginas: number } | null> {
    const clave = pdf ? `pdf:${pdf.name}:${pdf.size}` : paginas.map((x) => x.id).join(",");
    if (armado.current?.clave === clave) return armado.current;
    const { pdfDeJpegs, contarPaginasPdf } = await import("@/lib/archivos/pdf-fotos");
    let r: { blob: Blob; paginas: number };
    if (pdf) {
      const bytes = new Uint8Array(await pdf.arrayBuffer());
      r = { blob: pdf, paginas: contarPaginasPdf(bytes) };
    } else {
      const bytes = await Promise.all(
        paginas.map(async (x) => ({ bytes: new Uint8Array(await x.blob.arrayBuffer()) })),
      );
      r = {
        blob: new Blob([pdfDeJpegs(bytes) as BlobPart], { type: "application/pdf" }),
        paginas: paginas.length,
      };
    }
    armado.current = { ...r, clave };
    return r;
  }

  function guardar() {
    if (!titulo.trim()) {
      setProblema("Escribe un título corto.");
      return;
    }
    iniciar(async () => {
      setProblema(null);
      let doc: { blob: Blob; paginas: number } | null;
      try {
        doc = await armar();
      } catch {
        setProblema("No se pudo armar el PDF con estas fotos. Vuelve a tomarlas.");
        return;
      }
      if (!doc) return;
      if (doc.blob.size > BYTES_MAXIMOS_DOCUMENTO) {
        setProblema(
          `El documento pesa ${mb(doc.blob.size)} MB y el máximo es 10 MB. Quita páginas o súbelo en dos partes.`,
        );
        return;
      }
      const ok = await subida.subir(doc.blob, {
        tipo: "documento",
        mime: "application/pdf",
        bytes: doc.blob.size,
        titulo: titulo.trim(),
        paginas: doc.paginas,
      });
      if (!ok) return;
      piso.avisar({
        titulo: "Documento guardado",
        mensaje: titulo.trim(),
        icono: "documento",
        tono: "verde",
      });
      alSubir();
      limpiar();
      alCerrar();
    });
  }

  const subiendo = subida.fase === "subiendo";
  const hay = paginas.length > 0 || pdf !== null;
  return (
    <>
      <Modal
        abierto={abierto}
        alCerrar={() => {
          if (subiendo) return;
          alCerrar();
        }}
        titulo="Agregar documento"
        descripcion={`${p.paciente.nombre} · una o varias fotos se guardan como un PDF`}
        cerrarConVelo={!hay}
        acciones={
          hay ? (
            <>
              <Boton onClick={guardar} cargando={ocupado || subiendo} disabled={preparando}>
                Guardar documento
              </Boton>
              <Boton variante="gris" onClick={limpiar} disabled={subiendo}>
                Empezar de nuevo
              </Boton>
            </>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-3 pb-1">
          {problema ? (
            <Aviso tono="error" anunciar="urgente">
              {problema}
            </Aviso>
          ) : null}
          {hay ? (
            <Campo
              etiqueta="Título"
              placeholder="Ej. Valoración de Medicina Interna"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              maxLength={80}
            />
          ) : null}
          {pdf ? (
            <Lista aria-label="PDF elegido">
              <FilaLista
                icono="documento"
                colorIcono="naranja"
                titulo="PDF elegido"
                detalle={`${mb(pdf.size)} MB`}
                accesorio={
                  <button
                    type="button"
                    aria-label="Quitar el PDF"
                    onClick={() => {
                      setPdf(null);
                      armado.current = null;
                    }}
                    className="boton-resorte inline-flex size-8 items-center justify-center rounded-full text-texto-secundario hover:bg-relleno"
                  >
                    <Icono nombre="cruz" tamano={15} grosor={2.4} />
                  </button>
                }
              />
            </Lista>
          ) : null}
          {paginas.length > 0 ? (
            <ol className="flex list-none flex-col gap-2 pl-0" aria-label="Páginas">
              {paginas.map((x, i) => (
                <li
                  key={x.id}
                  className="esquina-continua flex items-center gap-3 rounded-[0.875rem] bg-superficie p-2"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local (blob:) */}
                  <img
                    src={x.url}
                    alt=""
                    className="h-16 w-12 rounded-[6px] bg-relleno object-cover"
                  />
                  <span className="flex-1 text-subencabezado text-texto">Página {i + 1}</span>
                  <BotonPequeno
                    etiqueta={`Subir la página ${i + 1}`}
                    icono="chevron-arriba"
                    disabled={i === 0}
                    onClick={() => mover(i, -1)}
                  />
                  <BotonPequeno
                    etiqueta={`Bajar la página ${i + 1}`}
                    icono="chevron-abajo"
                    disabled={i === paginas.length - 1}
                    onClick={() => mover(i, 1)}
                  />
                  <BotonPequeno
                    etiqueta={`Quitar la página ${i + 1}`}
                    icono="cruz"
                    onClick={() => quitar(x.id)}
                  />
                </li>
              ))}
            </ol>
          ) : null}
          {preparando ? (
            <Esqueleto forma="bloque" className="h-16 w-full" etiqueta="Preparando la foto" />
          ) : null}
          {!pdf ? (
            <ElegirFoto
              multiple
              secundario={paginas.length > 0}
              alElegir={agregarFotos}
              etiquetaCamara={paginas.length ? "Agregar página" : "Tomar foto de la página"}
            />
          ) : null}
          {paginas.length === 0 && !pdf ? (
            <>
              <input
                ref={entradaPdf}
                type="file"
                accept="application/pdf"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                data-entrada="pdf"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  if (f.type !== "application/pdf") return setProblema("Elige un archivo PDF.");
                  if (f.size > BYTES_MAXIMOS_DOCUMENTO)
                    return setProblema(`El PDF pesa ${mb(f.size)} MB y el máximo es 10 MB.`);
                  armado.current = null;
                  setPdf(f);
                  setProblema(null);
                }}
              />
              <Boton variante="plano" ancho="completo" onClick={() => entradaPdf.current?.click()}>
                Elegir un PDF que ya tengo
              </Boton>
            </>
          ) : null}
          {subiendo ? <Progreso fraccion={subida.progreso} /> : null}
          {subida.error ? (
            <ErrorSubida error={subida.error} alReintentar={guardar} ocupado={ocupado} />
          ) : null}
        </div>
      </Modal>
      <RecorteDocumento
        foto={cola[0] ?? null}
        titulo={`Recortar la página ${paginas.length + (preparando ? 1 : 0) + 1}`}
        modoInicial={modoDeRecorte("documento")}
        ladoSalida={1600}
        alUsar={(b) => void agregarPagina(b)}
        alCancelar={() => setCola([])}
      />
    </>
  );
}

function BotonPequeno({
  etiqueta,
  icono,
  onClick,
  disabled,
}: {
  etiqueta: string;
  icono: "chevron-arriba" | "chevron-abajo" | "cruz";
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      disabled={disabled}
      onClick={onClick}
      className="boton-resorte relative inline-flex size-9 items-center justify-center rounded-full bg-relleno text-texto disabled:opacity-30"
    >
      <Icono nombre={icono} tamano={15} grosor={2.4} />
    </button>
  );
}
