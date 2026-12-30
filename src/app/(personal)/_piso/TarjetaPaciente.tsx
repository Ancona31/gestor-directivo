"use client";

/**
 * La tarjeta flotante del paciente (Ángel, 18 dic; maqueta aprobada «Tarjeta · propuesta B»):
 * reemplaza a la barra lateral angosta en el censo, el pase de visita y el resumen de piso.
 *
 *  - Modal grande sobre la pantalla de donde se abrió (en el teléfono, pantalla completa): arriba
 *    nombre, diagnóstico y la radiografía de la lesión con su control; después pendientes y los
 *    demás bloques (la `Ficha`).
 *  - Se pasa de paciente sin salir: flechas, ← → del teclado, deslizar en táctil y la lista de
 *    donde se abrió (en pantallas anchas, a la izquierda; en las angostas, «4 de 26» la abre).
 *    Esc cierra (o, con la lista abierta, la cierra primero).
 *  - <dialog> modal nativo: fondo inerte, foco atrapado con Tab, `aria-modal`, el foco vuelve a
 *    quien la abrió. Entra con el resorte de la app (compositor); con «reducir movimiento», funde.
 */
import { usePathname } from "next/navigation";
import { yaEgreso } from "@/lib/dominio/pase/en-vivo";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type SyntheticEvent,
  type PointerEvent as EventoPuntero,
} from "react";
import { flushSync } from "react-dom";
import { clases, copiarTexto, EnlaceTransicion, Icono } from "@/componentes/ui";
import { cancelPropio } from "@/componentes/ui/cancelar-dialogo";
import { mostrarDialogo, olvidarTurno } from "@/componentes/ui/orden-de-dialogos";
import {
  elastico,
  prefiereMenosMovimiento,
  proyectar,
  Resorte,
  RESORTES,
  velocidadDeMuestras,
} from "@/componentes/ui/resorte";
import { ResorteCompositor } from "@/componentes/ui/resorte-compositor";
import { RUTA_PASE_VISITA } from "@/lib/navegacion/bloques";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import { ConservarFotos } from "@/componentes/censo/fotos/ConservarFotos";
import { camaAjena, ETIQUETA_ESTADO } from "@/lib/dominio/censo";
import { listaDeNavegacion, posicionEnLista } from "@/lib/dominio/tarjeta-paciente";
import { usePiso } from "./contexto";
import { Ficha, textoCopia } from "./Ficha";
import { LecturaDeFicha } from "./LecturaDeFicha";
import { LimiteFicha } from "./LimiteFicha";
import { CajaCama } from "./piezas";
import { SinToquesDePaso } from "./recien-movido";
import { useResultadoDeEgreso } from "./resultado-egreso";
import { anunciarTarjeta, retirarTarjeta } from "./tarjeta-abierta";

/** Lo que dura el doble clic de la fila que la abrió: su segundo clic no toca la tarjeta. */
const GRACIA_APERTURA = 450;

/**
 * El instante del evento, en el mismo reloj que `performance.now()` (todos los navegadores
 * actuales); si el navegador lo diera en otro reloj, el de ahora.
 */
function instanteDe(e: { timeStamp: number }): number {
  const ahora = performance.now();
  return Math.abs(ahora - e.timeStamp) < 60_000 ? e.timeStamp : ahora;
}

const enfocables =
  'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Lo que se pinta en cada renglón de la lista para pasar de paciente. */
export interface ListaTarjeta {
  /** «Censo», «Pase de visita», «Requiere atención»… */
  titulo: string;
  /** «Todos · por cama · 26», «Todo el piso · 9 de 26 vistos»… */
  subtitulo?: string;
  /** Los pacientes en el orden de la pantalla de donde se abrió. */
  pacientes: readonly PacienteDelCenso[];
  /** El renglón gris bajo el nombre (por omisión: diagnóstico · estado). */
  detalle?: (p: PacienteDelCenso) => string | undefined;
  /** Pase de visita: la palomita de visto. */
  visto?: (estanciaId: string) => boolean;
  /** Ya egresó, aunque siga a la vista: la ficha lo dice y no actúa. */
  egresado?: (estanciaId: string) => boolean;
}

export function TarjetaPaciente({
  p,
  lista,
  alElegir,
  alCerrar,
  volverEtiqueta,
}: {
  p: PacienteDelCenso | null;
  lista: ListaTarjeta;
  /** Pasar a otro paciente sin cerrar. */
  alElegir: (estanciaId: string) => void;
  alCerrar: () => void;
  /** «Censo», «Pase», «Resumen»: el «‹ Volver» del teléfono. */
  volverEtiqueta: string;
}) {
  const abierto = p !== null;
  // Al deshacer un egreso el paciente regresa al censo y su ficha se abriría sobre lo que quedó: espera a que se cierre.
  const espera = useResultadoDeEgreso() !== null;
  // Lo último que se mostró: al cerrar, la tarjeta se va con su contenido.
  const [ultimo, setUltimo] = useState(p);
  if (p && p !== ultimo) setUltimo(p);
  const visible = p ?? ultimo;

  const dialogo = useRef<HTMLDialogElement>(null);
  const tarjeta = useRef<HTMLDivElement>(null);
  const velo = useRef<HTMLDivElement>(null);
  const resorte = useRef<ResorteCompositor | null>(null);
  const abiertoRef = useRef(abierto);
  const quienAbrio = useRef<HTMLElement | null>(null);
  // Cuándo se abrió: el segundo clic de un doble clic en la fila cae sobre la tarjeta (en el velo
  // o en su contenido) y no la cierra ni pulsa lo que quede debajo.
  const abiertaEn = useRef(0);
  const [montado, setMontado] = useState(abierto);
  if (abierto && !montado) setMontado(true);

  const obtener = () =>
    (resorte.current ??= new ResorteCompositor(
      0,
      RESORTES.modal,
      () => {
        const t = tarjeta.current;
        const v = velo.current;
        if (!t || !v) return [];
        return [
          {
            el: t,
            estilo: (x: number) => {
              const pc = Math.min(1, Math.max(0, x));
              if (prefiereMenosMovimiento())
                return { transform: "translate3d(0,0,0)", opacity: pc.toFixed(4) };
              const s = 0.94 + 0.06 * Math.min(1.1, Math.max(0, x));
              return {
                transform: `translate3d(0, ${((1 - x) * 56).toFixed(2)}px, 0) scale(${s.toFixed(4)})`,
                opacity: Math.min(1, Math.max(0, x * 2.2)).toFixed(4),
              };
            },
          },
          { el: v, estilo: (x: number) => ({ opacity: Math.min(1, Math.max(0, x)).toFixed(4) }) },
        ];
      },
      (x) => {
        const t = tarjeta.current;
        if (t)
          t.style.visibility = x <= 0.001 && resorte.current?.destino === 0 ? "hidden" : "visible";
      },
    ));

  useLayoutEffect(() => {
    const d = dialogo.current;
    abiertoRef.current = abierto;
    if (!d || !montado) return;
    if (!abierto) olvidarTurno(d);
    const r = obtener();
    const saliendo = d.hasAttribute("data-cerrando");
    if (abierto && (!d.open || saliendo)) {
      if (espera) return;
      if (!saliendo) {
        const activo = document.activeElement;
        quienAbrio.current = activo instanceof HTMLElement && !d.contains(activo) ? activo : null;
        r.fijar(0);
      }
      // Vuelta a abrir a media salida: de nuevo modal, desde donde iba el resorte.
      if (d.open) d.close();
      d.removeAttribute("data-cerrando");
      d.inert = false;
      // showModal() enfoca lo primero enfocable que se vea. Con la tarjeta aún oculta
      // (visibility) solo se veía lo que pinta `visible` por su cuenta (un bloque plegable
      // abierto, como Laboratorios): el foco caía ahí y el cuerpo se desplazaba hasta él; en el
      // teléfono la cabecera, la placa y «Agregar pendiente» quedaban fuera de la vista. Visible
      // ya (con opacidad 0, la del resorte en 0) y el foco, a propósito, en el cierre de la barra.
      if (tarjeta.current) tarjeta.current.style.visibility = "visible";
      mostrarDialogo(d);
      enfocarInicio(d);
      abiertaEn.current = performance.now();
      anunciarTarjeta(d);
      r.ir(1, RESORTES.modal);
    } else if (!abierto && d.open && !saliendo) {
      // Sale fuera de la capa modal (sin modal, inerte): la pantalla de atrás responde desde el
      // primer cuadro de la salida (abrir otro paciente a media salida no se pierde).
      d.setAttribute("data-cerrando", "");
      d.inert = true;
      retirarTarjeta(d);
      d.close();
      d.show();
      // El foco vuelve a quien abrió la tarjeta (la fila del censo, el botón «Ficha»).
      const q = quienAbrio.current;
      if (q?.isConnected) q.focus({ preventScroll: true });
      r.ir(0, {
        ...RESORTES.modalCierre,
        alReposo: () => {
          if (abiertoRef.current) return;
          d.removeAttribute("data-cerrando");
          if (d.open) d.close();
          setMontado(false);
        },
      });
    } else if (!abierto && !d.open) {
      // Ya cerrada sin terminar de salir (la ruta se ocultó a media salida y su limpieza detuvo
      // el resorte y cerró el <dialog>): se desmonta, que no quede pintada ni tapando nada.
      d.removeAttribute("data-cerrando");
      setMontado(false);
    }
  }, [abierto, montado, espera]);

  // El doble clic en la fila: el primer clic abre la tarjeta y el segundo cae sobre ella. Se lo
  // traga entero (no pulsa el botón o enlace que quedó debajo, no cierra), solo en ese instante.
  useEffect(() => {
    const d = dialogo.current;
    if (!d || !montado) return;
    const tragar = (e: MouseEvent) => {
      if (e.detail < 2 || instanteDe(e) - abiertaEn.current > GRACIA_APERTURA) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const tipos = ["mousedown", "mouseup", "click", "dblclick"] as const;
    for (const t of tipos) d.addEventListener(t, tragar, true);
    return () => {
      for (const t of tipos) d.removeEventListener(t, tragar, true);
    };
  }, [montado]);

  useEffect(() => () => resorte.current?.detener(), []);
  // Una ruta oculta (<Activity> de Next) corre estas limpiezas: un <dialog> modal que se queda
  // abierto dejaría inerte la página nueva. Si la ruta vuelve, el efecto de arriba la reabre.
  useLayoutEffect(
    () => () => {
      const d = dialogo.current;
      retirarTarjeta(d);
      if (d?.open) d.close();
    },
    [],
  );

  if (!montado || !visible) return null;
  return (
    <dialog
      ref={dialogo}
      aria-label={visible.paciente.nombre}
      aria-modal="true"
      data-tarjeta-paciente={visible.estancia_id}
      className="fixed inset-0 z-[90] m-0 grid h-full not-open:hidden max-h-none w-full max-w-none place-items-center overflow-hidden bg-transparent p-0 text-texto backdrop:bg-transparent sm:p-5 lg:p-7"
      onCancel={(e) => {
        // El Escape de una capa abierta encima (antes y después, visor, hoja) es solo de esa capa.
        if (!cancelPropio(e)) return;
        e.preventDefault();
        if (!abiertoRef.current) return;
        // Esc: primero la lista de pacientes si está abierta; si no, la tarjeta.
        if (dialogo.current?.querySelector("[data-lista-tarjeta-flotante]")) {
          dialogo.current.dispatchEvent(new Event("gd:cerrar-lista-tarjeta"));
          return;
        }
        alCerrar();
      }}
      onKeyDown={(e) => atraparFoco(e, dialogo.current)}
    >
      <div
        ref={velo}
        aria-hidden="true"
        onClick={(e) => {
          if (instanteDe(e) - abiertaEn.current > GRACIA_APERTURA) alCerrar();
        }}
        style={{ opacity: 0 }}
        className="velo-desenfocado absolute inset-0 will-change-[opacity]"
      />
      <div
        ref={tarjeta}
        style={{ visibility: "hidden" }}
        className="esquina-continua relative flex size-full max-w-[82.5rem] overflow-hidden bg-fondo will-change-[transform,opacity] sm:rounded-[1.75rem] sm:shadow-[0_0_0_0.5px_var(--vidrio-canto),0_24px_60px_-16px_var(--sombra-3),0_8px_20px_-8px_var(--sombra-2)]"
      >
        <Contenido
          p={visible}
          lista={lista}
          alElegir={alElegir}
          alCerrar={alCerrar}
          volverEtiqueta={volverEtiqueta}
          dialogo={dialogo}
        />
      </div>
    </dialog>
  );
}

/**
 * Al abrir: el foco en «Cerrar» (o «‹ Volver» en el teléfono) sin desplazar nada, y el cuerpo
 * desde arriba (identificación, placas, botón azul y acciones a la vista).
 */
function enfocarInicio(d: HTMLDialogElement) {
  const inicio = Array.from(
    d.querySelectorAll<HTMLElement>("[data-cerrar-tarjeta], [data-volver-tarjeta]"),
  ).find((x) => x.getClientRects().length > 0);
  inicio?.focus({ preventScroll: true });
  const cuerpo = d.querySelector<HTMLElement>("[data-cuerpo-tarjeta]");
  if (cuerpo) cuerpo.scrollTop = 0;
}

function atraparFoco(e: KeyboardEvent<HTMLDialogElement>, d: HTMLDialogElement | null) {
  if (e.key !== "Tab" || !d) return;
  // Solo lo de la tarjeta: una hoja abierta encima atrapa el suyo.
  if ((e.target as HTMLElement).closest("dialog") !== d) return;
  const elementos = Array.from(d.querySelectorAll<HTMLElement>(enfocables)).filter(
    (el) =>
      el.closest("dialog") === d && (el.offsetParent !== null || el === document.activeElement),
  );
  if (elementos.length === 0) return;
  const primero = elementos[0];
  const ultimo = elementos[elementos.length - 1];
  if (e.shiftKey && document.activeElement === primero) {
    e.preventDefault();
    ultimo.focus();
  } else if (!e.shiftKey && document.activeElement === ultimo) {
    e.preventDefault();
    primero.focus();
  }
}

/** ¿La tecla es de un control que usa las flechas para sí? */
function teclaPropia(t: HTMLElement | null): boolean {
  return Boolean(
    t?.closest(
      "input, textarea, select, [contenteditable='true'], [role='radiogroup'], [role='tablist'], [role='slider'], [data-tira-fotos]",
    ),
  );
}

/**
 * En la ficha de quien ya egresó, ni un botón, ni un enlace, ni Intro hacen nada; plegar y copiar sí. Las hojas
 * que ya estaban abiertas encima se dejan cerrar.
 */
function sinActuar(e: SyntheticEvent<HTMLElement>) {
  const t = e.target as HTMLElement;
  if (t.closest("dialog") !== e.currentTarget.closest("dialog")) return;
  if (t.closest("[data-seccion-ficha] > h3 > button, [data-solo-lee]")) return;
  e.preventDefault();
  e.stopPropagation();
}

function Contenido({
  p,
  lista,
  alElegir,
  alCerrar,
  volverEtiqueta,
  dialogo,
}: {
  p: PacienteDelCenso;
  lista: ListaTarjeta;
  alElegir: (estanciaId: string) => void;
  alCerrar: () => void;
  volverEtiqueta: string;
  dialogo: React.RefObject<HTMLDialogElement | null>;
}) {
  const piso = usePiso();
  // «Pase de visita» desde este paciente; dentro del pase no se ofrece (como antes).
  const enPase = usePathname()?.startsWith(RUTA_PASE_VISITA) ?? false;
  const porId = new Map(lista.pacientes.map((x) => [x.estancia_id, x]));
  if (!porId.has(p.estancia_id)) porId.set(p.estancia_id, p);
  const ids = listaDeNavegacion(
    lista.pacientes.map((x) => x.estancia_id),
    p.estancia_id,
  );
  const pos = posicionEnLista(ids, p.estancia_id);
  const [listaAbierta, setListaAbierta] = useState(false);
  // Egresó con la tarjeta abierta (pedido 115): lo escrito sigue ahí y se puede leer; nada actúa.
  const egresado = lista.egresado?.(p.estancia_id) ?? false;

  // Esc con la lista abierta (lo despacha el <dialog>).
  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    const cerrar = () => setListaAbierta(false);
    d.addEventListener("gd:cerrar-lista-tarjeta", cerrar);
    return () => d.removeEventListener("gd:cerrar-lista-tarjeta", cerrar);
  }, [dialogo]);

  // ── Cambio de paciente: el contenido entra del lado al que se va ──
  const cuerpo = useRef<HTMLDivElement>(null);
  const contenido = useRef<HTMLDivElement>(null);
  const resorte = useRef<Resorte | null>(null);
  const mover = () =>
    (resorte.current ??= new Resorte(0, RESORTES.empuje, (x) => {
      if (contenido.current)
        contenido.current.style.transform = x === 0 ? "" : `translate3d(${x}px,0,0)`;
    }));
  useEffect(() => () => resorte.current?.detener(), []);

  /** Pasa al vecino. `desde`: dónde arranca el contenido nuevo (px); `velocidad`: la del dedo. */
  function ir(destino: string | null, desde = 0, velocidad = 0) {
    if (!destino) {
      mover().ir(0, { ...RESORTES.empuje, velocidad });
      return;
    }
    setListaAbierta(false);
    flushSync(() => alElegir(destino));
    if (cuerpo.current) cuerpo.current.scrollTop = 0;
    if (prefiereMenosMovimiento() || desde === 0) {
      mover().fijar(0);
      return;
    }
    const r = mover();
    r.fijar(desde);
    r.ir(0, { ...RESORTES.empuje, velocidad });
  }
  const anterior = () => ir(pos.anterior, -56);
  const siguiente = () => ir(pos.siguiente, 56);

  function alTeclear(e: globalThis.KeyboardEvent) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    const t = e.target as HTMLElement;
    // Solo con el foco en la tarjeta misma (no en una hoja abierta encima ni en un campo).
    if (t.closest("dialog") !== dialogo.current || teclaPropia(t)) return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      anterior();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      siguiente();
    }
  }

  // ← → en cualquier parte de la tarjeta (barra, lista o cuerpo), no en una hoja encima.
  const teclear = useRef(alTeclear);
  useLayoutEffect(() => {
    teclear.current = alTeclear;
  });
  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    const oir = (e: globalThis.KeyboardEvent) => teclear.current(e);
    d.addEventListener("keydown", oir);
    return () => d.removeEventListener("keydown", oir);
  }, [dialogo]);

  // ── Deslizar en táctil: el contenido sigue al dedo y suelta hacia el vecino ──
  const gesto = useRef<{
    id: number;
    x0: number;
    y0: number;
    fase: "posible" | "arrastre" | "no";
    muestras: { valor: number; t: number }[];
  } | null>(null);
  function alPresionar(e: EventoPuntero<HTMLDivElement>) {
    if (e.pointerType === "mouse" || ids.length < 2) return;
    const t = e.target as HTMLElement;
    if (
      t.closest("input, textarea, select, [data-tira-fotos], [data-sin-deslizar], [role='group']")
    )
      return;
    mover().detener();
    gesto.current = {
      id: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      fase: "posible",
      muestras: [],
    };
  }
  function alMover(e: EventoPuntero<HTMLDivElement>) {
    const g = gesto.current;
    if (!g || g.id !== e.pointerId || g.fase === "no") return;
    const dx = e.clientX - g.x0;
    const dy = e.clientY - g.y0;
    if (g.fase === "posible") {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.3) {
        g.fase = "no";
        return;
      }
      g.fase = "arrastre";
      g.x0 = e.clientX;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* sin captura: sigue mientras el dedo esté encima */
      }
    }
    let x = e.clientX - g.x0;
    const w = cuerpo.current?.clientWidth || 360;
    // En los extremos resiste.
    if ((x > 0 && !pos.anterior) || (x < 0 && !pos.siguiente)) x = elastico(x, w);
    mover().fijar(x);
    g.muestras.push({ valor: x, t: e.timeStamp });
    if (g.muestras.length > 8) g.muestras.shift();
  }
  function alSoltar(e: EventoPuntero<HTMLDivElement>) {
    const g = gesto.current;
    gesto.current = null;
    if (!g || g.id !== e.pointerId || g.fase !== "arrastre") return;
    const r = mover();
    const v = velocidadDeMuestras(g.muestras, e.timeStamp);
    const w = cuerpo.current?.clientWidth || 360;
    const final = r.x + proyectar(v, 0.99);
    // Un clic que llega tras arrastrar no abre nada.
    const tragar = (ev: MouseEvent) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    window.addEventListener("click", tragar, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener("click", tragar, true), 60);
    if (final < -w / 3 && pos.siguiente) ir(pos.siguiente, r.x + w, v);
    else if (final > w / 3 && pos.anterior) ir(pos.anterior, r.x - w, v);
    else r.ir(0, { ...RESORTES.empuje, velocidad: v });
  }

  const posicionTexto = `${pos.indice + 1} de ${pos.total}`;
  const cama = p.cama ? `cama ${p.cama}` : p.espera_cama ? "espera cama" : "sin cama";
  const redondo =
    "boton-resorte relative inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-relleno text-acento after:absolute after:-inset-1 after:content-[''] disabled:text-texto-cuaternario";

  const renglones = ids.map((id) => {
    const x = porId.get(id)!;
    const actual = id === p.estancia_id;
    const visto = lista.visto?.(id) ?? false;
    return (
      <li key={id}>
        <button
          type="button"
          aria-current={actual ? "true" : undefined}
          data-fila-tarjeta={id}
          onClick={() => (actual ? setListaAbierta(false) : ir(id))}
          className={clases(
            "flex w-full min-w-0 items-center gap-2.5 rounded-xl px-2 py-1.5 text-left",
            actual ? "bg-acento-solido text-sobre-acento" : "active:bg-relleno",
          )}
        >
          <span className="shrink-0">
            <CajaCama
              cama={x.cama}
              ajena={camaAjena(x)}
              fuera={!!x.fuera}
              espera={x.espera_cama}
              tamano="chico"
            />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <b className="truncate text-subencabezado font-semibold">{x.paciente.nombre}</b>
            <small
              className={clases(
                "truncate text-leyenda",
                actual ? "text-sobre-acento/85" : "text-texto-secundario",
              )}
            >
              {lista.detalle?.(x) ??
                [x.diagnostico?.cie10, ETIQUETA_ESTADO[x.estadoEfectivo]]
                  .filter(Boolean)
                  .join(" · ")}
            </small>
          </span>
          {visto ? (
            <span aria-label="Visto" className={actual ? "text-sobre-acento" : "text-verde-texto"}>
              <Icono nombre="cheque" tamano={16} grosor={2.6} />
            </span>
          ) : null}
        </button>
      </li>
    );
  });

  const cabeceraLista = (
    <div className="border-b border-separador px-3.5 pt-3.5 pb-2 text-pie text-texto-secundario">
      <b className="block text-encabezado text-texto">{lista.titulo}</b>
      {lista.subtitulo ?? `${ids.length} ${ids.length === 1 ? "paciente" : "pacientes"}`}
    </div>
  );

  // La fila actual, a la vista en la lista.
  const rail = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const el = rail.current?.querySelector<HTMLElement>("[aria-current='true']");
    el?.scrollIntoView({ block: "nearest" });
  }, [p.estancia_id, listaAbierta]);

  return (
    <>
      {/* La lista de donde se abrió: a la izquierda en pantallas anchas. */}
      <nav
        aria-label={`Pacientes: ${lista.titulo}`}
        data-riel-tarjeta=""
        className="hidden w-[15.5rem] shrink-0 flex-col border-r border-separador bg-superficie min-[1100px]:flex"
      >
        {cabeceraLista}
        <SinToquesDePaso datos={lista.pacientes}>
          <ul
            ref={rail}
            role="list"
            className="min-h-0 flex-1 list-none overflow-y-auto overscroll-contain p-1.5 pl-1.5"
          >
            {renglones}
          </ul>
        </SinToquesDePaso>
      </nav>

      <div className="relative flex min-w-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center gap-2 border-b border-separador bg-superficie px-3 pt-[max(0.625rem,var(--zona-superior))] pb-2.5 sm:pt-2.5">
          <button
            type="button"
            onClick={alCerrar}
            aria-label="Cerrar la tarjeta (Escape)"
            data-cerrar-tarjeta=""
            className="boton-resorte relative hidden size-9 shrink-0 items-center justify-center rounded-full bg-relleno text-texto-secundario after:absolute after:-inset-1 after:content-[''] sm:inline-flex"
          >
            <Icono nombre="cruz" tamano={16} grosor={2.4} />
          </button>
          <button
            type="button"
            onClick={alCerrar}
            aria-label={`Volver a ${volverEtiqueta} (Escape)`}
            data-volver-tarjeta=""
            className="boton-resorte inline-flex h-9 shrink-0 items-center gap-0.5 rounded-full bg-relleno pr-3 pl-1.5 text-subencabezado font-semibold text-acento sm:hidden"
          >
            <Icono nombre="chevron-derecha" tamano={18} grosor={2.6} className="rotate-180" />
            {volverEtiqueta}
          </button>
          <button
            type="button"
            onClick={() => setListaAbierta((a) => !a)}
            aria-expanded={listaAbierta}
            aria-label={`Ir a otro paciente: ${posicionTexto}`}
            data-posicion-tarjeta=""
            className="boton-resorte inline-flex h-9 min-w-0 items-center gap-1.5 rounded-full bg-relleno px-3 text-subencabezado text-texto-secundario min-[1100px]:hidden"
          >
            <Icono nombre="lista" tamano={15} grosor={2.2} className="shrink-0" />
            <span className="truncate">
              <b className="font-semibold text-texto max-sm:hidden">{cama} · </b>
              <b className="font-semibold text-texto sm:font-normal sm:text-texto-secundario">
                {pos.indice + 1}
              </b>{" "}
              de {pos.total}
            </span>
          </button>
          <span className="hidden min-w-0 truncate text-subencabezado text-texto-secundario min-[1100px]:inline">
            <b className="font-semibold text-texto">{cama}</b> · {posicionTexto}
          </span>
          <span className="min-w-0 flex-1" />
          <button
            type="button"
            onClick={anterior}
            disabled={!pos.anterior}
            aria-label="Paciente anterior (←)"
            title="Paciente anterior (←)"
            data-tarjeta-anterior=""
            className={redondo}
          >
            <Icono nombre="chevron-derecha" tamano={16} grosor={2.5} className="rotate-180" />
          </button>
          <button
            type="button"
            onClick={siguiente}
            disabled={!pos.siguiente}
            aria-label="Paciente siguiente (→)"
            title="Paciente siguiente (→)"
            data-tarjeta-siguiente=""
            className={redondo}
          >
            <Icono nombre="chevron-derecha" tamano={16} grosor={2.5} />
          </button>
          {!enPase ? (
            <EnlaceTransicion
              href={`${RUTA_PASE_VISITA}?paciente=${p.estancia_id}`}
              transicion="presentar"
              data-pase-desde-ficha=""
              aria-label="Pase de visita desde este paciente"
              title="Pase de visita desde este paciente"
              className={redondo}
            >
              <Icono nombre="estetoscopio" tamano={16} grosor={2.2} />
            </EnlaceTransicion>
          ) : null}
          <button
            type="button"
            onClick={async () => {
              if (await copiarTexto(textoCopia(p)))
                piso.avisar({
                  titulo: "Datos del paciente copiados",
                  icono: "copiar",
                  tono: "verde",
                });
            }}
            aria-label="Copiar datos del paciente"
            title="Copiar datos (nombre, NSS, agregado, edad, género, cama, diagnóstico)"
            className={redondo}
          >
            <Icono nombre="copiar" tamano={16} grosor={2.2} />
          </button>
        </div>

        {listaAbierta ? (
          <div
            data-lista-tarjeta-flotante=""
            className="absolute top-14 left-3 z-20 flex max-h-[min(70%,32rem)] w-[min(20rem,calc(100%-1.5rem))] flex-col overflow-hidden rounded-2xl bg-superficie shadow-[0_0_0_0.5px_var(--vidrio-canto),0_18px_40px_-12px_var(--sombra-3)] min-[1100px]:hidden"
          >
            {cabeceraLista}
            <SinToquesDePaso datos={lista.pacientes}>
              <ul
                role="list"
                aria-label={`Pacientes: ${lista.titulo}`}
                className="min-h-0 flex-1 list-none overflow-y-auto overscroll-contain p-1.5"
              >
                {renglones}
              </ul>
            </SinToquesDePaso>
          </div>
        ) : null}

        <div
          ref={cuerpo}
          data-cuerpo-tarjeta=""
          onPointerDown={alPresionar}
          onPointerMove={alMover}
          onPointerUp={alSoltar}
          onPointerCancel={alSoltar}
          className="min-h-0 flex-1 touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain"
        >
          {egresado ? (
            <p
              role="status"
              data-ya-egreso=""
              className="esquina-continua mx-4 mt-3 rounded-2xl bg-relleno px-4 py-3 text-subencabezado font-semibold text-texto"
            >
              {yaEgreso(p.paciente.nombre)}
            </p>
          ) : null}
          <div
            ref={contenido}
            // El estado de antes ya no vale: lo dice el aviso de arriba.
            className={clases(
              "will-change-transform",
              egresado && "[&_[data-estado-ficha]]:hidden",
            )}
            onClickCapture={egresado ? sinActuar : undefined}
            onSubmitCapture={egresado ? sinActuar : undefined}
            onKeyDownCapture={egresado ? (e) => e.key === "Enter" && sinActuar(e) : undefined}
          >
            <LimiteFicha clave={p.estancia_id}>
              <ConservarFotos clave={p.estancia_id}>
                <LecturaDeFicha>
                  <Ficha p={p} egresado={egresado} />
                </LecturaDeFicha>
              </ConservarFotos>
            </LimiteFicha>
          </div>
        </div>
      </div>
    </>
  );
}
