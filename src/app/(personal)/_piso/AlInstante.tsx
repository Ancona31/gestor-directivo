"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  createContext,
  Suspense,
  useContext,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { rutaDeAcceso } from "@/lib/acceso/rutas-acceso";
import { alCambiarEnviosEnCamino, hayEnviosEnCamino } from "@/lib/navegacion/acciones";
import { alCerrarseLaSesion } from "@/lib/navegacion/sesion-cerrada";
import { empezarActualizacion } from "./actualizando";
import {
  epocaDeModulos,
  llegoRefresco,
  olvidarModulos,
  olvidarPorCambioPropio,
  recordarModulo,
  ultimoDeModulo,
} from "./memoria-de-modulos";

const Contexto = createContext(false);
/** Lo que se ve es lo último de este módulo; lo de ahora ya viene en camino. */
export const useLlegando = () => useContext(Contexto);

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
  const [, iniciar] = useTransition();
  useEffect(() => {
    if (!llegando) return;
    const terminar = empezarActualizacion();
    // En una transición: lo de antes sigue a la vista hasta que lo de ahora esté completo.
    iniciar(() => setVisita((v) => ({ ...v, ultimo: null })));
    return terminar;
  }, [llegando, bfcacheId]);
  return (
    <Suspense fallback={respaldo}>
      <Contexto.Provider value={llegando}>{ultimo ?? children}</Contexto.Provider>
      {llegando ? null : <Recordar visita={bfcacheId} direccion={direccion} nodo={children} />}
    </Suspense>
  );
}

/** Dentro del mismo `<Suspense>`: solo corre cuando el contenido ya está completo a la vista. */
function Recordar({
  visita,
  direccion,
  nodo,
}: {
  visita: string;
  direccion: string;
  nodo: ReactNode;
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
    recordarModulo(direccion, nodo, epoca);
  }, [visita, direccion, nodo, epoca]);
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
  useEffect(() => {
    const dejar = alCerrarseLaSesion(olvidarModulos);
    return () => {
      dejar();
      olvidarModulos();
    };
  }, []);
  return null;
}
