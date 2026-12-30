"use client";

/**
 * Lo que se deja a medias en un embudo de salida: se conserva al irse sin guardar ni cerrar («atrás», otra pantalla, recarga,
 * bloqueo) y se retoma al volver a abrirlo, para el mismo paciente y la misma persona, hasta media hora después. Guardarlo o
 * cerrarlo con ✕ lo borra. De quién es lo cuida `casilla()` (pestana.ts): lo de otra persona nunca se lee.
 */
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  VIDA_REANUDAR,
  anotarReanudar,
  guardarBorrador,
  leerBorradores,
  quitarBorrador,
  tomarReanudar,
  type Borrador,
} from "@/componentes/ui/borradores";

/** 2: el borrador lleva lo visto al abrir (1419). */
export const VERSION_BORRADOR_SALIDA = 2;

/** Dónde se guarda y cómo se llama; el id lleva el embudo y el paciente. */
export interface LugarDelBorrador {
  espacio: string;
  id: string;
  titulo: string;
  detalle: string;
}

/** Lo dejado a medias que todavía se retoma solo. `pedido`: se pidió a propósito, o se venía de un bloqueo o una recarga. */
export function leerAMedias<T>(
  { espacio, id }: Pick<LugarDelBorrador, "espacio" | "id">,
  pedido = false,
  ahora = Date.now(),
): T | null {
  const b: Borrador<T> | undefined = leerBorradores<T>(espacio, VERSION_BORRADOR_SALIDA, {
    ahora,
  }).find((x) => x.id === id);
  return b && (pedido || ahora - b.actualizado <= VIDA_REANUDAR) ? b.datos : null;
}

/** A dónde lleva un borrador, para «Continuar» en Resumen; null si su dirección lleva más que el paciente. */
export function rutaDelBorrador(id: string): string | null {
  const [, clave = "", estancia] = /^(.+):([0-9a-f-]{36})$/i.exec(id) ?? [];
  // La valoración pide qué pendiente; «Algo lo detiene» se abre dentro de «Programar cirugía».
  if (clave.startsWith("valoracion-") || clave === "detener") return null;
  const embudo = clave.startsWith("fuera-")
    ? "fuera"
    : ({ "cama-otro-servicio": "cama", "egreso-con-cirugia": "egreso" }[clave] ?? clave);
  return /^[a-z-]+$/.test(embudo) ? `/censo/${estancia}/${embudo}` : null;
}

/** Los guardados que salieron y aún no contestan, por borrador: si se vuelve antes, no se enseña lo que quizá ya se guardó. */
const enCamino = new Map<string, Promise<boolean>>();

interface Embudo<T> {
  lugar: LugarDelBorrador | undefined;
  /** ¿Hay algo contestado que valga la pena conservar? */
  hay: boolean;
  /** Lo que se guarda; se lee al guardar. */
  datos: () => T;
  alRetomar: (d: T) => void;
}

/** Un embudo abierto, de que llega a que se va. Sin React. */
export function visitaDelEmbudo<T extends object>(inicial: Embudo<T>) {
  let e = inicial;
  /** Ya se guardó o se cerró: no se vuelve a escribir. */
  let terminado = false;
  let visible = false;
  let habia = false;
  /**
   * Recién abierta, lo que se escribe cuenta desde el principio, aunque se vaya enseguida. Al volver, Next enseña un instante la
   * pantalla de antes: eso no cuenta como haberla usado.
   */
  let asentada = true;
  const clave = (l: LugarDelBorrador) => `${l.espacio} ${l.id}`;
  const quitar = () => {
    const { lugar } = e;
    if (lugar) quitarBorrador(lugar.espacio, lugar.id);
  };
  const poner = (cambios?: Partial<T>) => {
    const { lugar, hay, datos } = e;
    if (!lugar || !hay || terminado) return false;
    guardarBorrador<T>(lugar.espacio, {
      ...lugar,
      version: VERSION_BORRADOR_SALIDA,
      datos: { ...datos(), ...cambios },
    });
    return true;
  };
  return {
    /** Cómo está ahora. */
    alDia: (ultimo: Embudo<T>) => void (e = ultimo),
    llegar(ruta: string) {
      visible = true;
      const { lugar } = e;
      if (!lugar || terminado) return;
      // «Continuar» es para la pantalla que se queda: la de antes, que solo se asoma, no lo gasta.
      const pedido = asentada && tomarReanudar(ruta) === lugar.id;
      const retomar = () => {
        const d = leerAMedias<T>(lugar, pedido);
        if (d) e.alRetomar(d);
      };
      const espera = enCamino.get(clave(lugar));
      if (!espera) return retomar();
      // Lo que ya se haya contestado aquí mientras tanto, se queda.
      void espera.then((guardado) => {
        if (!guardado && visible && !terminado && !e.hay) retomar();
      });
    },
    /** Otra pantalla, o Next escondió esta. */
    irse() {
      visible = false;
      if (asentada) poner();
      asentada = false;
    },
    /** Se va la página entera: bloqueo, recarga. */
    seVaLaPagina(ruta: string) {
      const { lugar } = e;
      if (lugar && poner()) anotarReanudar(ruta, lugar.id);
    },
    /** Un rato después de cada cambio, por si la app se cierra sin avisar. */
    conservar() {
      if (!visible) return;
      asentada = true;
      if (poner()) habia = true;
      else if (habia && !terminado) {
        // Se borró todo lo contestado: no queda nada que retomar.
        habia = false;
        quitar();
      }
    },
    /** Ya se guardó, o se cerró sin guardar. */
    olvidar() {
      terminado = true;
      quitar();
    },
    /** Se guardó esta respuesta y el embudo sigue con otra. */
    soltar() {
      habia = false;
      quitar();
    },
    /** Sale un guardado. Lo que devuelve se llama cuando contesta; `cambios`, a lo que se dejó si ya se había ido. */
    empezar() {
      let contesto: (guardado: boolean) => void = () => {};
      const p = new Promise<boolean>((r) => (contesto = r));
      const { lugar } = e;
      if (lugar) enCamino.set(clave(lugar), p);
      return (guardado: boolean, cambios?: Partial<T>) => {
        if (lugar && enCamino.get(clave(lugar)) === p) enCamino.delete(clave(lugar));
        if (!guardado && cambios && !visible) poner(cambios);
        contesto(guardado);
      };
    },
  };
}

export function useAMedias<T extends object>(embudo: Embudo<T>) {
  const ruta = usePathname();
  const [visita] = useState(() => visitaDelEmbudo(embudo));
  useEffect(() => visita.alDia(embudo));
  useEffect(() => {
    visita.llegar(ruta);
    const alIrse = () => visita.seVaLaPagina(ruta);
    window.addEventListener("pagehide", alIrse);
    return () => {
      window.removeEventListener("pagehide", alIrse);
      visita.irse();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una vez por visita
  }, [visita]);
  useEffect(() => {
    const t = window.setTimeout(visita.conservar, 200);
    return () => window.clearTimeout(t);
  });
  return visita;
}
