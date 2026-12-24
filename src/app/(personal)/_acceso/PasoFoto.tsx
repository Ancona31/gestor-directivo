"use client";

/**
 * Paso «Tu foto» del primer ingreso, de la transición y de «Mi acceso › Cambiar foto» (0809; spec
 * docs/especificacion/acceso.md §6; maqueta docs/especificacion/origen/maquetas/acceso.html, sección
 * «Foto de perfil», pasos 1 a 5, con sus textos tal cual).
 *
 *   1. «Tu foto» (residente: obligatoria, sin «Ahora no»).
 *   2. «Tu foto» (médico de base o colegiada: con «Ahora no»).
 *   3. La cámara o la galería del propio teléfono (la del sistema: «Tomar foto» abre la cámara
 *      frontal; en la computadora, el selector de archivos).
 *   4. «Encuadra tu cara»: arrastrar 1:1 (respetando dónde se tomó), pellizcar o la barra para
 *      acercar; en el borde resiste (elástico) y al soltar regresa con resorte; con teclado, flechas
 *      y + / −. «Usar esta foto» recorta a 512 px en el teléfono (sin EXIF) y la guarda.
 *   5. «Foto guardada»: lo pinta el paso siguiente con <FotoGuardada> (la huella, en el primer
 *      ingreso); aquí se avisa con alTerminar({ foto }).
 * Con movimiento reducido no hay resortes ni deslizamientos: los cambios son inmediatos.
 */
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { Avatar, Aviso, Boton, Icono } from "@/componentes/ui";
import {
  RESORTE_INERCIA,
  RESORTE_SUAVE,
  animarResorte,
  elastico,
  prefiereMenosMovimiento,
  proyectar,
  velocidadDeMuestras,
  type AnimacionResorte,
} from "@/componentes/ui/resorte";
import {
  ENCUADRE_INICIAL,
  MARCO_ENCUADRE,
  MENSAJES_FOTO,
  ZOOM_MAXIMO,
  ZOOM_MINIMO,
  acercarHacia,
  escalaEnPantalla,
  holgura,
  limitarEncuadre,
  recortarCirculo,
  tipoDeImagenPorContenido,
  type Dimensiones,
  type Encuadre,
} from "@/lib/acceso/recorte-circulo";
import { iniciales } from "@/lib/dominio/plantilla";
import { guardarMiFoto, type ResultadoFoto } from "@/lib/servidor/acciones-foto";
import { noSabemos } from "@/lib/navegacion/acciones";

export interface PropsPasoFoto {
  /** Nombre de la persona (para las iniciales del círculo). */
  nombre: string;
  /** Su id (para el color estable de las iniciales). */
  semilla?: string;
  /** Residente: no hay «Ahora no» (spec §6.2). */
  obligatoria: boolean;
  /** «primer_ingreso» (pasos 1–4) o «cambiar» (Mi acceso › Cambiar foto). */
  variante?: "primer_ingreso" | "cambiar";
  /** Foto vigente (URL firmada) en «cambiar». */
  fotoActual?: string | null;
  /** Al guardar (foto = URL firmada de la nueva) o con «Ahora no» (foto = null). */
  alTerminar: (resultado: { foto: string | null }) => void;
  /** «Atrás» en la pantalla «Tu foto» (Mi acceso). Sin él no se muestra. */
  alCancelar?: () => void;
  /** Texto del botón de regreso (por omisión «Atrás»; en Mi acceso, «Mi acceso»). */
  volverEtiqueta?: string;
  /** «Quitar foto» en «cambiar» (Mi acceso), solo si hay foto y no es obligatoria. */
  alQuitar?: () => void;
  /** Guarda la foto recortada. Por omisión, la acción del servidor guardarMiFoto. */
  guardar?: (datos: FormData) => Promise<ResultadoFoto>;
}

type Fase =
  | { tipo: "inicio"; direccion: "adelante" | "atras" }
  | { tipo: "abriendo" }
  | { tipo: "encuadre"; archivo: Blob; url: string; dims: Dimensiones };

/** Ícono de «Elegir de mis fotos» (el de la maqueta; no está en el juego de íconos de la app). */
function IconoFotos() {
  return (
    <svg
      viewBox="0 0 24 24"
      width={19}
      height={19}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <circle cx="9" cy="9.5" r="1.8" />
      <path d="M3.5 17l5-5 4 4 3-3 5 5" />
    </svg>
  );
}

function Encabezado({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <h2 className="text-titulo-2 text-balance text-texto">{titulo}</h2>
      {children}
    </div>
  );
}

export function PasoFoto({
  nombre,
  semilla,
  obligatoria,
  variante = "primer_ingreso",
  fotoActual = null,
  alTerminar,
  alCancelar,
  volverEtiqueta = "Atrás",
  alQuitar,
  guardar = guardarMiFoto,
}: PropsPasoFoto) {
  const [fase, setFase] = useState<Fase>({ tipo: "inicio", direccion: "adelante" });
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const encuadre = useRef<Encuadre>(ENCUADRE_INICIAL);
  const camara = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const urlAbierta = useRef<string | null>(null);

  const soltarUrl = useCallback(() => {
    if (urlAbierta.current) URL.revokeObjectURL(urlAbierta.current);
    urlAbierta.current = null;
  }, []);
  useEffect(() => soltarUrl, [soltarUrl]);

  const volver = useCallback(() => {
    soltarUrl();
    setError(null);
    setFase({ tipo: "inicio", direccion: "atras" });
  }, [soltarUrl]);

  async function alElegir(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.currentTarget.files?.[0];
    e.currentTarget.value = "";
    if (!archivo) return;
    setError(null);
    setFase({ tipo: "abriendo" });
    // El tipo por contenido solo sirve para explicar un fallo: si el navegador la abre, se usa
    // (el recorte sale en WebP o JPEG y el servidor lo vuelve a revisar).
    const tipo = tipoDeImagenPorContenido(new Uint8Array(await archivo.slice(0, 32).arrayBuffer()));
    soltarUrl();
    const url = URL.createObjectURL(archivo);
    urlAbierta.current = url;
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      soltarUrl();
      setError(tipo === "heic" ? MENSAJES_FOTO.heic : MENSAJES_FOTO.ilegible);
      setFase({ tipo: "inicio", direccion: "atras" });
      return;
    }
    const dims = { ancho: img.naturalWidth, alto: img.naturalHeight };
    if (Math.min(dims.ancho, dims.alto) < 96) {
      soltarUrl();
      setError(MENSAJES_FOTO.pequena);
      setFase({ tipo: "inicio", direccion: "atras" });
      return;
    }
    encuadre.current = ENCUADRE_INICIAL;
    setFase({ tipo: "encuadre", archivo, url, dims });
  }

  async function usarEsta() {
    if (fase.tipo !== "encuadre" || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      const recorte = await recortarCirculo(fase.archivo, encuadre.current);
      const datos = new FormData();
      datos.set("foto", recorte, recorte.type === "image/webp" ? "foto.webp" : "foto.jpg");
      const r = await guardar(datos).catch(noSabemos);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      soltarUrl();
      alTerminar({ foto: r.url });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : MENSAJES_FOTO.ilegible);
    } finally {
      setGuardando(false);
    }
  }

  const entradas = (
    <>
      {/* La cámara del sistema (frontal) y la galería: nada de cámara propia de la app. */}
      <input
        ref={camara}
        type="file"
        accept="image/*"
        capture="user"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={alElegir}
        data-entrada="camara"
      />
      <input
        ref={galeria}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={alElegir}
        data-entrada="galeria"
      />
    </>
  );

  if (fase.tipo === "encuadre") {
    return (
      <div
        className="flex min-h-full animate-paso-adelante flex-col gap-4"
        data-paso-foto="encuadre"
      >
        {entradas}
        <div>
          <Boton variante="plano" tamano="compacto" icono="flecha-izquierda" onClick={volver}>
            Atrás
          </Boton>
        </div>
        <Encabezado titulo="Encuadra tu cara">
          <p className="text-subencabezado text-pretty text-texto-secundario">
            Arrastra la foto para moverla y usa la barra para acercar.
          </p>
        </Encabezado>
        <EncuadreCirculo
          url={fase.url}
          dims={fase.dims}
          alCambiar={(e) => {
            encuadre.current = e;
          }}
        />
        {error ? (
          <Aviso tono="error" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
        <div className="mt-auto flex flex-col gap-2 pt-2">
          <Boton
            ancho="completo"
            tamano="grande"
            cargando={guardando}
            textoCargando="Guardando…"
            onClick={usarEsta}
          >
            Usar esta foto
          </Boton>
          {/* Como la maqueta: de vuelta a «Tu foto», donde se elige tomar otra o la galería. */}
          <Boton variante="plano" ancho="completo" onClick={volver} disabled={guardando}>
            Elegir otra
          </Boton>
        </div>
      </div>
    );
  }

  const cambiar = variante === "cambiar";
  return (
    <div
      className={
        "flex min-h-full flex-col gap-4 " +
        (fase.tipo === "inicio" && fase.direccion === "atras" ? "animate-paso-atras" : "")
      }
      data-paso-foto="inicio"
    >
      {entradas}
      {alCancelar ? (
        <div>
          <Boton variante="plano" tamano="compacto" icono="flecha-izquierda" onClick={alCancelar}>
            {volverEtiqueta}
          </Boton>
        </div>
      ) : null}
      <div className="flex flex-col items-center gap-2 pt-5 text-center">
        <Avatar
          texto={iniciales(nombre)}
          semilla={semilla}
          tamano="perfil"
          foto={cambiar ? fotoActual : null}
        />
        <h2 className="mt-1 text-titulo-2 text-balance text-texto">
          {cambiar ? "Cambiar foto" : "Tu foto"}
        </h2>
        <p className="text-subencabezado text-pretty text-texto-secundario">
          {cambiar
            ? "Solo la ven quienes ya entraron a la app."
            : obligatoria
              ? "Los residentes necesitan foto para entrar."
              : "Así te reconocen tus compañeros en el pase y en el piso."}
        </p>
      </div>
      {cambiar ? null : (
        <p className="mx-3 text-center text-pie text-pretty text-texto-secundario">
          Solo la ven quienes ya entraron a la app. Puedes cambiarla después en «Mi acceso».
        </p>
      )}
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}
      <div className="mt-auto flex flex-col gap-2 pt-2">
        <Boton
          ancho="completo"
          tamano="grande"
          icono="camara"
          cargando={fase.tipo === "abriendo"}
          onClick={() => camara.current?.click()}
        >
          Tomar foto
        </Boton>
        <Boton
          variante="tintado"
          ancho="completo"
          tamano="grande"
          disabled={fase.tipo === "abriendo"}
          onClick={() => galeria.current?.click()}
        >
          <IconoFotos />
          Elegir de mis fotos
        </Boton>
        {obligatoria || cambiar ? null : (
          <Boton variante="plano" ancho="completo" onClick={() => alTerminar({ foto: null })}>
            Ahora no
          </Boton>
        )}
        {cambiar && alQuitar && fotoActual && !obligatoria ? (
          <Boton variante="peligro-tintado" ancho="completo" onClick={alQuitar}>
            Quitar foto
          </Boton>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Paso 5 de la maqueta: la foto ya en su círculo y «Foto guardada». Lo pone arriba el paso que
 * sigue (la huella, en el primer ingreso).
 */
export function FotoGuardada({
  nombre,
  semilla,
  foto,
}: {
  nombre: string;
  semilla?: string;
  foto: string | null;
}) {
  return (
    <div className="flex flex-col items-center gap-2 pt-5 text-center" data-foto-guardada="">
      <Avatar texto={iniciales(nombre)} semilla={semilla} tamano="perfil" foto={foto} />
      <p
        role="status"
        className="flex items-center gap-1 text-subencabezado font-semibold text-verde-texto"
      >
        <Icono nombre="cheque" tamano={18} grosor={2.4} />
        Foto guardada
      </p>
    </div>
  );
}

// ── Encuadre ────────────────────────────────────────────────────────────────────

const PASO_TECLA = 10;
const PASO_TECLA_GRANDE = 40;
const PASO_ZOOM_TECLA = 0.1;

interface Puntero {
  x: number;
  y: number;
}

/** Punto del evento respecto al centro de la caja (px de pantalla). */
function centro(ev: { clientX: number; clientY: number }, el: HTMLElement): Puntero {
  const r = el.getBoundingClientRect();
  return { x: ev.clientX - r.left - r.width / 2, y: ev.clientY - r.top - r.height / 2 };
}

/**
 * Caja de 260 px con la foto debajo de un círculo de 220 px. Toda la geometría en
 * src/lib/acceso/recorte-circulo.ts; aquí solo el gesto: 1:1 con el dedo, elástico fuera del borde,
 * inercia y resorte al soltar (X e Y por separado), pellizco hacia los dedos, rueda o trackpad en
 * la computadora, barra de acercar y teclado.
 */
export function EncuadreCirculo({
  url,
  dims,
  inicial = ENCUADRE_INICIAL,
  alCambiar,
}: {
  url: string;
  dims: Dimensiones;
  inicial?: Encuadre;
  alCambiar: (e: Encuadre) => void;
}) {
  const { caja, circulo } = MARCO_ENCUADRE;
  const idAyuda = useId();
  // El aviso al padre no reinicia el gesto aunque el padre pase una función nueva en cada render.
  const avisar = useRef(alCambiar);
  useLayoutEffect(() => {
    avisar.current = alCambiar;
  });
  const img = useRef<HTMLImageElement>(null);
  const cajaRef = useRef<HTMLDivElement>(null);
  const [primero] = useState(() => limitarEncuadre(inicial, dims));
  const actual = useRef<Encuadre>(primero);
  const [zoom, setZoom] = useState(primero.zoom);
  const punteros = useRef(new Map<number, Puntero>());
  const gesto = useRef<{
    inicio: Encuadre;
    ancla: Puntero;
    distancia: number;
    muestrasX: { valor: number; t: number }[];
    muestrasY: { valor: number; t: number }[];
  } | null>(null);
  const animaciones = useRef<AnimacionResorte[]>([]);

  const pintar = useCallback((e: Encuadre) => {
    actual.current = e;
    if (img.current)
      img.current.style.transform = `translate3d(${e.x}px, ${e.y}px, 0) scale(${e.zoom})`;
  }, []);

  const detener = useCallback(() => {
    for (const a of animaciones.current) a.detener();
    animaciones.current = [];
  }, []);

  const fijar = useCallback(
    (e: Encuadre) => {
      const v = limitarEncuadre(e, dims);
      pintar(v);
      setZoom(v.zoom);
      avisar.current(v);
    },
    [dims, pintar],
  );

  useLayoutEffect(() => {
    fijar(actual.current);
    return detener;
  }, [fijar, detener]);

  /** Fuera de la holgura, resistencia progresiva (como iOS). */
  const conElastico = useCallback(
    (e: Encuadre): Encuadre => {
      const h = holgura(dims, e.zoom);
      const eje = (v: number, m: number) =>
        v > m ? m + elastico(v - m, caja) : v < -m ? -m + elastico(v + m, caja) : v;
      return { x: eje(e.x, h.x), y: eje(e.y, h.y), zoom: e.zoom };
    },
    [caja, dims],
  );

  function reiniciarGesto() {
    const lista = [...punteros.current.values()];
    if (lista.length === 0) {
      gesto.current = null;
      return;
    }
    const ancla =
      lista.length === 1
        ? lista[0]
        : { x: (lista[0].x + lista[1].x) / 2, y: (lista[0].y + lista[1].y) / 2 };
    const distancia =
      lista.length >= 2 ? Math.hypot(lista[0].x - lista[1].x, lista[0].y - lista[1].y) : 0;
    gesto.current = {
      inicio: actual.current,
      ancla,
      distancia,
      muestrasX: [],
      muestrasY: [],
    };
  }

  function alBajar(ev: PointerEvent<HTMLDivElement>) {
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    ev.currentTarget.setPointerCapture(ev.pointerId);
    detener();
    punteros.current.set(ev.pointerId, centro(ev, ev.currentTarget));
    reiniciarGesto();
  }

  function alMover(ev: PointerEvent<HTMLDivElement>) {
    if (!punteros.current.has(ev.pointerId) || !gesto.current) return;
    punteros.current.set(ev.pointerId, centro(ev, ev.currentTarget));
    const g = gesto.current;
    const lista = [...punteros.current.values()];
    let siguiente: Encuadre;
    if (lista.length >= 2 && g.distancia > 0) {
      const medio = { x: (lista[0].x + lista[1].x) / 2, y: (lista[0].y + lista[1].y) / 2 };
      const d = Math.hypot(lista[0].x - lista[1].x, lista[0].y - lista[1].y);
      const acercado = acercarHacia(g.inicio, g.inicio.zoom * (d / g.distancia), g.ancla, dims);
      siguiente = {
        x: acercado.x + medio.x - g.ancla.x,
        y: acercado.y + medio.y - g.ancla.y,
        zoom: acercado.zoom,
      };
    } else {
      const p = lista[0];
      siguiente = {
        x: g.inicio.x + p.x - g.ancla.x,
        y: g.inicio.y + p.y - g.ancla.y,
        zoom: g.inicio.zoom,
      };
    }
    const t = ev.timeStamp;
    g.muestrasX.push({ valor: siguiente.x, t });
    g.muestrasY.push({ valor: siguiente.y, t });
    if (g.muestrasX.length > 8) {
      g.muestrasX.shift();
      g.muestrasY.shift();
    }
    const visto = conElastico(siguiente);
    pintar(visto);
    if (visto.zoom !== zoom) setZoom(visto.zoom);
  }

  function alSoltar(ev: PointerEvent<HTMLDivElement>) {
    if (!punteros.current.has(ev.pointerId)) return;
    const g = gesto.current;
    punteros.current.delete(ev.pointerId);
    if (punteros.current.size > 0) {
      // De pellizco a un dedo: sigue desde donde está, sin salto.
      reiniciarGesto();
      return;
    }
    gesto.current = null;
    const ahora = ev.timeStamp;
    const vx = g ? velocidadDeMuestras(g.muestrasX, ahora) : 0;
    const vy = g ? velocidadDeMuestras(g.muestrasY, ahora) : 0;
    asentar(vx, vy);
  }

  /** Lleva la foto a un encuadre válido con resortes independientes en X e Y. */
  function asentar(vx: number, vy: number) {
    const desde = actual.current;
    const destino = limitarEncuadre(
      { x: desde.x + proyectar(vx, 0.99), y: desde.y + proyectar(vy, 0.99), zoom: desde.zoom },
      dims,
    );
    avisar.current(destino);
    if (prefiereMenosMovimiento()) {
      pintar(destino);
      return;
    }
    detener();
    const conInercia = Math.hypot(vx, vy) > 200;
    const parametros = conInercia ? RESORTE_INERCIA : RESORTE_SUAVE;
    const vivo = { x: desde.x, y: desde.y };
    const cuadro = () => pintar({ x: vivo.x, y: vivo.y, zoom: desde.zoom });
    animaciones.current = [
      animarResorte({
        desde: desde.x,
        hasta: destino.x,
        velocidad: vx,
        parametros,
        alCuadro: (v) => {
          vivo.x = v;
          cuadro();
        },
      }),
      animarResorte({
        desde: desde.y,
        hasta: destino.y,
        velocidad: vy,
        parametros,
        alCuadro: (v) => {
          vivo.y = v;
          cuadro();
        },
      }),
    ];
  }

  // Trackpad (pellizco = ctrl + rueda) o rueda del ratón: acerca hacia el puntero. Escucha nativa
  // y no pasiva: la de React es pasiva y no puede impedir que el navegador acerque o desplace la
  // página entera mientras se encuadra.
  useEffect(() => {
    const el = cajaRef.current;
    if (!el) return;
    const alRueda = (ev: globalThis.WheelEvent) => {
      ev.preventDefault();
      const factor = Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.002));
      detener();
      fijar(acercarHacia(actual.current, actual.current.zoom * factor, centro(ev, el), dims));
    };
    el.addEventListener("wheel", alRueda, { passive: false });
    return () => el.removeEventListener("wheel", alRueda);
  }, [detener, fijar, dims]);

  function alTecla(ev: KeyboardEvent<HTMLDivElement>) {
    const paso = ev.shiftKey ? PASO_TECLA_GRANDE : PASO_TECLA;
    const e = actual.current;
    const mapa: Record<string, Encuadre> = {
      ArrowLeft: { ...e, x: e.x - paso },
      ArrowRight: { ...e, x: e.x + paso },
      ArrowUp: { ...e, y: e.y - paso },
      ArrowDown: { ...e, y: e.y + paso },
      "+": acercarHacia(e, e.zoom + PASO_ZOOM_TECLA, { x: 0, y: 0 }, dims),
      "=": acercarHacia(e, e.zoom + PASO_ZOOM_TECLA, { x: 0, y: 0 }, dims),
      "-": acercarHacia(e, e.zoom - PASO_ZOOM_TECLA, { x: 0, y: 0 }, dims),
    };
    const siguiente = mapa[ev.key];
    if (!siguiente) return;
    ev.preventDefault();
    detener();
    fijar(siguiente);
  }

  const s0 = escalaEnPantalla(dims, 1);
  const anchoBase = dims.ancho * s0;
  const altoBase = dims.alto * s0;
  const radio = circulo / 2;

  return (
    <div className="flex flex-col items-center gap-3">
      <div
        ref={cajaRef}
        role="group"
        tabIndex={0}
        aria-label="Arrastra para mover la foto"
        aria-describedby={idAyuda}
        data-encuadre=""
        onPointerDown={alBajar}
        onPointerMove={alMover}
        onPointerUp={alSoltar}
        onPointerCancel={alSoltar}
        onKeyDown={alTecla}
        className="relative cursor-grab touch-none overflow-hidden rounded-[18px] bg-[#111] select-none outline-offset-2 active:cursor-grabbing"
        style={{ width: caja, height: caja }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- foto local (blob:) aún sin subir */}
        <img
          ref={img}
          src={url}
          alt=""
          draggable={false}
          className="pointer-events-none absolute max-w-none origin-center will-change-transform"
          style={{
            width: anchoBase,
            height: altoBase,
            left: (caja - anchoBase) / 2,
            top: (caja - altoBase) / 2,
          }}
        />
        {/* Velo fuera del círculo y su borde (maqueta: .enc-masc). */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: `radial-gradient(circle at 50% 50%, transparent 0 ${radio - 1}px, rgba(0,0,0,.62) ${radio}px)`,
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute rounded-full shadow-[0_0_0_1.5px_rgba(255,255,255,.85)]"
          style={{
            left: (caja - circulo) / 2,
            top: (caja - circulo) / 2,
            width: circulo,
            height: circulo,
          }}
        />
      </div>
      <p id={idAyuda} className="sr-only">
        Con el teclado: flechas para mover, más y menos para acercar.
      </p>
      <label className="flex items-center gap-2.5 text-texto-secundario" style={{ width: caja }}>
        <Icono nombre="menos" tamano={22} />
        <input
          type="range"
          min={ZOOM_MINIMO}
          max={ZOOM_MAXIMO}
          step={0.01}
          value={zoom}
          aria-label="Acercar o alejar"
          className="min-h-toque flex-1 accent-acento-solido"
          onChange={(ev) => {
            detener();
            fijar(
              acercarHacia(actual.current, Number(ev.currentTarget.value), { x: 0, y: 0 }, dims),
            );
          }}
        />
        <Icono nombre="mas" tamano={22} />
      </label>
    </div>
  );
}
