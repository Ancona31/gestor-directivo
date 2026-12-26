"use client";

/**
 * `useEnVivo`: la pantalla se pone al día sola cuando otra persona del MISMO servicio cambia algo
 * (u4; Ángel, 4 dic: «tendría que actualizarse solo en todos los dispositivos que estén viendo
 * esa pantalla»; l1, 6 dic: «la íbamos a aplicar para toda la app»).
 *
 *  - Cuándo pedir datos frescos lo decide `crearPuestaAlDia` (src/lib/en-vivo/al-dia.ts), un solo
 *    lugar para todas las pantallas: avisos del canal en ráfaga (400 ms, nunca más de 1.5 s), y la
 *    huella con que se pintó la pantalla (`huella`, leída por el servidor antes que los datos)
 *    comparada con la de ahora al quedar suscrito el canal, al reconectar, al volver a la pestaña y,
 *    sin canal, en el sondeo de respaldo (q2). Si cambió, una lectura; si no, nada.
 *  - Lo que guarda quien mira (`yo`) no relee dos veces: su acción ya trajo los datos. Su aviso
 *    compara la huella y relee solo si cambió algo más (otro equipo suyo, o alguien en medio).
 *  - Los datos llegan releyendo la página en su lugar, en una transición: nada se desmonta, no se
 *    pierde el desplazamiento ni lo que se escribe (ver `releer`).
 *  - Con la pestaña oculta no se lee nada: se anota y se pone al día al volver.
 *  - Modo «cuidadoso» (toda la app): no se mueve la pantalla mientras alguien escribe, tiene una
 *    hoja o un diálogo abierto o un envío en curso (la definición única de
 *    `momento-seguro.ts`); se aplica al terminar. Modo «directo» (el pase de visita, como lo
 *    aprobó Ángel en u4): se aplica aunque haya una hoja abierta (se ve el renglón irse detrás).
 *  - `versiones`: cuántas veces se puso al día cada paciente. Las partes de la ficha que se leen
 *    aparte (historial, fotos, estudios, labs, registro) se vuelven a leer solo si cambió SU
 *    paciente (o llegó un «algo cambió» sin paciente, o la huella cambió): la ficha de otro no se
 *    recarga.
 *  - `sinConexion` se enciende solo tras unos segundos sin canal (no parpadea al entrar).
 *  - `deOtros`: los pacientes que otra persona cambió hace poco (para resaltar sus renglones).
 *
 * Una conexión por pestaña (`suscribirEnVivo`), se cierra al salir. Lo monta UNA vez por pantalla
 * `ProveedorEnVivo` (EnVivo.tsx), en el marco del piso; las piezas lo leen con `useEnVivoDelPiso`.
 */
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  suscribirEnVivo,
  transporteSoloSondeo,
  transporteSupabase,
  type TransporteEnVivo,
} from "@/lib/en-vivo/conexion";
import { subirVersiones, VERSIONES_INICIALES, type VersionesEnVivo } from "@/lib/en-vivo/aplicador";
import { mismaDireccion } from "@/lib/navegacion/direccion-de-la-pantalla";
import { pedirRevisarSesion } from "@/lib/navegacion/sesion-cerrada";
import { crearPuestaAlDia, type Comparacion } from "@/lib/en-vivo/al-dia";
import { crearFiltroQuirofano, seguirIds } from "@/lib/en-vivo/filtro-quirofano";
import { vigilarToques } from "@/lib/en-vivo/toques";
import {
  alSoltarOcupacion,
  esMomentoSeguro,
  leerSenales,
  OPCIONES_EN_VIVO,
} from "@/lib/navegacion/momento-seguro";
import { empezarActualizacion } from "./actualizando";
import { useLlegando } from "./AlInstante";
import { vieneRefrescoAjeno } from "./memoria-de-modulos";
import { canalEnVivoAccion, versionEnVivoAccion } from "./acciones-en-vivo";
import { pacientesEnQuirofanoAccion } from "@/lib/servidor/quirofano/en-vivo";
import { fallaDeAccionCallada, sinConexionCallada } from "@/lib/navegacion/acciones";

/** Cuánto sin canal antes de decir «Sin conexión en vivo». */
const GRACIA_MS = 5_000;
/** Cuánto dura un paciente como «lo cambió otra persona» (para resaltar al llegar los datos). */
const RECIENTE_MS = 12_000;
/** «Actualizando» al volver con «atrás» no se queda más de esto si no hay con qué saber. */
const TOPE_AL_VOLVER_MS = 6_000;
const VACIO: ReadonlyMap<string, number> = new Map();

export function transporteDeSiempre(): TransporteEnVivo {
  return process.env.NEXT_PUBLIC_EN_VIVO === "sondeo"
    ? transporteSoloSondeo
    : transporteSupabase(canalEnVivoAccion);
}

/**
 * Relee la página sin detener a quien ya va a otra. `router.refresh` vuelve a pedir también los marcos
 * comunes (`layout.tsx`, sin datos): tocar otro módulo mientras tanto no respondía hasta que contestara
 * esa lectura. Ir a la misma dirección relee solo la página, pero únicamente si la pantalla se armó con
 * ella: con un toque en camino lo cancelaría, y si la pantalla cambió la consulta por su cuenta, Next
 * podría dar por buena la lectura de antes. En esos casos, `refresh`.
 */
function releer(router: ReturnType<typeof useRouter>) {
  if (mismaDireccion()) router.replace(window.location.href, { scroll: false });
  else router.refresh();
}

/** «cuidadoso»: espera el momento seguro. «directo»: aplica aunque haya una hoja abierta. */
export type ModoEnVivo = "cuidadoso" | "directo";

export interface EnVivo {
  /** Lleva un rato sin canal: la pantalla lo dice, discreto. */
  sinConexion: boolean;
  /** Pacientes que otra persona cambió hace poco → cuántos avisos. */
  deOtros: ReadonlyMap<string, number>;
  /** Cuántas veces se puso al día cada paciente (ver `versionDe`). */
  versiones: VersionesEnVivo;
  /**
   * Si lo último fue un aviso de lo que guardó quien mira: la huella de la base al comprobarlo. Lo que
   * se haya leído con esa huella ya lo trae y no se vuelve a leer. null: fue otra cosa; se relee.
   */
  leidoCon: string | null;
  /** ¿Cambió algo desde que se pintó? Si cambió, el en vivo ya pide los datos frescos. */
  comparar: () => Promise<Comparacion>;
}

/** ¿Se puede mover la pantalla ahora? (la definición única, con los matices del en vivo). */
function momentoSeguroEnVivo(): boolean {
  return esMomentoSeguro(leerSenales(document, OPCIONES_EN_VIVO));
}

/** ¿Hay un envío en curso? */
function guardando(): boolean {
  return leerSenales(document, OPCIONES_EN_VIVO).enviosEnCurso > 0;
}

export function useEnVivo({
  yo,
  modo = "cuidadoso",
  huella = null,
  enQuirofano,
}: {
  yo: string | null;
  modo?: ModoEnVivo;
  /** La huella con que el servidor pintó la pantalla (q2); null si no la pudo leer. */
  huella?: string | null;
  /** Lo que enseña una pantalla de Quirófano; sin él, todo aviso relee. */
  enQuirofano?: object;
}): EnVivo {
  const router = useRouter();
  const [refrescando, iniciar] = useTransition();
  const [vivo, setVivo] = useState<boolean | null>(null);
  const [sinConexion, setSinConexion] = useState(false);
  const [deOtros, setDeOtros] = useState<ReadonlyMap<string, number>>(VACIO);
  const [{ versiones, leidoCon }, setVersiones] = useState<Pick<EnVivo, "versiones" | "leidoCon">>({
    versiones: VERSIONES_INICIALES,
    leidoCon: null,
  });
  const yoRef = useRef(yo);
  useEffect(() => {
    yoRef.current = yo;
  }, [yo]);
  /** La huella del último pintado (cada `router.refresh` trae la suya). */
  const huellaRef = useRef(huella);
  const idsRef = useRef<(() => ReadonlySet<string>) | null>(null);
  const filtroRef = useRef<ReturnType<typeof crearFiltroQuirofano> | null>(null);
  /** Se ve lo último del módulo y lo de ahora ya viene (AlInstante): comparar pediría otra lectura. */
  const llegando = useLlegando();
  const llegandoRef = useRef(llegando);
  /** Se regresó a esta pantalla tal como estaba («atrás»): se dice hasta saber que está al día. */
  const estuvo = useRef(false);
  const pidio = useRef(false);
  const alDiaTrasVolver = useRef<(() => void) | null>(null);
  const filtra = enQuirofano !== undefined;
  const alDiaRef = useRef<ReturnType<typeof crearPuestaAlDia> | null>(null);

  // Va antes que la suscripción, que ya lo necesita. Al llegar lo de esta visita, lo que cambió
  // mientras venía se compara una vez, como al entrar.
  useEffect(() => {
    if (llegandoRef.current === llegando) return;
    llegandoRef.current = llegando;
    if (!llegando) alDiaRef.current?.revisar();
  }, [llegando]);

  // Canal y huella → una lectura fresca cuando haga falta y sea buen momento.
  useEffect(() => {
    const toques = vigilarToques();
    const alDia = crearPuestaAlDia({
      visible: () => document.visibilityState === "visible" && !llegandoRef.current,
      seguro: modo === "directo" ? () => true : momentoSeguroEnVivo,
      pintada: () => huellaRef.current,
      leerHuella: async () => {
        const h = await versionEnVivoAccion().catch(sinConexionCallada);
        // El servidor contestó sin huella: no se pudo leer, o la sesión se bloqueó.
        if (h === null) pedirRevisarSesion();
        return h;
      },
      aplicar: (lote) => {
        pidio.current = true;
        vieneRefrescoAjeno();
        iniciar(() => releer(router));
        setVersiones((v) => ({ versiones: subirVersiones(v.versiones, lote), leidoCon: null }));
      },
      // Lo propio ya está leído, salvo lo que la ficha lee aparte y aún no lo traiga.
      sinCambios: (lote) => {
        const leidoCon = huellaRef.current;
        setVersiones((v) => ({ versiones: subirVersiones(v.versiones, lote), leidoCon }));
      },
      guardando,
      pudoSerAqui: toques.recientes,
      graciaMs: GRACIA_MS,
    });
    alDiaRef.current = alDia;
    // Se compara en cuanto hay canal (la suscripción de aquí abajo).
    if (estuvo.current && !llegandoRef.current) {
      const terminar = empezarActualizacion();
      const tope = setTimeout(terminar, TOPE_AL_VOLVER_MS);
      alDiaTrasVolver.current = () => {
        clearTimeout(tope);
        terminar();
      };
    }
    estuvo.current = true;
    const filtro = filtra
      ? crearFiltroQuirofano({
          visible: () => document.visibilityState === "visible",
          enPantalla: () => idsRef.current?.() ?? null,
          preguntar: (e) => pacientesEnQuirofanoAccion(e).catch(fallaDeAccionCallada),
          pasar: alDia.aviso,
        })
      : null;
    filtroRef.current = filtro;
    const olvidos = new Set<ReturnType<typeof setTimeout>>();
    const quitar = suscribirEnVivo(
      {
        alAviso: (a) => {
          const { estancia, por } = a;
          const propio = por !== null && por === yoRef.current;
          (filtro ?? alDia).aviso(estancia, propio);
          if (!estancia || propio) return;
          setDeOtros((m) => new Map(m).set(estancia, (m.get(estancia) ?? 0) + 1));
          const t = setTimeout(() => {
            olvidos.delete(t);
            setDeOtros((m) => {
              if (!m.has(estancia)) return m;
              const n = new Map(m);
              n.delete(estancia);
              return n;
            });
          }, RECIENTE_MS);
          olvidos.add(t);
        },
        alEstado: (v) => {
          setVivo(v);
          alDia.estado(v);
          // Comparado y sin cambios: ya está al día. Si cambió, termina al llegar la lectura (abajo).
          if (v && alDiaTrasVolver.current)
            void alDia.comparar().then((r) => {
              if (r === "cambio") return;
              alDiaTrasVolver.current?.();
              alDiaTrasVolver.current = null;
            });
        },
      },
      transporteDeSiempre,
    );
    // Momentos en que puede volverse seguro (o visible): si ya se intentó y espera, se intenta en
    // el acto, sin esperar el reintento. Mientras la ráfaga junta avisos, no se adelanta (un foco
    // que se suelta no debe pedir datos dos veces). Al cerrar una hoja, el <dialog> tarda un
    // cuadro en soltar `open`.
    const yaMismo = () => setTimeout(alDia.yaMismo, 0);
    // Al volver a la pestaña, además, se compara la huella: un teléfono puede dormir el websocket
    // sin que el canal se entere.
    const alVolver = () => {
      if (document.visibilityState !== "visible") return;
      yaMismo();
      alDia.revisar();
    };
    const dejarDeOir = alSoltarOcupacion(yaMismo);
    document.addEventListener("visibilitychange", alVolver);
    document.addEventListener("close", yaMismo, true);
    document.addEventListener("focusout", yaMismo, true);
    return () => {
      alDiaTrasVolver.current?.();
      alDiaTrasVolver.current = null;
      quitar();
      toques.quitar();
      filtro?.cancelar();
      filtroRef.current = null;
      alDia.cancelar();
      alDiaRef.current = null;
      dejarDeOir();
      document.removeEventListener("visibilitychange", alVolver);
      document.removeEventListener("close", yaMismo, true);
      document.removeEventListener("focusout", yaMismo, true);
      olvidos.forEach(clearTimeout);
    };
  }, [router, modo, filtra]);

  // El pintado nuevo trae su huella. Va ANTES que el aviso de «aterrizó» (mismo commit): la
  // comparación que esperaba al refresco ya ve la huella nueva.
  useEffect(() => {
    huellaRef.current = huella;
    alDiaRef.current?.pintadaNueva();
  }, [huella]);
  useEffect(() => {
    if (!enQuirofano) return;
    return seguirIds(enQuirofano, (ids) => {
      idsRef.current = ids;
      filtroRef.current?.pintado();
    });
  }, [enQuirofano]);
  useEffect(() => {
    if (refrescando) return;
    alDiaRef.current?.refrescoTermino();
    if (!pidio.current) return;
    pidio.current = false;
    alDiaTrasVolver.current?.();
    alDiaTrasVolver.current = null;
  }, [refrescando]);

  // «Sin conexión en vivo», con gracia.
  useEffect(() => {
    if (vivo) {
      const t = setTimeout(() => setSinConexion(false), 0);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setSinConexion(true), GRACIA_MS);
    return () => clearTimeout(t);
  }, [vivo]);

  const comparar = useCallback(
    async (): Promise<Comparacion> => (await alDiaRef.current?.comparar()) ?? "no-se-pudo",
    [],
  );

  return { sinConexion, deOtros, versiones, leidoCon, comparar };
}
