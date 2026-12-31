"use client";

import { useEffect, useMemo, useState } from "react";
import {
  MINIMO_BUSCAR_ANTERIORES,
  coincideBusqueda,
  normalizar,
  unirSolicitudes,
  type SolicitudServicio,
  type TramoConcentrado,
} from "@/lib/dominio/quirofano/concentrado";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import {
  buscarCerradasAnteriores,
  verMasCerradas,
} from "@/lib/servidor/quirofano/solicitudes-servicio";
import { soloLeer } from "@/lib/navegacion/fila";

/** Espera a que se deje de escribir antes de preguntarle a la base. */
const ESPERA_BUSCAR_MS = 300;

/**
 * Las cerradas llegan por tramos de 3 meses (Ángel, 23-dic; 1298). Este gancho junta los tramos que
 * se van pidiendo y, al buscar, lo que coincide en las que no se han cargado. `mias`: solo las que
 * mandó quien mira.
 */
export function useCerradas(inicial: TramoConcentrado, q: string, mias = false) {
  // Los tramos pedidos valen mientras la primera carga empiece el mismo día: si cambia el día, el
  // corte se recorre y se vuelve a los 3 meses en vez de dejar un hueco sin decirlo.
  const [pedido, setPedido] = useState<{ corte: string; tramo: TramoConcentrado } | null>(null);
  const [trayendo, setTrayendo] = useState(false);
  const [falloVerMas, setFalloVerMas] = useState(false);
  const mas = pedido?.corte === inicial.desde ? pedido.tramo : null;
  const { meses, anteriores } = mas ?? inicial;
  const cargadas = useMemo(
    () => (mas ? unirSolicitudes(inicial.solicitudes, mas.solicitudes) : inicial.solicitudes),
    [inicial.solicitudes, mas],
  );

  /** `antesDeCrecer` corre justo antes de que la lista cambie (para no perder el lugar). */
  async function verMas(antesDeCrecer: () => void) {
    if (trayendo) return;
    setTrayendo(true);
    setFalloVerMas(false);
    const r = await soloLeer(verMasCerradas, meses, mias).catch(siFallaLaAccion(() => null));
    setTrayendo(false);
    if (!r?.ok) {
      setFalloVerMas(true);
      return;
    }
    antesDeCrecer();
    setPedido({
      corte: inicial.desde,
      tramo: {
        ...r.valor,
        solicitudes: unirSolicitudes(mas?.solicitudes ?? [], r.valor.solicitudes),
      },
    });
  }

  const buscado = normalizar(q);
  const tambienAntes = anteriores > 0 && buscado.length >= MINIMO_BUSCAR_ANTERIORES;
  const [intento, setIntento] = useState(0);
  const clave = `${meses}|${intento}|${buscado}`;
  const [hallazgo, setHallazgo] = useState<{
    clave: string;
    fallo: boolean;
    total: number;
    solicitudes: SolicitudServicio[];
  } | null>(null);
  useEffect(() => {
    if (!tambienAntes) return;
    let vigente = true;
    const t = window.setTimeout(async () => {
      const r = await soloLeer(buscarCerradasAnteriores, buscado, meses, mias).catch(
        siFallaLaAccion(() => null),
      );
      if (!vigente) return;
      setHallazgo(
        r?.ok
          ? { clave, fallo: false, ...r.valor }
          : { clave, fallo: true, total: 0, solicitudes: [] },
      );
    }, ESPERA_BUSCAR_MS);
    return () => {
      vigente = false;
      window.clearTimeout(t);
    };
  }, [tambienAntes, buscado, meses, mias, clave]);
  const listo = tambienAntes && hallazgo?.clave === clave;

  /** Lo cargado y, mientras se busca, lo que coincide de antes. */
  const universo = useMemo(
    () =>
      tambienAntes && hallazgo
        ? unirSolicitudes(
            cargadas,
            hallazgo.solicitudes.filter((s) => coincideBusqueda(s, buscado)),
          )
        : cargadas,
    [cargadas, tambienAntes, hallazgo, buscado],
  );

  return {
    cargadas,
    universo,
    /** Todas las del servicio, se hayan cargado o no. */
    total: cargadas.length + anteriores,
    meses,
    anteriores,
    crecio: mas !== null,
    trayendo,
    falloVerMas,
    verMas,
    tambienAntes,
    buscando: tambienAntes && !listo,
    falloBuscar: listo && hallazgo.fallo,
    /** Coinciden más de las que la base manda de una vez. */
    recortadas: listo && hallazgo.total > hallazgo.solicitudes.length ? hallazgo : null,
    reintentarBuscar: () => setIntento((n) => n + 1),
  };
}

type Cerradas = ReturnType<typeof useCerradas>;

const numero = (n: number) => n.toLocaleString("es-MX");

/** El renglón al pie de la lista: qué cerradas se están viendo y cómo traer más. */
export function PieCerradas({ c, alVerMas }: { c: Cerradas; alVerMas: () => void }) {
  if (!c.anteriores && !c.crecio) return null;
  const boton = (texto: string, alTocar: () => void) => (
    <button type="button" className="cs-limpiar" onClick={alTocar} data-ver-mas="">
      {texto}
    </button>
  );
  if (c.tambienAntes)
    return (
      <div className="cs-pie" data-pie-cerradas="">
        <span role="status">
          {c.buscando
            ? "Buscando también en las cerradas anteriores…"
            : c.falloBuscar
              ? "No se pudo buscar en las cerradas anteriores."
              : c.recortadas
                ? `Coinciden ${numero(c.recortadas.total)} cerradas anteriores; se ven las ${c.recortadas.solicitudes.length} más recientes.`
                : "La búsqueda incluye todas las cerradas."}
        </span>
        {c.falloBuscar ? boton("Reintentar", c.reintentarBuscar) : null}
      </div>
    );
  return (
    <div className="cs-pie" data-pie-cerradas="">
      <span role="status">
        {c.anteriores ? (
          <>
            <b>Cerradas: últimos {c.meses} meses.</b>{" "}
            {c.falloVerMas
              ? "No se pudieron traer más."
              : c.anteriores === 1
                ? "Falta 1 anterior."
                : `Faltan ${numero(c.anteriores)} anteriores.`}
          </>
        ) : (
          <b>Cerradas: todas.</b>
        )}
      </span>
      {c.anteriores ? boton(c.trayendo ? "Cargando…" : "Ver más", alVerMas) : null}
    </div>
  );
}

/** La fila que se estaba viendo y a qué altura. */
export interface Lugar {
  id: string;
  y: number;
}

/** En la computadora se desplaza la caja de la lista; en el teléfono, la página. */
const cajaSeDesplaza = (caja: HTMLElement) => getComputedStyle(caja).overflowY !== "visible";

/**
 * Al traer más, la lista se reordena y puede crecer por arriba: se anota la primera fila a la vista
 * y después se regresa a la misma altura.
 */
export function recordarLugar(caja: HTMLElement | null): Lugar | null {
  if (!caja) return null;
  const tope = cajaSeDesplaza(caja)
    ? caja.getBoundingClientRect().top + (caja.querySelector("thead")?.offsetHeight ?? 0)
    : 0;
  const fila = [...caja.querySelectorAll<HTMLElement>("[data-solicitud]")].find(
    (x) => x.offsetParent && x.getBoundingClientRect().bottom > tope,
  );
  return fila ? { id: fila.dataset.solicitud!, y: fila.getBoundingClientRect().top } : null;
}

export function restaurarLugar(caja: HTMLElement | null, lugar: Lugar | null) {
  if (!caja || !lugar) return;
  const fila = [
    ...caja.querySelectorAll<HTMLElement>(`[data-solicitud="${CSS.escape(lugar.id)}"]`),
  ].find((x) => x.offsetParent);
  if (!fila) return;
  const deCaja = cajaSeDesplaza(caja);
  // El navegador también intenta acomodar por su cuenta: aquí se hace una sola vez.
  const quien = deCaja ? caja : document.documentElement;
  quien.style.overflowAnchor = "none";
  const d = fila.getBoundingClientRect().top - lugar.y;
  if (deCaja) caja.scrollTop += d;
  else window.scrollBy({ top: d, behavior: "instant" });
  requestAnimationFrame(() => {
    quien.style.overflowAnchor = "";
  });
}
