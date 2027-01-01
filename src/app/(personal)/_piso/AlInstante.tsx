"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  createContext,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
  type RefObject,
} from "react";
import { rutaDeAcceso } from "@/lib/acceso/rutas-acceso";
import { alCambiarEnviosEnCamino, hayEnviosEnCamino } from "@/lib/navegacion/acciones";
import { alPasarUnGuardado } from "@/lib/navegacion/fila";
import { alCerrarseLaSesion } from "@/lib/navegacion/sesion-cerrada";
import { empezarActualizacion } from "./actualizando";
import {
  empezarRelectura,
  epocaDeModulos,
  llegoRefresco,
  olvidarModulos,
  olvidarPorCambioPropio,
  recordarModulo,
  ultimoDeModulo,
} from "./memoria-de-modulos";

interface DeLaVisita {
  llegando: boolean;
  /** Lo que se volvió a leer después de ese nodo, si la pantalla lo recordó. */
  datos: unknown;
  /** El nodo de esta visita y su dirección, cuando ya es lo de ahora. */
  vistoRef: RefObject<{ direccion: string; nodo: ReactNode } | null> | null;
}
const Contexto = createContext<DeLaVisita>({ llegando: false, datos: undefined, vistoRef: null });
/** Lo que se ve es lo último de este módulo; lo de ahora ya viene en camino. */
export const useLlegando = () => useContext(Contexto).llegando;

/**
 * Para la pantalla que, tras guardar, relee solo sus datos y no la página. `ultimo`: lo que releyó la
 * vez pasada, solo mientras llega lo de ahora. `alReleer`: se llama antes de leer y devuelve con qué
 * recordar lo leído. Opcional: sin usarlo, al volver se enseña la página como la dio el servidor.
 */
export function useRelecturas<T>(): { ultimo: T | null; alReleer: () => (datos: T) => void } {
  const { llegando, datos, vistoRef } = useContext(Contexto);
  const alReleer = useCallback(() => {
    const recordar = empezarRelectura();
    return (d: T) => {
      const v = vistoRef?.current;
      if (v) recordar(v.direccion, v.nodo, d);
    };
  }, [vistoRef]);
  return { ultimo: llegando ? ((datos as T | undefined) ?? null) : null, alReleer };
}

/**
 * Volver a un módulo ya visto: se enseña lo último (memoria-de-modulos.ts) y, cuando llega lo que el
 * servidor leyó para esta visita, lo reemplaza EN SU LUGAR, como cualquier lectura fresca: nada se
 * desmonta y lo que se esté haciendo sigue. Sin nada que enseñar, el esqueleto de siempre.
 *
 * Va dentro del `<Suspense>` de la página (lee la dirección) y envuelve su contenido. Con «atrás» no
 * hace falta: Next conserva la pantalla y el en vivo la pone al día.
 */
export function AlInstante({
  modulo,
  respaldo,
  children,
}: {
  modulo: string;
  respaldo: ReactNode;
  children: ReactNode;
}) {
  const { bfcacheId } = useRouter();
  const consulta = useSearchParams().toString();
  const direccion = consulta ? `${modulo}?${consulta}` : modulo;
  // Cada visita (no cada lectura) puede empezar con lo último; un refresco sigue su camino de siempre.
  const [visita, setVisita] = useState(() => ({
    id: bfcacheId,
    ultimo: ultimoDeModulo(direccion),
  }));
  if (visita.id !== bfcacheId) setVisita({ id: bfcacheId, ultimo: ultimoDeModulo(direccion) });
  const { ultimo } = visita;
  const llegando = ultimo !== null;
  const vistoRef = useRef<{ direccion: string; nodo: ReactNode } | null>(null);
  const [, iniciar] = useTransition();
  useEffect(() => {
    if (!llegando) return;
    const terminar = empezarActualizacion();
    // En una transición: lo de antes sigue a la vista hasta que lo de ahora esté completo.
    iniciar(() => setVisita((v) => ({ ...v, ultimo: null })));
    return terminar;
  }, [llegando, bfcacheId]);
  const datos = ultimo?.datos;
  const deLaVisita = useMemo(() => ({ llegando, datos, vistoRef }), [llegando, datos]);
  return (
    <Suspense fallback={respaldo}>
      <Contexto.Provider value={deLaVisita}>{ultimo ? ultimo.nodo : children}</Contexto.Provider>
      {llegando ? null : (
        <Recordar visita={bfcacheId} direccion={direccion} nodo={children} vistoRef={vistoRef} />
      )}
    </Suspense>
  );
}

/** Dentro del mismo `<Suspense>`: solo corre cuando el contenido ya está completo a la vista. */
function Recordar({
  visita,
  direccion,
  nodo,
  vistoRef,
}: {
  visita: string;
  direccion: string;
  nodo: ReactNode;
  vistoRef: RefObject<{ direccion: string; nodo: ReactNode } | null>;
}) {
  const [de, setDe] = useState(() => ({ nodo, epoca: epocaDeModulos() }));
  if (de.nodo !== nodo) setDe({ nodo, epoca: epocaDeModulos() });
  const { epoca } = de;
  const visto = useRef<{ nodo: ReactNode; visita: string } | null>(null);
  useEffect(() => {
    // La dirección es la de la visita que lo leyó: la pantalla puede cambiarla después.
    if (visto.current?.nodo === nodo) return;
    if (visto.current?.visita === visita) llegoRefresco();
    visto.current = { nodo, visita };
    vistoRef.current = { direccion, nodo };
    recordarModulo(direccion, nodo, epoca);
  }, [visita, direccion, nodo, epoca, vistoRef]);
  return null;
}

/** En el marco de las pantallas del personal: cuándo se borra lo recordado. */
export function CuidaMemoria() {
  const ruta = usePathname();
  const entrando = rutaDeAcceso(ruta) || ruta === "/elige-nombre";
  useEffect(() => {
    if (entrando) olvidarModulos();
  }, [entrando]);
  // Los embudos (ingreso, egreso, grave, cama, protocolo, entrega) guardan por su cuenta.
  const embudo = /^\/(censo|hoy\/entrega)\/./.test(ruta) || ruta === "/hoy/entrega";
  useEffect(() => {
    if (embudo) olvidarPorCambioPropio();
  }, [embudo]);
  useEffect(
    () =>
      alCambiarEnviosEnCamino(() => {
        if (hayEnviosEnCamino()) olvidarPorCambioPropio();
      }),
    [],
  );
  // Los de Quirófano no pasan por `guardarAccion`.
  useEffect(() => alPasarUnGuardado(olvidarPorCambioPropio), []);
  useEffect(() => {
    const dejar = alCerrarseLaSesion(olvidarModulos);
    return () => {
      dejar();
      olvidarModulos();
    };
  }, []);
  return null;
}
