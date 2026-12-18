"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useTransition, type ReactNode } from "react";
import {
  TableroServicio,
  useEsTelefono,
  type AccionesTablero,
  type VistaTablero,
} from "@/componentes/quirofano";
import { PildoraDelMarco, type ElementoMenu } from "@/componentes/ui";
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
import {
  RUTA_CIERRE,
  RUTA_MIS_SOLICITUDES,
  RUTA_SOLICITAR_EXTERNA,
} from "@/lib/navegacion/bloques";
import { reprogramarAccion } from "@/lib/servidor/quirofano/cierre";
import { canalQuirofanoAccion, versionQuirofanoAccion } from "@/lib/servidor/quirofano/en-vivo";
import { retirarSolicitudExterna } from "@/lib/servidor/quirofano/solicitud-externa";
import {
  deshacerAccion,
  desprogramarAccion,
  intercambiarAccion,
  marcarMaterialAccion,
  moverAccion,
  ordenarColaAccion,
  pedirMaterialAccion,
  programarAccion,
  recorrerAccion,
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
export function useQuirofanoEnVivo(huella: string | null, desde: string, hasta: string) {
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
  sinComoSale = [],
  hojasImpresas = [],
  reglas,
  publicaciones,
  huella,
  fechaInicial,
  vistaInicial,
  urgencias,
  extrasBarra,
  colegiadaTelefono,
  solicitaExterna = false,
  programarInicial = null,
}: {
  /**
   * Paciente que llega «tomado» desde el censo (`?programar=<estancia>`) o desde «Solicitudes»
   * (`?programar=<cirugía>`, E4D). Se toma una vez y se quita de la dirección: recargar no lo repite.
   */
  programarInicial?: string | null;
  tablero: TableroBd;
  /** «Urgencias N» (botón con su hoja). */
  urgencias?: ReactNode;
  /** «Sin cierre» (jefe). */
  extrasBarra?: ReactNode;
  /** «Colegiada» (jefe y suplente), solo en el teléfono. */
  colegiadaTelefono?: ReactNode;
  /**
   * Manda pacientes de consulta externa (jefe y médico de base): en el teléfono, «Mis solicitudes»
   * y «Solicitar cirugía» van en el menú de la barra (en la computadora están en la barra lateral).
   */
  solicitaExterna?: boolean;
  /** Días publicados del rango y lo que cambió después (Q3A); sin ellos, todo tentativo. */
  publicaciones?: EstadoPublicaciones | null;
  piso: PacientePisoBd[];
  externa: FilaColaExterna[];
  /** «Suspendidas» por reprogramar (Q3B, `app.cola_suspendidas`). */
  suspendidas?: SuspendidaBd[];
  /** Cerradas de un internado sin «¿Cómo sale?» (`cirugia_id`): «Falta decir cómo sale». */
  sinComoSale?: readonly string[];
  /** Con su hoja quirúrgica ya impresa (`cirugia_id`): «Reimprimir hoja»; las demás, «Imprimir hoja». */
  hojasImpresas?: readonly string[];
  /** Vigencias, semáforo de espera y «prolongada» del servicio (Q2B); sin ellas, las de fábrica. */
  reglas?: ReglasExterna;
  huella: string | null;
  fechaInicial: string;
  vistaInicial?: VistaTablero;
}) {
  const router = useRouter();
  const telefono = useEsTelefono();
  const [, iniciar] = useTransition();
  const opcionesMenu: ElementoMenu[] =
    solicitaExterna && telefono
      ? [
          {
            etiqueta: "Solicitar cirugía",
            icono: "documento",
            alElegir: () => router.push(RUTA_SOLICITAR_EXTERNA),
          },
          {
            etiqueta: "Mis solicitudes",
            icono: "bandeja",
            alElegir: () => router.push(RUTA_MIS_SOLICITUDES),
          },
        ]
      : [];
  const datos = useMemo(() => {
    const d = adaptarTablero(tablero, piso, externa, reglas, suspendidas);
    // Lo que cambió después de publicar su día: marcado en la tarjeta (icono con burbuja).
    const cambiadas = new Map(
      Object.values(publicaciones?.dias ?? {}).flatMap((p) => [...programacionesCambiadas(p)]),
    );
    const sinSale = new Set(sinComoSale);
    const impresas = new Set(hojasImpresas);
    if (!cambiadas.size && !sinSale.size && !impresas.size) return d;
    return {
      ...d,
      cirugias: d.cirugias.map((c) => {
        const x = cambiadas.get(c.id);
        const bd = d.cirugiasBd.get(c.id);
        const faltaComoSale = c.estado === "realizada" && !!bd && sinSale.has(bd);
        const hojaImpresa = !!bd && impresas.has(bd);
        return x || faltaComoSale || hojaImpresa
          ? {
              ...c,
              ...(x ? { cambioTrasPublicar: { texto: textoCambio(x) } } : {}),
              ...(faltaComoSale ? { faltaComoSale } : {}),
              ...(hojaImpresa ? { hojaImpresa } : {}),
            }
          : c;
      }),
    };
  }, [tablero, piso, externa, reglas, suspendidas, publicaciones, sinComoSale, hojasImpresas]);
  /** El último lote de cada cirugía movida aquí (para «Deshacer»). */
  const lotes = useRef(new Map<string, string>());
  useQuirofanoEnVivo(huella, tablero.desde, tablero.hasta);
  const refrescar = () => iniciar(() => router.refresh());
  // Ya tomado: fuera de la dirección (recargar no lo vuelve a tomar).
  useEffect(() => {
    if (!programarInicial) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("programar")) return;
    url.searchParams.delete("programar");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, [programarInicial]);
  const pedirMaterial = async (pacienteId: string, material: string) => {
    const ref = datos.referencias.get(pacienteId);
    if (!ref || ref.origen !== "piso")
      return { ok: false as const, mensaje: "Ese paciente ya no está en la cola." };
    const r = await pedirMaterialAccion(ref.estanciaId, material, crypto.randomUUID()).catch(
      fallaDeAccionCallada,
    );
    if (!r) return { ok: false as const, mensaje: "No se pudo. Vuelve a intentarlo." };
    if (!r.ok) return { ok: false as const, mensaje: r.mensaje };
    refrescar();
    return { ok: true as const, avisos: [] };
  };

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
      // Material pedido en la hoja (0980): se pide primero; si falla, no se programa.
      if (ref.origen === "piso" && d.material !== undefined) {
        const m = await pedirMaterial(d.pacienteId, d.material);
        if (!m.ok) return m;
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
        // 1138: el código que la hoja pidió (solo si le faltaba al paciente de Piso).
        operacion: ref.origen === "piso" ? (d.operacion ?? null) : null,
        diagnostico: ref.origen === "piso" ? (d.diagnostico ?? null) : null,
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
    // Soltar encima de otra (E4B): las dos cambian de lugar, o la que se mueve toma el lugar de la
    // otra y las siguientes se recorren. Todo o nada; nada queda encimado (lo impone la base).
    intercambiar: async (a, b) => {
      const r = await intercambiarAccion(a, b).catch(fallaDeAccionCallada);
      if (!r) return { ok: false, mensaje: "No se pudo. Vuelve a intentarlo." };
      if (r.ok) {
        if (r.lote) lotes.current.set(a, r.lote);
        refrescar();
      }
      return resultado(r);
    },
    recorrer: async (id, lugar) => {
      const r = await recorrerAccion(id, lugar).catch(fallaDeAccionCallada);
      if (!r) return { ok: false, mensaje: "No se pudo. Vuelve a intentarlo." };
      if (r.ok) {
        if (r.lote) lotes.current.set(id, r.lote);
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
    pedirMaterial,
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
  };

  return (
    <TableroServicio
      contexto={datos.contexto}
      salas={datos.salas}
      cirugias={datos.cirugias}
      noRealizadas={datos.noRealizadas}
      colas={datos.colas}
      acciones={acciones}
      fechaInicial={fechaInicial}
      vistaInicial={vistaInicial}
      acomodoInicial={datos.acomodo}
      atajosDia
      inicioBarra={
        <span className="contents md:hidden">
          <PildoraDelMarco />
        </span>
      }
      urgencias={urgencias}
      extrasBarra={extrasBarra}
      colegiadaTelefono={colegiadaTelefono}
      opcionesMenu={opcionesMenu}
      programarInicial={programarInicial}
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
  );
}
