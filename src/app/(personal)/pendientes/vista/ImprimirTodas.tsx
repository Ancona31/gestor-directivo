"use client";

import { enOrden } from "../../_piso/cierres-en-orden";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Aviso, Boton } from "@/componentes/ui";
import { caminoDeEntrega, leerEntorno } from "@/componentes/impresion/camino";
import {
  compartir,
  controlDePapel,
  descargar,
  imprimirHojas,
  puedeCompartir,
  toqueVigente,
} from "@/componentes/impresion/entrega";
import { dibujarHojas, liberarHojas } from "@/componentes/impresion/pdf";
import { tandasDeSolicitudes } from "@/lib/dominio/formatos";
import { siFallaLaAccion, TEXTO_SIN_RESPUESTA } from "@/lib/navegacion/acciones";
import { ocupar } from "@/lib/navegacion/momento-seguro";
import { marcarImpresasAccion } from "../../_piso/acciones-ciclo";
import { usePiso } from "../../_piso/contexto";
import {
  NoSeGenero,
  PAPEL,
  pedirVarias,
  porQueNoSeGenero,
  SIN_CONEXION,
  type Papel,
} from "../../_piso/formatos/pedir";
import {
  esperaAlDialogo,
  faltaRevisar,
  type HojaQueSalio,
} from "../../_piso/formatos/useImpresiones";

interface Listo {
  blob: Blob;
  url: string;
  nombre: string;
  /** Hojas registradas (formatos_emitidos) y de qué son, para marcarlas impresas cuando salgan. */
  hojas: Emitida[];
  /** Con más de las que caben en un PDF: las tandas de esta vuelta y cuál es esta. */
  tandas: PorImprimir[][];
  cual: number;
}

interface Hoja {
  id: string;
  nombre: string;
}

/** Un pendiente que falta: `corto` lo nombra con su lugar («cama 301, Interconsulta»). */
interface PorImprimir extends Hoja {
  corto: string;
}

/** Una hoja con folio: su `id` es el de la hoja. */
interface Emitida extends Hoja {
  pendienteId: string;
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

const ids = (l: readonly Hoja[]) => l.map((x) => x.id).join(",");

interface Vuelta {
  salieron: number;
  /** De esas, las que la misma persona ya había entregado sin imprimir: así quedaron. */
  yaEntregadas: number;
  sinMarcar: Emitida[];
  motivo: string;
  /** Las que marcó este toque: se pueden regresar. */
  propias: HojaQueSalio[];
  /** El papel, si salieron todas en uno: abrirlo otra vez no lo vuelve a pedir. */
  papel?: Papel;
  /** Las que ya no dicen lo de hoy: no salieron. */
  porRevisar: PorImprimir[];
}
const nuevaVuelta = (): Vuelta => ({
  salieron: 0,
  yaEntregadas: 0,
  sinMarcar: [],
  motivo: "",
  propias: [],
  porRevisar: [],
});

/**
 * «Imprimir todas» (p9; Ángel, 16 dic): las solicitudes que faltan, en UN PDF (`/api/formatos/todas`:
 * cada hoja con lo que su pendiente implica y su folio). Sale como la de una (HojaSolicitud): en
 * escritorio, el diálogo de impresión; en el teléfono y el iPad, la hoja de compartir. Cuando salió,
 * cada pendiente pasa a «recabar» (0540), también si imprime el jefe o el médico de base (Ángel, 25
 * dic); si uno no se pudo marcar, los demás siguen y se dice cuál faltó. Cancelado o bloqueado no marca
 * nada y lo dice. Cada pendiente conserva su clave de impresión: reintentar no gasta folios.
 * Con más de las que caben en un PDF salen por tandas, una tras otra: en la computadora, sin tocar
 * nada más (Safari y Firefox, un toque por tanda); en el teléfono, un toque por cada hoja de compartir.
 * El aviso del final trae «Ninguna se imprimió» y «Dejar pendientes» (`useImpresiones`). «Ya las entregué
 * sin imprimir» las pasa a «recabar» sin hoja de Argus.
 * La que ya tenía folio y ya no dice lo de hoy no sale con las demás: queda en «Falta revisar», con
 * «Revisar» (Ángel, 30 dic). Lo decide el servidor.
 */
export function ImprimirTodas({
  pendientes,
  abierta,
  alTerminar,
  alRevisar,
}: {
  /** La hoja está a la vista: al cerrarla no sale ninguna tanda más. */
  abierta: boolean;
  /** Los que faltan ahora; con menos de dos no hay «todas». */
  pendientes: readonly PorImprimir[];
  alTerminar: () => void;
  /** Abre la hoja de ese pendiente, para ver qué cambió y elegir con cuáles datos sale. */
  alRevisar: (pendienteId: string) => void;
}) {
  const piso = usePiso();
  const router = useRouter();
  const [fase, setFase] = useState<Fase>("listo");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [listo, setListo] = useState<Listo | null>(null);
  const actual = useRef<Listo | null>(null);
  const [faltaron, setFaltaron] = useState<Emitida[]>([]);
  const [entregando, setEntregando] = useState(false);
  const claves = useRef(new Map<string, string>());
  // Una clave por hoja al marcarla impresa: reintentar no la marca dos veces.
  const clavesMarca = useRef(new Map<string, string>());
  const clavesEntrega = useRef(new Map<string, string>());
  const claveDe = (de: Map<string, string>, id: string) => {
    let c = de.get(id);
    if (!c) {
      c = crypto.randomUUID();
      de.set(id, c);
    }
    return c;
  };
  /** De esta vuelta: cuántas salieron y cuáles no se pudieron marcar. */
  const vuelta = useRef<Vuelta>(nuevaVuelta());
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

  // Al volver a abrir se pregunta otra vez: pudo cambiar.
  const [revisar, setRevisar] = useState<readonly PorImprimir[]>([]);
  const [estaba, setEstaba] = useState(abierta);
  if (estaba !== abierta) {
    setEstaba(abierta);
    setRevisar([]);
  }
  const porRevisar = pendientes.filter((x) => revisar.some((y) => y.id === x.id));
  const porImprimir = pendientes.filter((x) => !porRevisar.includes(x));

  // Cerrar cancela: lo que se preparaba ya no se imprime ni se marca. Cada vuelta lleva su señal (pedido 115).
  const [papel] = useState(controlDePapel);
  useEffect(() => {
    if (!abierta) papel.cerrar();
  }, [abierta, papel]);
  useEffect(
    () => () => {
      papel.cerrar();
      if (actual.current) URL.revokeObjectURL(actual.current.url);
    },
    [papel],
  );

  const camino = () =>
    caminoDeEntrega(leerEntorno(window.matchMedia("(max-width: 639px)").matches));

  /** La hoja salió: cada pendiente pasa a «recabar». Uno que falle no detiene a los demás. */
  const marcar = async (hojas: readonly Emitida[]) => {
    setFase("marcando");
    setError(null);
    setAviso(null);
    // Con la hoja cerrada el botón ya no dice que va en camino (como en `HojaSolicitud`).
    const soltar = ocupar("envio");
    const r = await enOrden(marcarImpresasAccion, {
      de: () => hojas.map((h) => h.pendienteId),
      cierra: false,
    })(hojas.map((h) => ({ id: h.id, clave: claveDe(clavesMarca.current, h.id) })))
      .catch(siFallaLaAccion(() => ({ ok: false as const, error: SIN_CONEXION })))
      .finally(soltar);
    const v = vuelta.current;
    if (!r.ok) {
      v.sinMarcar.push(...hojas);
      v.motivo ||= r.error;
      return;
    }
    for (const h of hojas) {
      // Ya contestó: si se regresa, la misma hoja se marca otra vez con clave nueva.
      clavesMarca.current.delete(h.id);
      const hecha = r.valor.hechas.find((x) => x.hojaId === h.id);
      if (!hecha) v.sinMarcar.push(h);
      else if (hecha.cambio)
        v.propias.push({
          solicitudId: hecha.solicitudId,
          hojaId: h.id,
          pendienteId: h.pendienteId,
          nombre: h.nombre,
        });
      else if (hecha.modo === "sin_imprimir") v.yaEntregadas += 1;
    }
    v.motivo ||= r.valor.fallas[0]?.error ?? "";
    router.refresh();
  };
  /** Ya salieron todas las tandas, o las que alcanzaron antes de cerrar la hoja. */
  const terminar = (cerrada = false) => {
    const v = vuelta.current;
    const { salieron: impresas, sinMarcar, motivo, propias, papel: suPapel } = v;
    const nuevas = v.porRevisar.splice(0);
    if (nuevas.length && !cerrada) setRevisar((l) => [...l, ...nuevas]);
    // Con la hoja ya cerrada, lo dice el aviso.
    const sinAnotar =
      motivo === SIN_CONEXION
        ? "No sabemos si se guardó"
        : sinMarcar.length === 1
          ? "No se anotó como impresa"
          : "No se anotaron como impresas";
    const cuales = [
      sinMarcar.map((h) => h.nombre).join("; "),
      motivo === SIN_CONEXION ? "Revísalo antes de repetir." : motivo,
    ]
      .filter(Boolean)
      .join(" · ");
    const dice = cerrada
      ? [
          nuevas.length ? faltaRevisar(nuevas.map((x) => x.corto)) : "",
          sinMarcar.length && propias.length ? `${sinAnotar}: ${cuales}` : "",
        ]
          .filter(Boolean)
          .join(" · ")
      : "";
    const nota = dice ? { texto: dice } : undefined;
    // Las que sí quedaron se pueden regresar aunque otra no se haya marcado.
    if (propias.length)
      piso.impresion.salieron(propias, {
        papel: suPapel && propias.length === impresas ? suPapel : undefined,
        nota,
      });
    if (sinMarcar.length) {
      if (cerrada && !propias.length)
        piso.avisar({
          titulo: sinAnotar,
          mensaje: [cuales, dice].filter(Boolean).join(" · "),
          icono: "atencion",
          tono: "rojo",
        });
      setFaltaron(sinMarcar);
      setError(motivo);
      setFase("faltaron");
      return;
    }
    const conHoja = impresas - v.yaEntregadas;
    if (!propias.length && impresas)
      piso.avisar({
        titulo: !conHoja
          ? impresas === 1
            ? "Ya estaba pedida"
            : "Ya estaban pedidas"
          : conHoja === 1
            ? "Solicitud impresa"
            : `${conHoja} solicitudes impresas`,
        mensaje: ["Ahora a recabar", nota?.texto].filter(Boolean).join(" · "),
        icono: "imprimir",
        tono: "verde",
      });
    vuelta.current = nuevaVuelta();
    setFaltaron([]);
    setListo(null);
    setFase("listo");
    if (!cerrada && !nuevas.length && !porRevisar.length) alTerminar();
  };
  /** Salió esta tanda: se marca y sigue la siguiente, sin perder las que ya salieron. */
  const salio = async (
    l: Listo,
    senal: AbortSignal,
    dialogo = false,
    dibujadas: Papel["dibujadas"] = null,
  ): Promise<void> => {
    if (l.tandas.length === 1) vuelta.current.papel = { blob: l.blob, nombre: l.nombre, dibujadas };
    vuelta.current.salieron += l.hojas.length;
    await marcar(l.hojas);
    const hechas = l.tandas.slice(0, l.cual + 1).flat();
    setSalidas(new Set(hechas.map((x) => x.id)));
    setLoteVisto(ids(l.tandas.slice(l.cual + 1).flat()));
    setListo(null);
    // Si cerró la hoja a media impresión, no se le abren más diálogos: las demás siguen por imprimir.
    if (l.cual + 1 < l.tandas.length)
      return senal.aborted ? terminar(true) : preparar(l.tandas, l.cual + 1, senal, dialogo);
    terminar(senal.aborted);
  };

  const entregar = async (l: Listo, conToque: boolean, senal: AbortSignal) => {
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
        if (r === "compartido") return salio(l, senal);
        if (senal.aborted) return setFase("listo");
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
      const hojas = await dibujarHojas(l.blob, PAPEL);
      if (senal.aborted) {
        liberarHojas(hojas);
        return setFase("listo");
      }
      const r = await imprimirHojas(hojas, senal);
      if (r === "abierto") {
        // Con una sola tanda las guarda el aviso, por si hay que abrirlas otra vez.
        if (l.tandas.length > 1) window.setTimeout(() => liberarHojas(hojas), 60_000);
        return salio(l, senal, true, hojas);
      }
      liberarHojas(hojas);
      if (senal.aborted) return setFase("listo");
      setAviso(
        "El navegador no abrió el diálogo de impresión, así que no se marcaron como impresas. Tócalo otra vez o abre el documento.",
      );
    } catch {
      if (senal.aborted) return setFase("listo");
      setAviso("No se pudo preparar el PDF para imprimir. Ábrelo o descárgalo.");
    }
    setFase("reintentar");
  };

  const imprimir = async () => {
    if (fase === "preparando" || fase === "marcando") return;
    if (fase === "faltaron") {
      vuelta.current = { ...nuevaVuelta(), salieron: faltaron.length };
      await marcar(faltaron);
      return terminar();
    }
    const senal = papel.senal();
    if (listo) return entregar(listo, true, senal);
    vuelta.current = nuevaVuelta();
    setSalidas(new Set());
    setLoteVisto(ids(pendientes));
    return preparar(tandasDeSolicitudes(porImprimir), 0, senal);
  };

  /** Pide el PDF de una tanda y lo entrega. `dialogo`: la anterior salió con el diálogo de impresión. */
  const preparar = async (
    tandas: PorImprimir[][],
    cual: number,
    senal: AbortSignal,
    dialogo = false,
  ): Promise<void> => {
    const estas = tandas[cual];
    setTanda({ cual, de: tandas.length });
    setFase("preparando");
    setError(null);
    setAviso(null);
    try {
      const r = await pedirVarias({
        pendientes: estas.map((x) => ({
          pendienteId: x.id,
          clave: claveDe(claves.current, x.id),
        })),
      });
      vuelta.current.porRevisar.push(
        ...estas.filter((x) => r.porRevisar.some((y) => y.pendienteId === x.id)),
      );
      if (!r.blob) {
        if (senal.aborted) return vuelta.current.salieron ? terminar(true) : setFase("listo");
        if (cual + 1 < tandas.length) return preparar(tandas, cual + 1, senal, dialogo);
        return terminar();
      }
      const l: Listo = {
        blob: r.blob,
        url: URL.createObjectURL(r.blob),
        nombre: r.nombre,
        hojas: r.hojas.map((h) => ({
          id: h.hojaId,
          pendienteId: h.pendienteId,
          nombre: estas.find((x) => x.id === h.pendienteId)?.nombre ?? "Una solicitud",
        })),
        tandas,
        cual,
      };
      if (actual.current) URL.revokeObjectURL(actual.current.url);
      actual.current = l;
      setListo(l);
      if (senal.aborted) return vuelta.current.salieron ? terminar(true) : setFase("listo");
      if (dialogo && !esperaAlDialogo()) return setFase("siguiente");
      await entregar(l, false, senal);
    } catch (e) {
      // Las de esta tanda se pusieron al día mientras salían las otras: sigue la que falte.
      if (e instanceof NoSeGenero && e.estado === 409 && cual > 0) {
        if (cual + 1 < tandas.length) return preparar(tandas, cual + 1, senal, dialogo);
        return terminar(senal.aborted);
      }
      if (senal.aborted) return vuelta.current.salieron ? terminar(true) : setFase("listo");
      setFase("listo");
      if (vuelta.current.salieron)
        setAviso(`Ya salieron ${vuelta.current.salieron}. Falta el resto: tócalo otra vez.`);
      setError(porQueNoSeGenero(e, "No se pudieron generar las solicitudes."));
    }
  };

  /** «Ya las entregué sin imprimir»: las que faltan ahora, sin hoja de Argus. */
  const entregadas = async () => {
    const senal = papel.senal();
    setEntregando(true);
    setError(null);
    const e = await piso.impresion.entregarVarias(
      pendientes.map((x) => ({ pendienteId: x.id, nombre: x.nombre })),
      pendientes.map((x) => ({ id: x.id, clave: claveDe(clavesEntrega.current, x.id) })),
    );
    setEntregando(false);
    // Sin respuesta ya lo dice su propio aviso; lo demás, con la hoja cerrada, no tendría dónde.
    if (e && senal.aborted && e !== TEXTO_SIN_RESPUESTA)
      return piso.avisar({ titulo: e, icono: "atencion", tono: "rojo" });
    if (e) return setError(e);
    clavesEntrega.current.clear();
    router.refresh();
    if (!senal.aborted) alTerminar();
  };

  const ocupado = fase === "preparando" || fase === "marcando";
  const n = pendientes.length;
  const conBoton = fase !== "listo" || Boolean(error) || (n > 1 && porImprimir.length > 0);
  if (!conBoton && !porRevisar.length) return null;
  const deCuantas = tanda.de > 1 ? ` · ${tanda.cual + 1} de ${tanda.de}` : "";
  return (
    <div className="flex flex-col gap-2 pb-2" data-imprimir-todas="">
      {conBoton ? (
        <Boton
          icono={fase === "compartir" ? "compartir" : "imprimir"}
          ancho="completo"
          cargando={ocupado}
          disabled={entregando}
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
                    : porRevisar.length
                      ? `Imprimir las demás (${porImprimir.length})`
                      : `Imprimir todas (${n})`}
        </Boton>
      ) : null}
      {listo && fase !== "listo" && !ocupado && fase !== "faltaron" && fase !== "siguiente" ? (
        <Boton variante="gris" ancho="completo" onClick={() => descargar(listo.url, listo.nombre)}>
          Descargar el PDF
        </Boton>
      ) : null}
      {listo && fase === "abrir" && listo.cual + 1 < listo.tandas.length ? (
        <Boton
          variante="gris"
          ancho="completo"
          onClick={() => void preparar(listo.tandas, listo.cual + 1, papel.senal())}
        >
          {`Preparar las siguientes · ${listo.cual + 2} de ${listo.tandas.length}`}
        </Boton>
      ) : null}
      {porRevisar.length && !ocupado ? (
        <section
          aria-label="Falta revisar"
          data-falta-revisar={porRevisar.length}
          className="rounded-2xl bg-naranja-suave px-4 py-3"
        >
          <p role="status" className="text-subencabezado font-semibold text-naranja-texto">
            {porRevisar.length === 1
              ? faltaRevisar(porRevisar.map((x) => x.corto))
              : `Falta revisar ${porRevisar.length}`}
          </p>
          <p className="text-pie text-texto-secundario">
            {porRevisar.length === 1 ? "Su hoja" : "Sus hojas"} con folio ya no{" "}
            {porRevisar.length === 1 ? "dice" : "dicen"} lo de hoy.
          </p>
          <ul role="list" className="flex list-none flex-col gap-2 pt-2 pl-0">
            {porRevisar.map((x) => (
              <li key={x.id} className="flex min-h-toque items-center gap-3">
                {porRevisar.length > 1 ? (
                  <span className="min-w-0 flex-1 text-subencabezado text-texto">
                    {x.corto[0].toUpperCase() + x.corto.slice(1)}
                  </span>
                ) : null}
                <Boton
                  tamano="compacto"
                  aria-label={`Revisar: ${x.corto}`}
                  onClick={() => alRevisar(x.id)}
                  data-revisar={x.id}
                >
                  Revisar
                </Boton>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {n > 1 && !ocupado && fase !== "faltaron" ? (
        <Boton
          variante="plano"
          ancho="completo"
          cargando={entregando}
          onClick={() => void entregadas()}
          data-entregadas-sin-imprimir=""
        >
          Ya las entregué sin imprimir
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
                ? "No se anotó como impresa: "
                : `No se anotaron como impresas ${faltaron.length}: `}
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
