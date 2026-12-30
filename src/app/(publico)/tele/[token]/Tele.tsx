"use client";

import { useEffect, useState } from "react";
import { Anuncio } from "@/componentes/atencion/Anuncio";
import { ListaDeTurnos, YA_NO_HAY } from "@/componentes/atencion/ListaDeTurnos";
import type { Anuncio as Datos, LoDeLaTele } from "@/lib/dominio/atencion";

const PREGUNTAR_MS = 5_000;
/** Cambiada o inventada, o con demasiadas preguntas: se vuelve a intentar cada minuto. */
const ESPERA_MS = 60_000;
/** Sin poder preguntar, a los 2 minutos se tapa: lo que dice ya no es de fiar. */
const SIN_RED_MS = 120_000;
const PACIENCIA_MS = 8_000;
const CADA_ANUNCIO_MS = 7_000;

/** undefined: no se pudo. */
async function mandar<T>(
  ruta: string,
  cuerpo: object,
  leer: (r: Response) => Promise<T>,
): Promise<T | undefined> {
  try {
    const r = await fetch(ruta, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
      cache: "no-store",
      signal: AbortSignal.timeout(PACIENCIA_MS),
    });
    return r.ok ? await leer(r) : undefined;
  } catch {
    return undefined;
  }
}
const pedir = (token: string) =>
  mandar(
    "/api/atencion/tele",
    { token },
    async (r) => ((await r.json()) as { tele: LoDeLaTele }).tele,
  );

/** Las imágenes que ya bajaron, por su id. Cada una se pide una vez; la que falle, otra vez con la siguiente lectura. */
type Imagenes = Readonly<Record<string, string>>;

function useTele(token: string): { tele: LoDeLaTele | "sin_red" | null; imagenes: Imagenes } {
  const [tele, setTele] = useState<LoDeLaTele | "sin_red" | null>(null);
  const [imagenes, setImagenes] = useState<Imagenes>({});
  useEffect(() => {
    let vivo = true;
    let reloj: number | undefined;
    let ultima = Date.now();
    // Aquí mismo, para que cada lectura sepa cuáles ya están o vienen en camino.
    const bajadas = new Map<string, string | null>();
    const traer = async (anuncios: Datos[]) => {
      const van = new Set(anuncios.flatMap((a) => a.imagen ?? []));
      const pintar = () =>
        setImagenes(
          Object.fromEntries([...bajadas].flatMap(([k, url]) => (url ? [[k, url]] : []))),
        );
      for (const [imagen, url] of bajadas)
        if (url && !van.has(imagen)) {
          bajadas.delete(imagen);
          pintar();
          URL.revokeObjectURL(url);
        }
      for (const imagen of van) {
        if (bajadas.has(imagen)) continue;
        bajadas.set(imagen, null);
        const jpg = await mandar("/api/atencion/tele/imagen", { token, imagen }, (r) => r.blob());
        if (!jpg || !vivo) {
          bajadas.delete(imagen);
          continue;
        }
        bajadas.set(imagen, URL.createObjectURL(jpg));
        pintar();
      }
    };
    const preguntar = async () => {
      window.clearTimeout(reloj);
      const r = await pedir(token);
      if (!vivo) return;
      if (r) {
        ultima = Date.now();
        setTele(r);
        if (r.estado === "abierta") void traer(r.anuncios);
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
      for (const url of bajadas.values()) if (url) URL.revokeObjectURL(url);
    };
  }, [token]);
  return { tele, imagenes };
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
  const { tele, imagenes } = useTele(token);
  if (!tele) return null;
  if (tele === "sin_red")
    return (
      <Solo titulo="Sin conexión" texto="Los turnos regresan solos en cuanto haya internet." />
    );
  if (tele.estado === "abierta") return <Turnos tele={tele} imagenes={imagenes} />;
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

export function Turnos({ tele, imagenes = {} }: { tele: Abierta; imagenes?: Imagenes }) {
  const { lista, libres } = tele;
  const anuncios = (
    <Anuncios
      anuncios={tele.anuncios.filter((a) => !a.imagen || imagenes[a.imagen])}
      imagenes={imagenes}
    />
  );
  const sinLugar = libres === 0 || undefined;
  if (!lista)
    return (
      <div className="tele-dos" data-sin-lista data-sin-lugar={sinLugar}>
        <section className="tele-lado">
          <Pase tele={tele} />
          <ElQR tele={tele} aviso={sinLugar && !tele.sinTurnos ? `${YA_NO_HAY}. ` : ""} />
        </section>
        {anuncios}
      </div>
    );
  return (
    <div className="tele-dos" data-sin-lugar={sinLugar}>
      <ListaDeTurnos turnos={{ ...tele, lista }} />
      <section className="tele-lado">
        {anuncios}
        <ElQR tele={tele} />
      </section>
    </div>
  );
}

type Abierta = Extract<LoDeLaTele, { estado: "abierta" }>;

/** Con la lista apagada: solo quien pasa, en grande. */
function Pase({ tele: { ahora, esperan, sinTurnos } }: { tele: Abierta }) {
  return (
    <div className="tele-pase" data-dentro={ahora?.dentro || undefined} aria-live="polite">
      {/* Con otro número se vuelve a pintar: el cambio se nota de lejos. */}
      {ahora ? (
        <div key={ahora.numero} className="tele-nuevo">
          {ahora.dentro ? null : <span>Pase, turno</span>}
          <b>{ahora.numero}</b>
          <em>{ahora.quien}</em>
          {ahora.dentro ? <span>está con el jefe</span> : null}
        </div>
      ) : esperan ? (
        <em>En un momento pasa el siguiente</em>
      ) : sinTurnos ? (
        <div>
          <em>{sinTurnos.titulo}</em>
          <span>{sinTurnos.texto}</span>
        </div>
      ) : (
        <em>Nadie en espera</em>
      )}
    </div>
  );
}

/** El de hoy: con lugares libres, para sacar turno; si no, para preguntar sin turno. */
function ElQR({ tele: { qr, libres }, aviso = "" }: { tele: Abierta; aviso?: string }) {
  const dice = libres
    ? qr
      ? "Saque su turno aquí"
      : "Pida su turno en jefatura"
    : `${aviso}${qr ? "Todavía puede preguntar aquí, sin turno" : ""}`;
  if (!dice) return null;
  return (
    <div className="tele-qr">
      {qr ? (
        <svg
          viewBox={`-3 -3 ${qr.lado + 6} ${qr.lado + 6}`}
          role="img"
          aria-label="QR para entrar desde su teléfono"
        >
          <path d={qr.d} />
        </svg>
      ) : null}
      <p>
        {dice}
        {qr ? (
          <small>
            {libres
              ? "Con la cámara de su teléfono."
              : "Entre con este código y vea si resuelve su duda."}
          </small>
        ) : null}
      </p>
    </div>
  );
}

/** Cambian solos, con marcas de cuántos son y en cuál va. */
function Anuncios({ anuncios, imagenes }: { anuncios: Datos[]; imagenes: Imagenes }) {
  const [vuelta, setVuelta] = useState(0);
  const varios = anuncios.length > 1;
  useEffect(() => {
    if (!varios) return;
    const reloj = window.setInterval(() => setVuelta((v) => v + 1), CADA_ANUNCIO_MS);
    return () => window.clearInterval(reloj);
  }, [varios]);
  const va = anuncios.length ? vuelta % anuncios.length : 0;
  const a = anuncios[va];
  return (
    <section className="tele-anuncios">
      {a ? (
        <div key={vuelta} className="tele-anuncio">
          <Anuncio anuncio={a} src={a.imagen ? imagenes[a.imagen] : undefined} />
        </div>
      ) : (
        <div className="anuncio" data-dibujo="fecha">
          <h2>Jefatura del servicio</h2>
        </div>
      )}
      {varios ? (
        <div className="tele-marcas" aria-hidden="true">
          {anuncios.map((_, i) => (
            <i key={i} data-va={i === va || undefined} />
          ))}
        </div>
      ) : null}
    </section>
  );
}
