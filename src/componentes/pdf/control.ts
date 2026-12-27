/**
 * El desplazamiento, el zoom y el dibujo del lector de PDF. Se lee hacia abajo con el desplazamiento
 * del navegador; ampliar agranda la columna y conserva lo que está bajo los dedos. Solo se dibujan las
 * hojas a la vista y la que sigue: las demás sueltan su lienzo.
 *
 * No conoce React: la posición va directo al DOM; avisa el porcentaje y el número de hoja.
 */
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist/legacy/build/pdf.mjs";
import { resorteDeVarios } from "@/componentes/fotos/zoom/control";
import { elastico } from "@/componentes/ui/resorte";
import {
  desplazarA,
  escalaDeDibujo,
  hayQueRedibujar,
  hojaEn,
  hojasEntre,
  kSinAmpliar,
  ANCHO_HOJA,
  puntoBajo,
  tramosDe,
} from "@/lib/dominio/lector-pdf";
import {
  acotar,
  estaAmpliada,
  pasoDeZoom,
  ZOOM_DOBLE_TOQUE,
  ZOOM_MAXIMO,
  type Medida,
  type Punto,
} from "@/lib/dominio/zoom";

const TOQUE_DOBLE_MS = 320;
/** Lo que se espera sin cambios de tamaño para volver a dibujar con nitidez. */
const REPOSO_MS = 160;

interface Dibujo {
  lienzo: HTMLCanvasElement;
  escala: number;
}

export class ControlLector {
  private rollo: HTMLElement | null = null;
  private columna: HTMLElement | null = null;
  private doc: PDFDocumentProxy | null = null;
  private medidas: readonly Medida[] = [];
  private tramos: { inicio: number; fin: number }[] = [];
  private readonly dibujos = new Map<number, Dibujo>();
  private readonly fallidas = new Set<number>();
  private enCurso: { hoja: number; tarea: RenderTask | null } | null = null;
  private k0 = 1;
  private z = 1;
  private meta = 1;
  private arriba = 0;
  private ancho = 0;
  private actual = 0;
  private bajando = true;
  private ultimoY = 0;
  private cuadro = 0;
  private reposo = 0;
  private ancla: Punto = { x: 0, y: 0 };
  private sobre: Punto = { x: 0, y: 0 };
  private readonly oyentes = new Set<() => void>();
  private readonly resorte = resorteDeVarios((v) => this.poner(v.z));

  // ── Montaje ──
  montar(rollo: HTMLElement, columna: HTMLElement, doc: PDFDocumentProxy, medidas: Medida[]) {
    this.rollo = rollo;
    this.columna = columna;
    this.doc = doc;
    this.medidas = medidas;
    this.tramos = tramosDe(medidas);
    this.z = this.meta = 1;
    const fin = new AbortController();
    const pasivo = { signal: fin.signal, passive: true };
    const activo = { signal: fin.signal, passive: false };
    rollo.addEventListener("scroll", () => this.alDesplazar(), pasivo);
    rollo.addEventListener("wheel", (ev) => this.rueda(ev), activo);
    this.conDosDedos(rollo, pasivo, activo);
    this.conUno(rollo, pasivo);
    this.gestoDeSafari(rollo, activo);
    const mide =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => this.medir());
    mide?.observe(rollo);
    this.medir();
    return () => {
      fin.abort();
      mide?.disconnect();
      this.resorte.detener();
      cancelAnimationFrame(this.cuadro);
      this.cuadro = 0;
      clearTimeout(this.reposo);
      this.enCurso?.tarea?.cancel();
      this.enCurso = null;
      for (const i of [...this.dibujos.keys()]) this.soltar(i);
      this.fallidas.clear();
      this.rollo = this.columna = this.doc = null;
    };
  }

  // ── Lo que se lee ──
  readonly porcentaje = () => Math.round(this.z * 100);
  /** La hoja en la que va, desde 1. */
  readonly hoja = () => this.actual + 1;
  readonly suscribir = (f: () => void) => {
    this.oyentes.add(f);
    return () => {
      this.oyentes.delete(f);
    };
  };
  private avisar() {
    for (const f of this.oyentes) f();
  }

  // ── Órdenes ──
  readonly paso = (direccion: 1 | -1) =>
    this.a(pasoDeZoom(this.resorte.moviendo ? this.meta : this.z, direccion));
  readonly a = (z: number, hacia?: Punto) => {
    const r = this.rollo;
    if (!r) return;
    this.resorte.detener();
    this.fijar(hacia ?? { x: r.clientWidth / 2, y: r.clientHeight / 2 });
    this.meta = acotar(z, 1, ZOOM_MAXIMO);
    this.resorte.ir({ z: this.z }, { z: this.meta }, { respuesta: 0.3 });
  };
  /** + − 0, y las de leer cuando el foco está en un botón. Devuelve si la tecla era suya. */
  readonly tecla = (tecla: string): boolean => {
    const r = this.rollo;
    if (!r) return false;
    const hoja = r.clientHeight * 0.85;
    if (tecla === "+" || tecla === "=") this.paso(1);
    else if (tecla === "-" || tecla === "_") this.paso(-1);
    else if (tecla === "0") this.a(1);
    else if (document.activeElement === r) return false;
    else if (tecla === "ArrowDown") r.scrollBy({ top: 60 });
    else if (tecla === "ArrowUp") r.scrollBy({ top: -60 });
    else if (tecla === "PageDown") r.scrollBy({ top: hoja });
    else if (tecla === "PageUp") r.scrollBy({ top: -hoja });
    else if (tecla === "Home") r.scrollTo({ top: 0 });
    else if (tecla === "End") r.scrollTo({ top: r.scrollHeight });
    else return false;
    return true;
  };

  // ── Tamaño y posición ──
  private get k() {
    return this.k0 * this.z;
  }
  /** Al abrir, al girar el teléfono o al cambiar la ventana: se sigue en el mismo renglón. */
  private medir() {
    const r = this.rollo;
    if (!r || !this.columna || r.clientWidth === 0) return;
    const primera = this.ancho === 0;
    this.sobre = { x: this.ancho / 2, y: this.arriba };
    if (!primera)
      this.ancla = puntoBajo(this.desplazado(), this.sobre, this.ancho, this.arriba, this.k);
    this.ancho = r.clientWidth;
    this.arriba = parseFloat(getComputedStyle(r).paddingTop) || 0;
    this.k0 = kSinAmpliar(this.ancho, this.medidas[0]);
    this.sobre = { x: this.ancho / 2, y: this.arriba };
    if (primera) this.ancla = { x: 50, y: 0 };
    this.poner(this.z);
  }
  private desplazado(): Punto {
    return { x: this.rollo?.scrollLeft ?? 0, y: this.rollo?.scrollTop ?? 0 };
  }
  /** Lo que está bajo `p` se queda ahí mientras cambia el tamaño. */
  private fijar(p: Punto) {
    this.sobre = p;
    this.ancla = puntoBajo(this.desplazado(), p, this.ancho, this.arriba, this.k);
  }
  private poner(z: number) {
    const r = this.rollo;
    if (!r || !this.columna) return;
    const antes = this.porcentaje();
    this.z = z;
    this.columna.style.setProperty("--k", `${this.k.toFixed(4)}px`);
    const d = desplazarA(this.ancla, this.sobre, this.ancho, this.arriba, this.k);
    r.scrollLeft = d.x;
    r.scrollTop = d.y;
    r.toggleAttribute("data-ampliada", estaAmpliada(z));
    if (antes !== this.porcentaje()) this.avisar();
    this.alDesplazar();
    clearTimeout(this.reposo);
    this.reposo = window.setTimeout(() => this.dibujar(), REPOSO_MS);
  }

  // ── Dibujo ──
  private alDesplazar() {
    if (this.cuadro) return;
    this.cuadro = requestAnimationFrame(() => {
      this.cuadro = 0;
      const r = this.rollo;
      if (!r) return;
      if (r.scrollTop !== this.ultimoY) this.bajando = r.scrollTop > this.ultimoY;
      this.ultimoY = r.scrollTop;
      const hoja = hojaEn(
        this.tramos,
        (r.scrollTop + r.clientHeight * 0.36 - this.arriba) / this.k,
      );
      if (hoja !== this.actual) {
        this.actual = hoja;
        this.avisar();
      }
      this.dibujar();
    });
  }
  private visibles(): number[] {
    const r = this.rollo;
    if (!r) return [];
    const desde = (r.scrollTop - this.arriba) / this.k;
    return hojasEntre(this.tramos, desde, desde + r.clientHeight / this.k);
  }
  /** Las que tocan, en orden: a la vista y, después, la que sigue hacia donde se va leyendo. */
  private queTocan(): Map<number, number> {
    const densidad = window.devicePixelRatio || 1;
    const vistas = this.visibles();
    const escala = (i: number, k: number) =>
      escalaDeDibujo(this.medidas[i], ANCHO_HOJA * k, densidad);
    const tocan = new Map<number, number>();
    for (const i of vistas) tocan.set(i, escala(i, this.k));
    const sigue = vistas.length
      ? this.bajando
        ? vistas[vistas.length - 1] + 1
        : vistas[0] - 1
      : this.actual;
    // La que sigue, sin ampliar: se vuelve a dibujar nítida al llegar a ella.
    if (this.medidas[sigue] && !tocan.has(sigue)) tocan.set(sigue, escala(sigue, this.k0));
    return tocan;
  }
  private dibujar() {
    if (!this.doc) return;
    const tocan = this.queTocan();
    for (const i of [...this.dibujos.keys()]) if (!tocan.has(i)) this.soltar(i);
    if (this.enCurso) {
      // Lo que ya no se ve no le quita el turno a lo que sí.
      if (!tocan.has(this.enCurso.hoja)) this.enCurso.tarea?.cancel();
      return;
    }
    // Mientras cambia de tamaño se estira lo dibujado; al detenerse se dibuja nítido.
    const quieto = !this.resorte.moviendo && !this.pellizco;
    const falta =
      [...tocan].find(([i]) => !this.dibujos.has(i) && !this.fallidas.has(i)) ??
      (quieto
        ? [...tocan].find(([i, e]) => {
            const d = this.dibujos.get(i);
            return d && hayQueRedibujar(d.escala, e);
          })
        : undefined);
    if (falta) void this.hacer(...falta);
  }
  private async hacer(i: number, escala: number) {
    const doc = this.doc!;
    const turno: { hoja: number; tarea: RenderTask | null } = { hoja: i, tarea: null };
    this.enCurso = turno;
    const lienzo = document.createElement("canvas");
    let listo = false;
    try {
      const pagina = await doc.getPage(i + 1);
      if (this.enCurso !== turno) return;
      const vista = pagina.getViewport({ scale: escala });
      lienzo.width = Math.max(1, Math.round(vista.width));
      lienzo.height = Math.max(1, Math.round(vista.height));
      lienzo.className = "absolute inset-0 block size-full";
      turno.tarea = pagina.render({ canvas: lienzo, viewport: vista, background: "#ffffff" });
      await turno.tarea.promise;
      pagina.cleanup();
      listo = true;
    } catch (e) {
      // Cancelada: ya no se veía. Lo demás es de esa hoja: se dice en ella y las otras siguen.
      if (this.enCurso === turno && (e as Error)?.name !== "RenderingCancelledException") {
        const previo = this.dibujos.get(i);
        // Si solo falló al volverla nítida, se queda la que había y no se repite a ese tamaño.
        if (previo) previo.escala = escala;
        else {
          this.fallidas.add(i);
          this.caja(i)?.setAttribute("data-fallo", "");
        }
      }
    }
    if (this.enCurso !== turno) return vaciar(lienzo);
    this.enCurso = null;
    if (listo) {
      const antes = this.dibujos.get(i);
      this.caja(i)?.append(lienzo);
      this.dibujos.set(i, { lienzo, escala });
      if (antes) vaciar(antes.lienzo);
    } else vaciar(lienzo);
    this.dibujar();
  }
  private caja(i: number) {
    return this.columna?.children[i] as HTMLElement | undefined;
  }
  private soltar(i: number) {
    const d = this.dibujos.get(i);
    this.dibujos.delete(i);
    if (d) vaciar(d.lienzo);
  }

  // ── Gestos ──
  private pellizco: { distancia: number; z: number } | null = null;
  private punto(ev: { clientX: number; clientY: number }): Punto {
    const q = this.rollo!.getBoundingClientRect();
    return { x: ev.clientX - q.left, y: ev.clientY - q.top };
  }
  /** Pellizcar: los dos dedos amplían y arrastran a la vez; uno solo es el desplazamiento de siempre. */
  private conDosDedos(
    r: HTMLElement,
    pasivo: AddEventListenerOptions,
    activo: AddEventListenerOptions,
  ) {
    const medio = (t: TouchList) => {
      const [a, b] = [this.punto(t[0]), this.punto(t[1])];
      return {
        p: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        distancia: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      };
    };
    r.addEventListener(
      "touchstart",
      (ev) => {
        if (ev.touches.length !== 2) return;
        this.resorte.detener();
        const { p, distancia } = medio(ev.touches);
        this.toque = null;
        this.pellizco = { distancia, z: this.z };
        this.fijar(p);
      },
      pasivo,
    );
    r.addEventListener(
      "touchmove",
      (ev) => {
        if (!this.pellizco || ev.touches.length < 2) return;
        if (ev.cancelable) ev.preventDefault();
        const { p, distancia } = medio(ev.touches);
        this.sobre = p;
        this.poner(conResistencia((this.pellizco.z * distancia) / this.pellizco.distancia));
      },
      activo,
    );
    const alSoltar = (ev: TouchEvent) => {
      if (!this.pellizco || ev.touches.length >= 2) return;
      this.pellizco = null;
      this.meta = acotar(this.z, 1, ZOOM_MAXIMO);
      if (this.meta !== this.z) this.resorte.ir({ z: this.z }, { z: this.meta });
      else this.dibujar();
    };
    r.addEventListener("touchend", alSoltar, pasivo);
    r.addEventListener("touchcancel", alSoltar, pasivo);
  }
  private toque: { p: Punto; t: number } | null = null;
  /** Doble toque amplía ahí o regresa; con el ratón, además, se arrastra la hoja. */
  private conUno(r: HTMLElement, pasivo: AddEventListenerOptions) {
    let ini: { p: Punto; desde: Punto; raton: boolean } | null = null;
    r.addEventListener(
      "pointerdown",
      (ev) => {
        const p = this.punto(ev);
        // La barra de desplazamiento es del navegador.
        if (ev.button > 0 || p.x > r.clientWidth || p.y > r.clientHeight) return;
        this.resorte.detener();
        const raton = ev.pointerType === "mouse";
        if (raton) r.setPointerCapture(ev.pointerId);
        ini = ev.isPrimary ? { p, desde: this.desplazado(), raton } : null;
      },
      pasivo,
    );
    r.addEventListener(
      "pointermove",
      (ev) => {
        if (!ini?.raton) return;
        const p = this.punto(ev);
        r.scrollLeft = ini.desde.x - (p.x - ini.p.x);
        r.scrollTop = ini.desde.y - (p.y - ini.p.y);
      },
      pasivo,
    );
    r.addEventListener(
      "pointerup",
      (ev) => {
        const desde = ini;
        ini = null;
        if (!desde || this.pellizco) return;
        const p = this.punto(ev);
        const t = performance.now();
        const u = this.toque;
        this.toque = null;
        if (Math.hypot(p.x - desde.p.x, p.y - desde.p.y) > 10) return;
        if (u && t - u.t < TOQUE_DOBLE_MS && Math.hypot(p.x - u.p.x, p.y - u.p.y) < 32)
          this.a(this.z > 1.05 ? 1 : ZOOM_DOBLE_TOQUE, p);
        else this.toque = { p, t };
      },
      pasivo,
    );
    r.addEventListener(
      "pointercancel",
      () => {
        ini = null;
        this.toque = null;
      },
      pasivo,
    );
  }
  /** Con Ctrl (o el pellizco del panel táctil) amplía; sin él, se lee hacia abajo. */
  private rueda(ev: WheelEvent) {
    if (!ev.ctrlKey) {
      this.resorte.detener();
      return;
    }
    ev.preventDefault();
    this.resorte.detener();
    this.fijar(this.punto(ev));
    const d = acotar(ev.deltaY * (ev.deltaMode ? 18 : 1), -60, 60);
    this.meta = acotar(this.z * Math.exp(-d * 0.01), 1, ZOOM_MAXIMO);
    this.poner(this.meta);
  }
  /** Safari en la Mac manda el pellizco del panel táctil como `gesture*`, no como rueda. */
  private gestoDeSafari(r: HTMLElement, activo: AddEventListenerOptions) {
    let base = 1;
    const oir = (tipo: string, f: (ev: MouseEvent & { scale: number }) => void) =>
      r.addEventListener(
        tipo,
        (ev) => {
          ev.preventDefault();
          if (!this.pellizco) f(ev as MouseEvent & { scale: number });
        },
        activo,
      );
    oir("gesturestart", (ev) => {
      this.resorte.detener();
      base = this.z;
      this.fijar(this.punto(ev));
    });
    oir("gesturechange", (ev) => {
      this.meta = acotar(base * ev.scale, 1, ZOOM_MAXIMO);
      this.poner(this.meta);
    });
  }
}

const conResistencia = (z: number) =>
  z < 1
    ? 1 - elastico(1 - z, 1) * 0.6
    : z > ZOOM_MAXIMO
      ? ZOOM_MAXIMO + elastico(z - ZOOM_MAXIMO, 2)
      : z;

/** Safari de iOS limita la memoria de los lienzos: soltarlos es dejarlos en cero. */
function vaciar(lienzo: HTMLCanvasElement) {
  lienzo.remove();
  lienzo.width = 0;
  lienzo.height = 0;
}
