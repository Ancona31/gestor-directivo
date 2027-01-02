"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { inicioDeMes, sumarDias } from "@/lib/dominio/quirofano/dia";
import { rangoDeHuella } from "@/lib/dominio/quirofano/mi-servicio/periodo";
import type { AvisosMs, CargaMiServicio, RestoMs } from "@/lib/datos/quirofano/mi-servicio/carga";
import type {
  ColaMs,
  DiaMesMs,
  LecturaMiServicio,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
import {
  suscribirQuirofano,
  transporteQuirofano,
  transporteSoloSondeo,
  type TransporteQuirofano,
} from "@/lib/en-vivo/conexion";
import { crearPuestaAlDia, type PuestaAlDia } from "@/lib/en-vivo/al-dia";
import { esPropioDeQuirofano } from "@/lib/en-vivo/propio";
import { unirLoDeUnos, type SemanaVista } from "@/lib/dominio/quirofano/mi-servicio/unos";
import { cubre, esCursor, llegaHasta } from "@/lib/en-vivo/cursor";
import { mirarQuirofano, type ReleerUnos } from "@/lib/en-vivo/pantalla-por-cambios";
import { puenteDe, renglonesDe } from "@/lib/en-vivo/por-cambios";
import { useLeePorCambios } from "@/lib/en-vivo/useLeePorCambios";
import { mirarCambios } from "@/lib/en-vivo/vigia-de-la-pestana";
import { useLlegando } from "@/app/(personal)/_piso/AlInstante";
import { filtrarPacientes } from "@/app/(personal)/quirofano/_mi-servicio/enVivo";
import { HUELLA_INCOMPLETA } from "@/lib/en-vivo/huella";
import type { AlReleer } from "../useCargaMs";
import { mostrarAhora } from "@/lib/en-vivo/filtro-quirofano";
import { vigilarToques } from "@/lib/en-vivo/toques";
import { fallaDeAccionCallada, sinConexionCallada } from "@/lib/navegacion/acciones";
import { ocupacionesEnCurso } from "@/lib/navegacion/momento-seguro";
import { leerMiServicioSemanaAccion } from "@/lib/servidor/quirofano/mi-servicio/acciones";
import { useEnCurso } from "../useEnCurso";
import { useVecinas } from "../useVecinas";
import { leerAparte, soloLeer } from "@/lib/navegacion/fila";

function transporteDeSiempre(): TransporteQuirofano {
  return process.env.NEXT_PUBLIC_EN_VIVO === "sondeo"
    ? transporteSoloSondeo
    : transporteQuirofano(() => leerAparte("canalDeQuirofano"));
}

/** Lo que se ve, para unirle lo leído de unos cuantos. */
interface LoQueSeVe {
  cola: ColaMs;
  semana: SemanaVista;
}
const seVeIgual = (a: LoQueSeVe | null, b: LoQueSeVe) =>
  a?.cola === b.cola && a.semana.lectura === b.semana.lectura;

const masNueva = (a: LecturaMiServicio | null, b: LecturaMiServicio | null) =>
  !a ? b : !b ? a : a.generadoEn >= b.generadoEn ? a : b;

/**
 * Los datos que ve el teléfono: la semana que se mira (la de la página o la que se pidió con las
 * flechas), la cola y el mes. Tras escribir, y cuando otro cambia algo de la unidad (tema
 * `quirofano:<unidad>`) o la pestaña vuelve a verse, se vuelven a leer la semana, la cola y los pendientes (lo
 * más nuevo gana). Lo que guardó quien mira (`yo`) ya se leyó al terminar: su aviso compara la huella
 * y solo relee si cambió algo más. Con el registro de cambios encendido (fase 3), se relee solo si cambió
 * algo de lo suyo, y lo leído trae también las urgencias y lo que dependía de la página. Sin efectos que copien la carga en el estado: se deriva al pintar.
 */
export function useDatosMs(carga: CargaMiServicio, yo: string | null = null, alReleer?: AlReleer) {
  const inicial = carga.lectura;
  const [lunes, setLunes] = useState<string | null>(inicial?.lunes ?? null);
  const [propia, setPropia] = useState<LecturaMiServicio | null>(null);
  const [colaPropia, setColaPropia] = useState<ColaMs | null>(null);
  const [avisosPropios, setAvisos] = useState<AvisosMs | null>(null);
  const [restoPropio, setResto] = useState<RestoMs | null>(null);
  /** De cuándo es lo leído tras guardar (la cola, los pendientes y las urgencias). */
  const [leidoEn, setLeidoEn] = useState("");
  /** El cursor de lo último que se leyó de unos cuantos, si después no se ha leído todo. */
  const [corta, setCorta] = useState<string | null>(null);
  const porCambios = useLeePorCambios(carga.huella);
  const [cargaVista, setCargaVista] = useState(carga);
  /** Esa página salió antes de lo último que se leyó de unos cuantos: no lo pisa, y se lee otra vez. */
  const [atrasada, setAtrasada] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cargando, iniciar] = useEnCurso();
  const pedida = useRef(lunes);
  /** La semana que se pidió y aún no llega; `memoria`, la adelantada, para verla mientras. */
  const [enCamino, setEnCamino] = useState<{
    lunes: string;
    memoria: LecturaMiServicio | null;
  } | null>(null);
  /** Cuántas veces se volvió a leer porque algo cambió (pasar de semana no cuenta). */
  const [vueltas, setVueltas] = useState(0);
  const programa = !!inicial?.puedeProgramar;
  /** La semana y la huella de TODO lo que se ve (semana, cola y pendientes); null si no se sabe. */
  const leida = useRef<{ lunes: string; desde: string; hasta: string; huella: string } | null>(
    null,
  );
  /** Lo que se ve entero, para unirle lo de unos cuantos; null si falta algo, va en camino o no se ha pintado. */
  const seVe = useRef<LoQueSeVe | null>(null);
  const alDiaRef = useRef<Pick<PuestaAlDia, "pintadaNueva" | "revisar"> | null>(null);
  /** Se ve lo de antes y lo de ahora ya viene (AlInstante): comparar pediría otra lectura. */
  const llegando = useLlegando();
  const llegandoRef = useRef(llegando);

  // Una carga nueva del servidor (refresco) manda sobre la cola leída antes; una que se pidió antes de
  // guardar y llegó después, no.
  if (carga !== cargaVista) {
    setCargaVista(carga);
    const atras = corta !== null && esCursor(carga.huella) && !cubre(carga.huella, corta);
    setAtrasada(atras);
    if (!atras && (carga.lectura?.generadoEn ?? "") >= leidoEn) {
      setCorta(null);
      setColaPropia(null);
      setAvisos(null);
      setResto(null);
    }
  }

  const deLaLectura = propia && propia.lunes === lunes ? propia : null;
  const deLaCarga =
    inicial && inicial.lunes === lunes && !(atrasada && deLaLectura) ? inicial : null;
  const pedidaYa = enCamino?.lunes === lunes ? enCamino : null;
  const suya = masNueva(masNueva(deLaLectura, deLaCarga), pedidaYa?.memoria ?? null);
  const lectura = suya ?? propia ?? inicial;
  /** Se ve la semana pedida como estaba antes: falta volver a leerla. */
  const deMemoria = !!pedidaYa && !!suya;
  const { tomar: tomarVecina, tirarSi } = useVecinas(
    pedidaYa ? null : lunes,
    `${lectura?.generadoEn}`,
  );
  const cola = colaPropia ?? carga.cola;

  // La carga del servidor trae su huella, con el rango de su vista.
  useEffect(() => {
    const l = carga.lectura?.lunes;
    leida.current =
      l && carga.huella && l === pedida.current
        ? { lunes: l, huella: carga.huella, ...rangoDeHuella(carga) }
        : null;
    alDiaRef.current?.pintadaNueva();
  }, [carga]);
  // Ya llegó lo de esta visita: lo que cambió mientras venía se compara una vez, como al entrar.
  useEffect(() => {
    if (llegandoRef.current === llegando) return;
    llegandoRef.current = llegando;
    if (!llegando) alDiaRef.current?.revisar();
  }, [llegando]);

  const leerSemana = useCallback(
    (l: string) => {
      pedida.current = l;
      // Solo se lee la semana: la cola y los pendientes siguen siendo de antes.
      leida.current = null;
      setLunes(l);
      setEnCamino({ lunes: l, memoria: tomarVecina(l)?.lectura ?? null });
      iniciar(async () => {
        const r = await soloLeer(leerMiServicioSemanaAccion, { lunes: l }).catch(
          fallaDeAccionCallada,
        );
        if (pedida.current !== l) return;
        seVe.current = null;
        setEnCamino(null);
        if (r) {
          setPropia(r);
          setError(null);
        } else setError("No se pudo abrir esa semana.");
      });
    },
    [tomarVecina, iniciar],
  );

  /** Ir a la semana de ese lunes (si ya es la que se ve, nada). */
  const irASemana = useCallback(
    (l: string) => {
      if (l === pedida.current) return;
      leerSemana(l);
    },
    [leerSemana],
  );

  /** Dos lecturas pueden ir a la vez: la que salió antes no pisa a la que salió después. */
  const deLaPagina = useRef(carga);
  useEffect(() => {
    deLaPagina.current = carga;
  }, [carga]);
  const salida = useRef(0);
  const pintada = useRef(0);
  /** Lecturas completas en camino. */
  const completas = useRef(0);
  /** Vuelve a leer la semana que se ve y la cola (después de escribir o de un aviso). La semana leída. */
  const recargar = useCallback(async (): Promise<LecturaMiServicio | null> => {
    const l = pedida.current;
    const mia = ++salida.current;
    const recordar = alReleer?.();
    completas.current += 1;
    const d = await leerAparte("miServicio", { lunes: l, programa })
      .catch(fallaDeAccionCallada)
      .finally(() => (completas.current -= 1));
    if (!d) return null;
    if (mia < pintada.current) return d.semana;
    pintada.current = mia;
    // Hasta que se pinte: una lectura de unos cuantos que llegue antes no se une a lo de antes.
    seVe.current = null;
    if (d.semana && pedida.current === l) setPropia(d.semana);
    if (d.cola) setColaPropia(d.cola);
    if (d.avisos) setAvisos(d.avisos);
    if (d.resto) setResto(d.resto);
    setLeidoEn(d.semana?.generadoEn ?? "");
    setCorta(null);
    const completa = d.semana && d.cola && d.avisos && pedida.current === l;
    leida.current =
      completa && l && d.huella
        ? { lunes: l, huella: d.huella, desde: l, hasta: sumarDias(l, 6) }
        : null;
    // La dirección de la página abre su semana: de otra no se recuerda.
    const pagina = deLaPagina.current;
    if (
      leida.current &&
      d.huella !== HUELLA_INCOMPLETA &&
      pagina.lectura?.lunes === l &&
      !pagina.mes
    )
      recordar?.({
        ...pagina,
        ...d.avisos!,
        ...d.resto,
        cola: d.cola!,
        lectura: d.semana,
        huella: d.huella,
      });
    alDiaRef.current?.pintadaNueva();
    setVueltas((n) => n + 1);
    return d.semana;
  }, [programa, alReleer]);

  // Lo que se ve ahora, para los avisos de Piso: la página se abrió con otra semana. Mientras se lee, no
  // se sabe quién está en ella.
  const { sinCierre, sinCodigo, faltaUsado } = avisosPropios ?? carga;
  const resto = { ...carga, ...restoPropio };
  const { urgencias } = resto;
  useEffect(
    () =>
      mostrarAhora({
        carga: pedidaYa ? null : [lectura, cola, sinCierre, sinCodigo, faltaUsado, urgencias],
        alDescartar: tirarSi,
      }),
    [pedidaYa, lectura, cola, sinCierre, sinCodigo, faltaUsado, urgencias, tirarSi],
  );
  // La página se refrescó (un aviso de Piso) con la semana en que se abrió: la que se ve se lee aparte.
  const refrescada = useRef(carga);
  useEffect(() => {
    if (refrescada.current === carga) return;
    refrescada.current = carga;
    if (pedida.current && (atrasada || carga.lectura?.lunes !== pedida.current)) void recargar();
  }, [carga, atrasada, recargar]);

  useLayoutEffect(() => {
    const { sinComoSale, sinIngresar, hojasImpresas } = resto;
    seVe.current =
      lectura && !pedidaYa && lectura.lunes === lunes
        ? { cola, semana: { lectura, sinComoSale, sinIngresar, hojasImpresas } }
        : null;
  });
  /**
   * Otra persona guardó: lee solo los renglones y los días de quienes cambiaron, y lo demás se queda. null o
   * false: no basta (cambió algo que no es de alguien, se va a otra semana, o lo que se ve cambió mientras
   * tanto, o ya va una completa) y se lee completo.
   */
  const releerUnos = useCallback<ReleerUnos>(
    (c, hasta, desde) => {
      const quienes = renglonesDe(c);
      const antes = seVe.current;
      if (
        !quienes ||
        !antes ||
        completas.current ||
        leida.current?.lunes !== antes.semana.lectura.lunes
      )
        return null;
      const leerlos = async () => {
        const mia = ++salida.current;
        const recordar = alReleer?.();
        const r = await leerAparte("miServicioDeUnos", {
          ...quienes,
          desde,
          lunes: antes.semana.lectura.lunes,
          programa,
        }).catch(fallaDeAccionCallada);
        if (!r || !llegaHasta(r.huella, hasta)) return false;
        const { huella } = leida.current ?? { huella: null };
        // Salió otra lectura, o cambió lo que se ve: vale si lo que quedó ya trae esto.
        if (mia !== salida.current || !seVeIgual(seVe.current, antes))
          return llegaHasta(huella, hasta);
        const junto = unirLoDeUnos(antes, r);
        if (!junto || !huella) return false;
        pintada.current = mia;
        const { lectura: semana, ...deOperadas } = junto.semana;
        const resto = {
          ...deOperadas,
          ...(r.urgencias === undefined ? {} : { urgencias: r.urgencias }),
        };
        seVe.current = junto;
        setPropia(semana);
        setColaPropia(junto.cola);
        setAvisos(r.avisos);
        setResto((x) => ({ ...x, ...resto }));
        setCorta(r.huella);
        setVueltas((n) => n + 1);
        tirarSi(r.ids, quienes.dias);
        const pagina = deLaPagina.current;
        // Lo de los demás sigue siendo de la última lectura completa: esa huella se recuerda.
        if (pagina.lectura?.lunes === semana.lunes && !pagina.mes)
          recordar?.({
            ...pagina,
            ...r.avisos,
            ...resto,
            cola: junto.cola,
            lectura: semana,
            huella,
          });
        return puenteDe(desde, r.cambios, { ...quienes, ids: [...quienes.ids, ...r.ids] });
      };
      return leerlos();
    },
    [programa, alReleer, tirarSi],
  );

  // Tiempo real: un aviso de la unidad (o volver a la pestaña) pide datos frescos, juntos.
  useEffect(() => {
    const pintada = () =>
      leida.current?.lunes === pedida.current ? (leida.current?.huella ?? null) : null;
    // Los datos llegan sin mover lo que se escribe ni cerrar una hoja: no espera.
    const seguro = () => !llegandoRef.current;
    const guardando = () => ocupacionesEnCurso().envio > 0;
    if (porCambios) {
      const suya = mirarQuirofano({
        pantalla: "miServicio",
        pintada,
        seguro,
        guardando,
        yo,
        releer: () => void recargar().finally(() => suya.refrescoTermino()),
        releerUnos,
        filtro: filtrarPacientes(() => null),
        mirar: mirarCambios,
      });
      alDiaRef.current = suya;
      const alVolver = () => {
        if (document.visibilityState === "visible") suya.releer();
      };
      document.addEventListener("visibilitychange", alVolver);
      return () => {
        suya.cancelar();
        alDiaRef.current = null;
        document.removeEventListener("visibilitychange", alVolver);
      };
    }
    const toques = vigilarToques();
    const alDia = crearPuestaAlDia({
      visible: () => document.visibilityState === "visible" && !llegandoRef.current,
      seguro,
      guardando,
      pudoSerAqui: toques.recientes,
      pintada,
      leerHuella: async () => {
        const l = pedida.current;
        if (!l) return null;
        const r = leida.current?.lunes === l ? leida.current : { desde: l, hasta: sumarDias(l, 6) };
        return leerAparte("versionDeQuirofano", { desde: r.desde, hasta: r.hasta }).catch(
          sinConexionCallada,
        );
      },
      aplicar: () => void recargar().finally(() => alDia.refrescoTermino()),
      calma: 350,
    });
    alDiaRef.current = alDia;
    const quitar = suscribirQuirofano(
      {
        alAviso: (a) => {
          const l = pedida.current;
          alDia.aviso(null, !!l && esPropioDeQuirofano(a, yo, l, sumarDias(l, 6)));
        },
        alEstado: alDia.estado,
      },
      transporteDeSiempre,
    );
    // Al volver se relee siempre: «sin cierre» también cambia con la hora.
    const alVolver = () => {
      if (document.visibilityState === "visible") alDia.aviso(null);
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      toques.quitar();
      quitar();
      alDia.cancelar();
      alDiaRef.current = null;
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [porCambios, recargar, releerUnos, yo]);

  const avisos: AvisosMs = avisosPropios ?? carga;
  /** Cambia solo cuando pudo cambiar algo guardado: lo que se lee aparte (el Mes) se vuelve a leer. */
  const version = `${vueltas}|${inicial?.generadoEn ?? ""}`;
  return {
    lectura,
    deMemoria,
    cola,
    avisos,
    resto,
    lunes,
    irASemana,
    recargar,
    cargando,
    error,
    version,
  };
}

/** El mes (plegable y teléfono), leído al abrir la vista y tras cada cambio. */
export function useMesMs(carga: CargaMiServicio, activo: boolean, dia: string, version: string) {
  const mes = inicioDeMes(dia || carga.dia || carga.hoy);
  const [leido, setLeido] = useState<{ mes: string; version: string; dias: DiaMesMs[] } | null>(
    carga.mes ? { mes: inicioDeMes(carga.dia), version: "", dias: carga.mes } : null,
  );
  const [cargando, iniciar] = useEnCurso();
  // El que ya trajo la página no se vuelve a pedir al abrir.
  const traido = useRef(carga.mes ? inicioDeMes(carga.dia) : null);
  useEffect(() => {
    if (!activo) return;
    const ya = traido.current === mes;
    traido.current = null;
    if (ya) return;
    let vivo = true;
    iniciar(async () => {
      const dias = await leerAparte("miServicioMes", { mes }).catch(fallaDeAccionCallada);
      if (vivo && dias) setLeido({ mes, version, dias });
    });
    return () => {
      vivo = false;
    };
  }, [activo, mes, version, iniciar]);
  return { mes, dias: leido?.mes === mes ? leido.dias : null, cargando };
}
