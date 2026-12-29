"use client";

import { usePiso } from "./contexto";
import { useRecienMovidos } from "./recien-movido";
import { CUENTA_NUEVA, juzgar, type Partes } from "@/lib/dominio/pendientera/esperados";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
} from "react";

/**
 * Lo que un pendiente recién hecho se queda en su lugar, desde el último que se completó. Así un segundo toque en
 * el mismo punto cae en el que ya está hecho, y quien completa varios seguidos los encuentra donde los vio.
 */
export const EN_SU_LUGAR_MS = 1_600;
/** Al asentarse la lista, lo que se movió no recibe toques: el dedo iba a lo que estaba ahí antes. */
export const RECIEN_MOVIDO_MS = 450;

const renglones = (raiz: HTMLElement | null) =>
  Array.from(raiz?.querySelectorAll<HTMLElement>("[data-vigente]") ?? []);
/** En el escritorio el foco es del renglón (sus atajos); en lo demás, de su círculo. */
const enfocable = (r: HTMLElement) =>
  r.hasAttribute("tabindex")
    ? r
    : r.querySelector<HTMLElement>("[data-circulo], [data-abrir-pendiente], a, button");
const VACIO: ReadonlySet<string> = new Set();

/**
 * La lista de Pendientes y la del pase no se mueven bajo el dedo: lo hecho espera un momento donde estaba y, al irse, lo que
 * cambió de lugar no se puede tocar enseguida. El foco del teclado nunca se pierde: si se va el renglón o el botón
 * donde estaba, pasa a ese renglón o al que sigue. Si lo cerró otra persona (o egresó), solo a otro del mismo
 * paciente: la tecla que ya venía no puede caer en uno que nadie escogió. Si lo que hizo quien mira no se
 * guardó, el pendiente vuelve y el foco con él. Dejar apretada una tecla no completa.
 */
export function useSeAsienta<L>(
  raiz: RefObject<HTMLElement | null>,
  /** `estanciaId`: donde hay varios pacientes (la del pase es de uno). */
  pedidos: readonly { id: string; estado: string; estanciaId?: string }[],
  /** ¿Lo cerró quien mira? */
  mio: (id: string) => boolean,
  /** Lo leído: si con lo nuevo un renglón cambió de lugar, el toque que ya venía no es para él. */
  datos: L,
  /** Lo leído de cada pendiente (`p:id`, y `f:id` sus fotos) y lo demás aparte. */
  partes: (datos: L) => Partes,
  /** Cuándo se leyó, con el reloj de la base: para reconocer la foto propia. */
  leidoEn?: (datos: L) => string | null | undefined,
): {
  enSuLugar: ReadonlySet<string>;
  /** Van en la raíz de la lista. */
  props: {
    onClickCapture: (e: MouseEvent) => void;
    onFocusCapture: (e: FocusEvent) => void;
    onKeyDownCapture: (e: KeyboardEvent) => void;
  };
} {
  const [enSuLugar, setEnSuLugar] = useState<ReadonlySet<string>>(VACIO);
  const abiertos = pedidos.filter((p) => p.estado === "abierto").map((p) => p.id);
  const pacientes = pedidos.map((p) => p.estanciaId);
  const cerrados = pedidos.filter((p) => p.estado !== "abierto").map((p) => p.id);
  const clave = abiertos.join();
  const [antes, setAntes] = useState({ clave, abiertos, cerrados, pacientes });
  const [deOtro, setDeOtro] = useState<ReadonlySet<string>>(VACIO);
  const [salieron, setSalieron] = useState(0);
  const [volvieron, setVolvieron] = useState<{ ids: readonly string[] } | null>(null);
  if (antes.clave !== clave) {
    setAntes({ clave, abiertos, cerrados, pacientes });
    const recien = pedidos.filter((p) => p.estado !== "abierto" && antes.abiertos.includes(p.id));
    const ajenos = antes.abiertos.filter((id) => !abiertos.includes(id) && !mio(id));
    if (ajenos.length) setDeOtro(new Set([...deOtro, ...ajenos]));
    // No se guardó y vuelve a la lista: recorre a los demás.
    const vuelven = abiertos.filter((id) => antes.cerrados.includes(id) && !enSuLugar.has(id));
    if (vuelven.length) setVolvieron({ ids: vuelven });
    // Egresó o lo llevaron a otro servicio: su lugar lo toma otro en el acto. (Al deshacer, el mismo
    // pendiente vuelve con otro id: eso no mueve a nadie.)
    if (antes.pacientes.some((p) => !pacientes.includes(p))) setSalieron(salieron + 1);
    if (recien.length) setEnSuLugar(new Set([...enSuLugar, ...recien.map((p) => p.id)]));
  }

  const alturas = useRef<Map<string, number> | null>(null);
  const movidos = useRef<{ ids: Set<string>; hasta: number }>({ ids: new Set(), hasta: 0 });
  useEffect(() => {
    if (!enSuLugar.size) return;
    const reloj = window.setTimeout(() => {
      alturas.current = new Map(
        renglones(raiz.current).map((r) => [r.dataset.vigente!, r.getBoundingClientRect().top]),
      );
      setEnSuLugar(VACIO);
    }, EN_SU_LUGAR_MS);
    return () => window.clearTimeout(reloj);
  }, [enSuLugar, raiz]);

  useLayoutEffect(() => {
    if (!salieron) return;
    movidos.current = {
      ids: new Set(renglones(raiz.current).map((r) => r.dataset.vigente!)),
      hasta: performance.now() + RECIEN_MOVIDO_MS,
    };
  }, [salieron, raiz]);

  useLayoutEffect(() => {
    if (!volvieron) return;
    movidos.current = {
      ids: new Set(
        renglones(raiz.current)
          .map((r) => r.dataset.vigente!)
          .filter((id) => !volvieron.ids.includes(id)),
      ),
      hasta: performance.now() + RECIEN_MOVIDO_MS,
    };
  }, [volvieron, raiz]);

  /** El foco pasó de estos (hechos por quien mira) a `a`: si uno no se guardó, regresa a él. */
  const pasado = useRef<{ de: string[]; a: string } | null>(null);
  // Solo el del teclado: tras un toque o un clic, mover el foco haría que Espacio completara al siguiente.
  const foco = useRef<{
    el: HTMLElement;
    id: string;
    paciente: string | undefined;
    orden: string[];
    teclado: boolean;
  } | null>(null);
  useLayoutEffect(() => {
    const habia = alturas.current;
    if (habia) {
      alturas.current = null;
      movidos.current = {
        ids: new Set(
          renglones(raiz.current)
            .filter((r) => habia.get(r.dataset.vigente!) !== r.getBoundingClientRect().top)
            .map((r) => r.dataset.vigente!),
        ),
        hasta: performance.now() + RECIEN_MOVIDO_MS,
      };
    }
    const p = pasado.current;
    if (p && volvieron) {
      const activo = document.activeElement?.closest<HTMLElement>("[data-vigente]");
      const vuelve = renglones(raiz.current).find(
        (x) => volvieron.ids.includes(x.dataset.vigente!) && p.de.includes(x.dataset.vigente!),
      );
      if (vuelve && activo?.dataset.vigente === p.a) {
        pasado.current = null;
        enfocable(vuelve)?.focus({ preventScroll: true });
        return;
      }
    }
    const f = foco.current;
    if (
      !f?.teclado ||
      f.el.isConnected ||
      (document.activeElement ?? document.body) !== document.body
    )
      return;
    foco.current = null;
    const i = f.orden.indexOf(f.id);
    const ahi = renglones(raiz.current);
    for (const id of [f.id, ...f.orden.slice(i + 1), ...f.orden.slice(0, i).reverse()]) {
      const r = ahi.find((x) => x.dataset.vigente === id && !x.closest("[data-cerrados]"));
      if (r && deOtro.has(f.id) && r.dataset.paciente !== f.paciente) continue;
      const a = r && enfocable(r);
      if (!a) continue;
      if (!deOtro.has(f.id) && id !== f.id)
        pasado.current = {
          de: [...(pasado.current?.a === f.id ? pasado.current.de : []), f.id],
          a: id,
        };
      return a.focus({ preventScroll: true });
    }
    if (deOtro.has(f.id)) return;
    raiz.current?.querySelector<HTMLElement>("[data-plegados]")?.focus({ preventScroll: true });
  });

  const onFocusCapture = useCallback(
    (e: FocusEvent) => {
      const el = e.target as HTMLElement;
      const renglon = el.closest<HTMLElement>("[data-vigente]");
      const id = renglon?.dataset.vigente;
      foco.current = id
        ? {
            el,
            id,
            paciente: renglon.dataset.paciente,
            orden: renglones(raiz.current).map((r) => r.dataset.vigente!),
            teclado: el.matches(":focus-visible"),
          }
        : null;
    },
    [raiz],
  );
  const onKeyDownCapture = useCallback((e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (
      e.repeat &&
      e.key === "Enter" &&
      t.closest("[data-vigente]") &&
      !t.closest("input, textarea")
    )
      e.preventDefault();
    if (foco.current) foco.current.teclado = true;
  }, []);
  const { regreso, esperados } = usePiso();
  const cuenta = useRef(CUENTA_NUEVA);
  // Que la base confirme lo que se completó aquí (el renglón crece con quién y a qué hora) no es ajeno, una vez. Lo
  // que un «Deshacer» regresa a la lista sí recorre a los demás.
  const alMoverseConDatos = useRecienMovidos(raiz, [datos], "[data-vigente], li", ([previos]) => {
    const mios = esperados.ver().lista.filter((e) => e.acto === "hecho" || e.acto === "foto");
    const r = juzgar(
      partes(previos as L),
      partes(datos),
      mios,
      cuenta.current,
      leidoEn?.(datos) ?? null,
    );
    cuenta.current = r.cuenta;
    const fotos = r.llegaron.flatMap((e) => (e.acto === "foto" ? [e.id] : []));
    const hechos = r.llegaron.flatMap((e) => (e.acto === "hecho" ? [e.id] : []));
    return {
      // La foto que lo deja hecho es parte de lo mismo; la de uno abierto recorre a los de abajo.
      soloConfirma: r.propio && !r.ajeno && fotos.every((id) => hechos.includes(id)),
      conMiFoto: new Set(r.ajeno ? [] : fotos),
    };
  });
  const onClickCapture = useCallback(
    (e: MouseEvent) => {
      alMoverseConDatos(e);
      const { ids, hasta } = movidos.current;
      if (performance.now() > hasta) return;
      const r = (e.target as HTMLElement).closest<HTMLElement>("[data-vigente]");
      if (!r || !ids.has(r.dataset.vigente!) || regreso(r.dataset.vigente)) return;
      e.preventDefault();
      e.stopPropagation();
    },
    [alMoverseConDatos, regreso],
  );
  return { enSuLugar, props: { onClickCapture, onFocusCapture, onKeyDownCapture } };
}
