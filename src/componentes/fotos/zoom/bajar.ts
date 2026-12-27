import { acotar } from "@/lib/dominio/zoom";
import { resorteDeVarios } from "./control";

/** Cuánto baja (px) o con qué rapidez (px/s) para que soltar cierre. */
const BAJA_CIERRA = 110;
const RAPIDEZ_CIERRA = 650;

/**
 * Bajar el dedo sin ampliar cierra SOLO la foto: la foto sigue al dedo y se encoge, el negro se
 * aclara y se ve la hoja de atrás, que no se mueve. Si no alcanza, regresa; se puede volver a tomar a
 * medio camino. El fondo y los botones siguen `--capa-velo` y `--capa-botones`, que esta pieza pone
 * en el <dialog> que la contiene (los leen `dialog.capa-fotos` y `CLASE_CON_BOTONES`).
 */
export class ControlBajar {
  private foto: HTMLElement | null = null;
  private cerrar = () => {};
  private x = 0;
  private y = 0;
  private baseX = 0;
  private baseY = 0;
  private readonly resorte = resorteDeVarios((v) => this.pintar(v.x, v.y));

  /** La capa que baja, con la foto dentro (`CapaQueBaja`). Devuelve cómo soltarla. */
  montar(el: HTMLElement) {
    this.foto = el;
    el.style.transformOrigin = "50% 0";
    return () => {
      this.resorte.detener();
      this.foto = null;
      this.x = 0;
      this.y = 0;
    };
  }
  alCerrar(f: () => void) {
    this.cerrar = f;
  }

  private pintar(x: number, y: number) {
    this.x = x;
    this.y = y;
    const el = this.foto;
    if (!el) return;
    const alto = el.clientHeight || 600;
    const k = acotar(1 - (y / alto) * 0.35, 0.6, 1);
    el.style.transform =
      x || y ? `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) scale(${k.toFixed(4)})` : "";
    const capa = el.closest<HTMLElement>("dialog")?.style;
    const poner = (nombre: string, v: number) =>
      v < 1 ? capa?.setProperty(nombre, v.toFixed(3)) : capa?.removeProperty(nombre);
    poner("--capa-velo", acotar(1 - y / (alto * 0.55), 0, 1));
    poner("--capa-botones", acotar(1 - y / (alto * 0.2), 0, 1));
  }

  tomar() {
    this.resorte.detener();
    this.baseX = this.x;
    this.baseY = this.y;
  }
  get aMedias() {
    return this.y > 0;
  }
  mover(dy: number, dx: number) {
    this.pintar(this.baseX + dx * 0.5, Math.max(0, this.baseY + dy));
  }
  regresar(velocidad = 0) {
    if (this.x || this.y)
      this.resorte.ir({ x: this.x, y: this.y }, { x: 0, y: 0 }, { velocidad: { y: velocidad } });
  }
  soltar(velocidad: number, cancelado: boolean) {
    const cierra =
      !cancelado && velocidad > -100 && (this.y > BAJA_CIERRA || velocidad > RAPIDEZ_CIERRA);
    if (!cierra) return this.regresar(velocidad);
    this.resorte.ir(
      { x: this.x, y: this.y },
      { x: this.x, y: (this.foto?.clientHeight || 600) * 1.05 },
      { velocidad: { y: velocidad }, respuesta: 0.3, alReposo: () => this.cerrar() },
    );
  }
}

/** Lo que rodea a la foto se desvanece mientras se baja. */
export const CLASE_CON_BOTONES = "[opacity:var(--capa-botones,1)]";
