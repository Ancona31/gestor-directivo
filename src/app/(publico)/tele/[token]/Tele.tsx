"use client";

import { useEffect, useState } from "react";
import { Anuncio } from "@/componentes/atencion/Anuncio";
import type { LoDeLaTele } from "@/lib/dominio/atencion";

const PREGUNTAR_MS = 5_000;
/** Cambiada o inventada, o con demasiadas preguntas: se vuelve a intentar cada minuto. */
const ESPERA_MS = 60_000;
/** Sin poder preguntar, a los 2 minutos se tapa: lo que dice ya no es de fiar. */
const SIN_RED_MS = 120_000;
const PACIENCIA_MS = 8_000;

/** undefined: no se pudo saber. */
async function pedir(token: string): Promise<LoDeLaTele | undefined> {
  try {
    const r = await fetch("/api/atencion/tele", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
      cache: "no-store",
      signal: AbortSignal.timeout(PACIENCIA_MS),
    });
    return r.ok ? ((await r.json()) as { tele: LoDeLaTele }).tele : undefined;
  } catch {
    return undefined;
  }
}

function useTele(token: string): LoDeLaTele | "sin_red" | null {
  const [tele, setTele] = useState<LoDeLaTele | "sin_red" | null>(null);
  useEffect(() => {
    let vivo = true;
    let reloj: number | undefined;
    let ultima = Date.now();
    const preguntar = async () => {
      window.clearTimeout(reloj);
      const r = await pedir(token);
      if (!vivo) return;
      if (r) {
        ultima = Date.now();
        setTele(r);
      } else if (Date.now() - ultima > SIN_RED_MS) setTele("sin_red");
      window.clearTimeout(reloj);
      reloj = window.setTimeout(preguntar, !r || r.estado === "abierta" ? PREGUNTAR_MS : ESPERA_MS);
    };
    void preguntar();
    window.addEventListener("online", preguntar);
    return () => {
      vivo = false;
      window.clearTimeout(reloj);
      window.removeEventListener("online", preguntar);
    };
  }, [token]);
  return tele;
}

/** Que la pantalla no se apague sola mientras está a la vista. Si el aparato no sabe hacerlo, sigue igual. */
function usePantallaPrendida() {
  useEffect(() => {
    const prender = () => {
      if (document.visibilityState === "visible")
        void navigator.wakeLock?.request("screen").catch(() => undefined);
    };
    prender();
    document.addEventListener("visibilitychange", prender);
    return () => document.removeEventListener("visibilitychange", prender);
  }, []);
}

export function Tele({ token }: { token: string }) {
  usePantallaPrendida();
  const tele = useTele(token);
  if (!tele) return null;
  if (tele === "sin_red")
    return (
      <Solo titulo="Sin conexión" texto="Los turnos regresan solos en cuanto haya internet." />
    );
  if (tele.estado === "abierta") return <Turnos tele={tele} />;
  return tele.estado === "espera" ? (
    <Solo titulo="Un momento" texto="Los turnos salen solos." />
  ) : (
    <Solo
      titulo="Esta dirección ya no enseña los turnos"
      texto="La nueva está en Atención a pacientes, en la parte Tele."
    />
  );
}

function Solo({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="tele-solo" role="status">
      <h1>{titulo}</h1>
      <p>{texto}</p>
    </div>
  );
}

export function Turnos({ tele }: { tele: Extract<LoDeLaTele, { estado: "abierta" }> }) {
  const { ahora, siguen, anuncio, qr, quedan } = tele;
  return (
    <>
      <section className="tele-turnos">
        <div className="tele-pase" aria-live="polite">
          {/* Con otro número se vuelve a pintar: el cambio se nota de lejos. */}
          {ahora ? (
            <div key={ahora.numero} className="tele-nuevo">
              <span>Pase, turno</span>
              <b>{ahora.numero}</b>
              <em>{ahora.quien}</em>
            </div>
          ) : (
            <em>En un momento pasa el siguiente</em>
          )}
        </div>
        <div className="tele-siguen">
          <h2>Siguen</h2>
          <ol>
            {siguen.map((t) => (
              <li key={t.numero}>
                <b>{t.numero}</b>
                {t.quien}
              </li>
            ))}
            {siguen.length ? null : <li>Nadie en espera</li>}
          </ol>
        </div>
        {qr ? (
          <div className="tele-qr">
            <svg
              viewBox={`-3 -3 ${qr.lado + 6} ${qr.lado + 6}`}
              role="img"
              aria-label="QR para entrar desde su teléfono"
            >
              <path d={qr.d} />
            </svg>
            <p>{quedan ? "Saque su turno aquí" : "Consulte aquí, sin turno"}</p>
          </div>
        ) : null}
      </section>
      <section className="tele-anuncios">
        <Anuncio anuncio={anuncio} />
      </section>
    </>
  );
}
