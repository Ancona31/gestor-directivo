"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Boton, Esqueleto, Icono, type NombreIcono } from "@/componentes/ui";
import {
  avisoDeNovedades,
  novedades,
  type ProgramacionDelDia,
  type ProgramacionPublicada,
} from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { ID_ADELANTO } from "./adelanto";
import { DiaPublicado, elDia, INICIO, type Vista } from "./DiaPublicado";
import { Hojas } from "./Hojas";

/** Con la pantalla a la vista: apagado el enlace, en menos de 30 segundos deja de verse. */
const COMPROBAR_MS = 20_000;
/** Sin poder comprobar (no hay red): a los 2 minutos se tapa. */
const SIN_COMPROBAR_MS = 120_000;
/** Lo que no cambia la huella («Hay cambios que aún no se liberan») se relee con menos frecuencia. */
const RELEER_MS = 120_000;
/** «Demasiadas consultas»: se vuelve a intentar cada minuto. */
const ESPERA_MS = 60_000;
/** Una petición sin respuesta no se queda esperando. */
const PACIENCIA_MS = 8_000;
/** El menú de imprimir de un teléfono tapa la página: mientras, no se vacía, pero tampoco para siempre. */
const IMPRIMIENDO_MS = 120_000;
/** Lo que se espera al logo antes de imprimir sin él. */
const LOGO_MS = 3_000;

/** undefined: no se pudo saber. */
async function pedir<T>(token: string, que: "huella" | "programacion"): Promise<T | undefined> {
  try {
    const r = await fetch("/api/quirofano/dia", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, que }),
      cache: "no-store",
      signal: AbortSignal.timeout(PACIENCIA_MS),
    });
    return r.ok ? ((await r.json()) as Record<string, T>)[que] : undefined;
  } catch {
    return undefined;
  }
}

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
 * La programación solo mientras su enlace abre. Los datos no vienen en la página: se piden aparte y viven
 * en memoria, así que al taparla salen también de su código.
 *  - a la medianoche de la unidad se tapa sola, aunque no haya red, y vuelve a leer;
 *  - a la vista, pregunta cada 20 segundos: si se apagó, se tapa; si salió otra versión, la lee. Si en 2
 *    minutos no logra preguntar, se tapa; al volver la red y seguir vigente, regresa sola;
 *  - al salir de la página se tapa, y al volver comprueba antes de enseñar nada, en el mismo lugar;
 *  - si sale otra versión mientras se mira, entra sola, lo dice, y lo que se está leyendo no se mueve.
 */
export function Vigente({ token }: { token: string }) {
  const [leida, setLeida] = useState<ProgramacionDelDia | null>(null);
  const [tapada, setTapada] = useState(false);
  const [sinRed, setSinRed] = useState(false);
  const [vista, setVista] = useState<Vista>(INICIO);
  const [nuevas, setNuevas] = useState<{ fecha: string; version: number }[]>([]);
  /** Los días que se están imprimiendo. */
  const [papel, setPapel] = useState<string[] | null>(null);
  const turno = useRef(0);
  const actual = useRef({ leida: null as ProgramacionDelDia | null, en: 0, vence: Infinity });
  const lugar = useRef<number | null>(null);
  const limite = useRef<number | undefined>(undefined);
  const leyendo = useRef<{ lugar: string; arriba: number }[] | null>(null);
  const imprimiendo = useRef(0);

  const tapar = useCallback(() => {
    lugar.current ??= window.scrollY;
    setTapada(true);
  }, []);
  /** Hubo respuesta: cuentan otra vez los 2 minutos. */
  const contesto = useCallback(() => {
    setSinRed(false);
    window.clearTimeout(limite.current);
    limite.current = window.setTimeout(() => {
      setSinRed(true);
      tapar();
    }, SIN_COMPROBAR_MS);
  }, [tapar]);

  /** Contesta si usó el adelanto. */
  const leer = useCallback(async (): Promise<boolean> => {
    const mio = ++turno.current;
    const adelanto = await delAdelanto();
    const r = adelanto ?? (await pedir<ProgramacionDelDia>(token, "programacion"));
    if (mio !== turno.current) return false;
    if (!r) {
      setSinRed(true);
      return false;
    }
    const previa = actual.current.leida;
    if (previa?.estado === "publicada" && r.estado === "publicada") {
      const salieron = novedades(previa.dias, r.dias);
      if (salieron.length) {
        leyendo.current = queSeLee();
        setNuevas(salieron);
      }
    }
    const ahora = Date.now();
    const vence = r.estado === "publicada" ? ahora + r.faltanMs : Infinity;
    actual.current = { leida: r, en: ahora, vence };
    contesto();
    setLeida(r);
    setTapada(false);
    return adelanto !== undefined;
  }, [token, contesto]);

  const comprobar = useCallback(async (): Promise<void> => {
    const a = actual.current;
    if (a.leida?.estado === "no_disponible") return;
    if (a.leida?.estado === "espera" && Date.now() - a.en < ESPERA_MS) return;
    if (a.leida?.estado !== "publicada") return void (await leer());
    const mio = ++turno.current;
    const huella = await pedir<string | null>(token, "huella");
    if (mio !== turno.current) return;
    if (huella === undefined) return setSinRed(true);
    contesto();
    const ahora = Date.now();
    if (huella === a.leida.huella && ahora < a.vence) {
      setTapada(false);
      if (ahora - a.en < RELEER_MS) return;
    } else if (huella === null || ahora >= a.vence) tapar(); // Sin esperar la lectura.
    await leer();
  }, [token, leer, contesto, tapar]);

  useEffect(() => {
    const inicio = window.setTimeout(async () => {
      const { fecha, sala, servicio, soloCambios } = window.adelantoDelDia?.tocado ?? {};
      setVista({
        fecha: fecha ?? null,
        filtro: {
          sala: sala || null,
          servicio: servicio || null,
          soloCambios: soloCambios ?? false,
        },
      });
      // Entre que llegó el adelanto y ahora pudo pasar un rato: se pregunta si sigue vigente.
      if (await leer()) await comprobar();
    });
    const aLaVista = () => document.visibilityState === "visible";
    const cada = window.setInterval(() => aLaVista() && void comprobar(), COMPROBAR_MS);
    const alSalir = () => {
      if (Date.now() < imprimiendo.current) return;
      turno.current++;
      tapar();
    };
    const alCambiar = () => (aLaVista() ? void comprobar() : alSalir());
    // Con «atrás», el navegador puede devolver la página tal como quedó.
    const alMostrar = (e: PageTransitionEvent) => e.persisted && void comprobar();
    const alVolverLaRed = () => aLaVista() && void comprobar();
    document.addEventListener("visibilitychange", alCambiar);
    window.addEventListener("pagehide", alSalir);
    window.addEventListener("pageshow", alMostrar);
    window.addEventListener("online", alVolverLaRed);
    return () => {
      window.clearTimeout(inicio);
      window.clearInterval(cada);
      window.clearTimeout(limite.current);
      document.removeEventListener("visibilitychange", alCambiar);
      window.removeEventListener("pagehide", alSalir);
      window.removeEventListener("pageshow", alMostrar);
      window.removeEventListener("online", alVolverLaRed);
    };
  }, [leer, comprobar, tapar]);

  const publicada: ProgramacionPublicada | null = leida?.estado === "publicada" ? leida : null;
  // La medianoche: no depende de la red ni de la hora que tenga el celular.
  useEffect(() => {
    if (!publicada) return;
    const t = window.setTimeout(() => {
      tapar();
      void leer();
    }, publicada.faltanMs);
    return () => window.clearTimeout(t);
  }, [publicada, leer, tapar]);

  const seVe = publicada !== null && !tapada;
  // Imprimir: se arman las hojas y se quitan al terminar. Con el teclado o el menú del navegador, todos los días.
  const fechas = publicada?.dias.map((d) => d.fecha).join() ?? "";
  useEffect(() => {
    if (!seVe || !fechas) return;
    const antes = () => {
      imprimiendo.current = Date.now() + IMPRIMIENDO_MS;
      flushSync(() => setPapel((p) => p ?? fechas.split(",")));
    };
    const despues = () => {
      imprimiendo.current = 0;
      setPapel(null);
      if (document.visibilityState !== "visible") tapar();
    };
    window.addEventListener("beforeprint", antes);
    window.addEventListener("afterprint", despues);
    return () => {
      window.removeEventListener("beforeprint", antes);
      window.removeEventListener("afterprint", despues);
    };
  }, [seVe, fechas, tapar]);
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
    imprimiendo.current = Date.now() + IMPRIMIENDO_MS;
    window.print();
  };
  // Antes de que se vea este cuadro: el adelanto sale justo cuando entra lo mismo, sin parpadeo.
  useLayoutEffect(() => {
    if (!leida && !sinRed) return;
    if (window.adelantoDelDia) window.adelantoDelDia.listo = true;
    document.getElementById(ID_ADELANTO)?.replaceChildren();
  }, [leida, sinRed]);
  useLayoutEffect(() => {
    if (leyendo.current && lugar.current === null) noMover(leyendo.current);
    leyendo.current = null;
  }, [leida, nuevas]);
  useLayoutEffect(() => {
    if (!seVe || lugar.current === null) return;
    window.scrollTo({ top: lugar.current, behavior: "instant" });
    lugar.current = null;
  }, [seVe]);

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
  if (leida?.estado === "no_disponible")
    return (
      <Aviso estado="no_disponible" icono="candado" titulo="Este enlace no está activo">
        <p>Pide el actual a quien te lo compartió.</p>
      </Aviso>
    );
  if (leida?.estado === "espera")
    return (
      <Aviso estado="espera" icono="reloj" titulo="Demasiadas consultas">
        <p>Espera un minuto. Esta pantalla se vuelve a abrir sola.</p>
      </Aviso>
    );
  if (sinRed)
    return (
      <Aviso estado="sin_red" icono="candado" titulo="Sin conexión">
        <p>No se pudo comprobar que el enlace siga activo.</p>
        <Boton variante="gris" onClick={() => void comprobar()}>
          Reintentar
        </Boton>
      </Aviso>
    );
  return leida ? (
    <Aviso estado="comprobando" icono="candado" titulo="Comprobando el enlace" />
  ) : (
    <Esqueleto forma="bloque" className="mt-8 h-64 w-full" />
  );
}

function Aviso({
  estado,
  icono,
  titulo,
  children,
}: {
  estado: string;
  icono: NombreIcono;
  titulo: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="dp-vacio" data-estado-publico={estado} role="status">
      <Icono nombre={icono} tamano={44} />
      <h1>{titulo}</h1>
      {children}
    </div>
  );
}
