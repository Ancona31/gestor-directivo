"use client";

import { enOrden } from "../cierres-en-orden";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { NombreIcono } from "@/componentes/ui";
import { caminoDeEntrega, leerEntorno } from "@/componentes/impresion/camino";
import {
  compartir,
  controlDePapel,
  descargar,
  imprimirHojas,
  puedeCompartir,
  toqueVigente,
} from "@/componentes/impresion/entrega";
import { dibujarHojas } from "@/componentes/impresion/pdf";
import { tandasDeSolicitudes } from "@/lib/dominio/formatos";
import { enviarAccion, TEXTO_SIN_RESPUESTA } from "@/lib/navegacion/acciones";
import type { Resultado } from "../acciones";
import {
  entregadasSinImprimirAccion,
  marcarImpresasAccion,
  noSeImprimioAccion,
} from "../acciones-ciclo";
import {
  guardaPapel,
  PAPEL,
  pedirVarias,
  porQueNoSeGenero,
  type Papel,
  type PorRevisar,
} from "./pedir";

/** Una hoja que ya salió: lo que hace falta para regresarla y volver a mandarla. */
export interface HojaQueSalio {
  /** La impresión misma (`pendiente_solicitudes`): lo que se regresa es esta y ninguna otra. */
  solicitudId: string;
  /** Su hoja con folio (`formatos_emitidos`): la que se vuelve a mandar. */
  hojaId: string;
  pendienteId: string;
  /** Qué se pidió y de quién, para el aviso. */
  nombre: string;
}

/** Entregadas sin la hoja de Argus: solo se regresan. */
export type Entregada = Omit<HojaQueSalio, "hojaId">;

interface AvisoDeImpresion {
  titulo: string;
  mensaje?: string;
  icono: NombreIcono;
  tono: "acento" | "verde" | "naranja" | "rojo";
  accion?: { etiqueta: string; alElegir: () => void };
  acciones?: { etiqueta: string; icono?: NombreIcono; alElegir: () => void }[];
  desdeQueVuelve?: boolean;
}

/**
 * Chrome y Edge esperan dentro de `print()` a que se cierre el diálogo; Safari y Firefox no: ahí abrir otro
 * le quitaría sus hojas al que sigue abierto.
 */
export const esperaAlDialogo = () => "userAgentData" in navigator;

/** Las que salieron juntas la última vez: sobrevive a cambiar de pantalla (solo ids y nombres, en memoria). */
let ultimasJuntas: readonly HojaQueSalio[] = [];

/** Lo que se agrega al aviso: qué no se tocó, qué falta y, si algo cambió, cómo revisarlo. */
interface Nota {
  texto?: string;
  revisar?: () => void;
}

/** «Falta revisar 1: Interconsulta · Paciente»: ya no dicen lo de hoy. */
export const faltaRevisar = (nombres: readonly string[]) =>
  `Falta revisar ${nombres.length}: ${nombres.join("; ")}`;

/** «R1 Tun ya le agregó una foto…»: lo que no se tocó y por qué; varias, con la cuenta. */
function loQueNoSeToco(fallas: readonly { error: string }[]): string | undefined {
  if (!fallas.length) return undefined;
  return fallas.length === 1
    ? fallas[0].error
    : `${fallas.length} no se tocaron: ${[...new Set(fallas.map((f) => f.error))].join(" ")}`;
}

/**
 * «No se imprimió» (Ángel, 26 dic; opción A). El navegador avisa que abrió la impresión, no si se
 * canceló: por eso la hoja se da por impresa y el aviso trae cómo regresarla.
 *  - «No se imprimió»: regresa lo hecho y, en el mismo toque, vuelve a abrir la impresión con la misma
 *    hoja y el mismo folio. Si se abre, queda impresa otra vez con el mismo aviso; si no, sigue en
 *    «Falta pedir» y se dice.
 *  - «Dejar pendiente»: solo regresa.
 * Primero contesta la base: no sale papel de algo que otra persona ya movió. Lo que no se pudo regresar
 * dice quién y qué, y no se imprime. Pasados 10 minutos, si la hoja ya no dice lo de hoy, no sale: se abre
 * para revisarla (Ángel, 30 dic). Lo decide el servidor.
 *
 * Es la pieza común para cualquier hoja ligada a un pendiente: `salieron` pone el aviso y `regresar` lo
 * deshace desde donde sea. El vale de material tiene la suya (`useImprimirVale`, de Material), que no
 * reabre el pendiente; comparte `Notificacion.acciones`.
 */
export function useImpresiones({
  mostrar,
  revisar,
  sePidio,
  noSalieron,
  releer,
  revisarHoja,
}: {
  mostrar: (a: AvisoDeImpresion) => void;
  revisar: <T>(r: Resultado<T>) => r is { ok: true; valor: T };
  /** Quedó pedido desde aquí: que la lectura que lo confirme no se tome por de otra persona. */
  sePidio: (pendienteId: string) => void;
  /** Lo mismo con lo que regresa a «Falta pedir». */
  noSalieron: (pendienteIds: readonly string[]) => { guardado: () => void; fallo: () => void };
  releer: () => void;
  /** Abre la hoja con folio que ya no dice lo de hoy, para elegir con cuáles datos sale. */
  revisarHoja: (h: PorRevisar) => void;
}) {
  const papel = useRef<ReturnType<typeof guardaPapel>>(null);
  const suPapel = () => (papel.current ??= guardaPapel());
  // Una clave por impresión que se regresa: repetirlo no regresa la siguiente.
  const claves = useRef(new Map<string, string>());
  const ocupado = useRef(false);
  const [juntas, setJuntas] = useState<readonly HojaQueSalio[]>(() => ultimasJuntas);
  // Salir del Piso cancela la impresión que se estaba preparando.
  const [enCamino] = useState(controlDePapel);
  useEffect(
    () => () => {
      enCamino.cerrar();
      papel.current?.soltar();
    },
    [enCamino],
  );

  const recordarJuntas = useCallback((l: readonly HojaQueSalio[]) => {
    ultimasJuntas = l.length > 1 ? l : [];
    setJuntas(ultimasJuntas);
  }, []);

  const deshacer = useCallback(
    async <T extends Entregada>(
      nombre: string,
      items: readonly T[],
      otraVez: () => void,
    ): Promise<{ volvieron: T[]; nota?: string } | null> => {
      const pedidos = items.map((x) => {
        const clave = claves.current.get(x.solicitudId) ?? crypto.randomUUID();
        claves.current.set(x.solicitudId, clave);
        return { id: x.solicitudId, clave };
      });
      const espera = noSalieron(items.map((x) => x.pendienteId));
      const r = await enviarAccion(
        {
          nombre,
          sobre: items.length === 1 ? `pendiente:${items[0].pendienteId}` : undefined,
          accion: noSeImprimioAccion,
          args: () => [pedidos],
          repetible: true,
        },
        otraVez,
      );
      if (!r || !revisar(r)) {
        espera.fallo();
        return null;
      }
      const { hechas, fallas } = r.valor;
      if (hechas.length) {
        espera.guardado();
        releer();
      } else espera.fallo();
      const volvieron = items.filter((x) => hechas.includes(x.solicitudId));
      const nota = loQueNoSeToco(fallas);
      if (volvieron.length) return { volvieron, nota };
      mostrar({ titulo: "No se cambió nada", mensaje: nota, icono: "atencion", tono: "naranja" });
      return null;
    },
    [mostrar, noSalieron, releer, revisar],
  );

  // Se llaman unas a otras (imprimir → marcar → aviso → regresar → imprimir): viven juntas en un objeto.
  const impresion = useMemo(() => {
    const una = (l: readonly unknown[], si: string, varias: string) =>
      l.length === 1 ? si : varias;

    const abrirDocumento = (p: Papel & { url: string }) => {
      if (!window.open(p.url, "_blank")) descargar(p.url, p.nombre);
    };

    /** Salieron: el aviso con sus salidas. `vez`: desde la segunda, también el documento (Safari puede abrir en blanco). */
    const salieron = (
      items: readonly HojaQueSalio[],
      o: { papel?: Papel; vez?: number; mensaje?: string; nota?: Nota } = {},
    ) => {
      const { vez = 1, mensaje, nota } = o;
      if (!items.length) return;
      const p = o.papel ? suPapel().poner(items, o.papel) : suPapel().de(items);
      recordarJuntas(items);
      const regresarlas = (reabrir: boolean) => () =>
        void regresar(items, { reabrir, vez, mensaje });
      const dejar = {
        etiqueta: una(items, "Dejar pendiente", "Dejar pendientes"),
        alElegir: regresarlas(false),
      };
      mostrar({
        titulo: una(items, "Solicitud impresa", `${items.length} solicitudes impresas`),
        mensaje: [mensaje ?? una(items, items[0].nombre, "Ahora a recabar"), nota?.texto]
          .filter(Boolean)
          .join(" · "),
        icono: "imprimir",
        tono: "verde",
        desdeQueVuelve: true,
        acciones: [
          ...(nota?.revisar ? [{ etiqueta: "Revisar", alElegir: nota.revisar }] : []),
          {
            etiqueta: una(items, "No se imprimió", "Ninguna se imprimió"),
            icono: "imprimir",
            alElegir: regresarlas(true),
          },
          dejar,
          ...(vez > 1 && p && !nota?.revisar
            ? [
                {
                  etiqueta: "Abrir el documento",
                  alElegir: () => {
                    abrirDocumento(p);
                    mostrar({
                      titulo: "Se abrió en otra pestaña",
                      mensaje: una(
                        items,
                        "Imprímela desde ahí. Sigue como impresa.",
                        "Imprímelas desde ahí. Siguen como impresas.",
                      ),
                      icono: "documento",
                      tono: "acento",
                      desdeQueVuelve: true,
                      acciones: [dejar],
                    });
                  },
                },
              ]
            : []),
        ],
      });
    };

    /** Ya están en «Falta pedir» y la impresión no se abrió: se dice y se deja a la mano cómo sacarla. */
    const noAbrio = (
      items: readonly HojaQueSalio[],
      p: (Papel & { url: string }) | null,
      vez: number,
      mensaje: string,
    ) =>
      mostrar({
        titulo: una(items, "Regresó a «Falta pedir»", "Regresaron a «Falta pedir»"),
        mensaje,
        icono: "atencion",
        tono: "naranja",
        acciones: [
          {
            etiqueta: "Imprimir",
            icono: "imprimir",
            alElegir: () => void aSolas(() => abrir(items, vez)),
          },
          ...(p
            ? [
                {
                  etiqueta: "Abrir el documento",
                  alElegir: () => {
                    abrirDocumento(p);
                    mostrar({
                      titulo: "Se abrió en otra pestaña",
                      mensaje: una(items, "Imprímela desde ahí.", "Imprímelas desde ahí."),
                      icono: "documento",
                      tono: "acento",
                      desdeQueVuelve: true,
                      acciones: [
                        {
                          etiqueta: una(items, "Ya la imprimí", "Ya las imprimí"),
                          alElegir: () => void marcar(items, p, vez),
                        },
                      ],
                    });
                  },
                },
              ]
            : []),
        ],
      });

    /** Salió otra vez: cada pendiente se marca con la misma hoja y clave nueva. */
    const marcar = async (
      items: readonly HojaQueSalio[],
      p: Papel,
      vez: number,
      nota?: Nota,
      pedidos = items.map((x) => ({ id: x.hojaId, clave: crypto.randomUUID() })),
    ): Promise<void> => {
      const r = await enviarAccion(
        {
          nombre: una(items, "Marcar la solicitud impresa", "Marcar las solicitudes impresas"),
          sobre: items.length === 1 ? `pendiente:${items[0].pendienteId}` : undefined,
          accion: enOrden(marcarImpresasAccion, {
            de: () => items.map((x) => x.pendienteId),
            cierra: false,
          }),
          args: () => [pedidos],
          repetible: true,
        },
        () => void marcar(items, p, vez, nota, pedidos),
      );
      if (!r || !revisar(r)) return;
      const nuevas = new Map(
        r.valor.hechas.filter((h) => h.cambio).map((h) => [h.hojaId, h.solicitudId]),
      );
      for (const h of r.valor.hechas) if (h.cambio) sePidio(h.pendienteId);
      releer();
      const noSeMarco = loQueNoSeToco(r.valor.fallas);
      const suyas = items.flatMap((x) => {
        const solicitudId = nuevas.get(x.hojaId);
        return solicitudId ? [{ ...x, solicitudId }] : [];
      });
      if (suyas.length)
        salieron(suyas, {
          papel: suyas.length === items.length ? p : undefined,
          vez,
          nota: { ...nota, texto: [nota?.texto, noSeMarco].filter(Boolean).join(" · ") },
        });
      else
        mostrar({
          titulo: una(items, "No se anotó como impresa", "No se anotaron como impresas"),
          mensaje: [noSeMarco ?? "Ya estaba pedida.", nota?.revisar && nota.texto]
            .filter(Boolean)
            .join(" · "),
          icono: "atencion",
          tono: "naranja",
          acciones: nota?.revisar ? [{ etiqueta: "Revisar", alElegir: nota.revisar }] : undefined,
        });
    };

    /** Abre la impresión con las hojas que ya tienen folio, sin registrar otra. */
    const abrir = async (todas: readonly HojaQueSalio[], vez: number, nota?: string) => {
      const [tanda, ...faltan] = tandasDeSolicitudes(todas);
      let items = tanda;
      let revisar: PorRevisar[] = [];
      const senal = enCamino.senal();
      let p = suPapel().de(items);
      try {
        if (!p) {
          const r = await pedirVarias({ hojas: items.map((x) => x.hojaId) });
          if (senal.aborted) return;
          revisar = r.porRevisar;
          items = tanda.filter((x) => !revisar.some((y) => y.hojaId === x.hojaId));
          if (r.blob)
            p = suPapel().poner(items, { blob: r.blob, nombre: r.nombre, dibujadas: null });
        }
      } catch (e) {
        return noAbrio(todas, null, vez, porQueNoSeGenero(e, "No se pudo preparar la hoja."));
      }
      const deRevisar = revisar.length
        ? faltaRevisar(
            tanda.filter((x) => !items.includes(x)).map((x) => x.nombre || "una solicitud"),
          )
        : undefined;
      const revisarla = revisar.length ? () => revisarHoja(revisar[0]) : undefined;
      if (!p) {
        if (todas.length === 1 && revisarla) return revisarla();
        return mostrar({
          titulo: "Distintas a lo de hoy",
          mensaje: [deRevisar, "Están en «Falta pedir»", nota].filter(Boolean).join(" · "),
          icono: "atencion",
          tono: "naranja",
          acciones: revisarla ? [{ etiqueta: "Revisar", alElegir: revisarla }] : undefined,
        });
      }
      const listo = p;
      const quedan = todas.filter((x) => !revisar.some((y) => y.hojaId === x.hojaId));
      const conRevisar = (t: string) => [t, deRevisar].filter(Boolean).join(" ");
      // Más de las que caben en un PDF: donde `print()` no espera, las demás quedan en «Falta pedir».
      const cuantasFaltan = faltan.flat().length;
      const siguen = cuantasFaltan
        ? `Quedan ${cuantasFaltan} en «Falta pedir»: están en «Imprimir solicitudes».`
        : undefined;
      const conLoQueFalta: Nota = {
        texto: [deRevisar, nota, siguen].filter(Boolean).join(" · "),
        revisar: revisarla,
      };
      const camino = caminoDeEntrega(leerEntorno(window.matchMedia("(max-width: 639px)").matches));
      if (camino !== "imprimir") {
        const archivo = new File([listo.blob], listo.nombre, { type: "application/pdf" });
        if (!puedeCompartir(archivo))
          return noAbrio(quedan, listo, vez, conRevisar("Este navegador no deja compartirla."));
        const compartirla = async () => {
          if ((await compartir(archivo, listo.nombre)) === "compartido")
            return marcar(items, listo, vez, conLoQueFalta);
          noAbrio(quedan, listo, vez, conRevisar("No se compartió."));
        };
        // La hoja de compartir exige un toque: si se gastó esperando a la base, se pide otro.
        if (toqueVigente() === true) return compartirla();
        return mostrar({
          titulo: una(items, "Regresó a «Falta pedir»", "Regresaron a «Falta pedir»"),
          mensaje: "La hoja está lista.",
          icono: "imprimir",
          tono: "acento",
          acciones: [
            {
              etiqueta: "Compartir o imprimir",
              icono: "compartir",
              alElegir: () => void compartirla(),
            },
          ],
        });
      }
      try {
        listo.dibujadas ??= await dibujarHojas(listo.blob, PAPEL);
        if ((await imprimirHojas(listo.dibujadas, senal)) !== "abierto")
          return noAbrio(quedan, listo, vez, conRevisar("El navegador no abrió la impresión."));
      } catch {
        return noAbrio(
          quedan,
          listo,
          vez,
          conRevisar("No se pudo preparar la hoja para imprimir."),
        );
      }
      await marcar(items, listo, vez, conLoQueFalta);
    };

    /** Un toque a la vez: el segundo, mientras el primero va en camino, no hace nada. */
    const aSolas = async (f: () => Promise<void>) => {
      if (ocupado.current) return;
      ocupado.current = true;
      try {
        await f();
      } finally {
        ocupado.current = false;
      }
    };

    /** «No se imprimió» (`reabrir`) o «Dejar pendiente», de una, de todas o de las elegidas. */
    const regresar = (
      items: readonly HojaQueSalio[],
      o: { reabrir: boolean; vez?: number; mensaje?: string },
    ): Promise<void> =>
      aSolas(async () => {
        const r = await deshacer(
          o.reabrir ? "No se imprimió" : "Dejar pendiente",
          items,
          () => void regresar(items, o),
        );
        if (!r) return;
        recordarJuntas(
          ultimasJuntas.filter((x) => !r.volvieron.some((y) => y.solicitudId === x.solicitudId)),
        );
        if (o.reabrir) return abrir(r.volvieron, (o.vez ?? 1) + 1, r.nota);
        mostrar({
          titulo: una(r.volvieron, "Quedó pendiente", "Quedaron pendientes"),
          mensaje: [
            una(r.volvieron, r.volvieron[0].nombre, `${r.volvieron.length} en «Falta pedir»`),
            r.nota,
          ]
            .filter(Boolean)
            .join(" · "),
          icono: "reloj",
          tono: "acento",
        });
      });

    const deshacerEntrega = (items: readonly Entregada[]): Promise<void> =>
      aSolas(async () => {
        const r = await deshacer("Deshacer la entrega", items, () => void deshacerEntrega(items));
        if (!r) return;
        mostrar({
          titulo: "Se deshizo",
          mensaje: [
            una(r.volvieron, r.volvieron[0].nombre, `${r.volvieron.length} en «Falta pedir»`),
            r.nota,
          ]
            .filter(Boolean)
            .join(" · "),
          icono: "deshacer",
          tono: "acento",
        });
      });

    /** «Entregada sin imprimir», con su «Deshacer»: regresa esas entregas y nada más. */
    const entregadas = (items: readonly Entregada[], nota?: string) =>
      mostrar({
        titulo: una(items, "Entregada sin imprimir", `${items.length} entregadas sin imprimir`),
        mensaje: [
          "Sin hoja de Argus · ahora a recabar",
          una(items, items[0]?.nombre ?? "", ""),
          nota,
        ]
          .filter(Boolean)
          .join(" · "),
        icono: "cheque",
        tono: "verde",
        accion: { etiqueta: "Deshacer", alElegir: () => void deshacerEntrega(items) },
      });

    /** «Ya las entregué sin imprimir», de varios pendientes. Un error para enseñarlo donde se tocó, o null. */
    const entregarVarias = async (
      items: readonly { pendienteId: string; nombre: string }[],
      pedidos: { id: string; clave: string }[],
    ): Promise<string | null> => {
      const r = await enviarAccion({
        nombre: "Ya las entregué sin imprimir",
        accion: entregadasSinImprimirAccion,
        args: () => [pedidos],
        repetible: true,
      });
      if (!r) return TEXTO_SIN_RESPUESTA;
      if (!r.ok) return r.error;
      const hechas = r.valor.hechas
        .filter((h) => h.cambio)
        .map((h) => ({
          solicitudId: h.solicitudId,
          pendienteId: h.pendienteId,
          nombre: items.find((x) => x.pendienteId === h.pendienteId)?.nombre ?? "",
        }));
      for (const h of hechas) sePidio(h.pendienteId);
      const nota = loQueNoSeToco(r.valor.fallas);
      if (!hechas.length) return nota ?? "Ya estaban pedidas.";
      entregadas(hechas, nota);
      return null;
    };

    return { salieron, regresar, entregadas, entregarVarias };
  }, [deshacer, enCamino, mostrar, recordarJuntas, releer, revisar, revisarHoja, sePidio]);

  return useMemo(() => ({ ...impresion, juntas }), [impresion, juntas]);
}

export type Impresiones = ReturnType<typeof useImpresiones>;
