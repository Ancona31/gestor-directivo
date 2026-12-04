"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Boton, Campo, clases, Hoja, IndicadorActividad } from "@/componentes/ui";
import {
  FICHA_FORMATO,
  LIMITE,
  MILILITROS,
  MOTIVOS_REFERENCIA,
  PAQUETES,
  PRODUCTOS_SANGRE,
  PROYECCIONES,
  REGIONES_RX,
  RENGLONES_ALTERNATIVO,
  RENGLONES_MATERIAL,
  SERVICIOS_FRECUENTES,
  folioImpreso,
  type ContenidoPorFormato,
  type Contenido,
  type Formato,
  type RenglonMaterial,
} from "@/lib/dominio/formatos";
import {
  compartir,
  imprimirHojas,
  limpiarImpresion,
  puedeCompartir,
  toqueVigente,
} from "@/componentes/impresion/entrega";
import { caminoDeEntrega, leerEntorno, type Camino } from "@/componentes/impresion/camino";
import { PanelEntrega } from "@/componentes/impresion/PanelEntrega";
import { dibujarHojas, liberarHojas, type HojaDibujada } from "@/componentes/impresion/pdf";
import { VisorPDF } from "@/componentes/impresion/VisorPDF";
import { marcarSolicitudImpresaAccion } from "../acciones-ciclo";
import { AvisoPapel } from "../AvisoPapel";
import { prepararFormatoAccion, type Preparado } from "./acciones";

/** Qué hoja se va a imprimir. Sin `hojaId`: una nueva; con `hojaId`: reimprimir esa. */
export interface SolicitudAbierta {
  estanciaId: string;
  formato: Formato;
  /** Pendiente que la originó (queda ligado a la hoja). */
  pendienteId?: string | null;
  paciente?: string;
  hojaId?: string | null;
  folio?: number | null;
  /**
   * El pendiente está en su primer tiempo («pedir», 0401): imprimir cumple ese tiempo y el pendiente
   * pasa a «recabar». Al lado, discreta, «Ya la entregué sin imprimir».
   */
  ciclo?: boolean;
  /**
   * Una salida discreta, al pie (la revaloración: «Todavía no está en condiciones»). Devuelve un
   * error o null; sin error, la hoja se cierra.
   */
  aparte?: { texto: string; hacer: () => Promise<string | null> };
}

const RUTA = "/api/formatos";
/**
 * Resolución del papel en escritorio: 300 ppp (el texto de 7–8 pt de los formatos sale nítido). El
 * máximo por lado deja la hoja oficio horizontal (14") cerca de 300 ppp sin pasar del límite de
 * lienzo de Safari (16.7 Mpx).
 */
const PPP_PAPEL = 300;
const MAX_LADO_PAPEL = 4400;

async function pedirPDF(cuerpo: Record<string, unknown>, senal?: AbortSignal) {
  const r = await fetch(RUTA, {
    method: "POST",
    cache: "no-store",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
    signal: senal,
  });
  if (!r.ok) {
    const t = r.headers.get("Content-Type")?.startsWith("text/plain")
      ? (await r.text()).slice(0, 200)
      : "";
    throw new Error(t || "No se pudo generar la hoja. Vuelve a intentarlo.");
  }
  const blob = await r.blob();
  const m = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "");
  return {
    blob,
    nombre: m?.[1] ?? "formato.pdf",
    folio: Number(r.headers.get("X-Formato-Folio") ?? 0) || null,
    id: r.headers.get("X-Formato-Id"),
  };
}

/** La hoja ya registrada (con folio): lo que se comparte, se imprime, se abre o se descarga. */
interface Emitida {
  blob: Blob;
  url: string;
  nombre: string;
  folio: number | null;
  /** Fila de formatos_emitidos (para cumplir el primer tiempo cuando salió). */
  id: string | null;
}

/**
 * En qué va la entrega:
 *  - captura: se llena la hoja; «Imprimir» la registra (folio) y la entrega.
 *  - preparando: registrando la hoja o dibujando sus hojas para el papel.
 *  - compartir: teléfono; la hoja ya está y un toque abre la hoja de compartir (el toque anterior
 *    se gastó esperando a la red, o se canceló / el teléfono no la abrió).
 *  - abrir: teléfono sin hoja de compartir; un toque abre el PDF en otra pestaña.
 *  - reintentar: escritorio; el diálogo de impresión no se abrió (o falló marcar): nada se marcó,
 *    la hoja sigue lista para «Imprimir otra vez».
 *  - marcando: se abrió el diálogo o se compartió; se cumple el primer tiempo del pendiente.
 */
type Fase = "captura" | "preparando" | "compartir" | "abrir" | "reintentar" | "marcando";

const SIN_CONEXION = "Revisa la conexión y vuelve a intentarlo.";

/**
 * «Imprimir solicitud» (ronda del 2 dic, puntos 5–7; propuesta de formatos §5): una sola hoja con
 * lo que el pendiente ya implica marcado (casillas grandes, teclado solo para «Otro») y la VISTA
 * PREVIA del PDF real a un lado (debajo en el teléfono), con todas sus hojas. Cada cambio pide otra
 * vista previa (cancela la anterior), sin folio.
 *
 * «Imprimir» (t2-impresion, 4 dic) registra la hoja (folio del servicio, qué se pidió, quién y
 * cuándo; idempotente con su clave) y la entrega, sin preguntas ni otro modal:
 *  - Escritorio: el diálogo de impresión del sistema, siempre (las hojas dibujadas a 300 ppp; ya no
 *    `print()` del visor de PDF incrustado, que en Chrome y Edge no hacía nada). Cuenta como
 *    impresa cuando el navegador avisa que abrió el diálogo (`beforeprint`/`afterprint`).
 *  - Teléfono: la hoja de compartir (con «Imprimir»). Cuenta solo si se compartió. Si el toque se
 *    gastó esperando a la red, un segundo toque «Compartir o imprimir» con la hoja ya lista. Sin
 *    hoja de compartir: el PDF en otra pestaña (no se marca).
 * El pendiente en su primer tiempo (`ciclo`) pasa a «recabar» SOLO cuando la hoja salió (0540),
 * nunca por intentarlo; cancelado, bloqueado o fallido no marca nada y lo dice en una línea con
 * «Abrir el documento» y «Descargar» a la mano.
 *
 * Un pendiente de solicitud en su primer tiempo (`ciclo`) abre aquí; «Ya la entregué sin imprimir»
 * también avanza y queda registrado que fue sin hoja de Argus. Desde «Formatos» se imprime sin
 * pendiente. FRONTERA: es una hoja en papel que se entrega en mano.
 */
export function HojaSolicitud({
  abierta,
  alCerrar,
  alImpreso,
  alSinImprimir,
}: {
  abierta: SolicitudAbierta | null;
  alCerrar: () => void;
  /** La hoja salió (y, con `ciclo`, el pendiente ya pasó a «recabar»). */
  alImpreso: (r: {
    folio: number | null;
    formato: Formato;
    paciente?: string;
    pendienteId?: string | null;
    ciclo?: boolean;
  }) => void;
  /** «Ya la entregué sin imprimir» (solo con `ciclo`). Devuelve un error o null. */
  alSinImprimir?: (s: SolicitudAbierta) => Promise<string | null>;
}) {
  const [preparado, setPreparado] = useState<Preparado | null>(null);
  const [contenido, setContenido] = useState<Contenido | null>(null);
  const [vista, setVista] = useState<Blob | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sinImprimir, setSinImprimir] = useState(false);
  /** Por dónde sale la hoja (camino.ts): compartir (teléfono, iPad), imprimir (Mac, PC) o abrir. */
  const [camino, setCamino] = useState<Camino>("imprimir");
  const [fase, setFase] = useState<Fase>("captura");
  const [emitida, setEmitida] = useState<Emitida | null>(null);
  const [aviso, setAviso] = useState<{ mensaje: string; tono: "info" | "atencion" } | null>(null);
  const control = useRef<AbortController | null>(null);
  const clave = useRef<string>("");
  const claveMarca = useRef<string>("");
  const temporizador = useRef<number | null>(null);
  const emitidaActual = useRef<Emitida | null>(null);
  const hojasPapel = useRef<{ blob: Blob; hojas: Promise<HojaDibujada[]> } | null>(null);
  const reimpresion = Boolean(abierta?.hojaId);
  const ocupado = fase === "preparando" || fase === "marcando";

  const soltarEmitida = useCallback(() => {
    if (emitidaActual.current) URL.revokeObjectURL(emitidaActual.current.url);
    emitidaActual.current = null;
    const h = hojasPapel.current;
    hojasPapel.current = null;
    void h?.hojas.then(liberarHojas, () => undefined);
    limpiarImpresion();
  }, []);

  const generar = useCallback(
    async (c: Contenido | null) => {
      if (!abierta) return;
      control.current?.abort();
      const ac = new AbortController();
      control.current = ac;
      setCargando(true);
      setError(null);
      try {
        const r = await pedirPDF(
          abierta.hojaId
            ? { modo: "reimprimir_vista", hojaId: abierta.hojaId }
            : {
                modo: "vista",
                formato: abierta.formato,
                estanciaId: abierta.estanciaId,
                contenido: c,
              },
          ac.signal,
        );
        if (ac.signal.aborted) return;
        setVista(r.blob);
      } catch (e) {
        if (ac.signal.aborted || (e instanceof DOMException && e.name === "AbortError")) return;
        setError(
          e instanceof TypeError
            ? SIN_CONEXION
            : e instanceof Error
              ? e.message
              : "No se pudo generar la hoja.",
        );
      } finally {
        if (control.current === ac) setCargando(false);
      }
    },
    [abierta],
  );

  // Al abrir: lo marcado de entrada y la primera vista previa (sin folio: abrir y cerrar no gasta
  // folios; el folio sale al tocar «Imprimir»).
  useEffect(() => {
    if (!abierta) return;
    clave.current = crypto.randomUUID();
    claveMarca.current = crypto.randomUUID();
    soltarEmitida();
    // Se reinicia la hoja al abrirse (otro paciente u otro formato).
    // eslint-disable-next-line react-hooks/set-state-in-effect -- por dónde sale en este aparato
    setCamino(caminoDeEntrega(leerEntorno(window.matchMedia("(max-width: 639px)").matches)));
    setPreparado(null);
    setContenido(null);
    setError(null);
    setVista(null);
    setEmitida(null);
    setFase("captura");
    setAviso(null);
    if (abierta.hojaId) {
      void generar(null);
      return;
    }
    let vigente = true;
    void prepararFormatoAccion(
      abierta.estanciaId,
      abierta.formato,
      abierta.pendienteId ?? null,
    ).then((r) => {
      if (!vigente) return;
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setPreparado(r.valor);
      setContenido(r.valor.contenido);
      void generar(r.valor.contenido);
    });
    return () => {
      vigente = false;
    };
  }, [abierta, generar, soltarEmitida]);

  useEffect(
    () => () => {
      control.current?.abort();
      soltarEmitida();
    },
    [soltarEmitida],
  );

  const cambiar = (c: Contenido) => {
    setContenido(c);
    if (temporizador.current) window.clearTimeout(temporizador.current);
    temporizador.current = window.setTimeout(() => void generar(c), 450);
  };

  const cerrar = () => {
    control.current?.abort();
    if (temporizador.current) window.clearTimeout(temporizador.current);
    setCargando(false);
    limpiarImpresion();
    alCerrar();
  };

  /** Las hojas de la hoja emitida en resolución de papel (una vez por hoja emitida). */
  const hojasParaPapel = (e: Emitida) => {
    if (hojasPapel.current?.blob !== e.blob) {
      const hojas = dibujarHojas(e.blob, { ppp: PPP_PAPEL, maxLado: MAX_LADO_PAPEL });
      hojas.catch(() => {
        if (hojasPapel.current?.hojas === hojas) hojasPapel.current = null;
      });
      hojasPapel.current = { blob: e.blob, hojas };
    }
    return hojasPapel.current.hojas;
  };

  /** La hoja salió: con `ciclo`, el pendiente pasa a «recabar» (0540); después, `alImpreso`. */
  const salio = async (e: Emitida) => {
    if (!abierta) return;
    if (abierta.ciclo && abierta.pendienteId && !reimpresion && e.id) {
      setFase("marcando");
      const r = await marcarSolicitudImpresaAccion(e.id, claveMarca.current).catch(() => ({
        ok: false as const,
        error: SIN_CONEXION,
      }));
      if (!r.ok) {
        setError(r.error);
        setFase("reintentar");
        return;
      }
    }
    // Las hojas del papel se quedan (ocultas) hasta que la persona vuelva a tocar la página: en el
    // iPad el diálogo sigue abierto y vuelve a dibujar al elegir impresora (ver entrega.ts).
    alImpreso({
      folio: e.folio,
      formato: abierta.formato,
      paciente: abierta.paciente,
      pendienteId: abierta.pendienteId ?? null,
      ciclo: abierta.ciclo,
    });
  };

  /** Teléfono: la hoja de compartir. Se llama DIRECTO desde un toque (o con el toque vigente). */
  const compartirHoja = async (e: Emitida) => {
    const archivo = new File([e.blob], e.nombre, { type: "application/pdf" });
    setAviso(null);
    setError(null);
    const r = await compartir(archivo, e.nombre);
    if (r === "compartido") {
      await salio(e);
      return;
    }
    setFase("compartir");
    setAviso(
      r === "cancelado"
        ? { mensaje: "No se compartió, así que no se marcó como hecho.", tono: "info" }
        : {
            mensaje:
              "No se abrió la hoja de compartir. Toca «Compartir o imprimir» otra vez, o abre el documento.",
            tono: "atencion",
          },
    );
  };

  /** Sin hoja de compartir: el PDF en otra pestaña (desde ahí se imprime; no se marca). */
  const abrirHoja = (e: Emitida) => {
    const ventana = window.open(e.url, "_blank");
    setFase("abrir");
    setAviso(
      ventana
        ? {
            mensaje:
              "La hoja se abrió en otra pestaña: imprímela desde ahí. Este navegador no deja compartirla, así que no se marcó como hecho.",
            tono: "info",
          }
        : { mensaje: "El navegador no abrió la pestaña. Tócalo otra vez:", tono: "atencion" },
    );
  };

  /** Escritorio: el diálogo de impresión. Abierto de verdad: la hoja salió. */
  const imprimirEnPapel = async (e: Emitida) => {
    setFase("preparando");
    setAviso(null);
    setError(null);
    try {
      if ((await imprimirHojas(await hojasParaPapel(e))) === "abierto") {
        await salio(e);
        return;
      }
      setAviso({
        mensaje:
          "El navegador no abrió el diálogo de impresión, así que no se marcó como hecho. Toca «Imprimir otra vez», o abre o descarga la hoja:",
        tono: "atencion",
      });
    } catch {
      setAviso({
        mensaje:
          "No se pudo preparar la hoja para imprimir, así que no se marcó como hecho. Ábrela o descárgala:",
        tono: "atencion",
      });
    }
    setFase("reintentar");
  };

  /** Entrega la hoja ya registrada. `conToque`: se llama directo desde un toque. */
  const entregar = (e: Emitida, conToque: boolean) => {
    if (camino !== "imprimir") {
      const archivo = new File([e.blob], e.nombre, { type: "application/pdf" });
      const vigente = conToque || toqueVigente() === true;
      if (puedeCompartir(archivo)) {
        if (vigente) void compartirHoja(e);
        else setFase("compartir");
        return;
      }
      if (vigente) abrirHoja(e);
      else setFase("abrir");
      return;
    }
    void imprimirEnPapel(e);
  };

  /** «Imprimir»: registra la hoja (si aún no) y la entrega. */
  const imprimir = async () => {
    if (!abierta || ocupado) return;
    if (emitida) {
      entregar(emitida, true);
      return;
    }
    setFase("preparando");
    setError(null);
    setAviso(null);
    try {
      const r = await pedirPDF(
        abierta.hojaId
          ? { modo: "reimprimir", hojaId: abierta.hojaId, clave: clave.current }
          : {
              modo: "emitir",
              formato: abierta.formato,
              estanciaId: abierta.estanciaId,
              pendienteId: abierta.pendienteId ?? null,
              contenido,
              clave: clave.current,
            },
      );
      soltarEmitida();
      const e: Emitida = { ...r, url: URL.createObjectURL(r.blob) };
      emitidaActual.current = e;
      setEmitida(e);
      entregar(e, false);
    } catch (e) {
      setFase("captura");
      setError(
        e instanceof TypeError
          ? SIN_CONEXION
          : e instanceof Error
            ? e.message
            : "No se pudo imprimir.",
      );
    }
  };

  const f = abierta ? FICHA_FORMATO[abierta.formato] : null;
  const titulo = f ? (reimpresion ? `Reimprimir ${f.nombre}` : `Imprimir · ${f.nombre}`) : "";
  const folio = emitida?.folio ? folioImpreso(emitida.folio) : null;

  const previa = (
    <div
      className="min-h-0 lg:h-full"
      aria-busy={cargando || undefined}
      data-vista-previa-formato=""
    >
      <VisorPDF
        documento={emitida?.blob ?? vista}
        cargando={cargando && !emitida}
        titulo={`Vista previa: ${f?.titulo ?? "formato"}`}
        orientacion="vertical"
      />
    </div>
  );

  // Botones del pie según la fase. Siempre hay una salida sin marcar nada.
  const salida = (
    <Boton variante="plano" onClick={cerrar} disabled={fase === "marcando"}>
      {emitida ? "Cerrar" : "Cerrar sin imprimir"}
    </Boton>
  );
  let acciones: ReactNode;
  if (fase === "compartir" && emitida) {
    acciones = (
      <>
        {salida}
        <Boton
          variante="relleno"
          icono="compartir"
          ancho="movil"
          data-compartir-formato=""
          onClick={() => void compartirHoja(emitida)}
        >
          Compartir o imprimir
        </Boton>
      </>
    );
  } else if (fase === "abrir" && emitida) {
    acciones = (
      <>
        {salida}
        <Boton
          variante="relleno"
          icono="documento"
          ancho="movil"
          data-abrir-formato=""
          onClick={() => abrirHoja(emitida)}
        >
          Abrir el documento
        </Boton>
      </>
    );
  } else {
    acciones = (
      <>
        {abierta?.ciclo && alSinImprimir && !emitida ? (
          <Boton
            variante="plano"
            cargando={sinImprimir}
            disabled={ocupado}
            data-sin-imprimir=""
            onClick={async () => {
              setSinImprimir(true);
              setError(null);
              const e = await alSinImprimir(abierta).catch(() => SIN_CONEXION);
              setSinImprimir(false);
              if (e) setError(e);
            }}
          >
            Ya la entregué sin imprimir
          </Boton>
        ) : (
          salida
        )}
        <Boton
          variante="relleno"
          icono="imprimir"
          ancho="movil"
          onClick={() => void imprimir()}
          disabled={!vista || cargando || sinImprimir || (!reimpresion && !contenido)}
          cargando={ocupado}
          data-imprimir-formato=""
        >
          {fase === "reintentar"
            ? camino !== "imprimir"
              ? "Compartir o imprimir"
              : "Imprimir otra vez"
            : "Imprimir"}
        </Boton>
      </>
    );
  }

  return (
    <Hoja
      abierto={abierta !== null}
      alCerrar={cerrar}
      titulo={abierta?.ciclo && f ? `Imprimir solicitud · ${f.nombre}` : titulo}
      descripcion={
        abierta
          ? [
              preparado?.paciente.cama ? `Cama ${preparado.paciente.cama}` : null,
              preparado?.paciente.nombre ?? abierta.paciente,
              reimpresion && abierta.folio ? `folio ${folioImpreso(abierta.folio)}` : null,
            ]
              .filter(Boolean)
              .join(" · ")
          : undefined
      }
      tamano="amplio"
      cerrarConGesto={fase !== "marcando"}
      acciones={acciones}
    >
      {abierta ? (
        <div className="flex flex-col gap-4 lg:grid lg:h-[min(66dvh,700px)] lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-5">
          <div className="order-2 lg:order-1 lg:h-full lg:min-h-0">{previa}</div>
          <div
            className="order-1 flex min-w-0 flex-col gap-4 lg:order-2 lg:overflow-y-auto lg:pr-0.5"
            data-captura-formato=""
          >
            {emitida && (aviso || fase !== "captura") ? (
              <PanelEntrega
                mensaje={
                  aviso?.mensaje ??
                  (camino !== "imprimir"
                    ? `Hoja lista${folio ? ` · folio ${folio}` : ""}. ¿No salió? Ábrela o descárgala:`
                    : `Hoja lista${folio ? ` · folio ${folio}` : ""}. ¿No apareció el diálogo de impresión? Ábrela o descárgala:`)
                }
                tono={aviso?.tono ?? "info"}
                url={emitida.url}
                nombre={emitida.nombre}
                alCompartir={fase === "marcando" ? undefined : () => void compartirHoja(emitida)}
              />
            ) : null}
            {camino === "imprimir" && !emitida ? (
              <AvisoPapel
                papel="Carta"
                enElDialogo="Carta"
                medida="21.6 × 27.9 cm"
                orientacion="vertical"
              />
            ) : null}
            {error ? (
              <p role="alert" className="text-subencabezado font-semibold text-rojo-texto">
                {error}{" "}
                {!emitida ? (
                  <button
                    type="button"
                    onClick={() => void generar(contenido)}
                    className="text-acento underline"
                  >
                    Reintentar
                  </button>
                ) : null}
              </p>
            ) : null}
            {emitida ? (
              <p className="text-subencabezado text-texto-secundario" data-hoja-registrada="">
                {reimpresion
                  ? "Reimpresión registrada con el mismo folio."
                  : `Hoja registrada${folio ? ` con el folio ${folio}` : ""}. Para cambiar lo pedido, ciérrala y vuelve a abrirla.`}
              </p>
            ) : null}
            <div inert={Boolean(emitida)} className={clases(emitida && "opacity-55")}>
              {reimpresion ? (
                <p className="text-subencabezado text-texto-secundario">
                  Sale igual que la primera vez, con el mismo folio y la leyenda «Reimpresión».
                </p>
              ) : contenido && preparado ? (
                <div className="flex flex-col gap-4">
                  <Captura
                    formato={abierta.formato}
                    contenido={contenido}
                    preparado={preparado}
                    alCambiar={cambiar}
                  />
                </div>
              ) : !error ? (
                <p className="flex items-center gap-2 text-subencabezado text-texto-secundario">
                  <IndicadorActividad /> Preparando lo que ya sabe Argus…
                </p>
              ) : null}
            </div>
            <p className="text-pie text-texto-secundario">
              Hoja en papel: se imprime y se entrega en mano. Queda registrado qué se pidió, quién y
              cuándo.
            </p>
            {abierta.aparte && !emitida ? (
              <button
                type="button"
                data-aparte-solicitud=""
                disabled={ocupado || sinImprimir}
                className="self-start text-subencabezado text-acento underline-offset-2 hover:underline disabled:opacity-45"
                onClick={async () => {
                  setError(null);
                  const e = await abierta.aparte!.hacer().catch(() => SIN_CONEXION);
                  if (e) setError(e);
                }}
              >
                {abierta.aparte.texto}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </Hoja>
  );
}

// ── Piezas de captura ──────────────────────────────────────────────────────────
function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 px-0.5 text-[0.75rem] font-semibold tracking-[0.03em] text-texto-secundario uppercase">
        {titulo}
      </legend>
      {children}
    </fieldset>
  );
}

/** Botón grande de un toque (casilla de la hoja). */
function Chip({
  activo,
  onClick,
  children,
  punteado = false,
}: {
  activo: boolean;
  onClick: () => void;
  children: ReactNode;
  punteado?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className={clases(
        "boton-resorte min-h-11 rounded-full border px-3.5 py-2 text-subencabezado font-semibold transition-colors duration-(--duracion-rapida)",
        activo
          ? "border-acento bg-acento-suave text-acento"
          : "border-separador bg-superficie text-texto",
        punteado && !activo && "border-dashed font-medium text-texto-secundario",
      )}
    >
      {children}
    </button>
  );
}

function Chips({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

const alternar = <T,>(lista: readonly T[], x: T): T[] =>
  lista.includes(x) ? lista.filter((y) => y !== x) : [...lista, x];

function Captura({
  formato,
  contenido,
  preparado,
  alCambiar,
}: {
  formato: Formato;
  contenido: Contenido;
  preparado: Preparado;
  alCambiar: (c: Contenido) => void;
}) {
  switch (formato) {
    case "estudios":
      return (
        <CapturaEstudios
          c={contenido as ContenidoPorFormato["estudios"]}
          catalogo={preparado.catalogos.laboratorio}
          cambiar={alCambiar}
        />
      );
    case "servicios":
      return (
        <CapturaServicios c={contenido as ContenidoPorFormato["servicios"]} cambiar={alCambiar} />
      );
    case "referencia":
      return (
        <CapturaReferencia c={contenido as ContenidoPorFormato["referencia"]} cambiar={alCambiar} />
      );
    case "hoja_quirurgica":
      return (
        <CapturaQuirurgica
          c={contenido as ContenidoPorFormato["hoja_quirurgica"]}
          cambiar={alCambiar}
        />
      );
    case "consentimiento":
      return (
        <CapturaConsentimiento
          c={contenido as ContenidoPorFormato["consentimiento"]}
          cambiar={alCambiar}
        />
      );
    case "material":
      return (
        <CapturaMaterial c={contenido as ContenidoPorFormato["material"]} cambiar={alCambiar} />
      );
    case "transfusion":
      return (
        <CapturaTransfusion
          c={contenido as ContenidoPorFormato["transfusion"]}
          cambiar={alCambiar}
        />
      );
  }
}

type Cambiar = (c: Contenido) => void;

function CapturaEstudios({
  c,
  catalogo,
  cambiar,
}: {
  c: ContenidoPorFormato["estudios"];
  catalogo: string[];
  cambiar: Cambiar;
}) {
  const lab = c.laboratorio ?? { estudios: [], prioridad: "ordinaria" as const };
  const rx = c.rayos ?? { regiones: [], proyecciones: [] };
  const [otro, setOtro] = useState(Boolean(lab.otros));
  const conLab = (l: typeof lab) => ({ ...c, laboratorio: l });
  const conRx = (r: typeof rx) => ({ ...c, rayos: r });
  const lista = [...catalogo, ...lab.estudios.filter((x) => !catalogo.includes(x))];
  return (
    <>
      <Grupo titulo="Laboratorio · qué se pide">
        <Chips>
          {lista.map((x) => (
            <Chip
              key={x}
              activo={lab.estudios.includes(x)}
              onClick={() => cambiar(conLab({ ...lab, estudios: alternar(lab.estudios, x) }))}
            >
              {x}
            </Chip>
          ))}
          <Chip activo={otro} punteado onClick={() => setOtro((v) => !v)}>
            Otro…
          </Chip>
        </Chips>
        {otro ? (
          <Campo
            etiqueta="Otros estudios"
            value={lab.otros ?? ""}
            maxLength={LIMITE.otrosLab}
            placeholder="p. ej. Ferritina"
            onChange={(e) => cambiar(conLab({ ...lab, otros: e.currentTarget.value }))}
          />
        ) : null}
      </Grupo>
      {lab.estudios.length || lab.otros ? (
        <Grupo titulo="Prioridad">
          <Chips>
            {(["ordinaria", "urgente"] as const).map((p) => (
              <Chip
                key={p}
                activo={lab.prioridad === p}
                onClick={() => cambiar(conLab({ ...lab, prioridad: p }))}
              >
                {p === "ordinaria" ? "Ordinaria" : "Urgente"}
              </Chip>
            ))}
          </Chips>
        </Grupo>
      ) : null}
      <Grupo titulo="Rayos X · región anatómica">
        <Chips>
          {REGIONES_RX.map((r) => (
            <Chip
              key={r.clave}
              activo={rx.regiones.includes(r.clave)}
              onClick={() => cambiar(conRx({ ...rx, regiones: alternar(rx.regiones, r.clave) }))}
            >
              {r.etiqueta}
            </Chip>
          ))}
        </Chips>
      </Grupo>
      {rx.regiones.length ? (
        <>
          <Grupo titulo="Proyecciones">
            <Chips>
              {PROYECCIONES.map((p) => (
                <Chip
                  key={p}
                  activo={rx.proyecciones.includes(p)}
                  onClick={() =>
                    cambiar(conRx({ ...rx, proyecciones: alternar(rx.proyecciones, p) }))
                  }
                >
                  {p}
                </Chip>
              ))}
            </Chips>
          </Grupo>
          <Campo
            variante="area"
            etiqueta="Datos clínicos y región interesada"
            rows={3}
            value={rx.datos_clinicos ?? ""}
            maxLength={LIMITE.datosClinicos}
            onChange={(e) => cambiar(conRx({ ...rx, datos_clinicos: e.currentTarget.value }))}
          />
        </>
      ) : null}
      <p className="text-pie text-texto-secundario">
        {lab.estudios.length && rx.regiones.length
          ? "Se piden los dos: salen en una hoja, cada uno en su mitad."
          : "Sale solo la solicitud que se pide, en hoja completa."}
      </p>
    </>
  );
}

function ConOtro({
  titulo,
  opciones,
  valor,
  alCambiar,
  maximo,
}: {
  titulo: string;
  opciones: readonly string[];
  valor: string;
  alCambiar: (v: string) => void;
  maximo: number;
}) {
  const enLista = opciones.includes(valor);
  const [otro, setOtro] = useState(!enLista && valor !== "");
  return (
    <Grupo titulo={titulo}>
      <Chips>
        {opciones.map((o) => (
          <Chip
            key={o}
            activo={valor === o && !otro}
            onClick={() => {
              setOtro(false);
              alCambiar(o);
            }}
          >
            {o}
          </Chip>
        ))}
        <Chip activo={otro} punteado onClick={() => setOtro(true)}>
          Otro…
        </Chip>
      </Chips>
      {otro ? (
        <Campo
          etiqueta="¿Cuál?"
          value={enLista ? "" : valor}
          maxLength={maximo}
          onChange={(e) => alCambiar(e.currentTarget.value)}
        />
      ) : null}
    </Grupo>
  );
}

function CapturaServicios({
  c,
  cambiar,
}: {
  c: ContenidoPorFormato["servicios"];
  cambiar: Cambiar;
}) {
  return (
    <>
      <ConOtro
        titulo="Para ser atendido por"
        opciones={SERVICIOS_FRECUENTES}
        valor={c.para}
        maximo={120}
        alCambiar={(v) => cambiar({ ...c, para: v })}
      />
      <Campo
        variante="area"
        etiqueta="Motivo de la solicitud y datos clínicos"
        rows={5}
        value={c.motivo ?? ""}
        maxLength={LIMITE.motivo}
        ayuda="Argus lo redactó con lo que hay en la ficha; corrígelo si hace falta."
        onChange={(e) => cambiar({ ...c, motivo: e.currentTarget.value })}
      />
      <p className="text-pie text-texto-secundario">
        Salen dos tantos: el original y el acuse con «Recibió».
      </p>
    </>
  );
}

function CapturaReferencia({
  c,
  cambiar,
}: {
  c: ContenidoPorFormato["referencia"];
  cambiar: Cambiar;
}) {
  return (
    <>
      <Grupo titulo="Prioridad">
        <Chips>
          {(["ordinario", "urgente"] as const).map((p) => (
            <Chip
              key={p}
              activo={c.prioridad === p}
              onClick={() => cambiar({ ...c, prioridad: p })}
            >
              {p === "ordinario" ? "Ordinario" : "Urgente"}
            </Chip>
          ))}
        </Chips>
      </Grupo>
      <ConOtro
        titulo="Envío a la especialidad de"
        opciones={SERVICIOS_FRECUENTES.slice(2)}
        valor={c.especialidad ?? ""}
        maximo={120}
        alCambiar={(v) => cambiar({ ...c, especialidad: v })}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Campo
          etiqueta="Unidad a la que se envía"
          value={c.unidad_destino ?? ""}
          maxLength={160}
          onChange={(e) => cambiar({ ...c, unidad_destino: e.currentTarget.value })}
        />
        <Campo
          etiqueta="Delegación"
          value={c.delegacion_destino ?? ""}
          maxLength={80}
          onChange={(e) => cambiar({ ...c, delegacion_destino: e.currentTarget.value })}
        />
      </div>
      <Campo
        variante="area"
        etiqueta="Diagnóstico(s) de envío"
        rows={2}
        value={c.diagnostico ?? ""}
        maxLength={LIMITE.diagnostico}
        onChange={(e) => cambiar({ ...c, diagnostico: e.currentTarget.value })}
      />
      <Campo
        variante="area"
        etiqueta="Resumen clínico"
        rows={6}
        value={c.resumen ?? ""}
        maxLength={LIMITE.resumen}
        ayuda="Argus lo redactó con lo que hay en la ficha; corrígelo antes de imprimir."
        onChange={(e) => cambiar({ ...c, resumen: e.currentTarget.value })}
      />
      <Grupo titulo="Motivo del envío">
        <Chips>
          {MOTIVOS_REFERENCIA.map((m, i) => (
            <Chip
              key={m}
              activo={c.motivo === i + 1}
              onClick={() => cambiar({ ...c, motivo: i + 1 })}
            >
              {`${i + 1}. ${m}`}
            </Chip>
          ))}
        </Chips>
      </Grupo>
    </>
  );
}

function Opciones<T extends string>({
  titulo,
  valor,
  opciones,
  alCambiar,
}: {
  titulo: string;
  valor: T | undefined;
  opciones: readonly (readonly [T, string])[];
  alCambiar: (v: T) => void;
}) {
  return (
    <Grupo titulo={titulo}>
      <Chips>
        {opciones.map(([v, e]) => (
          <Chip key={v} activo={valor === v} onClick={() => alCambiar(v)}>
            {e}
          </Chip>
        ))}
      </Chips>
    </Grupo>
  );
}

function Mililitros({
  titulo,
  valor,
  alCambiar,
}: {
  titulo: string;
  valor: number | undefined;
  alCambiar: (v: number) => void;
}) {
  return (
    <Grupo titulo={titulo}>
      <Chips>
        {MILILITROS.map((m) => (
          <Chip key={m} activo={valor === m} onClick={() => alCambiar(m)}>
            {`${m} ml`}
          </Chip>
        ))}
      </Chips>
    </Grupo>
  );
}

function CapturaQuirurgica({
  c,
  cambiar,
}: {
  c: ContenidoPorFormato["hoja_quirurgica"];
  cambiar: Cambiar;
}) {
  return (
    <>
      <p className="text-pie text-texto-secundario">
        Solo se precarga la banda de solicitud; la programación y el registro en sala se llenan a
        mano.
      </p>
      <Opciones
        titulo="Anestesia proyectada"
        valor={c.anestesia}
        opciones={
          [
            ["local", "Local"],
            ["regional", "Regional"],
            ["general", "General"],
          ] as const
        }
        alCambiar={(v) => cambiar({ ...c, anestesia: v })}
      />
      <Mililitros
        titulo="Sangre en quirófano"
        valor={c.sangre_quirofano_ml}
        alCambiar={(v) => cambiar({ ...c, sangre_quirofano_ml: v })}
      />
      <Mililitros
        titulo="Sangre en reserva"
        valor={c.sangre_reserva_ml}
        alCambiar={(v) => cambiar({ ...c, sangre_reserva_ml: v })}
      />
      <Opciones
        titulo="Prioridad"
        valor={c.prioridad}
        opciones={
          [
            ["baja", "Baja"],
            ["media", "Media"],
            ["alta", "Alta"],
          ] as const
        }
        alCambiar={(v) => cambiar({ ...c, prioridad: v })}
      />
      <Opciones
        titulo="Tipo"
        valor={c.tipo}
        opciones={
          [
            ["electiva", "Electiva"],
            ["urgencia", "Urgencia"],
          ] as const
        }
        alCambiar={(v) => cambiar({ ...c, tipo: v })}
      />
      <div className="grid grid-cols-2 gap-3">
        <Campo
          etiqueta="Fecha solicitada"
          type="date"
          value={c.fecha_solicitada ?? ""}
          onChange={(e) => cambiar({ ...c, fecha_solicitada: e.currentTarget.value })}
        />
        <Campo
          etiqueta="Hora"
          type="time"
          value={c.hora ?? ""}
          onChange={(e) => cambiar({ ...c, hora: e.currentTarget.value })}
        />
      </div>
      <Campo
        etiqueta="Diagnóstico preoperatorio"
        value={c.diagnostico ?? ""}
        maxLength={LIMITE.diagnostico}
        onChange={(e) => cambiar({ ...c, diagnostico: e.currentTarget.value })}
      />
      <Campo
        etiqueta="Operación planeada"
        value={c.operacion ?? ""}
        maxLength={LIMITE.diagnostico}
        onChange={(e) => cambiar({ ...c, operacion: e.currentTarget.value })}
      />
      <Campo
        etiqueta="Tiempo estimado"
        value={c.tiempo_estimado ?? ""}
        maxLength={40}
        onChange={(e) => cambiar({ ...c, tiempo_estimado: e.currentTarget.value })}
      />
    </>
  );
}

function CapturaConsentimiento({
  c,
  cambiar,
}: {
  c: ContenidoPorFormato["consentimiento"];
  cambiar: Cambiar;
}) {
  return (
    <>
      <Opciones
        titulo="Tipo"
        valor={c.tipo}
        opciones={
          [
            ["electiva", "Electiva"],
            ["urgencia", "Urgencia"],
          ] as const
        }
        alCambiar={(v) => cambiar({ ...c, tipo: v })}
      />
      <Campo
        etiqueta="Diagnóstico previo"
        value={c.diagnostico ?? ""}
        maxLength={LIMITE.diagnostico}
        onChange={(e) => cambiar({ ...c, diagnostico: e.currentTarget.value })}
      />
      <Campo
        etiqueta="Procedimiento proyectado"
        value={c.procedimiento ?? ""}
        maxLength={LIMITE.diagnostico}
        onChange={(e) => cambiar({ ...c, procedimiento: e.currentTarget.value })}
      />
      <Campo
        variante="area"
        etiqueta="Riesgos más frecuentes"
        rows={5}
        value={c.riesgos ?? ""}
        maxLength={LIMITE.riesgos}
        ayuda="El texto habitual del servicio; ajústalo a este paciente si hace falta."
        onChange={(e) => cambiar({ ...c, riesgos: e.currentTarget.value })}
      />
      <Campo
        variante="area"
        etiqueta="Beneficios"
        rows={2}
        value={c.beneficios ?? ""}
        maxLength={LIMITE.beneficios}
        onChange={(e) => cambiar({ ...c, beneficios: e.currentTarget.value })}
      />
    </>
  );
}

function Renglones({
  titulo,
  filas,
  maximo,
  alCambiar,
}: {
  titulo: string;
  filas: RenglonMaterial[];
  maximo: number;
  alCambiar: (f: RenglonMaterial[]) => void;
}) {
  const con = filas.length < maximo ? [...filas, { descripcion: "" }] : filas;
  return (
    <Grupo titulo={titulo}>
      {con.map((r, i) => (
        <div key={i} className="grid grid-cols-[5.5rem_minmax(0,1fr)_4rem] gap-2">
          <Campo
            etiqueta={`Clave ${i + 1}`}
            etiquetaOculta
            placeholder="Clave"
            value={r.clave ?? ""}
            maxLength={20}
            onChange={(e) =>
              alCambiar(
                Object.assign([...con], { [i]: { ...r, clave: e.currentTarget.value } }).filter(
                  (x) => x.descripcion || x.clave,
                ),
              )
            }
          />
          <Campo
            etiqueta={`Descripción ${i + 1}`}
            etiquetaOculta
            placeholder={`Renglón ${i + 1}`}
            value={r.descripcion}
            maxLength={160}
            onChange={(e) =>
              alCambiar(
                Object.assign([...con], {
                  [i]: { ...r, descripcion: e.currentTarget.value },
                }).filter((x) => x.descripcion || x.clave),
              )
            }
          />
          <Campo
            etiqueta={`Cantidad ${i + 1}`}
            etiquetaOculta
            placeholder="Cant."
            value={r.cantidad ?? ""}
            maxLength={6}
            inputMode="numeric"
            onChange={(e) =>
              alCambiar(
                Object.assign([...con], { [i]: { ...r, cantidad: e.currentTarget.value } }).filter(
                  (x) => x.descripcion || x.clave,
                ),
              )
            }
          />
        </div>
      ))}
    </Grupo>
  );
}

function CapturaMaterial({ c, cambiar }: { c: ContenidoPorFormato["material"]; cambiar: Cambiar }) {
  return (
    <>
      <p className="text-pie text-texto-secundario">
        Sin catálogo de material todavía: escribe la clave (si la sabes), la descripción y la
        cantidad. Lo que no escribas queda en renglones a pluma.
      </p>
      <Renglones
        titulo="Material solicitado"
        filas={c.material}
        maximo={RENGLONES_MATERIAL}
        alCambiar={(f) => cambiar({ ...c, material: f })}
      />
      <Renglones
        titulo="Material alternativo"
        filas={c.alternativo}
        maximo={RENGLONES_ALTERNATIVO}
        alCambiar={(f) => cambiar({ ...c, alternativo: f })}
      />
    </>
  );
}

function CapturaTransfusion({
  c,
  cambiar,
}: {
  c: ContenidoPorFormato["transfusion"];
  cambiar: Cambiar;
}) {
  return (
    <>
      <Opciones
        titulo="Por"
        valor={c.producto}
        opciones={PRODUCTOS_SANGRE.map((p) => [p.clave, p.etiqueta] as const)}
        alCambiar={(v) => cambiar({ ...c, producto: v })}
      />
      {c.producto === "otros" ? (
        <Campo
          etiqueta="¿Cuál?"
          value={c.producto_otro ?? ""}
          maxLength={30}
          onChange={(e) => cambiar({ ...c, producto_otro: e.currentTarget.value })}
        />
      ) : null}
      <Opciones
        titulo="Prioridad"
        valor={c.prioridad}
        opciones={
          [
            ["ordinaria", "Ordinaria"],
            ["urgente", "Urgente"],
          ] as const
        }
        alCambiar={(v) => cambiar({ ...c, prioridad: v })}
      />
      <Grupo titulo="Volumen total solicitado (paquetes)">
        <Chips>
          {PAQUETES.map((p) => (
            <Chip key={p} activo={c.paquetes === p} onClick={() => cambiar({ ...c, paquetes: p })}>
              {String(p)}
            </Chip>
          ))}
        </Chips>
      </Grupo>
      <Mililitros
        titulo="Disponible para aplicación inmediata o en quirófano"
        valor={c.inmediata_ml}
        alCambiar={(v) => cambiar({ ...c, inmediata_ml: v })}
      />
      <Mililitros
        titulo="Reserva"
        valor={c.reserva_ml}
        alCambiar={(v) => cambiar({ ...c, reserva_ml: v })}
      />
      <Opciones
        titulo="Transfusiones previas"
        valor={c.transfusiones_previas}
        opciones={
          [
            ["si", "Sí"],
            ["no", "No"],
          ] as const
        }
        alCambiar={(v) => cambiar({ ...c, transfusiones_previas: v })}
      />
      <Campo
        etiqueta="¿Reacciones postransfusionales?"
        value={c.reacciones ?? ""}
        maxLength={60}
        onChange={(e) => cambiar({ ...c, reacciones: e.currentTarget.value })}
      />
      <div className="grid grid-cols-2 gap-3">
        <Campo
          etiqueta="Operación el día"
          type="date"
          value={c.fecha_operacion ?? ""}
          onChange={(e) => cambiar({ ...c, fecha_operacion: e.currentTarget.value })}
        />
        <Campo
          etiqueta="A las"
          type="time"
          value={c.hora_operacion ?? ""}
          onChange={(e) => cambiar({ ...c, hora_operacion: e.currentTarget.value })}
        />
      </div>
      <p className="text-pie text-texto-secundario">
        Salen tres tantos: banco de sangre, laboratorio y enfermería. Hematocrito y embarazos
        previos, a pluma.
      </p>
    </>
  );
}
