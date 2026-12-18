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
 *  - Nada se sube aquí: el flujo que lo usa comprime el recorte y lo guarda como siempre.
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
  cuadrilateroConMargen,
  moverEsquina,
  type Cuadrilatero,
  type Punto,
} from "@/lib/archivos/recorte";
import {
  ErrorRecorte,
  aplicarRecorte,
  prepararFoto,
  soltarLienzo,
  type FotoPreparada,
} from "@/lib/archivos/recortar";
import { cancelPropio } from "@/componentes/ui/cancelar-dialogo";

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

export interface PropsRecorte {
  /** La foto recién tomada o elegida; con foto, el paso está abierto. */
  foto: Blob | null;
  /** Recibe el JPEG ya recortado y enderezado (o la foto tal cual, si se pidió sin recortar). */
  alUsar: (recortado: Blob) => void | Promise<void>;
  alCancelar: () => void;
  /** Lado mayor del recorte (px): 2000 para estudios, 1600 para páginas de documento. */
  ladoSalida?: number;
  /** Qué se fotografió, para el título ("Recortar la VPA"). */
  titulo?: string;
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
  titulo = "Recortar",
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

  // Preparar la foto (vista y detección) cada vez que cambia.
  const [preparadaDe, setPreparadaDe] = useState<Blob | null>(null);
  if (actual !== preparadaDe) {
    setPreparadaDe(actual);
    setFase({ tipo: "preparando" });
    setErrorAplicar(null);
    setArrastre(null);
  }
  useEffect(() => {
    if (!actual) return;
    let vigente = true;
    let lista: FotoPreparada | null = null;
    prepararFoto(actual).then(
      (f) => {
        if (!vigente) {
          soltarLienzo(f.vista);
          return;
        }
        lista = f;
        setEsquinas(f.deteccion.esquinas);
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

  function alPresionar(e: PointerEvent<HTMLDivElement>) {
    if (!medida || aplicando || toma.current) return;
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
    const t = toma.current;
    if (!t || t.id !== e.pointerId) return;
    const p = puntoDe(e);
    if (!p) return;
    e.preventDefault();
    setEsquinas((q) => moverEsquina(q, t.i, { x: p.x + t.dx, y: p.y + t.dy }));
  }

  function alSoltar(e: PointerEvent<HTMLDivElement>) {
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

  // ── Acciones ──────────────────────────────────────────────────────────────────
  const completa = esquinas.every(
    (p, i) => p.x === CUADRILATERO_COMPLETO[i].x && p.y === CUADRILATERO_COMPLETO[i].y,
  );

  async function usar(sinRecortar = false) {
    if (!actual || !preparada) return;
    setAplicando(true);
    setErrorAplicar(null);
    try {
      const blob = sinRecortar ? actual : await aplicarRecorte(actual, esquinas, ladoSalida);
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

  const confiable = preparada?.deteccion.confiable ?? false;
  const ayuda = !preparada
    ? "Buscando la hoja…"
    : completa
      ? "Se usará la foto completa."
      : confiable
        ? "Se encontró la hoja. Ajusta las esquinas si hace falta."
        : "No se encontró la hoja con certeza: lleva cada esquina al borde del documento.";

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
          onClick={() =>
            setEsquinas(
              completa && preparada ? preparada.deteccion.esquinas : CUADRILATERO_COMPLETO,
            )
          }
        >
          {completa ? (confiable ? "Ajustar a la hoja" : "Restablecer") : "Toda la foto"}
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
              etiqueta="Buscando la hoja"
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
            {ruta ? (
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
            {esquinas.map((p, i) => (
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

      <footer className="flex shrink-0 flex-col gap-2.5 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <p id={idAyuda} className="text-center text-pie text-texto-secundario" aria-live="polite">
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
