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
import { tandasDeSolicitudes } from "@/lib/dominio/formatos";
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
  /** Con más de las que caben en un PDF: las tandas de esta vuelta y cuál es esta. */
  tandas: Hoja[][];
  cual: number;
}

interface Hoja {
  id: string;
  nombre: string;
}

type Fase =
  | "listo"
  | "preparando"
  | "compartir"
  | "siguiente"
  | "abrir"
  | "reintentar"
  | "marcando"
  | "faltaron";

/**
 * Chrome y Edge esperan dentro de `print()` a que se cierre el diálogo: la tanda siguiente puede abrir
 * el suyo sola. Safari y Firefox no: ahí la siguiente espera un toque, que también dice que el diálogo
 * anterior ya se cerró (abrir otro le quitaría sus hojas).
 */
const esperaAlDialogo = () => "userAgentData" in navigator;

const ids = (l: readonly Hoja[]) => l.map((x) => x.id).join(",");

/**
 * «Imprimir todas» (p9; Ángel, 16 dic): las solicitudes que faltan, en UN PDF (`/api/formatos/todas`:
 * cada hoja con lo que su pendiente implica y su folio). Sale como la de una (HojaSolicitud): en
 * escritorio, el diálogo de impresión; en el teléfono y el iPad, la hoja de compartir. Cuando salió,
 * cada pendiente pasa a «recabar» (0540), también si imprime el jefe o el médico de base (Ángel, 25
 * dic); si uno no se pudo marcar, los demás siguen y se dice cuál faltó. Cancelado o bloqueado no marca
 * nada y lo dice. Cada pendiente conserva su clave de impresión: reintentar no gasta folios.
 * Con más de las que caben en un PDF salen por tandas, una tras otra: en la computadora, sin tocar
 * nada más (Safari y Firefox, un toque por tanda); en el teléfono, un toque por cada hoja de compartir.
 */
export function ImprimirTodas({
  pendientes,
  abierta,
  alTerminar,
}: {
  /** La hoja está a la vista: al cerrarla no sale ninguna tanda más. */
  abierta: boolean;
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
  /** De esta vuelta: cuántas salieron y cuáles no se pudieron marcar. */
  const vuelta = useRef<{ salieron: number; sinMarcar: Hoja[]; motivo: string }>({
    salieron: 0,
    sinMarcar: [],
    motivo: "",
  });
  /** Las de las tandas que ya salieron: que dejen de estar en la lista no cambia lo que falta. */
  const [salidas, setSalidas] = useState<ReadonlySet<string>>(() => new Set());
  const [tanda, setTanda] = useState<{ cual: number; de: number }>({ cual: 0, de: 1 });
  // Cambió lo que falta (en vivo) con un PDF ya hecho y sin salir: ese PDF ya no es «todas».
  const lote = ids(pendientes.filter((x) => !salidas.has(x.id)));
  const [loteVisto, setLoteVisto] = useState(lote);
  if (lote !== loteVisto && fase !== "preparando" && fase !== "marcando" && fase !== "faltaron") {
    setLoteVisto(lote);
    setFase("listo");
    setListo(null);
    setAviso(null);
    setError(null);
  }

  const vivo = useRef(abierta);
  /** Cada cierre: lo que se estaba preparando ya no se imprime ni se marca (pedido 115). */
  const cierres = useRef(0);
  useEffect(() => {
    if (!abierta) cierres.current++;
    vivo.current = abierta;
  }, [abierta]);
  useEffect(
    () => () => {
      vivo.current = false;
      cierres.current++;
      if (actual.current) URL.revokeObjectURL(actual.current.url);
      limpiarImpresion();
    },
    [],
  );

  const camino = () =>
    caminoDeEntrega(leerEntorno(window.matchMedia("(max-width: 639px)").matches));

  /** La hoja salió: cada pendiente pasa a «recabar». Uno que falle no detiene a los demás. */
  const marcar = async (hojas: readonly Hoja[]) => {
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
    vuelta.current.sinMarcar.push(...sinMarcar);
    vuelta.current.motivo ||= motivo;
    router.refresh();
  };
  /** Ya salieron todas las tandas. */
  const terminar = () => {
    const { salieron: impresas, sinMarcar, motivo } = vuelta.current;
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
  /** Salió esta tanda: se marca y sigue la siguiente, sin perder las que ya salieron. */
  const salio = async (l: Listo, dialogo = false): Promise<void> => {
    vuelta.current.salieron += l.hojas.length;
    await marcar(l.hojas);
    const hechas = l.tandas.slice(0, l.cual + 1).flat();
    setSalidas(new Set(hechas.map((x) => x.id)));
    setLoteVisto(ids(l.tandas.slice(l.cual + 1).flat()));
    setListo(null);
    // Si cerró la hoja a media impresión, no se le abren más diálogos: las demás siguen por imprimir.
    if (l.cual + 1 < l.tandas.length)
      return vivo.current ? preparar(l.tandas, l.cual + 1, dialogo) : setFase("listo");
    terminar();
  };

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
    const antes = cierres.current;
    try {
      const hojas = await dibujarHojas(l.blob, { ppp: PPP_PAPEL, maxLado: MAX_LADO_PAPEL });
      if (cierres.current !== antes) {
        liberarHojas(hojas);
        return setFase("listo");
      }
      const r = await imprimirHojas(hojas);
      window.setTimeout(() => liberarHojas(hojas), 60_000);
      if (r === "abierto") return salio(l, true);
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
    if (fase === "faltaron") {
      vuelta.current.sinMarcar = [];
      vuelta.current.motivo = "";
      await marcar(faltaron);
      return terminar();
    }
    if (listo) return entregar(listo, true);
    vuelta.current = { salieron: 0, sinMarcar: [], motivo: "" };
    setSalidas(new Set());
    setLoteVisto(ids(pendientes));
    return preparar(tandasDeSolicitudes(pendientes), 0);
  };

  /** Pide el PDF de una tanda y lo entrega. `dialogo`: la anterior salió con el diálogo de impresión. */
  const preparar = async (tandas: Hoja[][], cual: number, dialogo = false): Promise<void> => {
    const estas = tandas[cual];
    const antes = cierres.current;
    setTanda({ cual, de: tandas.length });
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
          pendientes: estas.map((x) => ({
            pendienteId: x.id,
            clave: claveDe(claves.current, x.id),
          })),
        }),
      });
      // Las de esta tanda se pusieron al día mientras salían las otras: sigue la que falte.
      if (r.status === 409 && cual > 0) {
        if (cual + 1 < tandas.length) return preparar(tandas, cual + 1, dialogo);
        return terminar();
      }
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
            nombre: estas.find((x) => x.id === de[i])?.nombre ?? "Una solicitud",
          })),
        tandas,
        cual,
      };
      if (actual.current) URL.revokeObjectURL(actual.current.url);
      actual.current = l;
      setListo(l);
      if (cierres.current !== antes) return setFase("listo");
      if (dialogo && !esperaAlDialogo()) return setFase("siguiente");
      await entregar(l, false);
    } catch (e) {
      setFase("listo");
      if (vuelta.current.salieron)
        setAviso(`Ya salieron ${vuelta.current.salieron}. Falta el resto: tócalo otra vez.`);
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
  if (n < 2 && fase === "listo" && !error) return null;
  const deCuantas = tanda.de > 1 ? ` · ${tanda.cual + 1} de ${tanda.de}` : "";
  return (
    <div className="flex flex-col gap-2 pb-2" data-imprimir-todas="">
      <Boton
        icono={fase === "compartir" ? "compartir" : "imprimir"}
        ancho="completo"
        cargando={ocupado}
        textoCargando={`${fase === "marcando" ? "Marcando…" : "Preparando…"}${deCuantas}`}
        onClick={() => void imprimir()}
        data-imprimir-todas-boton=""
      >
        {fase === "compartir"
          ? `Compartir o imprimir${deCuantas}`
          : fase === "siguiente"
            ? `Imprimir las siguientes${deCuantas}`
            : fase === "abrir"
              ? "Abrir el documento"
              : fase === "reintentar"
                ? "Imprimir otra vez"
                : fase === "faltaron"
                  ? "Marcar las que faltaron"
                  : `Imprimir todas (${n})`}
      </Boton>
      {listo && fase !== "listo" && !ocupado && fase !== "faltaron" && fase !== "siguiente" ? (
        <Boton variante="gris" ancho="completo" onClick={() => descargar(listo.url, listo.nombre)}>
          Descargar el PDF
        </Boton>
      ) : null}
      {listo && fase === "abrir" && listo.cual + 1 < listo.tandas.length ? (
        <Boton
          variante="gris"
          ancho="completo"
          onClick={() => void preparar(listo.tandas, listo.cual + 1)}
        >
          {`Preparar las siguientes · ${listo.cual + 2} de ${listo.tandas.length}`}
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
