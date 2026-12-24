"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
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
import { comprimirEstudio, prepararTaller } from "@/lib/archivos/comprimir";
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
import { FotoLocal } from "@/componentes/fotos/FotoLocal";
import { RecorteDocumento } from "@/componentes/fotos/RecorteDocumento";
import { leerAdjuntosAccion, type DatosAdjunto } from "./acciones-adjuntos";
import { AvisoDeSubida } from "./AvisoDeSubida";
import type { LoQueSube, Subida } from "./cola-de-subidas";
import { usePiso } from "./contexto";
import { useVersionEnVivo } from "./EnVivo";
import { sinRespuesta } from "./HistorialPendientes";
import { fechaCorta } from "./piezas";
import { subidas, useSubidaDeHoja } from "./subidas";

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

      {/* Por paciente: la ficha pasa de uno a otro sin cerrarse, y lo capturado no pasa con ella. */}
      <SubirEstudio
        key={`estudio-${p.estancia_id}`}
        abierto={modal === "estudio"}
        alCerrar={() => setModal(null)}
        estanciaId={p.estancia_id}
        nombrePaciente={p.paciente.nombre}
        alSubir={() => void cargar()}
      />
      <SubirDocumento
        key={`documento-${p.estancia_id}`}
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

// ── Subida sin bloquear la hoja ──────────────────────────────────────────────
/**
 * La subida de una hoja (cola-de-subidas.ts): sin cerrarla, aquí se ve su avance y al guardarse la hoja se
 * cierra; si la persona la cierra antes, sigue y la cuenta el aviso de toda la app.
 */
function useSubida({
  tipo,
  estanciaId,
  paciente,
  dePendiente = false,
  alSubir,
}: {
  tipo: DatosAdjunto["tipo"];
  estanciaId: string;
  paciente: string;
  dePendiente?: boolean;
  alSubir: () => void;
}) {
  const piso = usePiso();
  // La lista del paciente se vuelve a leer con lo guardado desde aquí o desde una hoja ya cerrada. La
  // foto de un pendiente no tiene lista detrás: avisa quien la mandó.
  useEffect(() => {
    if (dePendiente) return;
    return subidas.alGuardarse((s) => {
      if (s.estanciaId === estanciaId && s.tipo === tipo && !s.dePendiente) alSubir();
    });
  }, [dePendiente, estanciaId, tipo, alSubir]);
  const { subida, yaTermino, seguir, soltar } = useSubidaDeHoja();
  /** Manda (o sigue mandando) lo de la hoja. true si quedó guardado con la hoja todavía abierta. */
  async function mandar(que: string, preparar: () => Promise<LoQueSube>): Promise<boolean> {
    let id = subida?.id;
    if (id) await subidas.reintentar(id, preparar);
    else {
      const nueva = subidas.mandar({
        tipo,
        estanciaId,
        paciente,
        que,
        dePendiente,
        preparar,
        alGuardar: dePendiente ? alSubir : undefined,
      });
      id = nueva.id;
      seguir(id);
      await nueva.fin;
    }
    const s = subidas.ver(id);
    if (s?.sesionVencida) piso.revisar({ ok: false, error: s.motivo ?? "", sesionVencida: true });
    if (s?.estado !== "guardado" || !s.enHoja) return false;
    subidas.quitar(id);
    return true;
  }
  return {
    subida,
    subiendo: subida?.estado === "subiendo",
    yaTermino,
    mandar,
    soltar,
    /** Se cierra la hoja: si ya se mandó, sigue sin ella. Dice si la hoja queda libre para otra. */
    dejarSeguir() {
      seguir(null);
      return subida !== null;
    },
  };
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
      <span className="text-pie text-texto-secundario">
        Subiendo… sin guardar aún. <span aria-hidden="true">{pct} %. </span>Puedes cerrar: sigue
        subiendo.
      </span>
    </div>
  );
}

function EstadoDeSubida({
  subida,
  alReintentar,
}: {
  subida: Subida | null;
  alReintentar: () => void;
}) {
  // El aviso va al final de la tarjeta, debajo de la vista previa: en el teléfono quedaba fuera
  // de la vista y parecía que "no pasaba nada" (prueba de Ángel en staging). Se trae a la vista.
  const caja = useRef<HTMLDivElement>(null);
  const estado = subida?.estado;
  useEffect(() => {
    if (!estado || estado === "guardado") return;
    caja.current?.scrollIntoView({
      block: "nearest",
      behavior: prefiereMenosMovimiento() ? "auto" : "smooth",
    });
  }, [estado, subida?.motivo]);
  if (!subida || subida.estado === "guardado") return null;
  return (
    <div ref={caja} className="scroll-mb-4">
      {subida.estado === "subiendo" ? (
        <Progreso fraccion={subida.progreso} />
      ) : (
        <AvisoDeSubida subida={subida} alReintentar={alReintentar} />
      )}
    </div>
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

const PESA_DE_MAS =
  "La foto pesa demasiado aun comprimida (más de 3 MB). Tómala de nuevo, más cerca y con menos fondo.";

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
  // `imagen` se ve desde que se elige; `lista` es la que se guarda, comprimida por detrás.
  const [tomada, setTomada] = useState<{
    imagen: Blob;
    lista: Promise<Blob>;
    /** Lo que pesa la que se guarda, cuando ya está. */
    bytes: number | null;
    recortada: boolean;
  } | null>(null);
  // Cuál es la foto vigente: lo que se comprimía para otra ya no cuenta.
  const vigente = useRef(0);
  // La foto tal como se tomó: de ella parte siempre "Recortar".
  const [original, setOriginal] = useState<File | null>(null);
  const [recortar, setRecortar] = useState<File | null>(null);
  const [problema, setProblema] = useState<string | null>(null);
  const [modalidad, setModalidad] = useState<ModalidadEstudio>("rx");
  const [descripcion, setDescripcion] = useState(() =>
    pendiente ? ETIQUETA_PENDIENTE[pendiente.tipo] : "",
  );
  const { subida, subiendo, ...envio } = useSubida({
    tipo: "estudio",
    estanciaId,
    paciente: nombrePaciente,
    dePendiente: Boolean(pendiente),
    alSubir,
  });
  const foto = envio.yaTermino ? null : tomada;

  function vaciar() {
    vigente.current += 1;
    setTomada(null);
    setOriginal(null);
    setProblema(null);
    setDescripcion(pendiente ? ETIQUETA_PENDIENTE[pendiente.tipo] : "");
    setModalidad("rx");
  }
  function limpiar() {
    envio.soltar();
    vaciar();
  }
  function cerrar() {
    if (envio.dejarSeguir()) vaciar();
    alCerrar();
  }

  /** Pone la foto a la vista y la comprime por detrás. */
  function mostrar(imagen: Blob) {
    const esta = (vigente.current += 1);
    const lista = comprimirEstudio(imagen);
    envio.soltar();
    setTomada({ imagen, lista, bytes: null, recortada: false });
    lista.then(
      (b) => {
        if (vigente.current === esta)
          setTomada({ imagen: b, lista, bytes: b.size, recortada: false });
      },
      () => {
        if (vigente.current !== esta) return;
        setTomada(null);
        setProblema(PESA_DE_MAS);
      },
    );
  }

  useEffect(() => {
    if (abierto) prepararTaller();
  }, [abierto]);

  function elegir([archivo]: File[]) {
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
    mostrar(archivo);
  }

  // La foto que ya llegó tomada (lugar fijo o aviso de "Resuelto").
  useEffect(() => {
    if (!archivoInicial) return;
    let montada = true;
    void Promise.resolve().then(() => {
      if (montada) elegir([archivoInicial]);
    });
    return () => {
      montada = false;
    };
    // Solo al llegar otra foto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [archivoInicial]);

  async function guardar() {
    if (!foto) return;
    const { lista } = foto;
    const que = `${ETIQUETA_MODALIDAD[modalidad]}${descripcion.trim() ? ` · ${descripcion.trim()}` : ""}`;
    const guardado = await envio.mandar(que, async () => {
      const archivo = await lista.catch(() => {
        throw new Error(PESA_DE_MAS);
      });
      const datos: DatosAdjunto = {
        tipo: "estudio",
        mime: "image/jpeg",
        bytes: archivo.size,
        modalidad,
        descripcion: descripcion.trim() || undefined,
        pendienteId: pendiente?.id,
      };
      return { archivo, datos };
    });
    if (!guardado) return;
    piso.avisar({ titulo: "Estudio guardado", mensaje: que, icono: "radiografia", tono: "verde" });
    limpiar();
    alCerrar();
  }

  return (
    <>
      <Modal
        abierto={abierto}
        alCerrar={cerrar}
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
              <Boton onClick={() => void guardar()} cargando={subiendo}>
                Guardar estudio
              </Boton>
              <Boton variante="gris" onClick={limpiar} disabled={subiendo}>
                Tomar otra
              </Boton>
            </>
          ) : undefined
        }
      >
        <fieldset disabled={subiendo} className="flex min-w-0 flex-col gap-3 pb-1">
          {problema ? (
            <Aviso tono="error" anunciar="urgente">
              {problema}
            </Aviso>
          ) : null}
          {foto ? (
            <>
              <figure className="flex flex-col gap-1.5">
                <FotoLocal
                  foto={foto.imagen}
                  alt="Vista previa del estudio"
                  className="max-h-[45dvh] w-full rounded-[0.875rem] bg-black object-contain"
                />
                <figcaption className="flex items-center gap-2 px-1 text-pie text-texto-secundario">
                  <span className="flex-1">
                    {foto.recortada ? "Recortada. " : "Foto completa. "}¿Se lee bien?{" "}
                    {foto.bytes === null ? "Preparando…" : `${Math.round(foto.bytes / 1024)} KB`}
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
              <EstadoDeSubida subida={subida} alReintentar={() => void guardar()} />
            </>
          ) : (
            <ElegirFoto alElegir={elegir} />
          )}
        </fieldset>
      </Modal>
      <RecorteDocumento
        foto={recortar}
        titulo="Recortar el estudio"
        // Estudio de imagen (Rx, TAC, RM): abre en el marco recto (Ángel, 18 dic).
        modoInicial={modoDeRecorte("estudio")}
        ladoSalida={OBJETIVO_ESTUDIO.ladoMaximo}
        salida="estudio"
        alUsar={(b) => {
          vigente.current += 1;
          envio.soltar();
          setRecortar(null);
          setTomada({
            imagen: b,
            lista: Promise.resolve(b),
            bytes: b.size,
            recortada: true,
          });
        }}
        alCancelar={() => setRecortar(null)}
      />
    </>
  );
}

// ── Documento ────────────────────────────────────────────────────────────────
interface Pagina {
  id: string;
  blob: Blob;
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
  const [problema, setProblema] = useState<string | null>(null);
  // Fotos por recortar: cada página pasa por el recorte al tomarla (en orden).
  const [cola, setCola] = useState<File[]>([]);
  const { subida, subiendo, ...envio } = useSubida({
    tipo: "documento",
    estanciaId: p.estancia_id,
    paciente: p.paciente.nombre,
    alSubir,
  });
  const armado = useRef<{ blob: Blob; paginas: number; clave: string } | null>(null);
  const entradaPdf = useRef<HTMLInputElement>(null);

  function vaciar() {
    setPaginas([]);
    setPdf(null);
    setTitulo("");
    setProblema(null);
    setCola([]);
    armado.current = null;
  }
  function limpiar() {
    envio.soltar();
    vaciar();
  }
  function cerrar() {
    if (envio.dejarSeguir()) vaciar();
    alCerrar();
  }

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

  /** "Usar así" en el recorte de la página: se agrega, ya comprimida; sigue la siguiente foto. */
  function agregarPagina(blob: Blob) {
    setCola((c) => c.slice(1));
    armado.current = null;
    envio.soltar();
    setPaginas((ps) => [...ps, { id: crypto.randomUUID(), blob }].slice(0, 50));
  }

  useEffect(() => {
    if (abierto) prepararTaller();
  }, [abierto]);

  function mover(i: number, d: -1 | 1) {
    armado.current = null;
    envio.soltar();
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
    envio.soltar();
    setPaginas((ps) => ps.filter((q) => q.id !== id));
  }

  /** El PDF que se sube: el elegido o el armado con las fotos (en el navegador). */
  async function armar(): Promise<{ blob: Blob; paginas: number }> {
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

  async function guardar() {
    const nombre = titulo.trim();
    if (!nombre) {
      setProblema("Escribe un título corto.");
      return;
    }
    setProblema(null);
    const guardado = await envio.mandar(nombre, async () => {
      const doc = await armar().catch(() => {
        throw new Error("No se pudo armar el PDF con estas fotos. Vuelve a tomarlas.");
      });
      if (doc.blob.size > BYTES_MAXIMOS_DOCUMENTO)
        throw new Error(
          `El documento pesa ${mb(doc.blob.size)} MB y el máximo es 10 MB. Quita páginas o súbelo en dos partes.`,
        );
      const datos: DatosAdjunto = {
        tipo: "documento",
        mime: "application/pdf",
        bytes: doc.blob.size,
        titulo: nombre,
        paginas: doc.paginas,
      };
      return { archivo: doc.blob, datos };
    });
    if (!guardado) return;
    piso.avisar({
      titulo: "Documento guardado",
      mensaje: nombre,
      icono: "documento",
      tono: "verde",
    });
    limpiar();
    alCerrar();
  }

  const hay = !envio.yaTermino && (paginas.length > 0 || pdf !== null);
  return (
    <>
      <Modal
        abierto={abierto}
        alCerrar={cerrar}
        titulo="Agregar documento"
        descripcion={`${p.paciente.nombre} · una o varias fotos se guardan como un PDF`}
        cerrarConVelo={!hay}
        acciones={
          hay ? (
            <>
              <Boton onClick={() => void guardar()} cargando={subiendo}>
                Guardar documento
              </Boton>
              <Boton variante="gris" onClick={limpiar} disabled={subiendo}>
                Empezar de nuevo
              </Boton>
            </>
          ) : undefined
        }
      >
        <fieldset disabled={subiendo} className="flex min-w-0 flex-col gap-3 pb-1">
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
                  <FotoLocal
                    foto={x.blob}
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
          <EstadoDeSubida subida={subida} alReintentar={() => void guardar()} />
        </fieldset>
      </Modal>
      <RecorteDocumento
        foto={cola[0] ?? null}
        titulo={`Recortar la página ${paginas.length + 1}`}
        modoInicial={modoDeRecorte("documento")}
        ladoSalida={1600}
        salida={{ calidad: 0.72 }}
        alUsar={agregarPagina}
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
