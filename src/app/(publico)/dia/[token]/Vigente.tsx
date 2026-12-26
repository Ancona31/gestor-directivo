"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Boton, Icono } from "@/componentes/ui";
import type { ProgramacionDelDia } from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { DiaPublicado } from "./DiaPublicado";

/** Con la pantalla a la vista: apagado el enlace, en menos de 30 segundos deja de verse. */
const COMPROBAR_MS = 20_000;
/** Lo que no cambia la huella («Hay cambios que aún no se liberan») se relee con menos frecuencia. */
const RELEER_MS = 120_000;
/** Una comprobación sin respuesta no se queda esperando. */
const PACIENCIA_MS = 8_000;

/** La huella de ahora; null: ya no abre; undefined: no se pudo saber. */
async function preguntar(token: string): Promise<string | null | undefined> {
  try {
    const r = await fetch("/api/quirofano/dia", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
      cache: "no-store",
      signal: AbortSignal.timeout(PACIENCIA_MS),
    });
    return r.ok ? ((await r.json()) as { huella: string | null }).huella : undefined;
  } catch {
    return undefined;
  }
}

/**
 * La programación solo mientras su enlace abre:
 *  - a la medianoche de la unidad se vacía sola, aunque no haya red, y vuelve a leer;
 *  - a la vista, pregunta cada 20 segundos: si se apagó, se vacía; si salió otra versión, la lee;
 *  - al salir de la página se vacía, y al volver comprueba antes de enseñar nada.
 */
export function Vigente({
  token,
  datos,
}: {
  token: string;
  datos: Extract<ProgramacionDelDia, { estado: "publicada" }>;
}) {
  const router = useRouter();
  /** Lo que ya no se enseña: `datos` tapados hasta que lleguen otros o se compruebe que siguen. */
  const [tapados, setTapados] = useState<typeof datos | null>(null);
  const [sinRed, setSinRed] = useState(false);
  const turno = useRef(0);
  const leidos = useRef({ datos, en: 0, vencen: Infinity });

  useEffect(() => {
    const ahora = Date.now();
    leidos.current = { datos, en: ahora, vencen: ahora + datos.faltanMs };
  }, [datos]);

  const comprobar = useCallback(async () => {
    const mio = ++turno.current;
    const l = leidos.current;
    const huella = await preguntar(token);
    if (mio !== turno.current || document.visibilityState !== "visible") return;
    if (huella === undefined) return setSinRed(true);
    setSinRed(false);
    const ahora = Date.now();
    const igual = huella === l.datos.huella && ahora < l.vencen;
    if (igual) setTapados((t) => (t === l.datos ? null : t));
    // Apagado o terminado: fuera de la vista ya, sin esperar la lectura.
    else if (huella === null || ahora >= l.vencen) setTapados(l.datos);
    if (!igual || ahora - l.en >= RELEER_MS) {
      l.en = ahora;
      router.refresh();
    }
  }, [router, token]);

  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void comprobar();
    }, COMPROBAR_MS);
    const alCambiar = () => {
      if (document.visibilityState === "visible") return void comprobar();
      turno.current++;
      setTapados(leidos.current.datos);
    };
    const alSalir = () => {
      turno.current++;
      setTapados(leidos.current.datos);
    };
    // Con «atrás», el navegador puede devolver la página tal como quedó.
    const alMostrar = (e: PageTransitionEvent) => e.persisted && void comprobar();
    document.addEventListener("visibilitychange", alCambiar);
    window.addEventListener("pagehide", alSalir);
    window.addEventListener("pageshow", alMostrar);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", alCambiar);
      window.removeEventListener("pagehide", alSalir);
      window.removeEventListener("pageshow", alMostrar);
    };
  }, [comprobar]);

  // La medianoche: no depende de la red ni de la hora que tenga el celular.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setTapados(datos);
      void comprobar();
    }, datos.faltanMs);
    return () => window.clearTimeout(t);
  }, [datos, comprobar]);

  if (tapados !== datos) return <DiaPublicado datos={datos} />;
  return (
    <div className="dp-vacio" data-comprobando="" role="status">
      <Icono nombre="candado" tamano={44} />
      <h1>{sinRed ? "Sin conexión" : "Comprobando el enlace"}</h1>
      {sinRed ? (
        <>
          <p>No se pudo comprobar que el enlace siga activo.</p>
          <Boton variante="gris" onClick={() => void comprobar()}>
            Reintentar
          </Boton>
        </>
      ) : null}
    </div>
  );
}
