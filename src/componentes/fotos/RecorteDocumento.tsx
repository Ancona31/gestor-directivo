"use client";

/**
 * Paso de recorte después de la foto (docs/decisiones/2026-11-30-fotos-recorte-y-valoraciones.md),
 * ÚNICO para todos los flujos que fotografían un papel o una pantalla: agregar estudio, páginas
 * de un documento, formato de alta voluntaria y la foto de VPO, VPA o electrocardiograma.
 *
 *  - Al abrir propone las esquinas de la hoja (detección local en lienzo, sin IA ni red:
 *    src/lib/archivos/recorte.ts). Si no la encuentra con certeza, arrancan en un margen.
 *  - Cuatro esquinas arrastrables con el dedo, 1:1 y respetando dónde se tomó (no saltan al
 *    dedo); mientras se arrastra, una lupa muestra la esquina ampliada lejos del dedo. El
 *    escenario no desplaza la página (touch-action: none) y las esquinas no se pueden cruzar.
 *  - "Usar así" (un toque) endereza la perspectiva a resolución de salida y entrega el JPEG
 *    recortado; "Tomar otra" abre la cámara aquí mismo. Con teclado: cada esquina es un botón que
 *    se mueve con las flechas (Mayús: pasos grandes).
 *  - Nada se sube aquí: el flujo que lo usa guarda el recorte (y lo comprime, si no pidió `salida`).
 *
 * Dos modos en la misma pantalla (Ángel, 18 dic: «papel con los cuatro puntos como hoy, estudios
 * con marco recto»):
 *  - «Enderezar hoja»: lo de arriba, tal cual (cuatro puntos, detección, lupa).
 *  - Marco recto: un rectángulo de ángulos rectos, como el recorte de fotos del celular. Se
 *    arrastra para moverlo y se estira desde una esquina o un borde (cuadrícula de tercios
 *    mientras se arrastra); forma Libre o Cuadrado (1:1). Sin lupa ni detección: la hoja se
 *    busca solo al tocar «Enderezar hoja». Con teclado: el marco y cada esquina son botones que
 *    se mueven con las flechas (Mayús: pasos grandes). La geometría es pura (recorte.ts).
 *  Quien llama elige con qué modo abre (`modoInicial`) con `modoDeRecorte` (src/lib/dominio/censo/
 *  recorte-fotos.ts): los documentos en papel, en la hoja; estudios y curación, en el marco.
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
} from "react";
import { Aviso, Boton, Esqueleto } from "@/componentes/ui";
import { useDialogo } from "@/componentes/ui/useDialogo";
import {
  CUADRILATERO_COMPLETO,
  ESQUINAS_MARCO,
  cuadrilateroConMargen,
  esMarcoCompleto,
  estirarMarco,
  marcoCompleto,
  marcoConMargen,
  marcoConTecla,
  marcoCuadrado,
  moverEsquina,
  moverMarco,
  zonaDelMarco,
  type Cuadrilatero,
  type Deteccion,
  type FormaMarco,
  type Lienzo,
  type Marco,
  type Punto,
  type ZonaMarco,
} from "@/lib/archivos/recorte";
import {
  ErrorRecorte,
  aplicarRecorte,
  aplicarRecorteRecto,
  comprimirPara,
  detectarEnVista,
  prepararFoto,
  soltarLienzo,
  type FotoPreparada,
  type Salida,
} from "@/lib/archivos/recortar";
import { cancelPropio } from "@/componentes/ui/cancelar-dialogo";
import type { ModoRecorte } from "@/lib/dominio/censo/recorte-fotos";

const NOMBRES = [
  "superior izquierda",
  "superior derecha",
  "inferior derecha",
  "inferior izquierda",
] as const;
/** Distancia (px de pantalla) a la que el dedo "toma" una esquina. */
const RADIO_TOMA = 48;
/** Lupa: diámetro en px y aumento sobre la vista en pantalla. */
const LUPA = 116;
const AUMENTO = 3;
/** Espacio alrededor de la foto para poder tomar una esquina pegada al borde. */
const HOLGURA = 22;
/** Marco recto (px de pantalla): radio para tomar una esquina, franja de un borde, lado mínimo. */
const RADIO_ESQUINA_MARCO = 32;
const FRANJA_BORDE_MARCO = 22;
const LADO_MINIMO_MARCO = 56;
const CURSOR_ZONA: Record<ZonaMarco, string> = {
  mover: "move",
  no: "nwse-resize",
  se: "nwse-resize",
  ne: "nesw-resize",
  so: "nesw-resize",
  n: "ns-resize",
  s: "ns-resize",
  e: "ew-resize",
  o: "ew-resize",
};

/** Con qué abre: el marco recto (estudios de imagen) o los cuatro puntos de la hoja (papel). */
export type { ModoRecorte };

export interface PropsRecorte {
  /** La foto recién tomada o elegida; con foto, el paso está abierto. */
  foto: Blob | null;
  /** Recibe el JPEG ya recortado y enderezado (o la foto tal cual, si se pidió sin recortar). */
  alUsar: (recortado: Blob) => void | Promise<void>;
  alCancelar: () => void;
  /** Lado mayor del recorte (px): 2000 para estudios, 1600 para páginas de documento. */
  ladoSalida?: number;
  /**
   * Con qué se guarda. Si se dice, `alUsar` recibe la foto ya comprimida para guardarse (una sola
   * compresión por hoja); si no, el recorte en calidad alta, para que lo comprima quien lo usa.
   */
  salida?: Salida;
  /** Qué se fotografió, para el título ("Recortar la VPA"). */
  titulo?: string;
  /**
   * Con qué modo abre: "hoja" (por omisión: cuatro puntos con la hoja detectada al abrir, para
   * documentos en papel) o "marco" (marco recto, para estudios de imagen; la hoja se busca solo
   * si tocan «Enderezar hoja»).
   */
  modoInicial?: ModoRecorte;
}

type Fase =
  | { tipo: "preparando" }
  | { tipo: "listo"; foto: FotoPreparada }
  | { tipo: "error"; texto: string };

export function RecorteDocumento({
  foto,
  alUsar,
  alCancelar,
  ladoSalida = 2000,
  salida,
  titulo = "Recortar",
  modoInicial = "hoja",
}: PropsRecorte) {
  const abierto = foto !== null;
  const { ref, alTeclear } = useDialogo(abierto);
  const idTitulo = useId();
  const idAyuda = useId();
  // La foto vigente: la que llegó o la de "Tomar otra" (se toma aquí mismo).
  const [otra, setOtra] = useState<{ de: Blob; foto: Blob } | null>(null);
  const actual = otra && otra.de === foto ? otra.foto : foto;
  const [fase, setFase] = useState<Fase>({ tipo: "preparando" });
  const [esquinas, setEsquinas] = useState<Cuadrilatero>(cuadrilateroConMargen());
  const [aplicando, setAplicando] = useState(false);
  const [errorAplicar, setErrorAplicar] = useState<string | null>(null);
  const [arrastre, setArrastre] = useState<number | null>(null);
  const camara = useRef<HTMLInputElement>(null);
  // Modo y marco recto. El marco va en píxeles de la foto orientada completa (así «Cuadrado» es
  // 1:1 en la foto de verdad); null = el de arranque (margen de siempre).
  const [modo, setModo] = useState<ModoRecorte>(modoInicial);
  const [forma, setForma] = useState<FormaMarco>("libre");
  const [marcoElegido, setMarcoElegido] = useState<Marco | null>(null);
  const [marcoPrevio, setMarcoPrevio] = useState<Marco | null>(null);
  const [arrastrandoMarco, setArrastrandoMarco] = useState(false);
  // La hoja propuesta: al preparar (papel) o al tocar «Enderezar hoja» (marco).
  const [deteccion, setDeteccion] = useState<Deteccion | null>(null);
  // Cada foto que llega de quien llama abre con su modo; «Tomar otra» conserva el que se eligió.
  const [abiertaCon, setAbiertaCon] = useState<Blob | null>(null);
  if (foto !== abiertaCon) {
    setAbiertaCon(foto);
    setModo(modoInicial);
    setForma("libre");
  }
  // La detección al preparar: la de siempre en la hoja; en el marco, solo si se pide.
  const detectarAlPreparar = useRef(modo === "hoja");
  useEffect(() => {
    detectarAlPreparar.current = modo === "hoja";
  }, [modo]);

  // Preparar la foto (vista y detección) cada vez que cambia.
  const [preparadaDe, setPreparadaDe] = useState<Blob | null>(null);
  if (actual !== preparadaDe) {
    setPreparadaDe(actual);
    setFase({ tipo: "preparando" });
    setErrorAplicar(null);
    setArrastre(null);
    setArrastrandoMarco(false);
    setDeteccion(null);
    setMarcoElegido(null);
    setMarcoPrevio(null);
  }
  useEffect(() => {
    if (!actual) return;
    let vigente = true;
    let lista: FotoPreparada | null = null;
    prepararFoto(actual, { detectar: detectarAlPreparar.current }).then(
      (f) => {
        if (!vigente) {
          soltarLienzo(f.vista);
          return;
        }
        lista = f;
        if (f.deteccion) {
          setDeteccion(f.deteccion);
          setEsquinas(f.deteccion.esquinas);
        }
        setFase({ tipo: "listo", foto: f });
      },
      (e) => {
        if (!vigente) return;
        const codigo = e instanceof ErrorRecorte ? e.codigo : "decodificar";
        setFase({
          tipo: "error",
          texto: `No se pudo abrir la foto para recortarla. Tómala de nuevo. (ref.: recorte · ${codigo})`,
        });
      },
    );
    return () => {
      vigente = false;
      if (lista) soltarLienzo(lista.vista);
    };
  }, [actual]);

  // ── Escenario: la foto ajustada (contain) al espacio disponible ───────────────
  const escenario = useRef<HTMLDivElement>(null);
  const caja = useRef<HTMLDivElement>(null);
  const lienzoVista = useRef<HTMLDivElement>(null);
  const [espacio, setEspacio] = useState({ ancho: 0, alto: 0 });
  useLayoutEffect(() => {
    const el = escenario.current;
    if (!el || !abierto) return;
    const medir = () => setEspacio({ ancho: el.clientWidth, alto: el.clientHeight });
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [abierto, fase.tipo]);
  const preparada = fase.tipo === "listo" ? fase.foto : null;
  const medida = (() => {
    if (!preparada || espacio.ancho === 0) return null;
    const w = espacio.ancho - 2 * HOLGURA;
    const h = espacio.alto - 2 * HOLGURA;
    const e = Math.min(w / preparada.ancho, h / preparada.alto);
    return { ancho: Math.max(1, preparada.ancho * e), alto: Math.max(1, preparada.alto * e) };
  })();

  // Marco recto en píxeles de la foto; `porPx`: píxeles de la foto por px de pantalla.
  const lienzoFoto: Lienzo | null = preparada
    ? { ancho: preparada.ancho, alto: preparada.alto }
    : null;
  const porPx = preparada && medida ? preparada.ancho / medida.ancho : 1;
  const minimoMarco = LADO_MINIMO_MARCO * porPx;
  const marcoDeArranque = (l: Lienzo, f: FormaMarco) =>
    f === "cuadrado" ? marcoCuadrado(marcoConMargen(l), l, minimoMarco) : marcoConMargen(l);
  const marco: Marco | null = lienzoFoto
    ? (marcoElegido ?? marcoDeArranque(lienzoFoto, forma))
    : null;

  const hayMedida = medida !== null;
  useEffect(() => {
    const destino = lienzoVista.current;
    const v = preparada?.vista;
    if (!destino || !v || !hayMedida) return;
    destino.replaceChildren(v);
    return () => destino.replaceChildren();
  }, [preparada, hayMedida]);

  // ── Arrastre ──────────────────────────────────────────────────────────────────
  const toma = useRef<{ i: number; id: number; dx: number; dy: number } | null>(null);
  // Marco: de dónde se tomó, el punto (px de la foto) y el marco en ese momento.
  const tomaMarco = useRef<{
    zona: ZonaMarco;
    id: number;
    inicio: Punto;
    inicial: Marco;
  } | null>(null);
  const lupa = useRef<HTMLCanvasElement>(null);
  const [ladoLupa, setLadoLupa] = useState<"izquierda" | "derecha">("derecha");

  const pintarLupa = useCallback(
    (q: Cuadrilatero, i: number) => {
      const c = lupa.current;
      const v = preparada?.vista;
      if (!c || !v || !medida) return;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      if (c.width !== LUPA * dpr) {
        c.width = LUPA * dpr;
        c.height = LUPA * dpr;
      }
      const ctx = c.getContext("2d");
      if (!ctx) return;
      const p = q[i];
      // Región de la vista (en sus píxeles) que cabe en la lupa con el aumento.
      const pxPorCss = v.width / medida.ancho;
      const lado = (LUPA / AUMENTO) * pxPorCss;
      const cx = p.x * v.width;
      const cy = p.y * v.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, c.width, c.height);
      const k = c.width / lado;
      ctx.setTransform(k, 0, 0, k, -(cx - lado / 2) * k, -(cy - lado / 2) * k);
      ctx.drawImage(v, 0, 0);
      // Bordes del cuadrilátero dentro de la lupa.
      ctx.beginPath();
      q.forEach((s, j) => {
        const x = s.x * v.width;
        const y = s.y * v.height;
        if (j === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.lineWidth = (2 * dpr) / k;
      ctx.strokeStyle = "rgb(10 132 255)";
      ctx.stroke();
      // Mira al centro.
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const m = c.width / 2;
      ctx.strokeStyle = "rgba(255,255,255,0.95)";
      ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath();
      ctx.moveTo(m - 9 * dpr, m);
      ctx.lineTo(m + 9 * dpr, m);
      ctx.moveTo(m, m - 9 * dpr);
      ctx.lineTo(m, m + 9 * dpr);
      ctx.stroke();
    },
    [preparada, medida],
  );

  useEffect(() => {
    if (arrastre !== null) pintarLupa(esquinas, arrastre);
  }, [arrastre, esquinas, pintarLupa]);

  function puntoDe(e: { clientX: number; clientY: number }): Punto | null {
    const r = caja.current?.getBoundingClientRect();
    if (!r || r.width === 0) return null;
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  }

  /** El punto del dedo en píxeles de la foto (para el marco). */
  function puntoEnFoto(e: { clientX: number; clientY: number }): Punto | null {
    const p = puntoDe(e);
    if (!p || !lienzoFoto) return null;
    return { x: p.x * lienzoFoto.ancho, y: p.y * lienzoFoto.alto };
  }

  function zonaBajo(p: Punto) {
    if (!marco) return null;
    return zonaDelMarco(marco, p, {
      radioEsquina: RADIO_ESQUINA_MARCO * porPx,
      radioBorde: FRANJA_BORDE_MARCO * porPx,
    });
  }

  function alPresionar(e: PointerEvent<HTMLDivElement>) {
    if (!medida || aplicando || toma.current || tomaMarco.current) return;
    if (modo === "marco") {
      const p = puntoEnFoto(e);
      const zona = p ? zonaBajo(p) : null;
      if (!p || !zona || !marco) return;
      e.preventDefault();
      escenario.current?.setPointerCapture(e.pointerId);
      tomaMarco.current = { zona, id: e.pointerId, inicio: p, inicial: marco };
      setArrastrandoMarco(true);
      return;
    }
    const p = puntoDe(e);
    if (!p) return;
    let mejor = -1;
    let dist = RADIO_TOMA;
    esquinas.forEach((q, i) => {
      const d = Math.hypot((q.x - p.x) * medida.ancho, (q.y - p.y) * medida.alto);
      if (d < dist) {
        dist = d;
        mejor = i;
      }
    });
    if (mejor < 0) return;
    e.preventDefault();
    escenario.current?.setPointerCapture(e.pointerId);
    toma.current = {
      i: mejor,
      id: e.pointerId,
      dx: esquinas[mejor].x - p.x,
      dy: esquinas[mejor].y - p.y,
    };
    setLadoLupa(esquinas[mejor].x > 0.5 ? "izquierda" : "derecha");
    setArrastre(mejor);
  }

  function alMover(e: PointerEvent<HTMLDivElement>) {
    const tm = tomaMarco.current;
    if (modo === "marco" && lienzoFoto) {
      const p = puntoEnFoto(e);
      if (!p) return;
      if (!tm) {
        // Ratón: el cursor dice qué hará el arrastre (mover o estirar).
        if (e.pointerType === "mouse" && escenario.current) {
          const z = zonaBajo(p);
          escenario.current.style.cursor = z ? CURSOR_ZONA[z] : "";
        }
        return;
      }
      if (tm.id !== e.pointerId) return;
      e.preventDefault();
      const dx = p.x - tm.inicio.x;
      const dy = p.y - tm.inicio.y;
      setMarcoElegido(
        tm.zona === "mover"
          ? moverMarco(tm.inicial, dx, dy, lienzoFoto)
          : estirarMarco(tm.inicial, tm.zona, dx, dy, lienzoFoto, { forma, minimo: minimoMarco }),
      );
      setMarcoPrevio(null);
      return;
    }
    const t = toma.current;
    if (!t || t.id !== e.pointerId) return;
    const p = puntoDe(e);
    if (!p) return;
    e.preventDefault();
    setEsquinas((q) => moverEsquina(q, t.i, { x: p.x + t.dx, y: p.y + t.dy }));
  }

  function alSoltar(e: PointerEvent<HTMLDivElement>) {
    const tm = tomaMarco.current;
    if (tm && tm.id === e.pointerId) {
      tomaMarco.current = null;
      setArrastrandoMarco(false);
      return;
    }
    const t = toma.current;
    if (!t || t.id !== e.pointerId) return;
    toma.current = null;
    setArrastre(null);
  }

  function alTeclaEsquina(i: number, e: KeyboardEvent<HTMLButtonElement>) {
    const paso = e.shiftKey ? 0.02 : 0.004;
    const d: Record<string, Punto> = {
      ArrowLeft: { x: -paso, y: 0 },
      ArrowRight: { x: paso, y: 0 },
      ArrowUp: { x: 0, y: -paso },
      ArrowDown: { x: 0, y: paso },
    };
    const m = d[e.key];
    if (!m) return;
    e.preventDefault();
    setEsquinas((q) => moverEsquina(q, i, { x: q[i].x + m.x, y: q[i].y + m.y }));
  }

  function alTeclaMarco(
    objetivo: "mover" | (typeof ESQUINAS_MARCO)[number],
    e: KeyboardEvent<HTMLButtonElement>,
  ) {
    if (!marco || !lienzoFoto) return;
    const paso = (e.shiftKey ? 0.02 : 0.004) * Math.max(lienzoFoto.ancho, lienzoFoto.alto);
    const nuevo = marcoConTecla(marco, objetivo, e.key, paso, lienzoFoto, {
      forma,
      minimo: minimoMarco,
    });
    if (!nuevo) return;
    e.preventDefault();
    setMarcoElegido(nuevo);
    setMarcoPrevio(null);
  }

  // ── Acciones ──────────────────────────────────────────────────────────────────
  const completaHoja = esquinas.every(
    (p, i) => p.x === CUADRILATERO_COMPLETO[i].x && p.y === CUADRILATERO_COMPLETO[i].y,
  );
  const completoMarco = marco && lienzoFoto ? esMarcoCompleto(marco, lienzoFoto) : false;
  const completa = modo === "marco" ? completoMarco : completaHoja;

  /** «Toda la foto» ↔ «Restablecer» (marco) o «Ajustar a la hoja» (hoja, como siempre). */
  function alternarToda() {
    if (modo === "hoja") {
      setEsquinas(completa && deteccion ? deteccion.esquinas : CUADRILATERO_COMPLETO);
      return;
    }
    if (!marco || !lienzoFoto) return;
    if (completa) {
      setMarcoElegido(marcoPrevio ?? marcoDeArranque(lienzoFoto, forma));
      setMarcoPrevio(null);
    } else {
      // Una foto entera casi nunca es cuadrada: pasa a Libre.
      setMarcoPrevio(marco);
      setForma("libre");
      setMarcoElegido(marcoCompleto(lienzoFoto));
    }
  }

  /** Libre o Cuadrado; desde la hoja, también regresa al marco. */
  function ponerForma(f: FormaMarco) {
    setModo("marco");
    setForma(f);
    if (f === "cuadrado" && marco && lienzoFoto) {
      setMarcoElegido(marcoCuadrado(marco, lienzoFoto, minimoMarco));
      setMarcoPrevio(null);
    }
  }

  /** «Enderezar hoja» (busca la hoja la primera vez) ↔ «Volver al marco». */
  function alternarModo() {
    if (modo === "hoja") {
      setModo("marco");
      return;
    }
    if (!preparada) return;
    if (!deteccion) {
      let d: Deteccion;
      try {
        d = detectarEnVista(preparada.vista);
      } catch {
        d = { esquinas: cuadrilateroConMargen(), confiable: false, motivo: "lienzo" };
      }
      setDeteccion(d);
      setEsquinas(d.esquinas);
    }
    setModo("hoja");
  }

  async function usar(sinRecortar = false) {
    if (!actual || !preparada) return;
    setAplicando(true);
    setErrorAplicar(null);
    try {
      const blob = sinRecortar
        ? salida
          ? await comprimirPara(actual, ladoSalida, salida)
          : actual
        : modo === "marco" && marco && lienzoFoto
          ? await aplicarRecorteRecto(actual, marco, lienzoFoto, ladoSalida, salida)
          : await aplicarRecorte(actual, esquinas, ladoSalida, salida);
      await alUsar(blob);
    } catch (e) {
      const codigo = e instanceof ErrorRecorte ? e.codigo : "aplicar";
      setErrorAplicar(
        `No se pudo recortar la foto. Tu foto se conserva: intenta de nuevo o úsala sin recortar. (ref.: recorte · ${codigo})`,
      );
    } finally {
      setAplicando(false);
    }
  }

  function elegirOtra(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f && foto && f.type.startsWith("image/")) setOtra({ de: foto, foto: f });
  }

  const confiable = deteccion?.confiable ?? false;
  const ayuda =
    modo === "marco"
      ? !preparada
        ? "Abriendo la foto…"
        : completa
          ? "Se usará la foto completa."
          : `Arrastra ${forma === "cuadrado" ? "el cuadro" : "el marco"} para moverlo; estíralo desde una esquina o un borde.`
      : !preparada
        ? "Buscando la hoja…"
        : completa
          ? "Se usará la foto completa."
          : confiable
            ? "Se encontró la hoja. Ajusta las esquinas si hace falta."
            : "No se encontró la hoja con certeza: lleva cada esquina al borde del documento.";

  // Marco en px de pantalla (dentro de la caja de la foto).
  const marcoPx =
    marco && medida && lienzoFoto
      ? {
          x: (marco.x / lienzoFoto.ancho) * medida.ancho,
          y: (marco.y / lienzoFoto.alto) * medida.alto,
          ancho: (marco.ancho / lienzoFoto.ancho) * medida.ancho,
          alto: (marco.alto / lienzoFoto.alto) * medida.alto,
        }
      : null;

  const ruta = medida
    ? (() => {
        const pts = esquinas.map((p) => `${p.x * medida.ancho},${p.y * medida.alto}`);
        return {
          velo: `M0 0H${medida.ancho}V${medida.alto}H0Z M${pts.join(" L")}Z`,
          borde: `M${pts.join(" L")}Z`,
        };
      })()
    : null;

  return (
    <dialog
      ref={ref}
      aria-labelledby={idTitulo}
      aria-describedby={idAyuda}
      onKeyDown={alTeclear}
      onCancel={(e) => {
        if (!cancelPropio(e)) return;
        e.preventDefault();
        if (!aplicando) alCancelar();
      }}
      data-recorte=""
      data-modo-recorte={modo}
      // Los gestos de aquí no llegan a la hoja o el embudo de atrás (que se cierran arrastrando).
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      className="fixed inset-0 m-0 hidden h-dvh max-h-none w-full max-w-none flex-col open:flex overflow-hidden overscroll-none bg-fondo p-0 text-texto backdrop:bg-black/60"
    >
      <input
        ref={camara}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-entrada="recorte-otra"
        onChange={elegirOtra}
      />
      <header className="flex shrink-0 items-center gap-2 px-2 pt-[max(0.5rem,var(--zona-superior))] pb-1">
        <Boton variante="plano" tamano="compacto" onClick={alCancelar} disabled={aplicando}>
          Cancelar
        </Boton>
        <h2 id={idTitulo} className="flex-1 truncate text-center text-encabezado font-semibold">
          {titulo}
        </h2>
        <Boton
          variante="plano"
          tamano="compacto"
          disabled={!preparada || aplicando}
          onClick={alternarToda}
        >
          {!completa
            ? "Toda la foto"
            : modo === "hoja" && confiable
              ? "Ajustar a la hoja"
              : "Restablecer"}
        </Boton>
      </header>

      <div
        ref={escenario}
        data-escenario-recorte=""
        onPointerDown={alPresionar}
        onPointerMove={alMover}
        onPointerUp={alSoltar}
        onPointerCancel={alSoltar}
        onLostPointerCapture={alSoltar}
        className="relative mx-2 min-h-0 flex-1 touch-none overflow-hidden rounded-[1.25rem] bg-black select-none [-webkit-touch-callout:none] [-webkit-user-select:none]"
      >
        {fase.tipo === "error" ? (
          <div className="absolute inset-0 grid place-items-center p-4">
            <Aviso tono="error" anunciar="urgente">
              {fase.texto}
            </Aviso>
          </div>
        ) : !preparada || !medida ? (
          <div className="absolute inset-0 grid place-items-center p-6">
            <Esqueleto
              forma="bloque"
              className="h-3/4 w-3/4 opacity-40"
              etiqueta={modo === "marco" ? "Abriendo la foto" : "Buscando la hoja"}
            />
          </div>
        ) : (
          <div
            ref={caja}
            className="absolute"
            style={{
              width: medida.ancho,
              height: medida.alto,
              left: (espacio.ancho - medida.ancho) / 2,
              top: (espacio.alto - medida.alto) / 2,
            }}
          >
            <div ref={lienzoVista} className="absolute inset-0" />
            {modo === "marco" && marcoPx ? (
              <MarcoRecto
                m={marcoPx}
                medida={medida}
                tercios={arrastrandoMarco}
                cuadrado={forma === "cuadrado"}
                idAyuda={idAyuda}
                alTecla={alTeclaMarco}
              />
            ) : null}
            {modo === "hoja" && ruta ? (
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-visible"
                width={medida.ancho}
                height={medida.alto}
              >
                <path d={ruta.velo} fillRule="evenodd" fill="rgb(0 0 0 / 0.5)" />
                <path
                  d={ruta.borde}
                  fill="none"
                  stroke="var(--color-acento-solido)"
                  strokeWidth={2}
                  strokeLinejoin="round"
                />
              </svg>
            ) : null}
            {(modo === "hoja" ? esquinas : []).map((p, i) => (
              <button
                key={NOMBRES[i]}
                type="button"
                data-esquina={i}
                aria-label={`Esquina ${NOMBRES[i]}`}
                aria-describedby={idAyuda}
                onKeyDown={(e) => alTeclaEsquina(i, e)}
                className="absolute -mt-[22px] -ml-[22px] grid size-11 place-items-center rounded-full"
                style={{ left: p.x * medida.ancho, top: p.y * medida.alto }}
              >
                <span
                  aria-hidden="true"
                  className={
                    "block rounded-full border-[2.5px] border-acento-solido bg-white shadow-[0_1px_4px_rgb(0_0_0/0.45)] transition-[width,height] duration-(--duracion-rapida) " +
                    (arrastre === i ? "size-7" : "size-5")
                  }
                />
              </button>
            ))}
          </div>
        )}
        {arrastre !== null && preparada ? (
          <canvas
            ref={lupa}
            aria-hidden="true"
            data-lupa=""
            className="pointer-events-none absolute top-3 rounded-full border-2 border-white shadow-[0_4px_16px_rgb(0_0_0/0.5)]"
            style={{
              width: LUPA,
              height: LUPA,
              [ladoLupa === "izquierda" ? "left" : "right"]: 12,
            }}
          />
        ) : null}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-3">
        <div
          role="group"
          aria-label="Forma del recorte"
          data-forma-recorte=""
          className={
            "grid h-[34px] shrink-0 grid-cols-2 rounded-[10px] bg-relleno p-[2px] select-none transition-opacity duration-(--duracion-rapida) " +
            (modo === "hoja" ? "opacity-55" : "")
          }
        >
          {(
            [
              ["libre", "Libre"],
              ["cuadrado", "Cuadrado"],
            ] as const
          ).map(([valor, texto]) => {
            const marcada = modo === "marco" && forma === valor;
            return (
              <button
                key={valor}
                type="button"
                aria-pressed={marcada}
                disabled={!preparada || aplicando}
                onClick={() => ponerForma(valor)}
                className={
                  "relative min-w-0 rounded-[8px] px-3.5 text-[0.875rem] tracking-[-0.01em] whitespace-nowrap text-texto transition-[background-color,box-shadow] duration-(--duracion-rapida) disabled:cursor-not-allowed " +
                  // Área táctil de 44 px aunque el dibujo mida 30.
                  "after:absolute after:inset-x-0 after:-inset-y-[7px] after:content-[''] focus-visible:outline-2 focus-visible:outline-foco " +
                  (marcada
                    ? "bg-superficie font-semibold shadow-[0_3px_8px_var(--sombra-1),0_0_0_0.5px_var(--vidrio-canto)] dark:bg-[#636366]"
                    : "font-medium active:opacity-60")
                }
              >
                {texto}
              </button>
            );
          })}
        </div>
        <Boton
          variante="tintado"
          tamano="compacto"
          className="min-w-0"
          data-alternar-modo=""
          disabled={!preparada || aplicando}
          onClick={alternarModo}
        >
          {modo === "marco" ? (
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              className="size-[17px] shrink-0 max-[379px]:hidden"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.9}
              strokeLinejoin="round"
              strokeLinecap="round"
            >
              <path d="M6 4.5 18.5 6 20 19.5 4 18Z" />
              <circle cx="6" cy="4.5" r="1.6" fill="currentColor" />
              <circle cx="18.5" cy="6" r="1.6" fill="currentColor" />
              <circle cx="20" cy="19.5" r="1.6" fill="currentColor" />
              <circle cx="4" cy="18" r="1.6" fill="currentColor" />
            </svg>
          ) : null}
          {modo === "marco" ? "Enderezar hoja" : "Volver al marco"}
        </Boton>
      </div>

      <footer className="flex shrink-0 flex-col gap-2.5 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {/* Siempre dos renglones: si el texto cambiara de alto al tocar «Enderezar hoja», la foto
            cambiaría de tamaño bajo el dedo justo al ir a tomar una esquina. */}
        <p
          id={idAyuda}
          className="min-h-[calc(2*var(--text-pie--line-height))] text-center text-pie text-texto-secundario"
          aria-live="polite"
        >
          {ayuda}
        </p>
        {errorAplicar ? (
          <Aviso
            tono="atencion"
            anunciar="urgente"
            accion={
              <Boton variante="tintado" tamano="compacto" onClick={() => void usar(true)}>
                Usar sin recortar
              </Boton>
            }
          >
            {errorAplicar}
          </Aviso>
        ) : null}
        <Boton
          ancho="completo"
          tamano="grande"
          onClick={() => void usar()}
          disabled={!preparada}
          cargando={aplicando}
          textoCargando="Recortando…"
        >
          Usar así
        </Boton>
        <Boton
          variante="gris"
          ancho="completo"
          icono="camara"
          disabled={aplicando}
          onClick={() => camara.current?.click()}
        >
          Tomar otra
        </Boton>
      </footer>
    </dialog>
  );
}

const NOMBRES_MARCO = [
  "Esquina superior izquierda del marco",
  "Esquina superior derecha del marco",
  "Esquina inferior derecha del marco",
  "Esquina inferior izquierda del marco",
] as const;

/**
 * El marco recto dibujado (px de pantalla, dentro de la caja de la foto): velo fuera, borde
 * blanco, esquinas en L y marcas a la mitad de cada borde; tercios solo mientras se arrastra. El
 * marco y sus esquinas son botones para el teclado; los gestos los maneja el escenario.
 */
function MarcoRecto({
  m,
  medida,
  tercios,
  cuadrado,
  idAyuda,
  alTecla,
}: {
  m: { x: number; y: number; ancho: number; alto: number };
  medida: { ancho: number; alto: number };
  tercios: boolean;
  cuadrado: boolean;
  idAyuda: string;
  alTecla: (
    objetivo: "mover" | (typeof ESQUINAS_MARCO)[number],
    e: KeyboardEvent<HTMLButtonElement>,
  ) => void;
}) {
  const { x, y, ancho: w, alto: h } = m;
  const grueso = 4;
  const o = grueso / 2;
  const L = Math.min(22, w / 3, h / 3);
  const B = Math.min(18, w / 4, h / 4);
  const puntas = [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
  return (
    <>
      <svg
        aria-hidden="true"
        data-marco-recto=""
        className="pointer-events-none absolute inset-0 overflow-visible"
        width={medida.ancho}
        height={medida.alto}
      >
        <path
          d={`M0 0H${medida.ancho}V${medida.alto}H0Z M${x} ${y}h${w}v${h}h${-w}Z`}
          fillRule="evenodd"
          fill="rgb(0 0 0 / 0.5)"
        />
        {tercios
          ? [1, 2].map((k) => (
              <g key={k} stroke="rgb(255 255 255 / 0.6)" strokeWidth={1}>
                <line x1={x + (w * k) / 3} y1={y} x2={x + (w * k) / 3} y2={y + h} />
                <line x1={x} y1={y + (h * k) / 3} x2={x + w} y2={y + (h * k) / 3} />
              </g>
            ))
          : null}
        <rect x={x} y={y} width={w} height={h} fill="none" stroke="#fff" strokeWidth={1.5} />
        <path
          d={[
            `M${x - o} ${y + L}V${y - o}H${x + L}`,
            `M${x + w - L} ${y - o}H${x + w + o}V${y + L}`,
            `M${x + w + o} ${y + h - L}V${y + h + o}H${x + w - L}`,
            `M${x + L} ${y + h + o}H${x - o}V${y + h - L}`,
          ].join(" ")}
          fill="none"
          stroke="#fff"
          strokeWidth={grueso}
          strokeLinecap="square"
        />
        {B > 6 ? (
          <path
            d={`M${x + w / 2 - B / 2} ${y - o}h${B} M${x + w / 2 - B / 2} ${y + h + o}h${B} M${x - o} ${y + h / 2 - B / 2}v${B} M${x + w + o} ${y + h / 2 - B / 2}v${B}`}
            stroke="#fff"
            strokeWidth={grueso}
            strokeLinecap="round"
          />
        ) : null}
      </svg>
      <button
        type="button"
        data-marco=""
        aria-label={cuadrado ? "Cuadro de recorte" : "Marco de recorte"}
        aria-describedby={idAyuda}
        onKeyDown={(e) => alTecla("mover", e)}
        className="absolute rounded-[2px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foco"
        style={{ left: x, top: y, width: w, height: h }}
      />
      {puntas.map((p, i) => (
        <button
          key={NOMBRES_MARCO[i]}
          type="button"
          data-esquina-marco={i}
          aria-label={NOMBRES_MARCO[i]}
          aria-describedby={idAyuda}
          onKeyDown={(e) => alTecla(ESQUINAS_MARCO[i], e)}
          className="absolute -mt-[22px] -ml-[22px] size-11 rounded-full focus-visible:outline-2 focus-visible:outline-foco"
          style={{ left: p.x, top: p.y }}
        />
      ))}
    </>
  );
}
