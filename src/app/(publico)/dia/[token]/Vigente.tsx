"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Icono } from "@/componentes/ui";
import {
  avisoDeNovedades,
  novedades,
  type ProgramacionDelDia,
  type ProgramacionPublicada,
} from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { SinPrograma } from "../../_publico/SinPrograma";
import { useVigente } from "../../_publico/useVigente";
import { ID_ADELANTO } from "./adelanto";
import { DiaPublicado, elDia, INICIO, type Vista } from "./DiaPublicado";
import { Hojas } from "./Hojas";

/** Lo que se espera al logo antes de imprimir sin él. */
const LOGO_MS = 3_000;

/** La primera lectura ya viene en camino (`adelanto.ts`), salvo que se haya salido de la página. */
async function delAdelanto(): Promise<ProgramacionDelDia | undefined> {
  const a = window.adelantoDelDia;
  if (!a || a.listo || a.tapado) return undefined;
  const r = (await a.peticion)?.programacion as ProgramacionDelDia | undefined;
  // Ya está en manos del programa: no queda otra copia.
  a.peticion = Promise.resolve(undefined);
  if (a.tapado || !r) return undefined;
  return r.estado === "publicada"
    ? { ...r, faltanMs: Math.max(0, r.faltanMs - (Date.now() - a.en)) }
    : r;
}

/** Lo que tapa el encabezado de la tabla al desplazar. */
const BAJO_EL_ENCABEZADO = 56;
/** Dónde están en la pantalla las cirugías que se están leyendo. */
function queSeLee(): { lugar: string; arriba: number }[] {
  return [...document.querySelectorAll<HTMLElement>("[data-lugar]")]
    .map((e) => ({ lugar: e.dataset.lugar!, caja: e.getBoundingClientRect() }))
    .filter(
      ({ caja }) =>
        caja.height > 0 && caja.top >= BAJO_EL_ENCABEZADO && caja.top < window.innerHeight,
    )
    .map(({ lugar, caja }) => ({ lugar, arriba: caja.top }));
}
/** Deja en el mismo lugar la primera que siga ahí: lo que entró o salió arriba no la mueve. */
function noMover(antes: { lugar: string; arriba: number }[]) {
  const ahora = [...document.querySelectorAll<HTMLElement>("[data-lugar]")].filter(
    (e) => e.offsetHeight > 0,
  );
  for (const a of antes) {
    const e = ahora.find((x) => x.dataset.lugar === a.lugar);
    if (!e) continue;
    window.scrollBy({ top: e.getBoundingClientRect().top - a.arriba, behavior: "instant" });
    return;
  }
}

/**
 * La programación solo mientras su enlace abre (`useVigente`): a la medianoche de la unidad se tapa sola y vuelve
 * a leer. Si sale otra versión mientras se mira, entra sola, lo dice, y lo que se está leyendo no se mueve.
 */
export function Vigente({ token }: { token: string }) {
  const [vista, setVista] = useState<Vista>(INICIO);
  const [nuevas, setNuevas] = useState<{ fecha: string; version: number }[]>([]);
  /** Los días que se están imprimiendo. */
  const [papel, setPapel] = useState<string[] | null>(null);
  const leyendo = useRef<{ lugar: string; arriba: number }[] | null>(null);
  const { leida, tapada, sinRed, comprobar, alImprimir } = useVigente<ProgramacionDelDia>(
    token,
    "/api/quirofano/dia",
    useRef({
      alEmpezar: () => {
        const { fecha, sala, servicio, soloCambios } = window.adelantoDelDia?.tocado ?? {};
        setVista({
          fecha: fecha ?? null,
          filtro: {
            sala: sala || null,
            servicio: servicio || null,
            soloCambios: soloCambios ?? false,
          },
        });
      },
      adelanto: delAdelanto,
      alLlegar: (previa: ProgramacionDelDia | null, llega: ProgramacionDelDia) => {
        if (previa?.estado !== "publicada" || llega.estado !== "publicada") return;
        const salieron = novedades(previa.dias, llega.dias);
        if (!salieron.length) return;
        leyendo.current = queSeLee();
        setNuevas(salieron);
      },
    }),
  );

  const publicada: ProgramacionPublicada | null = leida?.estado === "publicada" ? leida : null;

  const seVe = publicada !== null && !tapada;
  // Imprimir: se arman las hojas y se quitan al terminar. Con el teclado o el menú del navegador, todos los días.
  const fechas = publicada?.dias.map((d) => d.fecha).join() ?? "";
  useEffect(() => {
    if (!seVe || !fechas) return;
    const antes = () => flushSync(() => setPapel((p) => p ?? fechas.split(",")));
    const despues = () => setPapel(null);
    window.addEventListener("beforeprint", antes);
    window.addEventListener("afterprint", despues);
    return () => {
      window.removeEventListener("beforeprint", antes);
      window.removeEventListener("afterprint", despues);
    };
  }, [seVe, fechas]);
  const entendido = () => {
    leyendo.current = queSeLee();
    setNuevas([]);
  };
  const imprimir = async (cuales: string[]) => {
    flushSync(() => setPapel(cuales));
    const logos = [...document.querySelectorAll<HTMLImageElement>(".dp-hojas img")];
    if (logos.some((l) => !l.complete))
      await Promise.race([
        Promise.all(logos.map((l) => l.decode().catch(() => undefined))),
        new Promise((r) => window.setTimeout(r, LOGO_MS)),
      ]);
    alImprimir();
    window.print();
  };
  // Antes de que se vea este cuadro: el adelanto sale justo cuando entra lo mismo, sin parpadeo.
  useLayoutEffect(() => {
    if (!leida && !sinRed) return;
    if (window.adelantoDelDia) window.adelantoDelDia.listo = true;
    document.getElementById(ID_ADELANTO)?.replaceChildren();
  }, [leida, sinRed]);
  useLayoutEffect(() => {
    if (leyendo.current) noMover(leyendo.current);
    leyendo.current = null;
  }, [leida, nuevas]);

  if (publicada && seVe) {
    const aviso = avisoDeNovedades(nuevas, elDia(publicada, vista.fecha)?.fecha ?? "");
    return (
      <>
        <DiaPublicado
          datos={publicada}
          token={token}
          vista={vista}
          aviso={
            aviso ? (
              <div className="dp-av" data-version-nueva="">
                <Icono nombre="repetir" tamano={22} />
                <p>
                  <b>{aviso.titulo}</b>
                  {aviso.detalle}
                </p>
                <button type="button" className="dp-boton" onClick={entendido}>
                  Entendido
                </button>
              </div>
            ) : null
          }
          alCambiar={setVista}
          alImprimir={(cuales) => void imprimir(cuales)}
        />
        {papel ? <Hojas datos={publicada} token={token} fechas={papel} /> : null}
      </>
    );
  }
  return <SinPrograma leida={leida} sinRed={sinRed} comprobar={comprobar} clase="dp-vacio" />;
}
