"use client";

import { useCallback, useEffect, useRef, useState, useTransition, type ChangeEvent } from "react";
import {
  Alerta,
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
} from "@/componentes/ui";
import { comprimirEstudio, comprimirFoto } from "@/lib/archivos/comprimir";
import { BYTES_MAXIMOS_DOCUMENTO } from "@/lib/archivos/reglas";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import {
  ETIQUETA_MODALIDAD,
  textoAdjunto,
  type Adjunto,
  type ModalidadEstudio,
} from "@/lib/dominio/censo";
import {
  anularAdjuntoAccion,
  confirmarAdjuntoAccion,
  leerAdjuntosAccion,
  prepararAdjuntoAccion,
  registrarCompartidoAccion,
  urlAdjuntoAccion,
  type DatosAdjunto,
} from "./acciones-adjuntos";
import { usePiso } from "./contexto";
import { fechaCorta } from "./piezas";
import { nombreNeutro, subirConProgreso, SubidaInterrumpida } from "./subida";

/** Una foto original más grande que esto ni se intenta comprimir (no es una foto del teléfono). */
const BYTES_MAXIMOS_ORIGINAL = 40 * 1024 * 1024;
const MB = 1024 * 1024;
const mb = (b: number) => (b / MB).toLocaleString("es-MX", { maximumFractionDigits: 1 });

/**
 * "Estudios y documentos" del paciente (ronda 3): fotos de estudios (Rx, TAC, RM…) y documentos
 * en PDF, guardados en el almacenamiento privado. Se abren con URL firmada de corta vida (cada
 * apertura queda registrada), se comparten con el menú del teléfono o se descargan, previo aviso
 * de privacidad. Nada se guarda en el navegador ni en el service worker.
 */
export function SeccionAdjuntos({ p }: { p: PacienteDelCenso }) {
  const piso = usePiso();
  const [adjuntos, setAdjuntos] = useState<Adjunto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<"estudio" | "documento" | null>(null);
  const [visor, setVisor] = useState<Adjunto | null>(null);

  const cargar = useCallback(async () => {
    const r = await leerAdjuntosAccion(p.estancia_id);
    if (r.ok) {
      setAdjuntos(r.valor);
      setError(null);
    } else setError(r.error);
  }, [p.estancia_id]);

  useEffect(() => {
    let vigente = true;
    void leerAdjuntosAccion(p.estancia_id).then((r) => {
      if (!vigente) return;
      if (r.ok) setAdjuntos(r.valor);
      else setError(r.error);
    });
    return () => {
      vigente = false;
    };
  }, [p.estancia_id]);

  const vivos = (adjuntos ?? []).filter((a) => !a.anulado_en);
  const bytes = vivos.reduce((s, a) => s + a.bytes, 0);
  const maxArchivos = piso.cuotaAdjuntos.archivos;
  const maxBytes = piso.cuotaAdjuntos.mb * MB;
  const lleno = vivos.length >= maxArchivos || bytes >= maxBytes;

  return (
    <section className="flex flex-col gap-2" aria-label="Estudios y documentos">
      <Lista
        titulo={`Estudios y documentos${adjuntos ? ` · ${vivos.length}` : ""}`}
        pie={
          adjuntos
            ? `${vivos.length} de ${maxArchivos} · ${mb(bytes)} de ${mb(maxBytes)} MB en este internamiento`
            : undefined
        }
      >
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
              onClick={a.anulado_en ? undefined : () => setVisor(a)}
              etiqueta={`Abrir ${textoAdjunto(a)}`}
            />
          ))
        )}
      </Lista>
      <div className="grid grid-cols-2 gap-2">
        <Boton
          icono="camara"
          variante="tintado"
          forma="redondeada"
          disabled={lleno}
          onClick={() => setModal("estudio")}
        >
          Agregar estudio
        </Boton>
        <Boton
          icono="documento"
          variante="tintado"
          forma="redondeada"
          disabled={lleno}
          onClick={() => setModal("documento")}
        >
          Agregar documento
        </Boton>
      </div>
      {lleno ? (
        <p className="px-1 text-pie text-texto-secundario">
          Se llegó al límite de este internamiento. El jefe puede anular alguno para liberar
          espacio.
        </p>
      ) : null}

      <SubirEstudio
        abierto={modal === "estudio"}
        alCerrar={() => setModal(null)}
        p={p}
        alSubir={() => void cargar()}
      />
      <SubirDocumento
        abierto={modal === "documento"}
        alCerrar={() => setModal(null)}
        p={p}
        alSubir={() => void cargar()}
      />
      <Visor adjunto={visor} alCerrar={() => setVisor(null)} alAnular={() => void cargar()} />
    </section>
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
        if (!subido.current) {
          await subirConProgreso(preparada.current.urlFirmada, archivo, datos.mime, setProgreso);
          subido.current = true;
        }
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
              : "No se pudo subir. Toca Reintentar.",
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
}: {
  alElegir: (archivos: File[]) => void;
  multiple?: boolean;
  etiquetaCamara?: string;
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
      <Boton icono="camara" ancho="completo" onClick={() => camara.current?.click()}>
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
function SubirEstudio({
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
  const [foto, setFoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [comprimiendo, setComprimiendo] = useState(false);
  const [problema, setProblema] = useState<string | null>(null);
  const [modalidad, setModalidad] = useState<ModalidadEstudio>("rx");
  const [descripcion, setDescripcion] = useState("");
  const subida = useSubida(p.estancia_id);
  const [ocupado, iniciar] = useTransition();

  const limpiar = useCallback(() => {
    setFoto((f) => {
      if (f) URL.revokeObjectURL(f.url);
      return null;
    });
    setProblema(null);
    setDescripcion("");
    setModalidad("rx");
    subida.reiniciar();
  }, [subida]);

  async function elegir([archivo]: File[]) {
    setProblema(null);
    if (!archivo.type.startsWith("image/")) {
      setProblema("Elige una foto (JPG, PNG o WebP).");
      return;
    }
    if (archivo.size > BYTES_MAXIMOS_ORIGINAL) {
      setProblema("El archivo es demasiado grande para ser una foto. Toma la foto de nuevo.");
      return;
    }
    setComprimiendo(true);
    try {
      const blob = await comprimirEstudio(archivo);
      subida.reiniciar();
      setFoto((f) => {
        if (f) URL.revokeObjectURL(f.url);
        return { blob, url: URL.createObjectURL(blob) };
      });
    } catch {
      setProblema(
        "La foto pesa demasiado aun comprimida (más de 3 MB). Tómala de nuevo, más cerca y con menos fondo.",
      );
    } finally {
      setComprimiendo(false);
    }
  }

  function guardar() {
    if (!foto) return;
    iniciar(async () => {
      const ok = await subida.subir(foto.blob, {
        tipo: "estudio",
        mime: "image/jpeg",
        bytes: foto.blob.size,
        modalidad,
        descripcion: descripcion.trim() || undefined,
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
    <Modal
      abierto={abierto}
      alCerrar={() => {
        if (subiendo) return;
        alCerrar();
      }}
      titulo="Agregar estudio"
      descripcion={`${p.paciente.nombre} · foto de la radiografía, TAC o resonancia`}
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
              <figcaption className="px-1 text-pie text-texto-secundario">
                ¿Se lee bien? Si no, toma otra. {Math.round(foto.blob.size / 1024)} KB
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
    armado.current = null;
    subida.reiniciar();
  }, [subida]);

  async function agregarFotos(archivos: File[]) {
    setProblema(null);
    setPdf(null);
    const fotos = archivos.filter((a) => a.type.startsWith("image/"));
    if (fotos.length < archivos.length)
      setProblema("Solo se agregan fotos; usa “Elegir PDF” para un PDF.");
    setPreparando(true);
    try {
      const nuevas: Pagina[] = [];
      for (const f of fotos) {
        if (f.size > BYTES_MAXIMOS_ORIGINAL) continue;
        const blob = await comprimirFoto(f, { ladoMaximo: 1600, calidad: 0.72 });
        nuevas.push({ id: crypto.randomUUID(), blob, url: URL.createObjectURL(blob) });
      }
      armado.current = null;
      subida.reiniciar();
      setPaginas((ps) => [...ps, ...nuevas].slice(0, 50));
    } catch {
      setProblema("No se pudo leer una de las fotos. Vuelve a tomarla.");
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
            alElegir={(a) => void agregarFotos(a)}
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

// ── Visor, compartir y descargar ─────────────────────────────────────────────
function Visor({
  adjunto,
  alCerrar,
  alAnular,
}: {
  adjunto: Adjunto | null;
  alCerrar: () => void;
  alAnular: () => void;
}) {
  const piso = usePiso();
  const [archivo, setArchivo] = useState<{ blob: Blob; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [aviso, setAviso] = useState<"compartir" | "descargar" | null>(null);
  const [anular, setAnular] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [ocupado, iniciar] = useTransition();
  const [intento, setIntento] = useState(0);
  const id = adjunto?.archivo_id ?? null;

  // Se pide al abrir: URL firmada de 60 s (la apertura queda registrada) → blob en memoria. Nada
  // se guarda: al cerrar se libera.
  useEffect(() => {
    if (!id) return;
    let vigente = true;
    let local: string | null = null;
    void (async () => {
      const r = await urlAdjuntoAccion(id);
      if (!vigente) return;
      if (!r.ok) {
        if (r.sesionVencida) piso.revisar(r);
        setError(r.error);
        return;
      }
      try {
        const resp = await fetch(r.valor.url, { cache: "no-store" });
        if (!resp.ok) throw new Error(String(resp.status));
        const blob = await resp.blob();
        if (!vigente) return;
        local = URL.createObjectURL(blob);
        setArchivo({ blob, url: local });
      } catch {
        if (vigente) setError("No se pudo abrir el archivo. Revisa la conexión y reintenta.");
      }
    })();
    return () => {
      vigente = false;
      if (local) URL.revokeObjectURL(local);
      setArchivo(null);
      setError(null);
      setZoom(1);
    };
  }, [id, intento, piso]);

  const nombre = adjunto ? nombreNeutro(adjunto) : "";
  const puedeCompartir =
    typeof navigator !== "undefined" &&
    "canShare" in navigator &&
    archivo !== null &&
    navigator.canShare({ files: [new File([archivo.blob], nombre, { type: archivo.blob.type })] });

  function continuar() {
    const tipo = aviso;
    setAviso(null);
    if (!adjunto || !archivo) return;
    if (tipo === "compartir") {
      // El registro sale primero (queda aunque se cancele el menú); el menú se abre en el mismo
      // toque para no perder el permiso del gesto.
      const registro = registrarCompartidoAccion(adjunto.archivo_id);
      const file = new File([archivo.blob], nombre, { type: archivo.blob.type });
      void navigator.share({ files: [file] }).catch(() => undefined);
      void registro.then((r) => {
        if (!r.ok) piso.revisar(r);
      });
      return;
    }
    iniciar(async () => {
      // Descargar: una URL nueva marcada como exportación (queda registrada).
      const r = await urlAdjuntoAccion(adjunto.archivo_id, true);
      if (!piso.revisar(r)) return;
      const resp = await fetch(r.valor.url, { cache: "no-store" }).catch(() => null);
      const blob = resp?.ok ? await resp.blob() : archivo.blob;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nombre;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      piso.avisar({ titulo: "Descargado", mensaje: nombre, icono: "documento", tono: "verde" });
    });
  }

  function confirmarAnular() {
    if (!adjunto) return;
    iniciar(async () => {
      const r = await anularAdjuntoAccion(adjunto.archivo_id, motivo);
      if (!piso.revisar(r)) return;
      setAnular(false);
      setMotivo("");
      alAnular();
      alCerrar();
      piso.avisar({
        titulo: "Adjunto anulado",
        mensaje: textoAdjunto(adjunto),
        icono: "deshacer",
        tono: "acento",
      });
    });
  }

  const esPdf = adjunto?.mime === "application/pdf";
  return (
    <>
      <Modal
        abierto={adjunto !== null && !anular}
        alCerrar={alCerrar}
        titulo={adjunto ? textoAdjunto(adjunto) : ""}
        descripcion={
          adjunto
            ? [fechaCorta(adjunto.fecha ?? adjunto.subido_en), adjunto.creado_por?.nombre]
                .filter(Boolean)
                .join(" · ")
            : undefined
        }
        tamano="grande"
        acciones={
          <>
            <Boton
              icono={puedeCompartir ? "compartir" : "documento"}
              disabled={!archivo}
              onClick={() => setAviso(puedeCompartir ? "compartir" : "descargar")}
              cargando={ocupado}
            >
              {puedeCompartir ? "Compartir" : "Descargar"}
            </Boton>
            {piso.esJefe ? (
              <Boton variante="peligro-tintado" onClick={() => setAnular(true)}>
                Anular…
              </Boton>
            ) : null}
          </>
        }
      >
        {error ? (
          <Aviso
            tono="error"
            accion={
              <Boton
                variante="tintado"
                tamano="compacto"
                onClick={() => {
                  setError(null);
                  setIntento((n) => n + 1);
                }}
              >
                Reintentar
              </Boton>
            }
          >
            {error}
          </Aviso>
        ) : !archivo ? (
          <Esqueleto forma="bloque" className="h-[50dvh] w-full" etiqueta="Abriendo el archivo" />
        ) : esPdf ? (
          <iframe
            title={adjunto ? textoAdjunto(adjunto) : "Documento"}
            src={archivo.url}
            className="h-[60dvh] w-full rounded-[0.875rem] bg-superficie"
          />
        ) : (
          <div className="flex flex-col gap-2">
            <div
              className="max-h-[60dvh] overflow-auto rounded-[0.875rem] bg-black [touch-action:pan-x_pan-y_pinch-zoom]"
              onDoubleClick={() => setZoom((z) => (z >= 3 ? 1 : z + 1))}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- imagen en memoria (blob:) */}
              <img
                src={archivo.url}
                alt={adjunto ? textoAdjunto(adjunto) : "Estudio"}
                style={{ width: `${zoom * 100}%`, maxWidth: "none" }}
                className={clases(
                  "mx-auto block h-auto",
                  zoom === 1 && "max-h-[60dvh] object-contain",
                )}
              />
            </div>
            <div className="flex items-center justify-center gap-2" role="group" aria-label="Zoom">
              <BotonZoom
                etiqueta="Alejar"
                texto="−"
                disabled={zoom === 1}
                onClick={() => setZoom((z) => Math.max(1, z - 1))}
              />
              <span className="w-12 text-center text-pie text-texto-secundario tabular-nums">
                {zoom * 100} %
              </span>
              <BotonZoom
                etiqueta="Acercar"
                texto="+"
                disabled={zoom === 3}
                onClick={() => setZoom((z) => Math.min(3, z + 1))}
              />
            </div>
          </div>
        )}
      </Modal>

      <Alerta
        abierto={aviso !== null}
        alCerrar={() => setAviso(null)}
        icono="escudo"
        tonoIcono="naranja"
        titulo="Datos sensibles de un paciente"
        mensaje="Este archivo contiene información clínica. Quien lo comparte o lo descarga es responsable de su uso. Queda registrado."
        acciones={[{ etiqueta: "Continuar", alElegir: continuar }]}
      />

      <Modal
        abierto={anular}
        alCerrar={() => setAnular(false)}
        titulo="Anular adjunto"
        descripcion="Deja de verse para el equipo y libera espacio. Es definitivo y queda registrado."
        tamano="chico"
        acciones={
          <>
            <Boton
              variante="peligro"
              onClick={confirmarAnular}
              cargando={ocupado}
              disabled={!motivo.trim()}
            >
              Anular
            </Boton>
            <Boton variante="gris" onClick={() => setAnular(false)}>
              Cancelar
            </Boton>
          </>
        }
      >
        <Campo
          variante="area"
          etiqueta="Motivo"
          rows={2}
          placeholder="Ej. Foto de otro paciente"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          maxLength={300}
        />
      </Modal>
    </>
  );
}

function BotonZoom({
  etiqueta,
  texto,
  onClick,
  disabled,
}: {
  etiqueta: string;
  texto: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      onClick={onClick}
      disabled={disabled}
      className="boton-resorte inline-flex size-9 items-center justify-center rounded-full bg-relleno text-encabezado text-texto disabled:opacity-30"
    >
      {texto}
    </button>
  );
}
