"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Aviso,
  Boton,
  clases,
  FilaLista,
  Hoja,
  IndicadorActividad,
  Lista,
  Modal,
} from "@/componentes/ui";
import { haceCuanto, type HojaRegresada } from "@/lib/dominio/censo";
import type { Avance } from "@/lib/dominio/formatos-pendiente";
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
  type ContenidoReferencia,
  type Contenido,
  type Formato,
  type Prioridad2,
  type ProductoSangre,
  type RegionRx,
  type RenglonMaterial,
} from "@/lib/dominio/formatos";
import { textoDeLoQueCambio, type CampoDeHoja } from "@/lib/dominio/hoja-al-dia";
import {
  compartir,
  controlDePapel,
  imprimirHojas,
  puedeCompartir,
  toqueVigente,
} from "@/componentes/impresion/entrega";
import { caminoDeEntrega, leerEntorno, type Camino } from "@/componentes/impresion/camino";
import { PanelEntrega } from "@/componentes/impresion/PanelEntrega";
import { dibujarHojas, liberarHojas, type HojaDibujada } from "@/componentes/impresion/pdf";
import { VisorPDF } from "@/componentes/impresion/VisorPDF";
import { marcarSolicitudImpresaAccion } from "../acciones-ciclo";
import { AvisoPapel } from "../AvisoPapel";
import { RenglonInterruptor, useRenglonAbierto, type RenglonAbierto } from "../AjustesDelPendiente";
import type { Preparado } from "@/lib/servidor/formatos-avance";
import { pendienteDeLaHojaAccion, prepararFormatoAccion } from "./acciones";
import {
  alternar,
  cambiarRenglon,
  conRenglonVacio,
  previasDeInterruptor,
  textoRegiones,
} from "./captura";
import {
  CasillaRejilla,
  RejillaCasillas,
  RenglonCampo,
  RenglonFijo,
  RenglonFecha,
  RenglonLista,
  RenglonSegmentado,
  RenglonVarios,
  SeccionHoja,
} from "./PiezasDeHoja";
import { PAPEL, pedirVarias, porQueNoSeGenero, SIN_CONEXION, type Papel } from "./pedir";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";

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
  /** Cómo se lee su pendiente, para el aviso. */
  texto?: string;
  /** Ya tiene su hoja con folio («No se imprimió»): sale esa misma, sin registrar otra. */
  previa?: HojaRegresada | null;
  /**
   * Desde «Formatos», sin pendiente: el servidor dice cuál avanza lo que se va marcando. `omitir`: los
   * que se acaban de dar por hechos y aún se guardan.
   */
  desdeFormatos?: { omitir: readonly string[] };
  /**
   * Una salida discreta, al pie (la revaloración: «Todavía no está en condiciones»). Devuelve un
   * error o null; sin error, la hoja se cierra.
   */
  aparte?: { texto: string; hacer: () => Promise<string | null> };
}

const RUTA = "/api/formatos";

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
  /** El pendiente que avanza al salir; null si no es de ninguno. */
  avanza: { id: string; texto?: string } | null;
  /** Una por hoja: reintentar no la marca dos veces, y la de otra hoja no se confunde. */
  claveMarca: string;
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
 * también avanza y queda registrado que fue sin hoja de Argus, aunque la hoja ya tenga folio. Desde
 * «Formatos» avanza el pendiente que la hoja cumple; si hay duda, pregunta de cuál es. Si el pendiente
 * volvió a «Falta pedir» porque no se imprimió, sale su misma hoja con su folio; si ya no dice lo de hoy, lo
 * avisa y se elige: «Usar los datos de hoy» (otra hoja) o «Imprimir así» (Ángel, 30 dic). FRONTERA: es una hoja en papel que se entrega en mano.
 */
export function HojaSolicitud({
  abierta,
  alCerrar,
  alImpreso,
  alNoMarcar,
  alSinImprimir,
}: {
  abierta: SolicitudAbierta | null;
  alCerrar: () => void;
  /** La hoja salió (y, con `ciclo`, el pendiente ya pasó a «recabar»). */
  alImpreso: (r: {
    /** La que salió: si mientras se marcaba se abrió otra, esa se queda. */
    de: SolicitudAbierta;
    folio: number | null;
    formato: Formato;
    paciente?: string;
    /** El que pasó a «recabar», si alguno. */
    pendienteId?: string | null;
    texto?: string;
    hojaId: string | null;
    /** La impresión que se puede regresar; null si ya estaba pedida y no hay nada propio que deshacer. */
    solicitudId: string | null;
    /** Lo que salió, por si hay que abrirlo otra vez. */
    papel: Papel;
  }) => void;
  /**
   * Salió, pero no quedó marcada y la hoja ya se había cerrado: aquí ya no hay dónde decirlo. `error`
   * null: no llegó la respuesta; pudo quedar marcada.
   */
  alNoMarcar: (r: { paciente?: string; error: string | null }) => void;
  /** «Ya la entregué sin imprimir», del pendiente que la hoja avanza. Devuelve un error o null. */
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
  // Abrirla o cerrarla cancela lo que se preparaba: no se imprime, no marca su pendiente ni se mete en la
  // de otro paciente (pedido 115).
  const [papel] = useState(controlDePapel);
  const control = useRef<AbortController | null>(null);
  const clave = useRef<string>("");
  const temporizador = useRef<number | null>(null);
  const emitidaActual = useRef<Emitida | null>(null);
  const hojasPapel = useRef<{ blob: Blob; hojas: Promise<HojaDibujada[]> } | null>(null);
  const reimpresion = Boolean(abierta?.hojaId);
  /** Sale la hoja que ya tenía folio; «Cambiar lo que se pide» la deja y hace otra. */
  const [conPrevia, setConPrevia] = useState(false);
  const original = useRef<{ blob: Blob; nombre: string } | null>(null);
  /** Qué dejó de decir lo de hoy la hoja que ya tenía folio (lo decide el servidor). */
  const [cambio, setCambio] = useState<readonly CampoDeHoja[]>([]);
  /** De eso, lo que se puso a mano al imprimirla: con los datos de hoy se pierde, y se dice antes. */
  const [aMano, setAMano] = useState<readonly CampoDeHoja[]>([]);
  /** «¿De cuál pendiente es?», antes de registrar la hoja: nace ligada a su pendiente. */
  const [pregunta, setPregunta] = useState<"imprimir" | "entregada" | null>(null);
  /** De qué pendiente es la hoja, como lo contestó el servidor para lo último que se marcó. */
  const [avance, setAvance] = useState<Avance>(null);
  const [conAvance, setConAvance] = useState(false);
  const decision = useRef<{ de: Contenido; r: ReturnType<typeof pendienteDeLaHojaAccion> } | null>(
    null,
  );
  const ocupado = fase === "preparando" || fase === "marcando";

  const soltarEmitida = useCallback(() => {
    if (emitidaActual.current) URL.revokeObjectURL(emitidaActual.current.url);
    emitidaActual.current = null;
    const h = hojasPapel.current;
    hojasPapel.current = null;
    void h?.hojas.then(liberarHojas, () => undefined);
  }, []);

  const generar = useCallback(
    async (c: Contenido | null, idOriginal?: string) => {
      if (!abierta) return;
      control.current?.abort();
      const ac = new AbortController();
      control.current = ac;
      setCargando(true);
      setError(null);
      try {
        if (idOriginal) {
          const r = await pedirVarias({ hojas: [idOriginal], ver: true });
          if (ac.signal.aborted) return;
          if (!r.blob) throw new Error("No se pudo generar la hoja.");
          original.current = { blob: r.blob, nombre: r.nombre };
          setCambio(r.porRevisar[0]?.cambio ?? []);
          setAMano(r.porRevisar[0]?.aMano ?? []);
          setVista(r.blob);
          return;
        }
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
        setError(porQueNoSeGenero(e, "No se pudo generar la hoja."));
      } finally {
        if (control.current === ac) setCargando(false);
      }
    },
    [abierta],
  );

  /** Pregunta al servidor de qué pendiente es la hoja con ese contenido: una vez por contenido. */
  const decidir = useCallback(
    (c: Contenido) => {
      if (!abierta?.desdeFormatos) return null;
      if (decision.current?.de === c) return decision.current.r;
      const esta = {
        de: c,
        r: pendienteDeLaHojaAccion(
          abierta.estanciaId,
          abierta.formato,
          c,
          abierta.desdeFormatos.omitir,
        ).catch(siFallaLaAccion(() => ({ ok: false as const, error: SIN_CONEXION }))),
      };
      decision.current = esta;
      void esta.r.then((r) => {
        // Se siguió marcando, o ya es otra hoja.
        if (decision.current !== esta) return;
        if (!r.ok) decision.current = null;
        setAvance(r.ok ? r.valor : null);
        setConAvance(r.ok);
      });
      return esta.r;
    },
    [abierta],
  );

  /** Lo que la hoja trae marcado de entrada, con su vista previa. */
  const prepararCaptura = useCallback(
    async (vigente: () => boolean, conVista = true): Promise<Contenido | null> => {
      if (!abierta) return null;
      const r = await prepararFormatoAccion(abierta.estanciaId, abierta.formato, {
        pendienteId: abierta.pendienteId,
        desdeFormatos: Boolean(abierta.desdeFormatos),
        omitir: abierta.desdeFormatos?.omitir,
      }).catch(siFallaLaAccion(() => ({ ok: false as const, error: SIN_CONEXION })));
      if (!vigente()) return null;
      if (!r.ok) {
        setError(r.error);
        return null;
      }
      const inicial = r.valor.contenido;
      setPreparado(r.valor);
      decision.current = { de: inicial, r: Promise.resolve({ ok: true, valor: r.valor.avance }) };
      setAvance(r.valor.avance);
      setConAvance(true);
      setContenido(inicial);
      if (conVista) void generar(inicial);
      return inicial;
    },
    [abierta, generar],
  );

  // Al abrir: lo marcado de entrada y la primera vista previa (sin folio: abrir y cerrar no gasta
  // folios; el folio sale al tocar «Imprimir»).
  useEffect(() => {
    papel.cerrar();
    if (!abierta) {
      // Cerrada sigue en la página: un botón «cargando» detendría la puesta al día de la pantalla.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- al cerrarse, por cualquier camino
      setFase("captura");
      return;
    }
    clave.current = crypto.randomUUID();
    soltarEmitida();
    original.current = null;
    // Se reinicia la hoja al abrirse (otro paciente u otro formato).
    setCamino(caminoDeEntrega(leerEntorno(window.matchMedia("(max-width: 639px)").matches)));
    setPreparado(null);
    setContenido(null);
    setError(null);
    setVista(null);
    setEmitida(null);
    setFase("captura");
    setAviso(null);
    setPregunta(null);
    decision.current = null;
    setAvance(null);
    setConAvance(false);
    setConPrevia(Boolean(abierta.previa));
    setCambio([]);
    setAMano([]);
    if (abierta.previa) {
      void generar(null, abierta.previa.id);
      return;
    }
    if (abierta.hojaId) {
      void generar(null);
      return;
    }
    let vigente = true;
    void prepararCaptura(() => vigente);
    return () => {
      vigente = false;
    };
  }, [abierta, generar, papel, prepararCaptura, soltarEmitida]);

  useEffect(
    () => () => {
      control.current?.abort();
      papel.cerrar();
      soltarEmitida();
    },
    [papel, soltarEmitida],
  );

  const cambiar = (c: Contenido) => {
    setContenido(c);
    if (temporizador.current) window.clearTimeout(temporizador.current);
    temporizador.current = window.setTimeout(() => {
      void generar(c);
      void decidir(c);
    }, 450);
  };

  const cerrar = () => {
    control.current?.abort();
    if (temporizador.current) window.clearTimeout(temporizador.current);
    setCargando(false);
    papel.cerrar();
    alCerrar();
  };

  /** Las hojas de la hoja emitida en resolución de papel (una vez por hoja emitida). */
  const hojasParaPapel = (e: Emitida) => {
    if (hojasPapel.current?.blob !== e.blob) {
      const hojas = dibujarHojas(e.blob, PAPEL);
      hojas.catch(() => {
        if (hojasPapel.current?.hojas === hojas) hojasPapel.current = null;
      });
      hojasPapel.current = { blob: e.blob, hojas };
    }
    return hojasPapel.current.hojas;
  };

  /** Lo que la hoja avanza: el pendiente que la abrió o, desde «Formatos», el que lo marcado cumple. */
  const suyo =
    abierta?.ciclo && abierta.pendienteId
      ? { id: abierta.pendienteId, texto: abierta.texto }
      : null;
  const posible = !suyo && abierta?.desdeFormatos ? avance : null;

  /** La hoja salió: su pendiente pasa a «recabar» (0540); después, `alImpreso`. */
  const salio = async (e: Emitida, senal: AbortSignal) => {
    if (!abierta) return;
    let solicitudId: string | null = null;
    if (e.avanza && e.id) {
      if (!senal.aborted) setFase("marcando");
      let sinRespuesta = false;
      const r = await marcarSolicitudImpresaAccion(e.id, e.claveMarca).catch(
        siFallaLaAccion(() => {
          sinRespuesta = true;
          return { ok: false as const, error: SIN_CONEXION };
        }),
      );
      if (!r.ok) {
        if (senal.aborted)
          return alNoMarcar({ paciente: abierta.paciente, error: sinRespuesta ? null : r.error });
        setError(r.error);
        setFase("reintentar");
        return;
      }
      if (r.valor.cambio) solicitudId = r.valor.solicitudId;
    }
    // Las hojas del papel pasan a quien puede volver a abrirlas («No se imprimió»): aquí ya no se sueltan.
    const h = hojasPapel.current?.blob === e.blob ? hojasPapel.current : null;
    if (h) hojasPapel.current = null;
    const dibujadas = (await h?.hojas.catch(() => null)) ?? null;
    // Las hojas del papel se quedan (ocultas) hasta que la persona vuelva a tocar la página: en el
    // iPad el diálogo sigue abierto y vuelve a dibujar al elegir impresora (ver entrega.ts).
    alImpreso({
      de: abierta,
      folio: e.folio,
      formato: abierta.formato,
      paciente: abierta.paciente ?? preparado?.paciente.nombre,
      pendienteId: e.avanza?.id ?? null,
      texto: e.avanza?.texto,
      hojaId: e.id,
      solicitudId,
      papel: { blob: e.blob, nombre: e.nombre, dibujadas },
    });
  };

  /** Teléfono: la hoja de compartir. Se llama DIRECTO desde un toque (o con el toque vigente). */
  const compartirHoja = async (e: Emitida) => {
    const archivo = new File([e.blob], e.nombre, { type: "application/pdf" });
    setAviso(null);
    setError(null);
    const senal = papel.senal();
    const r = await compartir(archivo, e.nombre);
    if (r === "compartido") {
      await salio(e, senal);
      return;
    }
    if (senal.aborted) return;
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
    const senal = papel.senal();
    try {
      if ((await imprimirHojas(await hojasParaPapel(e), senal)) === "abierto") {
        await salio(e, senal);
        return;
      }
      if (senal.aborted) return;
      setAviso({
        mensaje:
          "El navegador no abrió el diálogo de impresión, así que no se marcó como hecho. Toca «Imprimir otra vez», o abre o descarga la hoja:",
        tono: "atencion",
      });
    } catch {
      if (senal.aborted) return;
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

  const tomar = (e: Omit<Emitida, "url" | "claveMarca">) => {
    soltarEmitida();
    const nueva: Emitida = {
      ...e,
      url: URL.createObjectURL(e.blob),
      claveMarca: crypto.randomUUID(),
    };
    emitidaActual.current = nueva;
    setEmitida(nueva);
    entregar(nueva, false);
  };

  /** Registra la hoja (con su pendiente, si es de alguno) y la entrega. */
  const registrar = async (avanza: Emitida["avanza"], conEsto = contenido) => {
    if (!abierta || ocupado) return;
    setFase("preparando");
    setError(null);
    setAviso(null);
    const senal = papel.senal();
    try {
      const r = await pedirPDF(
        abierta.hojaId
          ? { modo: "reimprimir", hojaId: abierta.hojaId, clave: clave.current }
          : {
              modo: "emitir",
              formato: abierta.formato,
              estanciaId: abierta.estanciaId,
              pendienteId: avanza?.id ?? abierta.pendienteId ?? null,
              contenido: conEsto,
              clave: clave.current,
            },
      );
      if (senal.aborted) return;
      tomar({ ...r, avanza: reimpresion ? null : avanza });
    } catch (e) {
      if (senal.aborted) return;
      // Lo que se ve es la hoja de antes: se enseña la que no se pudo registrar.
      if (conEsto !== contenido) void generar(conEsto);
      setFase("captura");
      setError(porQueNoSeGenero(e, "No se pudo imprimir."));
    }
  };

  /** «Imprimir»: la hoja que ya tenía folio, la recién registrada o una nueva. */
  const imprimir = () => {
    if (!abierta || ocupado) return;
    if (emitida) return entregar(emitida, true);
    if (conPrevia && abierta.previa && original.current) {
      setError(null);
      setAviso(null);
      return tomar({
        ...original.current,
        folio: abierta.previa.folio,
        id: abierta.previa.id,
        avanza: suyo,
      });
    }
    if (suyo || !abierta.desdeFormatos) return void registrar(suyo);
    void segunSuPendiente("imprimir");
  };

  /** «Usar los datos de hoy»: otra hoja, con folio nuevo; al salir, la de antes deja de valer. */
  const usarLosDeHoy = async () => {
    if (!abierta || ocupado) return;
    setFase("preparando");
    setError(null);
    setAviso(null);
    const senal = papel.senal();
    const deHoy = await prepararCaptura(() => !senal.aborted, false);
    if (senal.aborted) return;
    if (!deHoy) return setFase("captura");
    setConPrevia(false);
    void registrar(suyo, deHoy);
  };

  /** Desde «Formatos»: sigue con lo que el servidor contestó para lo marcado, o pregunta de cuál es. */
  const segunSuPendiente = async (que: "imprimir" | "entregada") => {
    if (!contenido) return;
    const senal = papel.senal();
    setError(null);
    if (que === "imprimir") setFase("preparando");
    else setSinImprimir(true);
    const r = await decidir(contenido);
    if (que === "entregada") setSinImprimir(false);
    if (senal.aborted) return;
    if (que === "imprimir") setFase("captura");
    if (!r) return;
    if (!r.ok) return setError(r.error);
    if (r.valor && "pregunta" in r.valor) return setPregunta(que);
    if (que === "imprimir") void registrar(r.valor?.avanza ?? null);
    else if (r.valor) void entregada(r.valor.avanza);
  };

  /** «Ya la entregué sin imprimir». */
  const entregada = async (de: { id: string; texto?: string }) => {
    if (!abierta || !alSinImprimir) return;
    setSinImprimir(true);
    setError(null);
    const e = await alSinImprimir({ ...abierta, pendienteId: de.id, texto: de.texto }).catch(
      siFallaLaAccion(() => SIN_CONEXION),
    );
    setSinImprimir(false);
    if (e) setError(e);
  };
  /** El de «Ya la entregué»: con la hoja ya registrada, el suyo. Desde «Formatos», el que se decida. */
  const entregable = emitida ? emitida.avanza : suyo;
  const preguntaEntregada = !emitida && posible && "pregunta" in posible;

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
  const salida =
    !reimpresion && alSinImprimir && (entregable || (!emitida && posible)) ? (
      <Boton
        variante="plano"
        cargando={sinImprimir}
        disabled={ocupado}
        data-sin-imprimir=""
        onClick={() => void (entregable ? entregada(entregable) : segunSuPendiente("entregada"))}
      >
        Ya la entregué sin imprimir
      </Boton>
    ) : (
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
  } else if (conPrevia && cambio.length && !emitida) {
    acciones = (
      <>
        {salida}
        <Boton
          variante="gris"
          ancho="movil"
          onClick={imprimir}
          disabled={!vista || cargando || sinImprimir || ocupado}
          data-imprimir-formato=""
        >
          Imprimir así
        </Boton>
        <Boton
          variante="relleno"
          icono="imprimir"
          ancho="movil"
          onClick={() => void usarLosDeHoy()}
          disabled={!vista || cargando || sinImprimir}
          cargando={ocupado}
          data-usar-los-de-hoy=""
        >
          Usar los datos de hoy
        </Boton>
      </>
    );
  } else {
    acciones = (
      <>
        {salida}
        <Boton
          variante="relleno"
          icono="imprimir"
          ancho="movil"
          onClick={imprimir}
          disabled={!vista || cargando || sinImprimir || (!reimpresion && !conPrevia && !contenido)}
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
            {error ? (
              <p role="alert" className="text-subencabezado font-semibold text-rojo-texto">
                {error}{" "}
                {!emitida ? (
                  <button
                    type="button"
                    onClick={() =>
                      conPrevia && abierta.previa
                        ? void generar(null, abierta.previa.id)
                        : contenido || reimpresion
                          ? void generar(contenido)
                          : void prepararCaptura(() => true)
                    }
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
                  : conPrevia
                    ? `Es la misma hoja de antes${folio ? `, con su folio ${folio}` : ""}.`
                    : `Hoja registrada${folio ? ` con el folio ${folio}` : ""}. Para cambiar lo pedido, ciérrala y vuelve a abrirla.`}
              </p>
            ) : null}
            <div inert={Boolean(emitida)} className={clases(emitida && "opacity-55")}>
              {reimpresion ? (
                <p className="text-subencabezado text-texto-secundario">
                  Sale igual que la primera vez, con el mismo folio y la leyenda «Reimpresión».
                </p>
              ) : conPrevia && abierta.previa ? (
                <div className="flex flex-col items-start gap-1" data-hoja-previa="">
                  {cambio.length ? (
                    <div data-hoja-cambio={cambio.join(" ")}>
                      <Aviso
                        tono="atencion"
                        titulo={`Distinto a lo de hoy: ${textoDeLoQueCambio(cambio)}`}
                      >
                        «Usar los datos de hoy» hace otra hoja, con folio nuevo
                        {aMano.length ? (
                          <>
                            {", y "}
                            <strong data-a-mano={aMano.join(" ")}>
                              no conserva lo que se puso a mano: {textoDeLoQueCambio(aMano)}
                            </strong>
                          </>
                        ) : null}
                        . «Imprimir así» manda esta
                        {abierta.previa.folio
                          ? `, con su folio ${folioImpreso(abierta.previa.folio)}`
                          : ""}
                        .
                      </Aviso>
                    </div>
                  ) : (
                    <p className="text-subencabezado text-texto-secundario">
                      Es la misma hoja de antes
                      {abierta.previa.folio
                        ? `, con su folio ${folioImpreso(abierta.previa.folio)}`
                        : ""}
                      . No se gasta otro.
                    </p>
                  )}
                  <button
                    type="button"
                    data-cambiar-lo-pedido=""
                    disabled={ocupado || sinImprimir}
                    className="min-h-toque text-subencabezado font-semibold text-acento disabled:opacity-45"
                    onClick={() => {
                      control.current?.abort();
                      setConPrevia(false);
                      setVista(null);
                      setError(null);
                      void prepararCaptura(() => true);
                    }}
                  >
                    Cambiar lo que se pide
                  </button>
                  <p className="text-pie text-texto-secundario">
                    Si la cambias, sale otra hoja con folio nuevo.
                  </p>
                </div>
              ) : contenido && preparado ? (
                <div className="flex flex-col gap-5">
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
            {abierta.desdeFormatos && contenido && conAvance && !emitida ? (
              <p
                role="status"
                className="text-subencabezado text-texto-secundario"
                data-que-avanza={!posible ? "ninguno" : "avanza" in posible ? "uno" : "pregunta"}
              >
                {!posible
                  ? "No hay ningún pendiente de este estudio por pedir."
                  : "avanza" in posible
                    ? `Avanza el pendiente «${posible.avanza.texto}».`
                    : posible.pregunta.length === 1
                      ? `Puede ser de «${posible.pregunta[0].texto}». Al imprimir te pregunta.`
                      : `Hay ${posible.pregunta.length} pendientes de este estudio. Al imprimir te pregunta cuál.`}
              </p>
            ) : null}
            {/* El aviso del papel, completo, abajo: junto a «Imprimir», donde se usa (m2). */}
            {camino === "imprimir" && !emitida ? (
              <AvisoPapel
                papel="Carta"
                enElDialogo="Carta"
                medida="21.6 × 27.9 cm"
                orientacion="vertical"
              />
            ) : null}
            <p className="px-4 text-pie text-texto-secundario">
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
                  const e = await abierta
                    .aparte!.hacer()
                    .catch(siFallaLaAccion(() => SIN_CONEXION));
                  if (e) setError(e);
                }}
              >
                {abierta.aparte.texto}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      <Modal
        abierto={pregunta !== null && Boolean(preguntaEntregada)}
        alCerrar={() => setPregunta(null)}
        titulo="¿De cuál pendiente es?"
        descripcion={
          pregunta === "entregada"
            ? "Ese pasa a «falta recabar», sin hoja de Argus."
            : "Al imprimirla, ese pasa a «falta recabar»."
        }
        tamano="chico"
      >
        <Lista>
          {(posible && "pregunta" in posible ? posible.pregunta : []).map((x) => (
            <FilaLista
              key={x.id}
              titulo={x.texto}
              detalle={[x.pidio ? `Lo pidió ${x.pidio}` : null, haceCuanto(x.desde)]
                .filter(Boolean)
                .join(" · ")}
              chevron
              onClick={() => {
                const que = pregunta;
                setPregunta(null);
                if (que === "entregada") void entregada(x);
                else void registrar(x);
              }}
            />
          ))}
          {pregunta === "imprimir" ? (
            <FilaLista
              titulo="De ninguno"
              detalle="Se imprime y no avanza ninguno"
              chevron
              onClick={() => {
                setPregunta(null);
                void registrar(null);
              }}
            />
          ) : null}
        </Lista>
      </Modal>
    </Hoja>
  );
}

// ── Piezas de captura ──────────────────────────────────────────────────────────
// Ordenadas en grupos con título y renglones dentro de tarjeta (m2; piezas en PiezasDeHoja.tsx).
// Lo que escribe cada toque en el contenido es lo mismo que antes (captura.ts y su prueba).

/** El valor del renglón cuando no hay nada elegido. */
const SIN_ELEGIR = "Sin elegir";
const OTRO = "__otro";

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
        <CapturaReferencia
          c={contenido as ContenidoPorFormato["referencia"]}
          fijos={preparado.fijos}
          cambiar={alCambiar}
        />
      );
    case "hoja_quirurgica":
      // Retirada de Piso (Q3A): la única es la de Quirófano; la acción ya no la prepara.
      return null;
    case "consentimiento":
      return (
        <CapturaConsentimiento
          c={contenido as ContenidoPorFormato["consentimiento"]}
          fijos={preparado.fijos}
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

const PRIORIDAD_2 = [
  { valor: "ordinaria", etiqueta: "Ordinaria" },
  { valor: "urgente", etiqueta: "Urgente" },
] as const;
const TIPO_CIRUGIA = [
  { valor: "electiva", etiqueta: "Electiva" },
  { valor: "urgencia", etiqueta: "Urgencia" },
] as const;
const OPCIONES_ML = MILILITROS.map((m) => ({ valor: String(m), etiqueta: `${m} ml` }));

function CapturaEstudios({
  c,
  catalogo,
  cambiar,
}: {
  c: ContenidoPorFormato["estudios"];
  catalogo: string[];
  cambiar: Cambiar;
}) {
  const renglones = useRenglonAbierto(true);
  const lab = c.laboratorio ?? { estudios: [], prioridad: "ordinaria" as const };
  const rx = c.rayos ?? { regiones: [], proyecciones: [] };
  const [otro, setOtro] = useState(Boolean(lab.otros));
  const conLab = (l: typeof lab) => ({ ...c, laboratorio: l });
  const conRx = (r: typeof rx) => ({ ...c, rayos: r });
  const lista = [...catalogo, ...lab.estudios.filter((x) => !catalogo.includes(x))];
  return (
    <>
      <SeccionHoja titulo="Laboratorio" data-grupo-hoja="laboratorio">
        <RejillaCasillas etiqueta="Laboratorio · qué se pide" titulo="Qué se pide">
          {lista.map((x) => (
            <CasillaRejilla
              key={x}
              activo={lab.estudios.includes(x)}
              onClick={() => cambiar(conLab({ ...lab, estudios: alternar(lab.estudios, x) }))}
            >
              {x}
            </CasillaRejilla>
          ))}
          <CasillaRejilla activo={otro} punteado onClick={() => setOtro((v) => !v)}>
            Otro…
          </CasillaRejilla>
        </RejillaCasillas>
        {otro ? (
          <RenglonCampo
            etiqueta="Otros estudios"
            valor={lab.otros ?? ""}
            maxLength={LIMITE.otrosLab}
            placeholder="p. ej. Ferritina"
            alCambiar={(v) => cambiar(conLab({ ...lab, otros: v }))}
          />
        ) : null}
        {lab.estudios.length || lab.otros ? (
          <RenglonSegmentado
            etiqueta="Prioridad"
            opciones={PRIORIDAD_2}
            valor={lab.prioridad}
            alCambiar={(v) => cambiar(conLab({ ...lab, prioridad: v as Prioridad2 }))}
          />
        ) : null}
      </SeccionHoja>
      <SeccionHoja
        titulo="Rayos X"
        data-grupo-hoja="rayos"
        pie={
          lab.estudios.length && rx.regiones.length
            ? "Se piden los dos: salen en una hoja, cada uno en su mitad."
            : "Sale solo la solicitud que se pide, en hoja completa."
        }
      >
        <RenglonVarios
          clave="region"
          etiqueta="Región"
          valor={textoRegiones(rx.regiones) || SIN_ELEGIR}
          opciones={REGIONES_RX.map((r) => ({ valor: r.clave, titulo: r.etiqueta }))}
          marcadas={rx.regiones}
          alAlternar={(k) =>
            cambiar(conRx({ ...rx, regiones: alternar(rx.regiones, k as RegionRx) }))
          }
          renglones={renglones}
        />
        {rx.regiones.length ? (
          <>
            <RejillaCasillas etiqueta="Proyecciones" titulo="Proyecciones" columnas={4}>
              {PROYECCIONES.map((p) => (
                <CasillaRejilla
                  key={p}
                  centrado
                  activo={rx.proyecciones.includes(p)}
                  onClick={() =>
                    cambiar(conRx({ ...rx, proyecciones: alternar(rx.proyecciones, p) }))
                  }
                >
                  {p}
                </CasillaRejilla>
              ))}
            </RejillaCasillas>
            <RenglonCampo
              etiqueta="Datos clínicos y región interesada"
              filas={3}
              valor={rx.datos_clinicos ?? ""}
              maxLength={LIMITE.datosClinicos}
              alCambiar={(v) => cambiar(conRx({ ...rx, datos_clinicos: v }))}
            />
          </>
        ) : null}
      </SeccionHoja>
    </>
  );
}

/**
 * Renglón «elige uno» de una lista frecuente con «Otro…» al final: elegir «Otro…» deja escribir
 * en «¿Cuál?» (debajo, en el mismo grupo). Igual que las pastillas de antes: «Otro…» no borra lo
 * elegido hasta que se escribe.
 */
function RenglonConOtro({
  clave,
  etiqueta,
  opciones,
  valor,
  alCambiar,
  maximo,
  renglones,
}: {
  clave: string;
  etiqueta: string;
  opciones: readonly string[];
  valor: string;
  alCambiar: (v: string) => void;
  maximo: number;
  renglones: RenglonAbierto;
}) {
  const enLista = opciones.includes(valor);
  const [otro, setOtro] = useState(!enLista && valor !== "");
  return (
    <>
      <RenglonLista
        clave={clave}
        etiqueta={etiqueta}
        valor={valor || (otro ? "Otro…" : SIN_ELEGIR)}
        opciones={[
          ...opciones.map((o) => ({ valor: o, titulo: o })),
          { valor: OTRO, titulo: "Otro…" },
        ]}
        elegida={otro ? OTRO : enLista ? valor : null}
        alElegir={(v) => {
          if (v === OTRO) {
            setOtro(true);
            return;
          }
          setOtro(false);
          alCambiar(v);
        }}
        renglones={renglones}
      />
      {otro ? (
        <RenglonCampo
          etiqueta="¿Cuál?"
          valor={enLista ? "" : valor}
          maxLength={maximo}
          alCambiar={alCambiar}
        />
      ) : null}
    </>
  );
}

function CapturaServicios({
  c,
  cambiar,
}: {
  c: ContenidoPorFormato["servicios"];
  cambiar: Cambiar;
}) {
  const renglones = useRenglonAbierto(true);
  return (
    <SeccionHoja pie="Salen dos tantos: el original y el acuse con «Recibió».">
      <RenglonConOtro
        clave="para"
        etiqueta="Para ser atendido por"
        opciones={SERVICIOS_FRECUENTES}
        valor={c.para}
        maximo={120}
        alCambiar={(v) => cambiar({ ...c, para: v })}
        renglones={renglones}
      />
      <RenglonCampo
        etiqueta="Motivo de la solicitud y datos clínicos"
        filas={5}
        valor={c.motivo ?? ""}
        maxLength={LIMITE.motivo}
        ayuda="Argus lo redactó con lo que hay en la ficha; corrígelo si hace falta."
        alCambiar={(v) => cambiar({ ...c, motivo: v })}
      />
    </SeccionHoja>
  );
}

/** De dónde sale lo fijo (1137): del expediente, no se reescribe en la hoja. */
const AYUDA_FIJO = "Del expediente del paciente. Si no es correcto, corrígelo en su ficha.";

function CapturaReferencia({
  c,
  fijos,
  cambiar,
}: {
  c: ContenidoPorFormato["referencia"];
  fijos: Preparado["fijos"];
  cambiar: Cambiar;
}) {
  const renglones = useRenglonAbierto(true);
  return (
    <>
      <SeccionHoja titulo="Envío">
        <RenglonConOtro
          clave="especialidad"
          etiqueta="Especialidad"
          opciones={SERVICIOS_FRECUENTES.slice(2)}
          valor={c.especialidad ?? ""}
          maximo={120}
          alCambiar={(v) => cambiar({ ...c, especialidad: v })}
          renglones={renglones}
        />
        <RenglonLista
          clave="motivo"
          etiqueta="Motivo"
          valor={c.motivo ? `${c.motivo}. ${MOTIVOS_REFERENCIA[c.motivo - 1]}` : SIN_ELEGIR}
          opciones={MOTIVOS_REFERENCIA.map((m, i) => ({
            valor: String(i + 1),
            titulo: `${i + 1}. ${m}`,
          }))}
          elegida={c.motivo ? String(c.motivo) : null}
          alElegir={(v) => cambiar({ ...c, motivo: Number(v) })}
          renglones={renglones}
        />
        <RenglonSegmentado
          etiqueta="Prioridad"
          opciones={[
            { valor: "ordinario", etiqueta: "Ordinario" },
            { valor: "urgente", etiqueta: "Urgente" },
          ]}
          valor={c.prioridad}
          alCambiar={(v) => cambiar({ ...c, prioridad: v as ContenidoReferencia["prioridad"] })}
        />
        <RenglonCampo
          etiqueta="Unidad a la que se envía"
          valor={c.unidad_destino ?? ""}
          maxLength={160}
          alCambiar={(v) => cambiar({ ...c, unidad_destino: v })}
        />
        <RenglonCampo
          etiqueta="Delegación"
          valor={c.delegacion_destino ?? ""}
          maxLength={80}
          alCambiar={(v) => cambiar({ ...c, delegacion_destino: v })}
        />
      </SeccionHoja>
      <SeccionHoja titulo="Clínico">
        {/* Fijo del paciente (decisión de Ángel, 18 dic): no se vuelve a escribir. */}
        <RenglonFijo
          etiqueta="Diagnóstico(s) de envío"
          valor={fijos.diagnostico ?? c.diagnostico ?? ""}
          ayuda={AYUDA_FIJO}
        />
        <RenglonCampo
          etiqueta="Resumen clínico"
          filas={6}
          valor={c.resumen ?? ""}
          maxLength={LIMITE.resumen}
          ayuda="Argus lo redactó con lo que hay en la ficha; corrígelo antes de imprimir."
          alCambiar={(v) => cambiar({ ...c, resumen: v })}
        />
      </SeccionHoja>
    </>
  );
}

function CapturaConsentimiento({
  c,
  fijos,
  cambiar,
}: {
  c: ContenidoPorFormato["consentimiento"];
  fijos: Preparado["fijos"];
  cambiar: Cambiar;
}) {
  return (
    <>
      <SeccionHoja titulo="Cirugía">
        <RenglonSegmentado
          etiqueta="Tipo"
          opciones={TIPO_CIRUGIA}
          valor={c.tipo}
          alCambiar={(v) => cambiar({ ...c, tipo: v as "electiva" | "urgencia" })}
        />
        {/* Fijos del paciente (decisión de Ángel, 18 dic). Sin cirugía de la cual tomar el
            procedimiento proyectado, ese se escribe como antes. */}
        <RenglonFijo
          etiqueta="Diagnóstico previo"
          valor={fijos.diagnostico ?? c.diagnostico ?? ""}
          ayuda={fijos.procedimiento !== undefined ? undefined : AYUDA_FIJO}
        />
        {fijos.procedimiento !== undefined ? (
          <RenglonFijo
            etiqueta="Procedimiento proyectado"
            valor={fijos.procedimiento}
            ayuda={AYUDA_FIJO}
          />
        ) : (
          <RenglonCampo
            etiqueta="Procedimiento proyectado"
            valor={c.procedimiento ?? ""}
            maxLength={LIMITE.diagnostico}
            alCambiar={(v) => cambiar({ ...c, procedimiento: v })}
          />
        )}
      </SeccionHoja>
      <SeccionHoja titulo="Riesgos y beneficios">
        <RenglonCampo
          etiqueta="Riesgos más frecuentes"
          filas={5}
          valor={c.riesgos ?? ""}
          maxLength={LIMITE.riesgos}
          ayuda="El texto habitual del servicio; ajústalo a este paciente si hace falta."
          alCambiar={(v) => cambiar({ ...c, riesgos: v })}
        />
        <RenglonCampo
          etiqueta="Beneficios"
          filas={2}
          valor={c.beneficios ?? ""}
          maxLength={LIMITE.beneficios}
          alCambiar={(v) => cambiar({ ...c, beneficios: v })}
        />
      </SeccionHoja>
    </>
  );
}

/** Columnas del vale: clave, descripción y cantidad (las mismas en el encabezado y los renglones). */
const COLUMNAS_VALE = "grid grid-cols-[4.75rem_minmax(0,1fr)_3.25rem] items-center gap-x-3 px-4";
const ENTRADA_VALE =
  "-mx-1 min-h-11 w-[calc(100%+0.5rem)] min-w-0 rounded-md border-0 bg-transparent px-1 text-cuerpo text-texto outline-none placeholder:text-texto-terciario focus-visible:ring-2 focus-visible:ring-foco";

/** Una tabla del vale con su encabezado visible; siempre queda un renglón vacío para seguir. */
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
  const con = conRenglonVacio(filas, maximo);
  return (
    <SeccionHoja titulo={titulo}>
      <div
        role="table"
        aria-label={titulo}
        className="flex min-w-0 flex-col divide-y divide-separador"
      >
        <div
          role="row"
          className={clases(
            COLUMNAS_VALE,
            "py-2 text-leyenda font-semibold text-texto-secundario uppercase",
          )}
        >
          <span role="columnheader">Clave</span>
          <span role="columnheader">Descripción</span>
          <span role="columnheader" className="text-center">
            Cant.
          </span>
        </div>
        {con.map((r, i) => (
          <div key={i} role="row" className={COLUMNAS_VALE}>
            <span role="cell" className="min-w-0">
              <input
                aria-label={`Clave ${i + 1}`}
                placeholder="Clave"
                value={r.clave ?? ""}
                maxLength={20}
                onChange={(e) => alCambiar(cambiarRenglon(con, i, "clave", e.currentTarget.value))}
                className={ENTRADA_VALE}
              />
            </span>
            <span role="cell" className="min-w-0">
              <input
                aria-label={`Descripción ${i + 1}`}
                placeholder={`Renglón ${i + 1}`}
                value={r.descripcion}
                maxLength={160}
                onChange={(e) =>
                  alCambiar(cambiarRenglon(con, i, "descripcion", e.currentTarget.value))
                }
                className={ENTRADA_VALE}
              />
            </span>
            <span role="cell" className="min-w-0">
              <input
                aria-label={`Cantidad ${i + 1}`}
                placeholder="Cant."
                value={r.cantidad ?? ""}
                maxLength={6}
                inputMode="numeric"
                onChange={(e) =>
                  alCambiar(cambiarRenglon(con, i, "cantidad", e.currentTarget.value))
                }
                className={clases(ENTRADA_VALE, "text-center")}
              />
            </span>
          </div>
        ))}
      </div>
    </SeccionHoja>
  );
}

function CapturaMaterial({ c, cambiar }: { c: ContenidoPorFormato["material"]; cambiar: Cambiar }) {
  return (
    <>
      <p className="px-4 text-pie text-texto-secundario">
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
  const renglones = useRenglonAbierto(true);
  return (
    <>
      <SeccionHoja titulo="Lo que se pide">
        <RenglonLista
          clave="producto"
          etiqueta="Producto"
          valor={PRODUCTOS_SANGRE.find((p) => p.clave === c.producto)?.etiqueta ?? SIN_ELEGIR}
          opciones={PRODUCTOS_SANGRE.map((p) => ({ valor: p.clave, titulo: p.etiqueta }))}
          elegida={c.producto}
          alElegir={(v) => cambiar({ ...c, producto: v as ProductoSangre })}
          renglones={renglones}
        />
        {c.producto === "otros" ? (
          <RenglonCampo
            etiqueta="¿Cuál?"
            valor={c.producto_otro ?? ""}
            maxLength={30}
            alCambiar={(v) => cambiar({ ...c, producto_otro: v })}
          />
        ) : null}
        <RenglonSegmentado
          etiqueta="Prioridad"
          opciones={PRIORIDAD_2}
          valor={c.prioridad}
          alCambiar={(v) => cambiar({ ...c, prioridad: v as Prioridad2 })}
        />
        <RenglonSegmentado
          etiqueta="Paquetes"
          opciones={PAQUETES.map((p) => ({ valor: String(p), etiqueta: String(p) }))}
          valor={c.paquetes === undefined ? undefined : String(c.paquetes)}
          alCambiar={(v) => cambiar({ ...c, paquetes: Number(v) })}
        />
      </SeccionHoja>
      <SeccionHoja titulo="Sangre">
        <RenglonSegmentado
          apilado
          etiqueta="Disponible inmediata o en quirófano"
          opciones={OPCIONES_ML}
          valor={c.inmediata_ml === undefined ? undefined : String(c.inmediata_ml)}
          alCambiar={(v) => cambiar({ ...c, inmediata_ml: Number(v) })}
        />
        <RenglonSegmentado
          apilado
          etiqueta="Reserva"
          opciones={OPCIONES_ML}
          valor={c.reserva_ml === undefined ? undefined : String(c.reserva_ml)}
          alCambiar={(v) => cambiar({ ...c, reserva_ml: Number(v) })}
        />
      </SeccionHoja>
      <SeccionHoja titulo="Antecedentes">
        <RenglonInterruptor
          etiqueta="Transfusiones previas"
          checked={c.transfusiones_previas === "si"}
          onChange={(e) =>
            cambiar({ ...c, transfusiones_previas: previasDeInterruptor(e.currentTarget.checked) })
          }
          data-transfusiones-previas={c.transfusiones_previas ?? ""}
        />
        {c.transfusiones_previas === "si" ? (
          <RenglonCampo
            etiqueta="¿Reacciones postransfusionales?"
            valor={c.reacciones ?? ""}
            maxLength={60}
            alCambiar={(v) => cambiar({ ...c, reacciones: v })}
          />
        ) : null}
      </SeccionHoja>
      <SeccionHoja
        titulo="Cirugía"
        pie={`Salen tres tantos en dos hojas: ${
          c.donacion
            ? "familiar y trabajo social en la primera, banco de sangre en la segunda"
            : "banco de sangre y laboratorio en la primera, enfermería en la segunda"
        }. Hematocrito y embarazos previos, a pluma.`}
      >
        <RenglonFecha
          etiqueta="Operación el día"
          tipo="date"
          valor={c.fecha_operacion ?? ""}
          alCambiar={(v) => cambiar({ ...c, fecha_operacion: v })}
        />
        <RenglonFecha
          etiqueta="A las"
          tipo="time"
          valor={c.hora_operacion ?? ""}
          alCambiar={(v) => cambiar({ ...c, hora_operacion: v })}
        />
      </SeccionHoja>
    </>
  );
}
