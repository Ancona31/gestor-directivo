"use client";

import type { PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { ControlesZoom } from "@/componentes/fotos/zoom/ControlesZoom";
import { SIN_SUBIR, teclaDeZoom } from "@/componentes/fotos/zoom/eventos";
import { abrirPdf, cargarPdfjs } from "@/componentes/impresion/pdf";
import { RUTA_WORKER_PDFJS } from "@/componentes/impresion/recursos";
import { BarraProgreso, Boton, clases, Icono, IndicadorActividad } from "@/componentes/ui";
import { cancelPropio } from "@/componentes/ui/cancelar-dialogo";
import { toqueDirecto } from "@/componentes/ui/toque-directo";
import { useDialogo } from "@/componentes/ui/useDialogo";
import type { NombreIcono } from "@/lib/dominio/iconos";
import type { Medida } from "@/lib/dominio/zoom";
import { ControlLector } from "./control";

export interface AccionDelLector {
  etiqueta: string;
  icono: NombreIcono;
  alTocar: () => void;
  /** Espera a que el archivo esté en memoria. */
  necesitaArchivo?: boolean;
  ocupada?: boolean;
}

export interface PropsLectorPDF {
  abierto: boolean;
  alCerrar: () => void;
  /** Qué documento es: al cambiar se abre el nuevo desde el principio. */
  clave: string;
  titulo: string;
  /** Junto a «Hoja 2 de 5»: fecha, quién lo subió… */
  detalle?: string;
  /**
   * Trae el archivo a memoria. `alAvanzar` recibe los bytes que van; `senal` avisa que se cerró. Lo que
   * falle se dice con el mensaje del error. Para una dirección firmada, `bajarDe(url, opciones)`.
   */
  abrir: (o: { alAvanzar: (bytes: number) => void; senal: AbortSignal }) => Promise<Blob>;
  /** Lo que pesa, para la barra de avance. */
  bytes?: number;
  /** El archivo ya en memoria (para compartirlo o imprimirlo); null al soltarlo. */
  alTener?: (archivo: Blob | null) => void;
  /** Botones de arriba a la derecha: máximo tres. */
  acciones?: readonly AccionDelLector[];
  /** Salida cuando el archivo está dañado y no se puede mostrar aquí. */
  alDescargar?: () => void;
  /** Para pasar a otro de la lista: sin ellos no hay flechas; null la deja apagada. */
  alAnterior?: (() => void) | null;
  alSiguiente?: (() => void) | null;
}

/** Pasa sobre hojas blancas también en oscuro: más lleno que el de las barras, para que se lea. */
const VIDRIO = "vidrio [--vidrio-alfa-local:84%]";

const MB = 1024 * 1024;

/**
 * El lector de PDF de la app (pedido 91; maqueta aprobada por Ángel, 26 dic): a pantalla completa, se
 * lee hacia abajo ajustado al ancho y se amplía hasta 400 %. No sabe de pacientes: quien lo usa dice
 * de dónde sale el archivo y qué se puede hacer con él. Nada se guarda en el navegador.
 *
 * Se importa siempre diferido (`import("@/componentes/pdf")`): ni él ni PDF.js pesan en una
 * pantalla hasta que se abre un documento.
 */
export function LectorPDF({ abierto, alCerrar, ...resto }: PropsLectorPDF) {
  const { ref, alTeclear } = useDialogo(abierto);
  const [control] = useState(() => new ControlLector());
  return (
    <dialog
      ref={ref}
      aria-label={resto.titulo}
      data-lector-pdf=""
      {...SIN_SUBIR}
      onCancel={(e) => {
        if (!cancelPropio(e)) return;
        e.preventDefault();
        alCerrar();
      }}
      onKeyDown={(e) => {
        alTeclear(e);
        if (!e.defaultPrevented) teclaDeZoom(e, control);
      }}
      // Un tono más oscuro que la app para que la hoja blanca se distinga; en oscuro, negro.
      style={{ background: "color-mix(in srgb, var(--color-fondo) 90%, #000)" }}
      className="capa-fotos fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-hidden p-0 text-texto"
    >
      {abierto ? (
        <Documento key={resto.clave} control={control} alCerrar={alCerrar} {...resto} />
      ) : null}
    </dialog>
  );
}

type Estado =
  | { fase: "bajando" }
  | { fase: "listo"; doc: PDFDocumentProxy; medidas: Medida[] }
  | { fase: "falla"; titulo: string; texto: string; conArchivo: boolean };

/** El worker se pide antes: si no llega, PDF.js no lo vuelve a intentar hasta recargar la página. */
async function prepararPdfjs() {
  const [, r] = await Promise.all([cargarPdfjs(), fetch(RUTA_WORKER_PDFJS)]);
  if (!r.ok) throw new Error("Sin lector");
  await r.blob();
}

const DANADO: Estado = {
  fase: "falla",
  titulo: "No se pudo abrir el archivo",
  texto: "Puede estar dañado. Descárgalo para abrirlo con otra aplicación.",
  conArchivo: true,
};

/** Lo que mide cada hoja. Una dañada toma la medida de otra y se dice en ella; null: ninguna sirve. */
async function medidasDe(doc: PDFDocumentProxy): Promise<Medida[] | null> {
  const leidas = await Promise.all(
    Array.from({ length: doc.numPages }, (_, i) =>
      doc.getPage(i + 1).then(
        (hoja): Medida | null => {
          const { width, height } = hoja.getViewport({ scale: 1 });
          return width > 0 && height > 0 ? { ancho: width, alto: height } : null;
        },
        () => null,
      ),
    ),
  );
  const alguna = leidas.find((m) => m !== null);
  return alguna ? leidas.map((m) => m ?? alguna) : null;
}

function fallaDe(e: unknown, conArchivo: boolean): Estado {
  const nombre = e instanceof Error ? e.name : "";
  if (conArchivo && nombre === "PasswordException")
    return {
      fase: "falla",
      titulo: "Este archivo tiene contraseña",
      texto: "Descárgalo para abrirlo con otra aplicación.",
      conArchivo,
    };
  if (conArchivo && nombre === "InvalidPDFException") return DANADO;
  if (!navigator.onLine)
    return {
      fase: "falla",
      titulo: "Sin conexión",
      texto: "Este archivo todavía no se había descargado en este equipo.",
      conArchivo: false,
    };
  return {
    fase: "falla",
    titulo: "No se pudo abrir el archivo",
    texto:
      !conArchivo && nombre === "FallaDeLectura"
        ? (e as Error).message
        : "Revisa la conexión y vuelve a intentarlo.",
    conArchivo,
  };
}

function Documento({
  control,
  alCerrar,
  titulo,
  detalle,
  abrir,
  bytes = 0,
  alTener,
  acciones = [],
  alDescargar,
  alAnterior,
  alSiguiente,
}: Omit<PropsLectorPDF, "abierto" | "clave"> & { control: ControlLector }) {
  const [estado, setEstado] = useState<Estado>({ fase: "bajando" });
  const [van, setVan] = useState(0);
  const [hayArchivo, setHayArchivo] = useState(false);
  const [intento, setIntento] = useState(0);
  const deQuienLlama = useRef({ abrir, alTener });
  useLayoutEffect(() => {
    deQuienLlama.current = { abrir, alTener };
  });

  useEffect(() => {
    const cierre = new AbortController();
    const { signal: senal } = cierre;
    let tarea: Awaited<ReturnType<typeof abrirPdf>> | null = null;
    let archivo: Blob | null = null;
    void (async () => {
      const lector = prepararPdfjs();
      lector.catch(() => undefined);
      try {
        archivo = await deQuienLlama.current.abrir({
          senal,
          alAvanzar: (n) => !senal.aborted && setVan(n),
        });
        if (senal.aborted) return;
        deQuienLlama.current.alTener?.(archivo);
        setHayArchivo(true);
        await lector;
        tarea = await abrirPdf(new Uint8Array(await archivo.arrayBuffer()));
        if (senal.aborted) return void tarea.destroy();
        const doc = await tarea.promise;
        const medidas = await medidasDe(doc);
        if (!senal.aborted) setEstado(medidas ? { fase: "listo", doc, medidas } : DANADO);
      } catch (e) {
        if (!senal.aborted) setEstado(fallaDe(e, archivo !== null));
      }
    })();
    return () => {
      cierre.abort();
      void tarea?.destroy();
      deQuienLlama.current.alTener?.(null);
      setEstado({ fase: "bajando" });
      setVan(0);
      setHayArchivo(false);
    };
  }, [intento]);

  const reintentar = () => setIntento((n) => n + 1);
  const grande = bytes > MB;
  return (
    <>
      {estado.fase === "listo" ? (
        <Hojas control={control} doc={estado.doc} medidas={estado.medidas} titulo={titulo} />
      ) : null}
      {estado.fase === "bajando" ? (
        // Lo que abre al momento no alcanza a enseñar la espera.
        <Centro
          role="status"
          style={{ animation: "fundir 200ms 250ms both" }}
          titulo={grande && !hayArchivo ? "Descargando" : "Abriendo"}
        >
          {grande && !hayArchivo ? (
            <>
              <BarraProgreso
                valor={(van / bytes) * 100}
                etiqueta="Descarga"
                conNumero={false}
                className="max-w-[min(17.5rem,70vw)]"
              />
              <p
                aria-hidden="true"
                className="text-subencabezado text-texto-secundario tabular-nums"
              >
                {(Math.min(van, bytes) / MB).toFixed(1)} de {(bytes / MB).toFixed(1)} MB
              </p>
            </>
          ) : (
            <IndicadorActividad />
          )}
          <Boton variante="plano" onClick={alCerrar}>
            Cancelar
          </Boton>
        </Centro>
      ) : null}
      {estado.fase === "falla" ? (
        <Centro role="alert" titulo={estado.titulo} icono="documento">
          <p className="max-w-[34ch] text-subencabezado text-texto-secundario">{estado.texto}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Boton onClick={reintentar}>Reintentar</Boton>
            {estado.conArchivo && alDescargar ? (
              <Boton variante="plano" onClick={alDescargar}>
                Descargar
              </Boton>
            ) : null}
          </div>
        </Centro>
      ) : null}

      <header
        className={`${VIDRIO} absolute! inset-x-0 top-0 z-2 before:hidden! flex items-center gap-2 pt-[max(8px,env(safe-area-inset-top))] pr-[max(8px,env(safe-area-inset-right))] pb-2 pl-[max(8px,env(safe-area-inset-left))]`}
      >
        <BotonDeBarra etiqueta="Cerrar" icono="cruz" alTocar={alCerrar} nombreAl="izquierda" />
        <div className="min-w-0 flex-1 text-center">
          <h2 className="truncate text-encabezado text-texto">{titulo}</h2>
          <p className="truncate text-pie text-texto-secundario tabular-nums">
            {estado.fase === "listo" ? (
              <NumeroDeHoja control={control} total={estado.doc.numPages} />
            ) : null}
            {estado.fase === "listo" && detalle ? " · " : null}
            {detalle}
          </p>
        </div>
        <div className="flex gap-1.5">
          {acciones.map((a) => (
            <BotonDeBarra
              key={a.etiqueta}
              etiqueta={a.etiqueta}
              icono={a.icono}
              alTocar={a.alTocar}
              ocupado={a.ocupada}
              apagado={a.necesitaArchivo && !hayArchivo}
            />
          ))}
        </div>
      </header>

      <div className="pointer-events-none absolute inset-x-0 bottom-[max(16px,env(safe-area-inset-bottom))] z-2 flex items-center justify-center gap-3 *:pointer-events-auto">
        {alAnterior !== undefined ? (
          <Flecha etiqueta="Anterior" icono="flecha-izquierda" alTocar={alAnterior} />
        ) : null}
        {estado.fase === "listo" ? (
          <div className={`${VIDRIO} rounded-full shadow-tarjeta`}>
            <ControlesZoom zoom={control} className="bg-transparent!" />
          </div>
        ) : null}
        {alSiguiente !== undefined ? (
          <Flecha etiqueta="Siguiente" icono="flecha-derecha" alTocar={alSiguiente} />
        ) : null}
      </div>
    </>
  );
}

const UNA = () => 1;
function NumeroDeHoja({ control, total }: { control: ControlLector; total: number }) {
  const hoja = useSyncExternalStore(control.suscribir, control.hoja, UNA);
  return (
    <span data-hoja-actual="">
      Hoja {hoja} de {total}
    </span>
  );
}

/** Las hojas, en blanco hasta que el control dibuja las que se ven. */
function Hojas({
  control,
  doc,
  medidas,
  titulo,
}: {
  control: ControlLector;
  doc: PDFDocumentProxy;
  medidas: Medida[];
  titulo: string;
}) {
  const rollo = useRef<HTMLDivElement>(null);
  const columna = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const soltar = control.montar(rollo.current!, columna.current!, doc, medidas);
    // Las flechas y «Av Pág» leen el documento desde el principio.
    rollo.current!.focus({ preventScroll: true });
    return soltar;
  }, [control, doc, medidas]);
  return (
    <div
      ref={rollo}
      tabIndex={0}
      role="region"
      aria-label={titulo}
      data-rollo=""
      className="absolute inset-0 touch-pan-x touch-pan-y overflow-auto overscroll-contain pt-[calc(4rem+env(safe-area-inset-top))] pb-[90px] outline-none select-none data-ampliada:cursor-grab data-ampliada:active:cursor-grabbing"
    >
      <div
        ref={columna}
        className="mx-auto grid w-max gap-[calc(1.4*var(--k))] px-[calc(1*var(--k))]"
      >
        {medidas.map((m, i) => (
          <div
            key={i}
            role="img"
            aria-label={`Hoja ${i + 1} de ${medidas.length}`}
            data-hoja={i + 1}
            style={{ aspectRatio: `${m.ancho} / ${m.alto}` }}
            className="group relative w-[calc(98*var(--k))] overflow-hidden bg-white shadow-tarjeta"
          >
            <p className="absolute inset-0 hidden place-content-center p-6 text-center text-subencabezado text-black group-data-fallo:grid">
              No se pudo mostrar esta hoja.
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function Centro({
  titulo,
  icono,
  children,
  ...resto
}: {
  titulo: string;
  icono?: NombreIcono;
  children: React.ReactNode;
  role: "status" | "alert";
  style?: React.CSSProperties;
}) {
  return (
    <div
      {...resto}
      className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 pt-[90px] pb-6 text-center"
    >
      {icono ? <Icono nombre={icono} tamano={34} className="text-texto-secundario" /> : null}
      <p className="text-titulo-3 text-texto">{titulo}</p>
      {children}
    </div>
  );
}

const PARA_VER_EL_NOMBRE = 450;

/** Solo el ícono; el nombre lo dice el lector de pantalla, el cursor y, con el dedo, mantener el toque. */
function BotonDeBarra({
  etiqueta,
  icono,
  alTocar,
  apagado = false,
  ocupado = false,
  nombreAl = "derecha",
  className,
}: {
  etiqueta: string;
  icono: NombreIcono;
  alTocar: () => void;
  apagado?: boolean;
  ocupado?: boolean;
  /** De qué lado se alinea el nombre, para que no se salga de la pantalla; «arriba», en la barra de abajo. */
  nombreAl?: "izquierda" | "derecha" | "arriba";
  className?: string;
}) {
  const quieto = apagado || ocupado;
  const [conNombre, setConNombre] = useState(false);
  const espera = useRef(0);
  useEffect(() => () => window.clearTimeout(espera.current), []);
  const soltar = () => {
    window.clearTimeout(espera.current);
    setConNombre(false);
  };
  // Quien mantuvo el toque solo quería leer el nombre: al soltar no se hace nada.
  const toque = toqueDirecto(quieto || conNombre ? undefined : alTocar);
  return (
    <button
      type="button"
      aria-label={etiqueta}
      title={etiqueta}
      aria-disabled={quieto || undefined}
      aria-busy={ocupado || undefined}
      onClick={toque.onClick}
      onTouchStart={() => {
        window.clearTimeout(espera.current);
        espera.current = window.setTimeout(() => setConNombre(true), PARA_VER_EL_NOMBRE);
      }}
      onTouchEnd={(e) => {
        toque.onTouchEnd(e);
        soltar();
      }}
      onTouchCancel={soltar}
      onContextMenu={(e) => conNombre && e.preventDefault()}
      className={clases(
        "boton-resorte relative touch-manipulation select-none [-webkit-touch-callout:none] inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-relleno text-texto after:absolute after:-inset-0.5 after:content-[''] aria-disabled:opacity-40",
        className,
      )}
    >
      {ocupado ? <IndicadorActividad /> : <Icono nombre={icono} tamano={18} grosor={2.3} />}
      {conNombre ? (
        <span
          aria-hidden
          data-nombre-del-boton=""
          className={clases(
            "vidrio vidrio-menu pointer-events-none absolute z-1 rounded-[12px] px-3 py-2 text-pie whitespace-nowrap text-texto shadow-flotante transition-opacity duration-150 starting:opacity-0",
            nombreAl === "arriba" ? "bottom-full left-1/2 mb-2 -translate-x-1/2" : "top-full mt-2",
            nombreAl === "derecha" && "right-0",
            nombreAl === "izquierda" && "left-0",
          )}
        >
          {etiqueta}
        </span>
      ) : null}
    </button>
  );
}

function Flecha({
  etiqueta,
  icono,
  alTocar,
}: {
  etiqueta: string;
  icono: NombreIcono;
  alTocar: (() => void) | null;
}) {
  return (
    <div className={`${VIDRIO} rounded-full shadow-tarjeta`}>
      <BotonDeBarra
        etiqueta={etiqueta}
        icono={icono}
        alTocar={alTocar ?? (() => {})}
        apagado={alTocar === null}
        nombreAl="arriba"
        className="size-11! bg-transparent!"
      />
    </div>
  );
}
