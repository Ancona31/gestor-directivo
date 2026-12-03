"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Boton, Campo, clases, Hoja, Icono, IndicadorActividad } from "@/componentes/ui";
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
import { descargar, entregaPara, hayVisorPDF, puedeCompartir } from "../../censo/imprimir";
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

interface Vista {
  url: string;
  blob: Blob;
  nombre: string;
}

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
  };
}

/**
 * «Imprimir solicitud» (ronda del 2 dic, puntos 5–7; propuesta de formatos §5): una sola hoja con
 * lo que el pendiente ya implica marcado (casillas grandes, teclado solo para «Otro») y la VISTA
 * PREVIA del PDF real a un lado (debajo en el teléfono), como el modal del censo. Cada cambio pide
 * otra vista previa (cancela la anterior). «Imprimir» registra la hoja (folio del servicio, qué se
 * pidió, quién y cuándo) y la entrega: diálogo de impresión, hoja de compartir o descarga.
 *
 * Un pendiente de solicitud en su primer tiempo (`ciclo`) abre aquí: «Imprimir» registra la
 * solicitud impresa y el MISMO pendiente pasa a «recabar» (0401); «Ya la entregué sin imprimir»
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
  const [vista, setVista] = useState<Vista | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imprimiendo, setImprimiendo] = useState(false);
  const [sinImprimir, setSinImprimir] = useState(false);
  const [pantalla, setPantalla] = useState<"escritorio" | "telefono">("escritorio");
  const control = useRef<AbortController | null>(null);
  const urlActual = useRef<string | null>(null);
  const marco = useRef<HTMLIFrameElement>(null);
  const clave = useRef<string>("");
  const temporizador = useRef<number | null>(null);
  const reimpresion = Boolean(abierta?.hojaId);

  const ponerVista = (v: Vista | null) => {
    if (urlActual.current && urlActual.current !== v?.url) URL.revokeObjectURL(urlActual.current);
    urlActual.current = v?.url ?? null;
    setVista(v);
  };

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
        const url = URL.createObjectURL(r.blob);
        if (urlActual.current) URL.revokeObjectURL(urlActual.current);
        urlActual.current = url;
        setVista({ url, blob: r.blob, nombre: r.nombre });
      } catch (e) {
        if (ac.signal.aborted || (e instanceof DOMException && e.name === "AbortError")) return;
        setError(
          e instanceof TypeError
            ? "Revisa la conexión y vuelve a intentarlo."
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

  // Al abrir: lo marcado de entrada y la primera vista previa.
  useEffect(() => {
    if (!abierta) return;
    clave.current = crypto.randomUUID();
    // Se reinicia la hoja al abrirse (otro paciente u otro formato).
    // eslint-disable-next-line react-hooks/set-state-in-effect -- dónde se abrió (teléfono o escritorio)
    setPantalla(window.matchMedia("(max-width: 639px)").matches ? "telefono" : "escritorio");
    setPreparado(null);
    setContenido(null);
    setError(null);
    if (urlActual.current) URL.revokeObjectURL(urlActual.current);
    urlActual.current = null;
    setVista(null);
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
  }, [abierta, generar]);

  useEffect(
    () => () => {
      control.current?.abort();
      if (urlActual.current) URL.revokeObjectURL(urlActual.current);
    },
    [],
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
    alCerrar();
  };

  const visor = Boolean(abierta) && hayVisorPDF();
  const etiquetaPrincipal = visor || pantalla === "telefono" ? "Imprimir" : "Descargar";

  /** Registra la hoja y la entrega (el mismo toque). */
  const imprimir = async () => {
    if (!abierta) return;
    setImprimiendo(true);
    setError(null);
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
      const url = URL.createObjectURL(r.blob);
      const final = { url, blob: r.blob, nombre: r.nombre };
      const archivo = new File([r.blob], r.nombre, { type: "application/pdf" });
      const entrega = entregaPara(
        pantalla,
        pantalla === "telefono" && puedeCompartir(archivo),
        visor,
      );
      if (entrega === "imprimir" && marco.current) {
        ponerVista(final);
        await new Promise<void>((listo) => {
          const m = marco.current!;
          const alCargar = () => {
            m.removeEventListener("load", alCargar);
            listo();
          };
          m.addEventListener("load", alCargar);
          window.setTimeout(listo, 2500);
        });
        try {
          marco.current?.contentWindow?.focus();
          marco.current?.contentWindow?.print();
        } catch {
          descargar(url, r.nombre);
        }
      } else if (entrega === "compartir") {
        ponerVista(final);
        try {
          await navigator.share({ files: [archivo], title: r.nombre });
        } catch (e) {
          if (!(e instanceof DOMException && e.name === "AbortError")) descargar(url, r.nombre);
        }
      } else {
        ponerVista(final);
        descargar(url, r.nombre);
      }
      alImpreso({
        folio: r.folio,
        formato: abierta.formato,
        paciente: abierta.paciente,
        pendienteId: abierta.pendienteId ?? null,
        ciclo: abierta.ciclo,
      });
    } catch (e) {
      setError(
        e instanceof TypeError
          ? "Revisa la conexión y vuelve a intentarlo."
          : e instanceof Error
            ? e.message
            : "No se pudo imprimir.",
      );
    } finally {
      setImprimiendo(false);
    }
  };

  const f = abierta ? FICHA_FORMATO[abierta.formato] : null;
  const titulo = f ? (reimpresion ? `Reimprimir ${f.nombre}` : `Imprimir · ${f.nombre}`) : "";

  const previa = (
    <div
      className="relative min-h-0 overflow-hidden rounded-[14px] bg-relleno esquina-continua lg:h-full"
      aria-busy={cargando || undefined}
      data-vista-previa-formato=""
    >
      {vista && visor ? (
        <iframe
          ref={marco}
          title={`Vista previa: ${f?.titulo ?? "formato"}`}
          src={`${vista.url}#view=FitH&navpanes=0`}
          className={clases(
            "block aspect-[612/792] w-full border-0 bg-white transition-opacity duration-150 motion-reduce:transition-none lg:h-full lg:aspect-auto",
            cargando && "opacity-45",
          )}
        />
      ) : vista ? (
        <div className="flex aspect-[612/400] flex-col items-center justify-center gap-1.5 px-6 text-center text-subencabezado text-texto-secundario lg:h-full lg:aspect-auto">
          <Icono nombre="imprimir" tamano={28} />
          <p>Este navegador no muestra PDF dentro de la página.</p>
          <p>Toca «{etiquetaPrincipal}» y ábrelo para imprimirlo.</p>
        </div>
      ) : (
        <div className="aspect-[612/400] lg:h-full lg:aspect-auto" />
      )}
      {cargando ? (
        <div
          role="status"
          className="absolute inset-0 flex items-center justify-center text-subencabezado text-texto-secundario"
        >
          <span className="vidrio vidrio-barra inline-flex items-center gap-2 rounded-full px-3.5 py-2">
            <IndicadorActividad />
            Generando la vista previa…
          </span>
        </div>
      ) : null}
    </div>
  );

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
      acciones={
        <>
          {abierta?.ciclo && alSinImprimir ? (
            <Boton
              variante="plano"
              cargando={sinImprimir}
              disabled={imprimiendo}
              data-sin-imprimir=""
              onClick={async () => {
                setSinImprimir(true);
                setError(null);
                const e = await alSinImprimir(abierta).catch(
                  () => "Revisa la conexión y vuelve a intentarlo.",
                );
                setSinImprimir(false);
                if (e) setError(e);
              }}
            >
              Ya la entregué sin imprimir
            </Boton>
          ) : (
            <Boton variante="plano" onClick={cerrar}>
              Cerrar sin imprimir
            </Boton>
          )}
          <Boton
            variante="relleno"
            icono="imprimir"
            ancho="movil"
            onClick={() => void imprimir()}
            disabled={!vista || cargando || sinImprimir || (!reimpresion && !contenido)}
            cargando={imprimiendo}
            data-imprimir-formato=""
          >
            {etiquetaPrincipal}
          </Boton>
        </>
      }
    >
      {abierta ? (
        <div className="flex flex-col gap-4 lg:grid lg:h-[min(66dvh,700px)] lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-5">
          <div className="order-2 lg:order-1 lg:h-full lg:min-h-0">{previa}</div>
          <div
            className="order-1 flex min-w-0 flex-col gap-4 lg:order-2 lg:overflow-y-auto lg:pr-0.5"
            data-captura-formato=""
          >
            {visor && pantalla === "escritorio" ? (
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
                <button
                  type="button"
                  onClick={() => void generar(contenido)}
                  className="text-acento underline"
                >
                  Reintentar
                </button>
              </p>
            ) : null}
            {reimpresion ? (
              <p className="text-subencabezado text-texto-secundario">
                Sale igual que la primera vez, con el mismo folio y la leyenda «Reimpresión».
              </p>
            ) : contenido && preparado ? (
              <Captura
                formato={abierta.formato}
                contenido={contenido}
                preparado={preparado}
                alCambiar={cambiar}
              />
            ) : !error ? (
              <p className="flex items-center gap-2 text-subencabezado text-texto-secundario">
                <IndicadorActividad /> Preparando lo que ya sabe Argus…
              </p>
            ) : null}
            <p className="text-pie text-texto-secundario">
              Hoja en papel: se imprime y se entrega en mano. Queda registrado qué se pidió, quién y
              cuándo.
            </p>
            {abierta.aparte ? (
              <button
                type="button"
                data-aparte-solicitud=""
                disabled={imprimiendo || sinImprimir}
                className="self-start text-subencabezado text-acento underline-offset-2 hover:underline disabled:opacity-45"
                onClick={async () => {
                  setError(null);
                  const e = await abierta
                    .aparte!.hacer()
                    .catch(() => "Revisa la conexión y vuelve a intentarlo.");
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
