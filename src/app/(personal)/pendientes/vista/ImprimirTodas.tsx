"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Aviso, Boton } from "@/componentes/ui";
import { caminoDeEntrega, leerEntorno } from "@/componentes/impresion/camino";
import {
  compartir,
  descargar,
  imprimirHojas,
  limpiarImpresion,
  puedeCompartir,
  toqueVigente,
} from "@/componentes/impresion/entrega";
import { dibujarHojas, liberarHojas } from "@/componentes/impresion/pdf";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { marcarSolicitudImpresaAccion } from "../../_piso/acciones-ciclo";
import { usePiso } from "../../_piso/contexto";

const RUTA = "/api/formatos/todas";
const PPP_PAPEL = 300;
const MAX_LADO_PAPEL = 4400;
const SIN_CONEXION = "Revisa la conexión y vuelve a intentarlo.";

interface Listo {
  blob: Blob;
  url: string;
  nombre: string;
  /** Hojas registradas (formatos_emitidos) y de qué son, para marcarlas impresas cuando salgan. */
  hojas: Hoja[];
}

interface Hoja {
  id: string;
  nombre: string;
}

type Fase = "listo" | "preparando" | "compartir" | "abrir" | "reintentar" | "marcando" | "faltaron";

/**
 * «Imprimir todas» (p9; Ángel, 16 dic): las solicitudes que faltan, en UN PDF (`/api/formatos/todas`:
 * cada hoja con lo que su pendiente implica y su folio). Sale como la de una (HojaSolicitud): en
 * escritorio, el diálogo de impresión; en el teléfono y el iPad, la hoja de compartir. Cuando salió,
 * cada pendiente pasa a «recabar» (0540), también si imprime el jefe o el médico de base (Ángel, 25
 * dic); si uno no se pudo marcar, los demás siguen y se dice cuál faltó. Cancelado o bloqueado no marca
 * nada y lo dice. Cada pendiente conserva su clave de impresión: reintentar no gasta folios.
 */
export function ImprimirTodas({
  pendientes,
  alTerminar,
}: {
  /** Los que faltan ahora; con menos de dos no hay «todas». */
  pendientes: readonly Hoja[];
  alTerminar: () => void;
}) {
  const piso = usePiso();
  const router = useRouter();
  const [fase, setFase] = useState<Fase>("listo");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [listo, setListo] = useState<Listo | null>(null);
  const actual = useRef<Listo | null>(null);
  const [faltaron, setFaltaron] = useState<Hoja[]>([]);
  const claves = useRef(new Map<string, string>());
  // Una clave por hoja al marcarla impresa: reintentar no la marca dos veces.
  const clavesMarca = useRef(new Map<string, string>());
  const claveDe = (de: Map<string, string>, id: string) => {
    let c = de.get(id);
    if (!c) {
      c = crypto.randomUUID();
      de.set(id, c);
    }
    return c;
  };
  // Cambió lo que falta (en vivo) con un PDF ya hecho y sin salir: ese PDF ya no es «todas».
  const lote = pendientes.map((x) => x.id).join(",");
  const [loteVisto, setLoteVisto] = useState(lote);
  if (lote !== loteVisto && fase !== "preparando" && fase !== "marcando" && fase !== "faltaron") {
    setLoteVisto(lote);
    setFase("listo");
    setListo(null);
    setAviso(null);
    setError(null);
  }

  useEffect(
    () => () => {
      if (actual.current) URL.revokeObjectURL(actual.current.url);
      limpiarImpresion();
    },
    [],
  );

  const camino = () =>
    caminoDeEntrega(leerEntorno(window.matchMedia("(max-width: 639px)").matches));

  /** La hoja salió: cada pendiente pasa a «recabar». Uno que falle no detiene a los demás. */
  const marcar = async (hojas: readonly Hoja[], impresas: number) => {
    setFase("marcando");
    setError(null);
    setAviso(null);
    const sinMarcar: Hoja[] = [];
    let motivo = "";
    for (const h of hojas) {
      const r = await marcarSolicitudImpresaAccion(h.id, claveDe(clavesMarca.current, h.id)).catch(
        siFallaLaAccion(() => ({ ok: false as const, error: SIN_CONEXION })),
      );
      if (!r.ok) {
        sinMarcar.push(h);
        motivo ||= r.error;
      }
    }
    router.refresh();
    if (sinMarcar.length) {
      setFaltaron(sinMarcar);
      setError(motivo);
      setFase("faltaron");
      return;
    }
    piso.avisar({
      titulo: impresas === 1 ? "Solicitud impresa" : `${impresas} solicitudes impresas`,
      mensaje: "Ahora a recabar",
      icono: "imprimir",
      tono: "verde",
    });
    setFaltaron([]);
    setListo(null);
    setFase("listo");
    alTerminar();
  };
  const salio = (l: Listo) => marcar(l.hojas, l.hojas.length);

  const entregar = async (l: Listo, conToque: boolean) => {
    setError(null);
    setAviso(null);
    const c = camino();
    if (c !== "imprimir") {
      const archivo = new File([l.blob], l.nombre, { type: "application/pdf" });
      const vigente = conToque || toqueVigente() === true;
      if (puedeCompartir(archivo)) {
        if (!vigente) {
          setFase("compartir");
          return;
        }
        const r = await compartir(archivo, l.nombre);
        if (r === "compartido") return salio(l);
        setFase("compartir");
        setAviso(
          r === "cancelado"
            ? "No se compartió, así que no se marcaron como impresas."
            : "No se abrió la hoja de compartir. Tócalo otra vez, o abre el documento.",
        );
        return;
      }
      if (vigente) window.open(l.url, "_blank");
      setFase("abrir");
      setAviso(
        "Ábrelo e imprímelo desde ahí. Este navegador no deja compartirlo, así que no se marcaron como impresas.",
      );
      return;
    }
    setFase("preparando");
    try {
      const hojas = await dibujarHojas(l.blob, { ppp: PPP_PAPEL, maxLado: MAX_LADO_PAPEL });
      const r = await imprimirHojas(hojas);
      window.setTimeout(() => liberarHojas(hojas), 60_000);
      if (r === "abierto") return salio(l);
      setAviso(
        "El navegador no abrió el diálogo de impresión, así que no se marcaron como impresas. Tócalo otra vez o abre el documento.",
      );
    } catch {
      setAviso("No se pudo preparar el PDF para imprimir. Ábrelo o descárgalo.");
    }
    setFase("reintentar");
  };

  const imprimir = async () => {
    if (fase === "preparando" || fase === "marcando") return;
    if (fase === "faltaron") return marcar(faltaron, listo?.hojas.length ?? faltaron.length);
    if (listo) return entregar(listo, true);
    setFase("preparando");
    setError(null);
    setAviso(null);
    try {
      const r = await fetch(RUTA, {
        method: "POST",
        cache: "no-store",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pendientes: pendientes.map((x) => ({
            pendienteId: x.id,
            clave: claveDe(claves.current, x.id),
          })),
        }),
      });
      if (!r.ok) {
        const t = r.headers.get("Content-Type")?.startsWith("text/plain")
          ? (await r.text()).slice(0, 200)
          : "";
        throw new Error(t || "No se pudieron generar las solicitudes.");
      }
      const blob = await r.blob();
      const de = (r.headers.get("X-Formatos-Pendientes") ?? "").split(",");
      const l: Listo = {
        blob,
        url: URL.createObjectURL(blob),
        nombre:
          /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ??
          "solicitudes.pdf",
        hojas: (r.headers.get("X-Formatos-Emitidos") ?? "")
          .split(",")
          .filter(Boolean)
          .map((id, i) => ({
            id,
            nombre: pendientes.find((x) => x.id === de[i])?.nombre ?? "Una solicitud",
          })),
      };
      if (actual.current) URL.revokeObjectURL(actual.current.url);
      actual.current = l;
      setListo(l);
      await entregar(l, false);
    } catch (e) {
      setFase("listo");
      setError(
        e instanceof TypeError
          ? SIN_CONEXION
          : e instanceof Error
            ? e.message
            : "No se pudieron generar las solicitudes.",
      );
    }
  };

  const ocupado = fase === "preparando" || fase === "marcando";
  const n = pendientes.length;
  if (n < 2 && fase !== "marcando" && fase !== "faltaron") return null;
  return (
    <div className="flex flex-col gap-2 pb-2" data-imprimir-todas="">
      <Boton
        icono={fase === "compartir" ? "compartir" : "imprimir"}
        ancho="completo"
        cargando={ocupado}
        textoCargando={fase === "marcando" ? "Marcando…" : "Preparando…"}
        onClick={() => void imprimir()}
        data-imprimir-todas-boton=""
      >
        {fase === "compartir"
          ? "Compartir o imprimir"
          : fase === "abrir"
            ? "Abrir el documento"
            : fase === "reintentar"
              ? "Imprimir otra vez"
              : fase === "faltaron"
                ? "Marcar las que faltaron"
                : `Imprimir todas (${n})`}
      </Boton>
      {listo && (fase === "abrir" || fase === "reintentar" || fase === "compartir") ? (
        <Boton variante="gris" ancho="completo" onClick={() => descargar(listo.url, listo.nombre)}>
          Descargar el PDF
        </Boton>
      ) : null}
      {aviso ? (
        <p role="status" className="px-1 text-pie text-texto-secundario">
          {aviso}
        </p>
      ) : null}
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {fase === "faltaron" ? (
            <>
              {faltaron.length === 1
                ? "Se imprimió, pero no se marcó una: "
                : `Se imprimieron, pero no se marcaron ${faltaron.length}: `}
              {faltaron.map((h) => h.nombre).join("; ")}. {error}
            </>
          ) : (
            error
          )}
        </Aviso>
      ) : null}
    </div>
  );
}
