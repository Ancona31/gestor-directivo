"use client";

/**
 * Barra «Sigue» (mesa de Piso, paquete 1; entrevista del 2-dic, puntos 4 y 7): después de cada
 * «Hecho» (fin de un embudo corto, un pendiente palomeado en la ficha, «Sigue igual»), abajo, al
 * alcance del pulgar: qué se hizo, «Deshacer» y UN botón con lo siguiente de ese paciente (el
 * `siguientePaso` que ya calcula el dominio) o «Volver a Hoy». Sustituye las pantallas finales de
 * trámite («Listo»). No es un diálogo ni tapa nada: se va sola a los 10 s o con ✕.
 *
 * Se pinta en el marco del personal (no en cada pantalla), así sobrevive al regreso desde un
 * embudo. Con un diálogo abierto (lista de Hoy en el piso) se pinta dentro de él para poder
 * tocarse. Sobre la barra de pestañas del teléfono, nunca encima de ella.
 */
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { CuadroIcono, Icono, clases } from "@/componentes/ui";
import {
  anotarRuta,
  cerrarSigue,
  textoSigue,
  useHechoSigue,
  usePasoVisible,
  type Mostrado,
} from "./barra-sigue";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { TarjetaDeChoque, type PreguntaDeChoque } from "@/componentes/censo/TarjetaDeChoque";
import { useAnunciaDeshacer } from "./deshacer-a-la-vista";
import { useTarjetaAbierta } from "./tarjeta-abierta";

/** El diálogo abierto donde va la barra, sin contar el de su propia tarjeta de choque. */
const dialogoAbierto = () =>
  [...document.querySelectorAll("dialog[open]:not([data-cerrando])")].find(
    (d) => d.querySelector('[data-prueba="choque-de-guardado"]')?.closest("dialog") !== d,
  ) ?? null;

/** Cuánto se queda a la vista (la pendientera pide no menos de 10 s). */
const DURACION_MS = 10_000;
const DURACION_DESHECHO_MS = 4_000;

export function BarraSigue() {
  const ruta = usePathname();
  useEffect(() => {
    // La búsqueda no cuenta: con ?paciente= la ficha es la misma pantalla.
    anotarRuta(ruta);
  }, [ruta]);
  const hecho = useHechoSigue();
  if (!hecho) return null;
  return <Contenido key={hecho.id} h={hecho} ruta={ruta} />;
}

function Contenido({ h, ruta }: { h: Mostrado; ruta: string }) {
  const router = useRouter();
  const visible = usePasoVisible(h.estanciaId);
  const [deshecho, setDeshecho] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Alguien ya lo cambió: la tarjeta toma el lugar de la barra, que se va con ella.
  const [noSePuede, setNoSePuede] = useState<PreguntaDeChoque | null>(null);
  const [deshaciendo, iniciar] = useTransition();
  // Mientras se pueda deshacer, el aviso de prioritarios no se abre encima.
  useAnunciaDeshacer(Boolean(h.deshacer) && !deshecho);
  const [destino, setDestino] = useState<Element | null>(null);
  const [abajo, setAbajo] = useState(0);
  // La tarjeta del paciente se abre y se cierra sin cambiar de ruta: también se vuelve a medir.
  const tarjeta = useTarjetaAbierta();

  // Dentro del diálogo abierto (si lo hay) y sobre la barra de pestañas (si se ve y no la tapa
  // otra pantalla, como la ficha empujada del teléfono).
  useLayoutEffect(() => {
    const medir = () => {
      const d = dialogoAbierto();
      setDestino(d);
      const x = window.innerWidth / 2;
      const y = window.innerHeight - 24;
      const encima = document.elementFromPoint(x, y);
      const pestanas = encima?.closest(".borde-pestanas");
      setAbajo(
        pestanas ? Math.max(0, window.innerHeight - pestanas.getBoundingClientRect().top) : 0,
      );
    };
    medir();
    // La pantalla de destino termina de pintarse un momento después del regreso.
    const t = window.setTimeout(medir, 350);
    // Al girar o cambiar el alto visible se vuelve a medir: la altura de la barra de pestañas no se guarda de una orientación a otra.
    const vv = window.visualViewport;
    window.addEventListener("resize", medir);
    window.addEventListener("orientationchange", medir);
    vv?.addEventListener("resize", medir);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("resize", medir);
      window.removeEventListener("orientationchange", medir);
      vv?.removeEventListener("resize", medir);
    };
  }, [ruta, tarjeta]);
  useEffect(() => {
    if (!destino) return;
    // Si queda otro abierto (la tarjeta bajo la hoja que se cerró), pasa a él.
    const alCerrar = () => setDestino(dialogoAbierto());
    destino.addEventListener("close", alCerrar);
    return () => destino.removeEventListener("close", alCerrar);
  }, [destino]);

  // Se va sola; tocarla o enfocarla no la detiene (no bloquea a nadie), pero «Deshacer» reinicia.
  useEffect(() => {
    if (deshaciendo || noSePuede) return;
    const t = window.setTimeout(
      () => cerrarSigue(h.id),
      deshecho ? DURACION_DESHECHO_MS : DURACION_MS,
    );
    return () => window.clearTimeout(t);
  }, [h.id, deshecho, deshaciendo, noSePuede]);

  // Lo siguiente: el paso de la ficha a la vista (si no es lo que se acaba de hacer); si no,
  // «Volver a Hoy» (fuera de Hoy). Uno solo.
  const paso =
    visible &&
    visible.paso.accionable &&
    !(h.excluir ?? []).includes(visible.paso.accion) &&
    (visible.ruta || visible.alTocar)
      ? visible
      : null;
  const enHoy = ruta === "/hoy" || ruta.startsWith("/hoy/");
  const principal: { texto: string; ir: () => void } | null = deshecho
    ? null
    : paso
      ? {
          texto: textoSigue(paso.paso),
          ir: () => {
            cerrarSigue(h.id);
            if (paso.ruta) router.push(paso.ruta);
            else paso.alTocar?.();
          },
        }
      : h.sugerido
        ? {
            texto: h.sugerido.texto,
            ir: () => {
              cerrarSigue(h.id);
              router.push(h.sugerido!.ruta);
            },
          }
        : !enHoy
          ? {
              texto: "Volver a Resumen",
              ir: () => {
                cerrarSigue(h.id);
                router.push("/hoy");
              },
            }
          : null;

  const deshacer = () =>
    iniciar(async () => {
      if (!h.deshacer) return;
      setError(null);
      const e = await h.deshacer
        .hacer()
        .catch(siFallaLaAccion(() => "No hubo conexión. Intenta de nuevo."));
      if (e) {
        if (typeof e === "string") setError(e);
        else setNoSePuede(e);
        // Si no se deshizo porque alguien ya lo cambió, lo de abajo se ve como está ahora.
        router.refresh();
      } else {
        setDeshecho(true);
        router.refresh();
      }
    });

  const barra = (
    <div
      role="status"
      aria-live="polite"
      data-barra-sigue=""
      data-fijo-abajo=""
      style={{
        bottom: `calc(${abajo}px + max(0.75rem, env(safe-area-inset-bottom)))`,
        // Centrada entre las zonas seguras laterales (cámara o franja del sistema a un lado).
        left: "calc(50% + (env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)) / 2)",
        width:
          "min(26rem, calc(100% - 1.5rem - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)))",
      }}
      className={clases(
        "vidrio vidrio-barra esquina-continua fixed z-[70] flex -translate-x-1/2 flex-col gap-2.5 rounded-[1.6rem] p-3",
        "motion-safe:animate-[barra-sigue-entra_var(--duracion-media)_var(--ease-salida)_both]",
      )}
    >
      <div className="flex items-start gap-3">
        <CuadroIcono
          icono={deshecho ? "deshacer" : (h.icono ?? "cheque")}
          color={deshecho ? "azul" : (h.color ?? "verde")}
          tamano="normal"
        />
        <div className="flex min-w-0 flex-1 flex-col pt-0.5">
          <p
            data-prueba="resultado-salida"
            className="text-subencabezado font-semibold text-texto texto-sobre-vidrio"
          >
            {deshecho
              ? ((typeof h.textoDeshecho === "function" ? h.textoDeshecho() : h.textoDeshecho) ??
                "Se deshizo")
              : h.titulo}
          </p>
          {h.detalle && !deshecho ? (
            <p className="line-clamp-2 text-pie text-texto-secundario">{h.detalle}</p>
          ) : null}
          {error ? (
            <p role="alert" className="text-pie font-semibold text-rojo-texto">
              No se deshizo: {error}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          aria-label="Cerrar aviso"
          onClick={() => cerrarSigue(h.id)}
          className="boton-resorte relative -mt-0.5 -mr-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full text-texto-secundario after:absolute after:-inset-1.5 after:content-[''] hover:bg-relleno"
        >
          <Icono nombre="cruz" tamano={14} grosor={2.4} />
        </button>
      </div>
      {(h.deshacer || h.otra || h.conIcono?.length || h.imprimir) && !deshecho ? (
        <div className="flex min-h-11 flex-wrap items-center gap-1">
          {h.deshacer ? (
            <button
              type="button"
              disabled={deshaciendo}
              aria-busy={deshaciendo || undefined}
              onClick={deshacer}
              className="boton-resorte inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-subencabezado font-semibold text-acento disabled:opacity-60"
            >
              <Icono nombre="deshacer" tamano={16} grosor={2.3} />
              {deshaciendo ? "Deshaciendo…" : (h.deshacer.etiqueta ?? "Deshacer")}
            </button>
          ) : null}
          {h.conIcono?.map((x) => (
            <button
              key={x.etiqueta}
              type="button"
              aria-label={x.etiqueta}
              onClick={() => {
                x.alElegir();
                cerrarSigue(h.id);
              }}
              className="boton-resorte inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-subencabezado font-semibold text-acento"
            >
              <Icono nombre={x.icono} tamano={16} grosor={2.2} />
              <span aria-hidden="true">{x.texto}</span>
            </button>
          ))}
          {h.imprimir ? (
            <button
              type="button"
              aria-label={h.imprimir.etiqueta}
              data-imprimir-solicitud=""
              onClick={() => {
                h.imprimir!.alElegir();
                cerrarSigue(h.id);
              }}
              className="boton-resorte inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-subencabezado font-semibold text-acento"
            >
              <Icono nombre="imprimir" tamano={16} grosor={2.2} />
              <span aria-hidden="true">Imprimir</span>
            </button>
          ) : null}
          {h.otra ? (
            <button
              type="button"
              onClick={() => {
                cerrarSigue(h.id);
                router.push(h.otra!.href);
              }}
              className="boton-resorte inline-flex h-11 shrink-0 items-center rounded-full px-2.5 text-subencabezado font-semibold text-acento"
            >
              {h.otra.etiqueta}
            </button>
          ) : null}
          {principal ? <Principal {...principal} /> : null}
        </div>
      ) : principal ? (
        <div className="flex justify-end">
          <Principal {...principal} />
        </div>
      ) : null}
    </div>
  );

  if (typeof document === "undefined") return null;
  const lugar = destino?.isConnected ? destino : document.body;
  // En el mismo lugar que la barra: si la ficha se abre después, la tarjeta pasa a ella y queda encima.
  if (noSePuede)
    return createPortal(
      <TarjetaDeChoque pregunta={noSePuede} alCerrar={() => cerrarSigue(h.id)} />,
      lugar,
    );
  return createPortal(barra, lugar);
}

/**
 * El botón de lo siguiente, tintado (no relleno): la pantalla de abajo ya tiene su única acción
 * rellena (la tarjeta «Ahora» de Hoy, el botón azul de la ficha, que suele ser esta misma acción).
 * Un solo botón relleno por pantalla (integración e1 + e3); la barra destaca por su material.
 */
function Principal({ texto, ir }: { texto: string; ir: () => void }) {
  return (
    <button
      type="button"
      onClick={ir}
      data-barra-sigue-principal=""
      className="boton-resorte ml-auto inline-flex h-11 min-w-0 items-center gap-1 rounded-full bg-acento-suave px-4 text-subencabezado font-semibold text-acento"
    >
      <span className="truncate">{texto}</span>
      <Icono nombre="chevron-derecha" tamano={15} grosor={2.6} className="shrink-0 opacity-80" />
    </button>
  );
}
