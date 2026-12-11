"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  HojaPedidoMaterial,
  TableroServicio,
  type AccionesTablero,
  type VistaTablero,
} from "@/componentes/quirofano";
import { Notificacion } from "@/componentes/ui";
import { BandaDelDia } from "@/componentes/quirofano/BandaDelDia";
import { crearPuestaAlDia } from "@/lib/en-vivo/al-dia";
import {
  suscribirQuirofano,
  transporteQuirofano,
  transporteSoloSondeo,
  type TransporteQuirofano,
} from "@/lib/en-vivo/conexion";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  alSoltarOcupacion,
  esMomentoSeguro,
  leerSenales,
  OPCIONES_EN_VIVO,
} from "@/lib/navegacion/momento-seguro";
import {
  adaptarTablero,
  type PacientePisoBd,
  type ReglasExterna,
  type SuspendidaBd,
  type TableroBd,
} from "@/lib/dominio/quirofano/tablero/adaptador";
import type { FilaColaExterna } from "@/lib/dominio/quirofano/solicitud-externa";
import {
  programacionesCambiadas,
  textoCambio,
  type EstadoPublicaciones,
} from "@/lib/dominio/quirofano/publicacion";
import { publicarDiaAccion } from "@/lib/servidor/quirofano/publicar";
import type { ResultadoAccion } from "@/lib/dominio/quirofano/tablero/tipos";
import { RUTA_CIERRE } from "@/lib/navegacion/bloques";
import { reprogramarAccion } from "@/lib/servidor/quirofano/cierre";
import { canalQuirofanoAccion, versionQuirofanoAccion } from "@/lib/servidor/quirofano/en-vivo";
import { retirarSolicitudExterna } from "@/lib/servidor/quirofano/solicitud-externa";
import {
  leerPedidoMaterialAccion,
  marcarOpcionMaterialAccion,
  pedirMaterialAccion,
  type DestinoMaterial,
} from "@/lib/servidor/quirofano/material";
import { FUENTES_MATERIAL } from "./fuentes-material";
import {
  deshacerAccion,
  desprogramarAccion,
  marcarMaterialAccion,
  moverAccion,
  ordenarColaAccion,
  programarAccion,
  type AvisoProgramar,
  type ResultadoProgramar,
} from "@/lib/servidor/quirofano/programar";

/**
 * «Mi servicio» con datos y acciones reales (Q2A): adapta lo que leyó el servidor a los tipos de
 * vista del tablero de Q2T y le da sus acciones (programar, mover al instante con «Deshacer»,
 * acomodar la cola). Tras cada acción pide datos frescos; lo que cambian otros (la colegiada, el
 * suplente, otro servicio en una sala compartida) llega por el tema `quirofano:<unidad>` y, sin
 * canal, por el sondeo de la huella.
 */

/** Avisos de la base que el tablero no calcula solo (los de turno y preparación sí los calcula). */
const AVISOS_DE_LA_BASE = new Set([
  "material_regresa",
  "cirujano_ausente",
  "material_sin_confirmar",
  "vence_antes",
]);

const resultado = (r: ResultadoProgramar): ResultadoAccion =>
  r.ok
    ? {
        ok: true,
        avisos: r.avisos
          .filter((a: AvisoProgramar) => AVISOS_DE_LA_BASE.has(a.clave))
          .map((a) => a.texto.replace(/\.$/, "")),
      }
    : { ok: false, mensaje: r.mensaje };

function transporteDeSiempre(): TransporteQuirofano {
  return process.env.NEXT_PUBLIC_EN_VIVO === "sondeo"
    ? transporteSoloSondeo
    : transporteQuirofano(canalQuirofanoAccion);
}

/** Quirófano en vivo: un refresco cuando cambia algo de la unidad en el rango que se ve. */
function useQuirofanoEnVivo(huella: string | null, desde: string, hasta: string) {
  const router = useRouter();
  const [refrescando, iniciar] = useTransition();
  const huellaRef = useRef(huella);
  const alDiaRef = useRef<ReturnType<typeof crearPuestaAlDia> | null>(null);
  useEffect(() => {
    const alDia = crearPuestaAlDia({
      visible: () => document.visibilityState === "visible",
      seguro: () => esMomentoSeguro(leerSenales(document, OPCIONES_EN_VIVO)),
      pintada: () => huellaRef.current,
      leerHuella: () => versionQuirofanoAccion(desde, hasta).catch(fallaDeAccionCallada),
      aplicar: () => iniciar(() => router.refresh()),
    });
    alDiaRef.current = alDia;
    const quitar = suscribirQuirofano(
      { alAviso: () => alDia.aviso(null), alEstado: (v) => alDia.estado(v) },
      transporteDeSiempre,
    );
    const yaMismo = () => setTimeout(alDia.yaMismo, 0);
    const alVolver = () => {
      if (document.visibilityState !== "visible") return;
      yaMismo();
      alDia.revisar();
    };
    const dejarDeOir = alSoltarOcupacion(yaMismo);
    document.addEventListener("visibilitychange", alVolver);
    document.addEventListener("close", yaMismo, true);
    return () => {
      quitar();
      alDia.cancelar();
      alDiaRef.current = null;
      dejarDeOir();
      document.removeEventListener("visibilitychange", alVolver);
      document.removeEventListener("close", yaMismo, true);
    };
  }, [router, desde, hasta]);
  useEffect(() => {
    huellaRef.current = huella;
  }, [huella]);
  useEffect(() => {
    if (!refrescando) alDiaRef.current?.refrescoTermino();
  }, [refrescando]);
}

export function TableroConectado({
  tablero,
  piso,
  externa,
  suspendidas = [],
  reglas,
  publicaciones,
  huella,
  fechaInicial,
  vistaInicial,
}: {
  tablero: TableroBd;
  /** Días publicados del rango y lo que cambió después (Q3A); sin ellos, todo tentativo. */
  publicaciones?: EstadoPublicaciones | null;
  piso: PacientePisoBd[];
  externa: FilaColaExterna[];
  /** «Suspendidas» por reprogramar (Q3B, `app.cola_suspendidas`). */
  suspendidas?: SuspendidaBd[];
  /** Vigencias, semáforo de espera y «prolongada» del servicio (Q2B); sin ellas, las de fábrica. */
  reglas?: ReglasExterna;
  huella: string | null;
  fechaInicial: string;
  vistaInicial?: VistaTablero;
}) {
  const router = useRouter();
  const [, iniciar] = useTransition();
  const datos = useMemo(() => {
    const d = adaptarTablero(tablero, piso, externa, reglas, suspendidas);
    // Lo que cambió después de publicar su día: marcado en la tarjeta (icono con burbuja).
    const cambiadas = new Map(
      Object.values(publicaciones?.dias ?? {}).flatMap((p) => [...programacionesCambiadas(p)]),
    );
    if (!cambiadas.size) return d;
    return {
      ...d,
      cirugias: d.cirugias.map((c) => {
        const x = cambiadas.get(c.id);
        return x ? { ...c, cambioTrasPublicar: { texto: textoCambio(x) } } : c;
      }),
    };
  }, [tablero, piso, externa, reglas, suspendidas, publicaciones]);
  /** El último lote de cada cirugía movida aquí (para «Deshacer»). */
  const lotes = useRef(new Map<string, string>());
  useQuirofanoEnVivo(huella, tablero.desde, tablero.hasta);
  const refrescar = () => iniciar(() => router.refresh());
  /** El pedido de material abierto (Q5A): de una cirugía o de un paciente de Piso sin cirugía. */
  const [material, setMaterial] = useState<{
    destino: DestinoMaterial;
    paciente: string;
    cie9: string | null;
  } | null>(null);
  const [avisoMaterial, setAvisoMaterial] = useState<{ texto: string; clave: number } | null>(null);

  const acciones: AccionesTablero = {
    programar: async (d) => {
      const ref = datos.referencias.get(d.pacienteId);
      if (!ref) return { ok: false, mensaje: "Ese paciente ya no está en la cola." };
      if (ref.origen === "suspendida") {
        // Q3B: la misma cirugía, sin recapturar (diagnóstico, cirugía, sangre y material).
        const r = await reprogramarAccion(ref.cirugiaId, {
          salaId: d.salaId,
          fecha: d.fecha,
          inicioMin: d.inicioMin,
          duracionMin: d.duracionMin,
          clave: crypto.randomUUID(),
        }).catch(fallaDeAccionCallada);
        if (!r) return { ok: false, mensaje: "No se pudo. Vuelve a intentarlo." };
        if (!r.ok) return { ok: false, mensaje: r.mensaje };
        refrescar();
        return resultado({ ok: true, avisos: r.avisos });
      }
      const r = await programarAccion({
        salaId: d.salaId,
        fecha: d.fecha,
        inicioMin: d.inicioMin,
        duracionMin: d.duracionMin,
        estanciaId: ref.origen === "piso" ? ref.estanciaId : null,
        cirugiaId: ref.origen === "externa" ? ref.cirugiaId : null,
        cirujanoId: datos.cirujanoId(d.cirujano),
        sangre: d.sangre,
        notas: d.notas,
        sinProtocolo: ref.origen === "piso" && ref.sinProtocolo,
        clave: crypto.randomUUID(),
      }).catch(fallaDeAccionCallada);
      if (!r) return { ok: false, mensaje: "No se pudo. Vuelve a intentarlo." };
      if (r.ok) refrescar();
      return resultado(r);
    },
    mover: async (id, lugar) => {
      const version = datos.cirugias.find((c) => c.id === id)?.version ?? null;
      const r = await moverAccion(id, lugar, version).catch(fallaDeAccionCallada);
      if (!r) return { ok: false, mensaje: "No se pudo. Vuelve a intentarlo." };
      if (r.ok) {
        if (r.lote) lotes.current.set(id, r.lote);
        refrescar();
      }
      return resultado(r);
    },
    deshacerMover: async (id, anterior) => {
      const lote = lotes.current.get(id);
      const r = await (lote ? deshacerAccion(lote) : moverAccion(id, anterior)).catch(
        fallaDeAccionCallada,
      );
      if (!r) return { ok: false, mensaje: "No se pudo. Vuelve a intentarlo." };
      if (r.ok) {
        lotes.current.delete(id);
        refrescar();
      }
      return resultado(r);
    },
    desprogramar: async (id) => {
      const r = await desprogramarAccion(id).catch(fallaDeAccionCallada);
      if (!r) return { ok: false, mensaje: "No se pudo. Vuelve a intentarlo." };
      if (r.ok) refrescar();
      return resultado(r);
    },
    confirmarMaterial: async (id) => {
      const c = datos.cirugiasBd.get(id);
      if (!c) return { ok: false, mensaje: "Esa cirugía ya no está." };
      const r = await marcarMaterialAccion({ cirugiaId: c }, "confirmado").catch(
        fallaDeAccionCallada,
      );
      if (!r) return { ok: false, mensaje: "No se pudo. Vuelve a intentarlo." };
      if (r.ok) refrescar();
      return resultado(r);
    },
    retirar: async (id, motivo) => {
      const ref = datos.referencias.get(id);
      if (!ref || ref.origen !== "externa")
        return { ok: false, mensaje: "Ese paciente ya no está en la cola." };
      const r = await retirarSolicitudExterna(ref.cirugiaId, motivo).catch(fallaDeAccionCallada);
      if (!r) return { ok: false, mensaje: "No se pudo. Vuelve a intentarlo." };
      if (!r.ok) return { ok: false, mensaje: r.error };
      refrescar();
      return { ok: true, avisos: [] };
    },
    reacomodar: (cola, ids) => {
      void ordenarColaAccion(cola, ids).catch(fallaDeAccionCallada);
    },
    cerrar: (id) => {
      const c = datos.cirugiasBd.get(id);
      if (c) router.push(`${RUTA_CIERRE}/${c}`);
    },
    material: ({ tipo, id }) => {
      if (tipo === "cirugia") {
        const c = datos.cirugiasBd.get(id);
        const vista = datos.cirugias.find((x) => x.id === id);
        if (c && vista)
          setMaterial({
            destino: { cirugiaId: c },
            paciente: vista.paciente,
            cie9: vista.procedimientoCie9 || null,
          });
        return;
      }
      const ref = datos.referencias.get(id);
      const p = [...datos.colas.piso, ...datos.colas.externa, ...datos.colas.suspendidas].find(
        (x) => x.id === id,
      );
      if (!ref || !p) return;
      setMaterial({
        destino:
          ref.origen === "piso" ? { estanciaId: ref.estanciaId } : { cirugiaId: ref.cirugiaId },
        paciente: p.paciente,
        cie9: p.procedimientoCie9 || null,
      });
    },
  };

  return (
    <>
      <TableroServicio
        contexto={datos.contexto}
        salas={datos.salas}
        cirugias={datos.cirugias}
        colas={datos.colas}
        acciones={acciones}
        fechaInicial={fechaInicial}
        vistaInicial={vistaInicial}
        acomodoInicial={datos.acomodo}
        atajosDia
        bandaDelDia={(fecha) => (
          <BandaDelDia
            key={fecha}
            fecha={fecha}
            hoy={datos.contexto.hoy}
            publicacion={publicaciones?.dias[fecha] ?? null}
            puedePublicar={publicaciones?.puedePublicar ?? false}
            cirugias={datos.cirugias.filter((c) => c.fecha === fecha)}
            festivo={datos.contexto.festivos[fecha] ?? null}
            zona={tablero.zona ?? null}
            alPublicar={async (f) => {
              const r = await publicarDiaAccion(f).catch(fallaDeAccionCallada);
              if (!r) return { ok: false, mensaje: "No se pudo. Vuelve a intentarlo." };
              if (r.ok) refrescar();
              return r;
            }}
          />
        )}
      />
      <HojaPedidoMaterial
        abierto={!!material}
        alCerrar={() => setMaterial(null)}
        paciente={material?.paciente ?? ""}
        cie9={material?.cie9}
        fuentes={FUENTES_MATERIAL}
        acciones={{
          cargar: () =>
            material
              ? leerPedidoMaterialAccion(material.destino)
              : Promise.resolve({ ok: true as const, pedido: null }),
          guardar: async (carga, version, clave) =>
            material
              ? pedirMaterialAccion(material.destino, carga, version, clave)
              : { ok: false, mensaje: "Ya no está." },
          marcarOpcion: datos.contexto.puedeProgramar ? marcarOpcionMaterialAccion : undefined,
        }}
        alListo={(texto) => {
          setAvisoMaterial({ texto, clave: Date.now() });
          refrescar();
        }}
      />
      {avisoMaterial ? (
        <Notificacion
          key={avisoMaterial.clave}
          visible
          duracion={4200}
          titulo={avisoMaterial.texto}
          tono="verde"
          icono="exito"
          alCerrar={() => setAvisoMaterial(null)}
        />
      ) : null}
    </>
  );
}
