"use client";

import { useMemo } from "react";
import type { Choque, Visto } from "@/lib/dominio/guardado";
import { congelar } from "@/lib/dominio/guardado";
import {
  EN_LA_COLA,
  lugarBd,
  textoLugar,
  textosDeLugar,
  textosDeTiempo,
  tieneLugar,
  vistoDeLugar,
  type Antes,
  type LugarBd,
  type LugarVisto,
} from "@/lib/dominio/quirofano/lugar";
import type {
  CirugiaMesa,
  RefCirugia,
  ResultadoMesa,
  Turno,
} from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  apartarAccion,
  apartarLoteAccion,
  cambiarDuracionAccion,
  liberarAccion,
  moverAccion,
} from "@/lib/servidor/quirofano/mesa/mesa";
import { useChoque } from "../useChoque";
import { duracionTexto } from "./util";

export interface LugarDeMesa {
  salaId: string;
  fecha: string;
  turno: Turno;
  espacio: number;
  completo: boolean;
}
type Colocable = Pick<
  CirugiaMesa,
  | "programacionId"
  | "version"
  | "salaId"
  | "fecha"
  | "turno"
  | "espacio"
  | "turnoCompleto"
  | "colocadaEn"
  | "duracionMin"
>;
/** Lo último que se mandó como visto: tras confirmar «Se pasa del turno» se sigue con lo que ya se enseñó. */
export type LoVistoMesa = { current?: Visto<object> };
interface Mas {
  /** El paciente como se nombra en la mesa. */
  nombre?: string;
  forzar?: boolean;
  visto?: LoVistoMesa;
  /** Si se pierde la respuesta: avisa o calla, y contesta null. Sin él, calla: lo dice quien llama. */
  alPerder?: (error: unknown) => null;
}
/** Al deshacer: cómo la dejó ese guardado y lo que había reemplazado. */
interface AlDeshacer {
  visto: Visto<LugarVisto>;
  antes?: Antes | null;
}
const lugarOCola = (l: unknown) => (tieneLugar(l) ? l : null);
export interface ItemDeLote {
  ref: RefCirugia;
  lugar: LugarDeMesa;
  duracionMin: number;
}

/**
 * Apartar, mover, regresar a la cola y cambiar el tiempo en la mesa sin pisar lo de otra persona (1473), en computadora
 * y teléfono. Si ya la cambió, enseña la tarjeta y espera. Al deshacer no se ofrece poner lo suyo: solo se dice qué hay.
 * De quien la cambió se dice su nombre y cuándo. `tarjeta` va dentro de la pantalla.
 */
export function useLugaresMesa(
  zona: string | null | undefined,
  /** La lectura a la vista: con otra, repetir lo mismo es un guardado nuevo. */
  leida: string,
  nombreDeSala: (id: string) => string | undefined,
) {
  const { guardar, deshacer, tarjeta } = useChoque(zona);
  const lugares = useMemo(() => {
    const correr = <T extends object, R extends ResultadoMesa<object> | null>(
      envio: unknown[],
      alAbrir: Visto<T>,
      m: Mas,
      mio: LugarBd | null,
      lanzar: (visto: Visto<T>, clave: string) => Promise<R>,
    ) =>
      guardar({
        envio: [leida, ...envio],
        visto: (m.visto?.current as typeof alAbrir | undefined) ?? alAbrir,
        lanzar: (visto, clave) => {
          if (m.visto) m.visto.current = visto;
          return lanzar(visto, clave);
        },
        textos: (d, visto) =>
          textosDeLugar(d, visto as unknown as LugarVisto, mio, nombreDeSala, m.nombre),
      });
    const alDeshacer = <T extends object, R extends ResultadoMesa<object> | null>(
      envio: unknown[],
      visto: Visto<T>,
      tuyo: string,
      nombre: string | undefined,
      lanzar: (visto: Visto<T>, clave: string) => Promise<R>,
    ) =>
      deshacer({
        envio: [leida, ...envio],
        visto,
        lanzar,
        textos: (d) => ({
          tuyo,
          ahora:
            d.dato === "tiempo"
              ? typeof d.ahora === "number"
                ? duracionTexto(d.ahora)
                : ""
              : textoLugar(d.ahora, nombreDeSala),
          descripcion: nombre,
        }),
      });
    return {
      mover(c: Colocable, lugar: LugarDeMesa, m: Mas = {}) {
        return correr(
          ["mover", c.programacionId, lugar],
          vistoDeLugar(c),
          m,
          lugarBd(lugar),
          (visto, clave) =>
            moverAccion({
              programacionId: c.programacionId,
              version: c.version,
              lugar,
              forzar: m.forzar,
              visto,
              clave,
            }).catch(m.alPerder ?? fallaDeAccionCallada),
        );
      },
      liberar(c: Colocable, m: Mas = {}) {
        return correr(["liberar", c.programacionId], vistoDeLugar(c), m, null, (visto, clave) =>
          liberarAccion({
            programacionId: c.programacionId,
            version: c.version,
            visto,
            clave,
          }).catch(m.alPerder ?? fallaDeAccionCallada),
        );
      },
      apartar(ref: RefCirugia, lugar: LugarDeMesa, duracionMin: number | undefined, m: Mas = {}) {
        return correr(
          ["apartar", ref.id, lugar, duracionMin],
          EN_LA_COLA,
          m,
          lugarBd(lugar),
          (visto, clave) =>
            apartarAccion({ ref, lugar, duracionMin, forzar: m.forzar, visto, clave }).catch(
              m.alPerder ?? fallaDeAccionCallada,
            ),
        );
      },
      tiempo(c: Colocable, duracionMin: number, m: Mas = {}) {
        const alAbrir = congelar({ tiempo: c.duracionMin });
        return guardar({
          envio: [leida, "tiempo", c.programacionId, duracionMin],
          visto: (m.visto?.current as typeof alAbrir | undefined) ?? alAbrir,
          lanzar: (visto, clave) => {
            if (m.visto) m.visto.current = visto;
            return cambiarDuracionAccion({
              programacionId: c.programacionId,
              version: c.version,
              duracionMin,
              forzar: m.forzar,
              visto,
              clave,
            }).catch(m.alPerder ?? fallaDeAccionCallada);
          },
          textos: (d, visto) =>
            textosDeTiempo(d, visto.tiempo, duracionMin, duracionTexto, m.nombre),
        });
      },
      /**
       * «Proponer espacios»: si una ya tiene lugar no se aparta ninguna y se dice cuál. «Dejar el de ahora» la suelta y
       * manda las demás.
       */
      lote(items: readonly ItemDeLote[], nombreDe: (refId: string) => string | undefined) {
        type Vistos = Record<string, LugarBd | null>;
        const paso = (lista: readonly ItemDeLote[]) => ({
          envio: [leida, "lote", lista],
          lanzar: async (visto: Visto<Vistos>, clave: string) => {
            const r = await apartarLoteAccion({
              items: lista.map((i) => ({ ...i, visto: { lugar: lugarOCola(visto[i.ref.id]) } })),
              clave,
            }).catch(fallaDeAccionCallada);
            if (!r || r.ok || !r.choque || r.choque.tipo === "egresado") return r;
            // Cada cirugía es un dato: la base dice cuál en `ref_id`.
            const choque: Choque = {
              ...r.choque,
              datos: r.choque.datos.map((d) => ({
                ...d,
                dato: String((d.ahora as { ref_id?: unknown } | null)?.ref_id ?? d.dato),
              })),
            };
            return { ...r, choque };
          },
          textos: (d: Parameters<typeof textosDeLugar>[0], visto: Visto<Vistos>) => {
            const suyo = lista.find((i) => i.ref.id === d.dato);
            return textosDeLugar(
              d,
              { lugar: visto[d.dato] ?? null },
              suyo ? lugarBd(suyo.lugar) : null,
              nombreDeSala,
              nombreDe(d.dato),
            );
          },
        });
        let quedan = items;
        return guardar({
          ...paso(items),
          visto: congelar<Vistos>(Object.fromEntries(items.map((i) => [i.ref.id, null]))),
          alDejar: (d) => {
            quedan = quedan.filter((i) => i.ref.id !== d.dato);
            return quedan.length ? paso(quedan) : null;
          },
        });
      },
      deshacer: {
        mover(c: Colocable, lugar: LugarDeMesa, d: AlDeshacer, m: Mas = {}) {
          return alDeshacer(
            ["deshacer-mover", c.programacionId, lugar],
            d.visto,
            textoLugar(d.visto.lugar, nombreDeSala),
            m.nombre,
            (visto, clave) =>
              moverAccion({
                programacionId: c.programacionId,
                version: c.version,
                lugar,
                forzar: m.forzar,
                deshacer: d.antes,
                visto,
                clave,
              }).catch(m.alPerder ?? fallaDeAccionCallada),
          );
        },
        apartar(c: Colocable, d: AlDeshacer, m: Mas = {}) {
          return alDeshacer(
            ["deshacer-apartar", c.programacionId],
            d.visto,
            textoLugar(d.visto.lugar, nombreDeSala),
            m.nombre,
            (visto, clave) =>
              liberarAccion({
                programacionId: c.programacionId,
                version: c.version,
                deshacer: d.antes,
                visto,
                clave,
              }).catch(m.alPerder ?? fallaDeAccionCallada),
          );
        },
        liberar(
          ref: RefCirugia,
          lugar: LugarDeMesa,
          duracionMin: number,
          antes: Antes | null | undefined,
          m: Mas = {},
        ) {
          return alDeshacer(
            ["deshacer-liberar", ref.id, lugar],
            EN_LA_COLA,
            "En la cola",
            m.nombre,
            (visto, clave) =>
              apartarAccion({
                ref,
                lugar,
                duracionMin,
                forzar: m.forzar,
                deshacer: antes,
                visto,
                clave,
              }).catch(m.alPerder ?? fallaDeAccionCallada),
          );
        },
        tiempo(c: Colocable, dejo: number, antes: number, m: Mas = {}) {
          return alDeshacer(
            ["deshacer-tiempo", c.programacionId, antes],
            congelar({ tiempo: dejo }),
            duracionTexto(dejo),
            m.nombre,
            (visto, clave) =>
              cambiarDuracionAccion({
                programacionId: c.programacionId,
                version: c.version,
                duracionMin: antes,
                forzar: m.forzar,
                visto,
                clave,
              }).catch(m.alPerder ?? fallaDeAccionCallada),
          );
        },
      },
    };
  }, [guardar, deshacer, leida, nombreDeSala]);
  return { lugares, tarjeta };
}
export type LugaresMesa = ReturnType<typeof useLugaresMesa>["lugares"];
