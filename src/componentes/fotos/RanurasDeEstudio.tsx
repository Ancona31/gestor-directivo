"use client";

/**
 * Las fotos de un estudio de imagen con su vista (1129), en el ingreso («Fotos del estudio de la
 * lesión») y en el cierre de la cirugía («Resultado posquirúrgico · AP y lateral»):
 *  - Radiografía (la de omisión): dos ranuras, AP y Lateral. Un toque abre la cámara; también de
 *    la galería. «Están al revés» intercambia las dos. Una sola proyección vale.
 *  - TAC o Resonancia: varias fotos de cortes representativos (vista «corte»), que se combinan
 *    con la radiografía.
 * Cada foto se comprime al elegirla (como «Agregar estudio») y vive solo en memoria: nunca en el
 * borrador ni en el almacenamiento del navegador. Quien la usa guarda la lista (`fotos`).
 * Como en «Agregar estudio», se guarda la foto COMPLETA; «Recortar» bajo cada foto abre el recorte
 * en el marco recto (`modoDeRecorte("estudio")`), siempre desde la foto original, y el recorte
 * reemplaza a la foto en su ranura antes de subirse (igual que «Repetir»). Sin tocarlo, nada cambia.
 */
import { useEffect, useRef, useState } from "react";
import { Aviso, Icono } from "@/componentes/ui";
import { clases } from "@/componentes/ui/clases";
import { FotoLocal } from "@/componentes/fotos/FotoLocal";
import { RecorteDocumento } from "@/componentes/fotos/RecorteDocumento";
import { comprimirEstudio } from "@/lib/archivos/comprimir";
import { OBJETIVO_ESTUDIO } from "@/lib/archivos/reglas";
import { modoDeRecorte } from "@/lib/dominio/censo/recorte-fotos";
import {
  ETIQUETA_VISTA,
  TIPOS_ESTUDIO_IMAGEN,
  resumenDeVistas,
  type TipoEstudioImagen,
  type VistaEstudio,
} from "@/lib/dominio/censo/estudios-de-imagen";
import { abrirCamara, abrirGaleria } from "@/app/(personal)/_piso/FotoDePendiente";

export interface FotoTomada {
  /** Única en la pantalla (para no subirla dos veces al reintentar). */
  clave: string;
  vista: VistaEstudio;
  modalidad: TipoEstudioImagen;
  blob: Blob;
  url: string;
  /** La foto tal como se tomó: de ella parte siempre «Recortar». */
  original?: Blob;
  /** Ya se recortó (la ranura lo marca con `data-recortada`). */
  recortada?: boolean;
}

/** Cortes por tipo de estudio, como máximo (el internamiento tiene su propio tope de archivos). */
const MAX_CORTES = 6;
const BYTES_MAXIMOS_ORIGINAL = 40 * 1024 * 1024;

let contador = 0;
const nuevaClave = () => `${Date.now().toString(36)}-${(contador += 1)}`;

/** Lo que dice la línea de estado debajo de las ranuras. */
export function estadoDeFotos(
  fotos: readonly FotoTomada[],
  tipo: TipoEstudioImagen = "rx",
): string {
  const ap = fotos.some((f) => f.vista === "ap");
  const lat = fotos.some((f) => f.vista === "lateral");
  if (fotos.length === 0 && tipo !== "rx") return "Toca Corte 1: abre la cámara.";
  if (fotos.length === 0) return "Toca AP y luego Lateral: abre la cámara.";
  const r = resumenDeVistas(fotos);
  if (ap && !lat) return `Listo: ${r}. Sin lateral; se puede agregar después.`;
  if (lat && !ap) return `Listo: ${r}. Sin AP; se puede agregar después.`;
  return `Listo: ${r}.`;
}

export function RanurasDeEstudio({
  prefijo,
  fotos,
  alCambiar,
  tipos = ["rx", "tac", "rm"],
  alAbrir = "rx",
}: {
  /** Para los id de los controles (p. ej. «lesion», «resultado»). */
  prefijo: string;
  fotos: readonly FotoTomada[];
  alCambiar: (f: FotoTomada[]) => void;
  /** Los tipos que se ofrecen; con uno solo no hay selector. */
  tipos?: readonly TipoEstudioImagen[];
  /** El tipo con que abre: el que se pidió. */
  alAbrir?: TipoEstudioImagen;
}) {
  const [tipo, setTipo] = useState<TipoEstudioImagen>(alAbrir);
  const [preparando, setPreparando] = useState(false);
  // Las que se están comprimiendo ya se ven en su lugar («ap», «lateral» o «corte»).
  const [previas, setPrevias] = useState<Partial<Record<VistaEstudio, Blob>>>({});
  const [problema, setProblema] = useState<string | null>(null);
  // La lista vigente para las respuestas asíncronas (la compresión tarda).
  const vigentes = useRef(fotos);
  useEffect(() => {
    vigentes.current = fotos;
  }, [fotos]);

  const ap = fotos.find((f) => f.vista === "ap");
  const lat = fotos.find((f) => f.vista === "lateral");
  const cortes = (m: TipoEstudioImagen) =>
    fotos.filter((f) => f.vista === "corte" && f.modalidad === m);

  async function preparar(
    archivos: readonly File[],
    lugares: readonly VistaEstudio[],
  ): Promise<{ blob: Blob; url: string; original: Blob }[]> {
    setProblema(null);
    const r: { blob: Blob; url: string; original: Blob }[] = [];
    setPreparando(true);
    setPrevias(
      Object.fromEntries(
        archivos.flatMap((a, i) =>
          a.type.startsWith("image/") && a.size <= BYTES_MAXIMOS_ORIGINAL ? [[lugares[i], a]] : [],
        ),
      ),
    );
    try {
      for (const a of archivos) {
        if (!a.type.startsWith("image/")) {
          setProblema("Elige una foto (JPG, PNG o WebP).");
          continue;
        }
        if (a.size > BYTES_MAXIMOS_ORIGINAL) {
          setProblema("El archivo es demasiado grande para ser una foto. Tómala de nuevo.");
          continue;
        }
        try {
          const blob = await comprimirEstudio(a);
          r.push({ blob, url: URL.createObjectURL(blob), original: a });
        } catch {
          setProblema(
            "La foto pesa demasiado aun comprimida. Tómala de nuevo, más cerca y con menos fondo.",
          );
        }
      }
    } finally {
      setPreparando(false);
      setPrevias({});
    }
    return r;
  }

  /** Pone (o reemplaza) la foto de una vista de radiografía. */
  async function ponerVista(vista: "ap" | "lateral", archivo: File) {
    const [p] = await preparar([archivo], [vista]);
    if (!p) return;
    const antes = vigentes.current;
    const vieja = antes.find((f) => f.vista === vista);
    if (vieja) URL.revokeObjectURL(vieja.url);
    alCambiar([
      ...antes.filter((f) => f.vista !== vista),
      { clave: nuevaClave(), vista, modalidad: "rx", ...p },
    ]);
  }

  /** De la galería: llena primero AP y luego Lateral; en TAC o RM, agrega cortes. */
  async function deGaleria(archivos: File[]) {
    if (tipo === "rx") {
      const libres = (["ap", "lateral"] as const).filter(
        (v) => !vigentes.current.some((f) => f.vista === v),
      );
      const destino = libres.length ? libres : (["ap", "lateral"] as const);
      const listas = await preparar(archivos.slice(0, destino.length), destino);
      let lista: FotoTomada[] = [...vigentes.current];
      listas.forEach((p, i) => {
        const v = destino[i];
        const vieja = lista.find((f) => f.vista === v);
        if (vieja) URL.revokeObjectURL(vieja.url);
        lista = [
          ...lista.filter((f) => f.vista !== v),
          { clave: nuevaClave(), vista: v, modalidad: "rx", ...p },
        ];
      });
      if (listas.length) alCambiar(lista);
      return;
    }
    const caben = MAX_CORTES - cortes(tipo).length;
    const listas = await preparar(archivos.slice(0, Math.max(0, caben)), ["corte"]);
    if (listas.length)
      alCambiar([
        ...vigentes.current,
        ...listas.map((p) => ({
          clave: nuevaClave(),
          vista: "corte" as const,
          modalidad: tipo,
          ...p,
        })),
      ]);
  }

  async function otroCorte(archivo: File) {
    const [p] = await preparar([archivo], ["corte"]);
    if (!p) return;
    alCambiar([
      ...vigentes.current,
      { clave: nuevaClave(), vista: "corte", modalidad: tipo, ...p },
    ]);
  }

  function quitar(clave: string) {
    const f = fotos.find((x) => x.clave === clave);
    if (f) URL.revokeObjectURL(f.url);
    alCambiar(fotos.filter((x) => x.clave !== clave));
  }

  function alReves() {
    alCambiar(
      fotos.map((f) =>
        f.vista === "ap"
          ? { ...f, vista: "lateral" as const }
          : f.vista === "lateral"
            ? { ...f, vista: "ap" as const }
            : f,
      ),
    );
  }

  // «Recortar»: la foto (por su clave) cuyo original está en el recorte.
  const [recortando, setRecortando] = useState<FotoTomada | null>(null);

  /** «Usar así»: el recorte comprimido toma el lugar de la foto, con su vista (como «Repetir»). */
  async function usarRecorte(de: FotoTomada, recortado: Blob) {
    setRecortando(null);
    setProblema(null);
    setPreparando(true);
    let blob: Blob;
    try {
      blob = await comprimirEstudio(recortado);
    } catch {
      setProblema(
        "La foto pesa demasiado aun comprimida. Tómala de nuevo, más cerca y con menos fondo.",
      );
      return;
    } finally {
      setPreparando(false);
    }
    const antes = vigentes.current;
    const i = antes.findIndex((f) => f.clave === de.clave);
    if (i < 0) return;
    URL.revokeObjectURL(antes[i].url);
    const nueva: FotoTomada = {
      ...antes[i],
      clave: nuevaClave(),
      blob,
      url: URL.createObjectURL(blob),
      recortada: true,
    };
    alCambiar(antes.map((f, j) => (j === i ? nueva : f)));
  }

  /** «Recortar» bajo una foto (solo si se conserva su original). */
  const botonRecortar = (f: FotoTomada, nombre: string) =>
    f.original ? (
      <button
        type="button"
        data-recortar-ranura={nombre}
        disabled={preparando}
        aria-label={`Recortar · ${nombre}`}
        onClick={() => setRecortando(f)}
        className="inline-flex min-h-11 items-center justify-center gap-1 self-center text-subencabezado text-acento disabled:opacity-40"
      >
        Recortar
      </button>
    ) : null;

  const cuenta = (m: TipoEstudioImagen) =>
    m === "rx" ? fotos.filter((f) => f.modalidad === "rx").length : cortes(m).length;

  return (
    <div className="flex flex-col gap-3" data-ranuras={prefijo}>
      {tipos.length > 1 ? (
        <div
          role="radiogroup"
          aria-label="Tipo de estudio"
          className="grid h-[34px] rounded-[10px] bg-relleno p-[2px]"
          style={{ gridTemplateColumns: `repeat(${tipos.length}, minmax(0, 1fr))` }}
        >
          {TIPOS_ESTUDIO_IMAGEN.filter((t) => tipos.includes(t.clave)).map((t) => {
            const n = cuenta(t.clave);
            const activo = tipo === t.clave;
            return (
              <button
                key={t.clave}
                type="button"
                role="radio"
                aria-checked={activo}
                id={`${prefijo}-tipo-${t.clave}`}
                onClick={() => setTipo(t.clave)}
                className={clases(
                  "rounded-[8px] px-2 text-pie font-semibold transition-colors",
                  activo ? "bg-superficie-elevada text-texto shadow-sm" : "text-texto-secundario",
                )}
              >
                {t.titulo}
                {n > 0 ? <span className="ml-1 text-acento">· {n}</span> : null}
              </button>
            );
          })}
        </div>
      ) : null}

      {tipo === "rx" ? (
        <div className="grid grid-cols-2 gap-3">
          {(["ap", "lateral"] as const).map((v) => {
            const f = v === "ap" ? ap : lat;
            const previa = previas[v];
            return (
              <div key={v} className="flex flex-col">
                <button
                  type="button"
                  id={`${prefijo}-${v}`}
                  data-recortada={f?.recortada ? "" : undefined}
                  disabled={preparando}
                  aria-label={`${ETIQUETA_VISTA[v]} · ${f ? "Repetir foto" : "Tomar foto"}`}
                  onClick={() => abrirCamara((a) => void ponerVista(v, a))}
                  className={clases(
                    "relative flex aspect-[3/4] flex-col items-center justify-center gap-1 overflow-hidden rounded-[14px] border",
                    previa
                      ? "border-borde bg-black"
                      : f
                        ? "border-verde-borde bg-black"
                        : "border-dashed border-borde bg-relleno-suave text-acento",
                  )}
                >
                  {previa ? (
                    <>
                      <FotoLocal
                        foto={previa}
                        alt=""
                        className="absolute inset-0 size-full object-contain"
                      />
                      <span className="absolute top-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-pie font-semibold text-white">
                        {ETIQUETA_VISTA[v]} · Preparando…
                      </span>
                    </>
                  ) : f ? (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob) */}
                      <img
                        src={f.url}
                        alt=""
                        className="absolute inset-0 size-full object-contain"
                      />
                      <span className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-pie font-semibold text-white">
                        <Icono nombre="cheque" tamano={12} /> {ETIQUETA_VISTA[v]}
                      </span>
                      <span className="absolute right-2 bottom-2 rounded-full bg-black/60 px-2 py-0.5 text-pie text-white">
                        Repetir
                      </span>
                    </>
                  ) : (
                    <>
                      <Icono nombre="camara" tamano={26} />
                      <span className="text-subencabezado font-semibold text-texto">
                        {ETIQUETA_VISTA[v]}
                      </span>
                      <span className="text-pie">Tomar foto</span>
                    </>
                  )}
                </button>
                {f ? botonRecortar(f, ETIQUETA_VISTA[v]) : null}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {cortes(tipo).map((f, i) => (
            <div key={f.clave} className="flex flex-col">
              <div
                data-recortada={f.recortada ? "" : undefined}
                className="relative aspect-square overflow-hidden rounded-[12px] bg-black"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob) */}
                <img src={f.url} alt="" className="size-full object-contain" />
                <span className="absolute bottom-1 left-1 rounded-full bg-black/60 px-1.5 text-pie text-white">
                  Corte {i + 1}
                </span>
                <button
                  type="button"
                  aria-label={`Quitar el corte ${i + 1}`}
                  onClick={() => quitar(f.clave)}
                  className="absolute top-1 right-1 grid size-7 place-items-center rounded-full bg-black/60 text-white"
                >
                  <Icono nombre="cruz" tamano={12} />
                </button>
              </div>
              {botonRecortar(f, `Corte ${i + 1}`)}
            </div>
          ))}
          {cortes(tipo).length < MAX_CORTES ? (
            <button
              type="button"
              id={`${prefijo}-corte`}
              disabled={preparando}
              onClick={() => abrirCamara((a) => void otroCorte(a))}
              className="relative flex aspect-square flex-col items-center justify-center gap-1 overflow-hidden rounded-[12px] border border-dashed border-borde bg-relleno-suave text-acento"
            >
              {previas.corte ? (
                <FotoLocal
                  foto={previas.corte}
                  alt=""
                  className="absolute inset-0 size-full bg-black object-contain"
                />
              ) : null}
              <Icono nombre="camara" tamano={22} />
              <span className="text-pie font-semibold">
                {cortes(tipo).length ? "Otro corte" : "Corte 1"}
              </span>
            </button>
          ) : null}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          id={`${prefijo}-galeria`}
          disabled={preparando}
          onClick={() => abrirGaleria((a) => void deGaleria(a), true)}
          className="inline-flex min-h-11 items-center gap-1.5 text-subencabezado text-acento"
        >
          <Icono nombre="cuadricula" tamano={16} /> Subir de la galería
        </button>
        {tipo === "rx" && ap && lat ? (
          <button
            type="button"
            id={`${prefijo}-al-reves`}
            onClick={alReves}
            className="inline-flex min-h-11 items-center gap-1.5 text-subencabezado text-acento"
          >
            <Icono nombre="repetir" tamano={16} /> Están al revés
          </button>
        ) : null}
      </div>

      <p className="text-pie text-texto-secundario" aria-live="polite" data-estado-fotos>
        {preparando ? "Preparando la foto…" : estadoDeFotos(fotos, tipo)}
      </p>
      {problema ? <Aviso tono="atencion">{problema}</Aviso> : null}
      <RecorteDocumento
        foto={recortando?.original ?? null}
        titulo="Recortar el estudio"
        // Estudio de imagen (Rx, TAC, RM): abre en el marco recto (Ángel, 18 dic).
        modoInicial={modoDeRecorte("estudio")}
        ladoSalida={OBJETIVO_ESTUDIO.ladoMaximo}
        alUsar={(b) => {
          if (recortando) void usarRecorte(recortando, b);
        }}
        alCancelar={() => setRecortando(null)}
      />
    </div>
  );
}
