"use client";

import { useEffect, useState } from "react";
import { entregaAbierta, hastaElCambio, type VentanaEntrega } from "@/lib/dominio/entrega";
import { leerVentanaEntregaAccion } from "@/app/(personal)/_piso/acciones-ventana-entrega";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";

/**
 * ¿Se ve el acceso a la entrega de guardia? (ronda de correcciones del 2 dic, punto 3): solo de
 * las 05:00 a la hora de corte del servicio. Fuera de eso no lo ve nadie; dentro siguen las reglas
 * de quién la cierra (eso lo dice la base).
 *
 * La ventana la calcula el servidor (instantes); aquí solo se compara con el reloj y se vuelve a
 * pintar al abrir o cerrar. Las pantallas que ya la leyeron la pasan (y la dejan sembrada); las
 * demás (barra lateral, «Más») la piden una vez y la guardan en memoria mientras sirva. Nada se
 * guarda en el navegador.
 */

const VIGENCIA_MS = 10 * 60_000;
let guardada: { ventana: VentanaEntrega | null; leida: number } | null = null;
let enCurso: Promise<void> | null = null;
const oyentes = new Set<() => void>();

const avisar = () => oyentes.forEach((f) => f());

function sirve(g: typeof guardada, ahora: number): g is NonNullable<typeof guardada> {
  if (!g) return false;
  if (ahora - g.leida > VIGENCIA_MS) return false;
  // Ya cerró: la del relevo siguiente es otra.
  return !(g.ventana && ahora >= Date.parse(g.ventana.fin));
}

function sembrar(ventana: VentanaEntrega | null) {
  const previa = guardada?.ventana;
  guardada = { ventana, leida: Date.now() };
  if (previa?.inicio !== ventana?.inicio || previa?.fin !== ventana?.fin) avisar();
}

function pedir() {
  if (enCurso) return;
  enCurso = leerVentanaEntregaAccion()
    .then(sembrar, (e: unknown) => sembrar(fallaDeAccionCallada(e)))
    .finally(() => {
      enCurso = null;
    });
}

/**
 * @param inicial La ventana que ya leyó la pantalla (null: no hay); `undefined` para pedirla.
 * @param ahoraServidor Instante de la lectura del servidor: el primer pintado coincide con el del
 *   servidor (sin él, el acceso nace oculto y aparece al montar si toca).
 * @param semilla Para la barra, que no se vuelve a montar: con qué empieza (lo que leyó el layout), y
 *   la ruta. Sigue lo que lean las pantallas y, al cambiar de ruta, la pide si ya no sirve.
 */
export function useEntregaAbierta(
  inicial?: VentanaEntrega | null,
  ahoraServidor?: string | null,
  semilla?: { ventana: VentanaEntrega | null | undefined; ruta: string },
): boolean {
  const [desdeTienda, setDesdeTienda] = useState<VentanaEntrega | null>(semilla?.ventana ?? null);
  const deInicio = semilla?.ventana;
  const ruta = semilla?.ruta;
  const [ahora, setAhora] = useState<number | null>(() =>
    ahoraServidor ? Date.parse(ahoraServidor) : null,
  );
  const ventana = inicial !== undefined ? inicial : desdeTienda;

  useEffect(() => {
    if (inicial !== undefined) {
      sembrar(inicial);
      return;
    }
    const tomar = () => setDesdeTienda(guardada?.ventana ?? null);
    oyentes.add(tomar);
    if (sirve(guardada, Date.now())) tomar();
    // Lo que leyó el layout vale una vez, si nadie había leído nada.
    else if (!guardada && deInicio !== undefined) sembrar(deInicio);
    else pedir();
    return () => {
      oyentes.delete(tomar);
    };
  }, [inicial, deInicio, ruta]);

  // El reloj: al montar, la hora de este aparato; luego, otra vez justo al abrir o cerrar.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- el reloj solo existe en el navegador
    setAhora(Date.now());
  }, [ventana]);
  useEffect(() => {
    if (ahora === null) return;
    const falta = hastaElCambio(ventana, ahora);
    if (falta === null || falta > 2 ** 31 - 1) return;
    const t = window.setTimeout(() => setAhora(Date.now()), falta + 50);
    return () => window.clearTimeout(t);
  }, [ventana, ahora]);

  return ahora !== null && entregaAbierta(ventana, ahora);
}
