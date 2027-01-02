"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CargaMiServicio, PeriodoMs, SemanaMs } from "@/lib/datos/quirofano/mi-servicio/carga";
import { inicioDeMes, lunesDe } from "@/lib/dominio/quirofano/dia";
import {
  cubre,
  destinoDe,
  rangoALaVista,
  rangoDeHuella,
  type DestinoMs,
  type RangoMs,
} from "@/lib/dominio/quirofano/mi-servicio/periodo";
import type { LecturaMiServicio } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { unirLoDeUnos } from "@/lib/dominio/quirofano/mi-servicio/unos";
import { cubre as cubreCursor, esCursor, llegaHasta } from "@/lib/en-vivo/cursor";
import type { ReleerUnos } from "@/lib/en-vivo/pantalla-por-cambios";
import { puenteDe, renglonesDe } from "@/lib/en-vivo/por-cambios";
import { HUELLA_INCOMPLETA } from "@/lib/en-vivo/huella";
import { mostrarAhora } from "@/lib/en-vivo/filtro-quirofano";
import { fallaDeAccionCallada, siFallaLaAccion } from "@/lib/navegacion/acciones";
import { leerPeriodoMsAccion, releerMsAccion } from "@/lib/servidor/quirofano/mi-servicio/acciones";
import { useVecinas } from "./useVecinas";
import { leerAparte, soloLeer } from "@/lib/navegacion/fila";

/** `nueva`: otra parada para el botón atrás; `misma`: la dirección ya es esa (o se corrige). */
type Parada = "nueva" | "misma";
interface Camino extends DestinoMs {
  parada: Parada;
}

/** Lo que se vigila: lo que cambien otros entre esas fechas, desde esa huella. */
export type VigiladoMs = RangoMs & { huella: string | null };
const vigiladoDe = (c: CargaMiServicio): VigiladoMs => ({ ...rangoDeHuella(c), huella: c.huella });

/**
 * Al pasar de semana o de mes solo se lee eso: con el registro de cambios, la huella sigue siendo la de la
 * cola y los pendientes, que son de antes. Con la de siempre, la de los días nuevos.
 */
const huellaAlPasar = (antes: string | null, leida: string | null) =>
  esCursor(antes) || esCursor(leida) ? antes : leida;

/** Se llama antes de releer; lo que devuelve recuerda lo leído para cuando se vuelva a esta pantalla. */
export type AlReleer = () => (c: CargaMiServicio) => void;

const generado = (c: CargaMiServicio) => c.lectura?.generadoEn ?? "";
const mismo = (a: DestinoMs, b: DestinoMs) => a.vista === b.vista && a.dia === b.dia;

/**
 * Lo que se ve en computadora: la carga de la página y, al pasar de semana o de mes, SOLO esa semana o
 * ese mes (la página no se vuelve a cargar). La dirección sigue a lo que se ve, así que el botón atrás,
 * recargar o compartirla abren lo mismo. Una carga nueva de la página (refresco, enlace) manda si es la
 * de esa dirección; si llegó tarde, de ella solo se toma lo que no es de la semana (cola, pendientes) y
 * lo que se ve se vuelve a leer.
 */
export function useCargaMs(
  carga: CargaMiServicio,
  alFallar: (mensaje: string) => void,
  alReleer?: AlReleer,
) {
  const ruta = usePathname();
  const parametros = useSearchParams();
  const [lugar, setLugar] = useState<DestinoMs>({ vista: carga.vista, dia: carga.dia });
  /** La última carga que se adoptó entera, y lo leído después. */
  const [base, setBase] = useState(carga);
  const [propio, setPropio] = useState<PeriodoMs>({});
  const [vigilado, setVigilado] = useState(() => vigiladoDe(carga));
  /** La más nueva: cola, pendientes, urgencias. */
  const [general, setGeneral] = useState(carga);
  const [cargaVista, setCargaVista] = useState(carga);
  const [camino, setCamino] = useState<Camino | null>(null);
  /** La semana a la que se va, de memoria: se ve mientras se vuelve a leer, y no más. */
  const [memoria, setMemoria] = useState<SemanaMs | null>(null);
  /** Una carga de otra dirección trajo un cambio: lo que se ve pudo quedarse viejo. */
  const [atrasado, setAtrasado] = useState(false);
  /** Cuántas veces se volvió a leer tras guardar (pasar de semana no cuenta). */
  const [vueltas, setVueltas] = useState(0);
  /** El cursor de lo último que se leyó de unos cuantos, si después no se ha leído todo. */
  const [corta, setCorta] = useState<string | null>(null);

  if (carga !== cargaVista) {
    setCargaVista(carga);
    // Una página que salió antes de lo último que se leyó de unos cuantos no lo pisa: se lee otra vez.
    const atras = corta !== null && esCursor(carga.huella) && !cubreCursor(carga.huella, corta);
    if (!atras) {
      setCorta(null);
      if (generado(carga) >= generado(general)) setGeneral(carga);
    }
    const pedido = destinoDe(parametros.get("vista"), parametros.get("fecha"), carga.hoy);
    const seVe = propio.semana?.lectura;
    // Una página que se pidió antes de guardar no pisa lo que ya se releyó de esa semana.
    const vieja =
      seVe?.lunes === carga.lectura?.lunes && generado(carga) < (seVe?.generadoEn ?? "");
    if (atras) {
      setGeneral((g) => ({ ...g, cirujanos: carga.cirujanos }));
      setAtrasado(true);
    } else if (vieja && mismo(lugar, carga)) {
      // Se queda lo que se ve.
    } else if (mismo(pedido, carga)) {
      setBase(carga);
      setPropio({});
      setLugar({ vista: carga.vista, dia: carga.dia });
      setVigilado(vigiladoDe(carga));
    } else setAtrasado(true);
  }

  const semana = propio.semana ?? base;
  const mes = propio.mes ?? base.mes;
  const { lectura } = semana;
  const hoy = lectura && lectura.hoy > general.hoy ? lectura.hoy : general.hoy;

  /** Ya se tiene (y se vigila) lo de ese destino: no hay que leer nada. */
  const loTiene = (d: DestinoMs) =>
    cubre(vigilado, rangoALaVista(d)) &&
    (d.vista === "mes"
      ? mes?.[0]?.fecha === inicioDeMes(d.dia)
      : !!lectura && lectura.dias.includes(d.dia));

  const direccion = (d: DestinoMs) => {
    // «Hoy» va sin fecha: mañana, esa dirección abre mañana.
    const sinFecha = mismo(destinoDe(d.vista, null, hoy), d);
    const q = new URLSearchParams(sinFecha ? { vista: d.vista } : { vista: d.vista, fecha: d.dia });
    return `${ruta}?${q}`;
  };

  const { tomar: tomarVecina, tirarSi } = useVecinas(
    lugar.vista === "mes" || !lectura ? null : lunesDe(lugar.dia),
    `${lectura?.generadoEn}|${general.lectura?.generadoEn}`,
  );

  // Lo último, para lo que corre fuera del pintado (leer, el botón atrás).
  const programa = !!lectura?.puedeProgramar;
  const loUltimo = {
    lugar,
    vigilado,
    hoy,
    programa,
    loTiene,
    direccion,
    alFallar,
    carga,
    alReleer,
    general,
    semana,
  };
  const ahora = useRef(loUltimo);
  useLayoutEffect(() => {
    ahora.current = loUltimo;
  });

  const pedido = useRef<Camino | null>(null);
  const leyendo = useRef(false);
  /** Lee de uno en uno y siempre lo último que se pidió; lo que ya no se quiere no se pinta. */
  const leer = useCallback(
    async (d: Camino) => {
      pedido.current = d;
      setCamino(d);
      setMemoria(d.vista === "mes" ? null : tomarVecina(lunesDe(d.dia)));
      if (leyendo.current) return;
      leyendo.current = true;
      while (pedido.current) {
        const c: Camino = pedido.current;
        const rango = cubre(ahora.current.vigilado, rangoALaVista(c))
          ? undefined
          : rangoDeHuella(c);
        const r = await soloLeer(leerPeriodoMsAccion, { vista: c.vista, dia: c.dia, rango }).catch(
          siFallaLaAccion(() => null),
        );
        if (pedido.current !== c) continue;
        // Mientras se leía, la página trajo otro rango que vigilar y esto quedó fuera: otra vez.
        if (r && !rango && !cubre(ahora.current.vigilado, rangoALaVista(c))) continue;
        pedido.current = null;
        setCamino(null);
        setMemoria(null);
        const { lugar: estaba, direccion: a, alFallar: avisar } = ahora.current;
        if (!r) {
          // La dirección vuelve a ser la de lo que se ve (el botón atrás ya la había cambiado).
          if (c.parada === "misma") window.history.replaceState(null, "", a(estaba));
          avisar(c.vista === "mes" ? "No se pudo abrir ese mes." : "No se pudo abrir esa semana.");
          continue;
        }
        const nuevo = { vista: c.vista, dia: c.dia };
        const vigila = rango
          ? { ...rango, huella: huellaAlPasar(ahora.current.vigilado.huella, r.huella ?? null) }
          : ahora.current.vigilado;
        setPropio((p) => ({ semana: r.semana ?? p.semana, mes: r.mes ?? p.mes }));
        setVigilado(vigila);
        setLugar(nuevo);
        // Hasta que se pinte no se sabe qué se tiene: un «atrás» en ese instante vuelve a leer.
        ahora.current = {
          ...ahora.current,
          lugar: nuevo,
          vigilado: vigila,
          semana: r.semana ?? ahora.current.semana,
          loTiene: () => false,
        };
        if (c.parada === "nueva") window.history.pushState(null, "", a(c));
      }
      leyendo.current = false;
    },
    [tomarVecina],
  );

  const releyendo = useRef<Promise<LecturaMiServicio | null> | null>(null);
  const otraVez = useRef(false);
  /**
   * Tras guardar: vuelve a leer la semana (y el mes, si se ve), la cola y los pendientes, no la página.
   * Lo que se guarde mientras lee pide otra lectura al terminar. Devuelve la semana leída, o null.
   */
  const releer = useCallback((): Promise<LecturaMiServicio | null> => {
    const leerTodo = async () => {
      let leida: LecturaMiServicio | null = null;
      while (otraVez.current) {
        otraVez.current = false;
        const { lugar: d, vigilado: v, programa: p } = ahora.current;
        const pedir = () =>
          soloLeer(releerMsAccion, {
            vista: d.vista,
            dia: d.dia,
            rango: { desde: v.desde, hasta: v.hasta },
            programa: p,
          }).catch(siFallaLaAccion(() => null));
        const recordar = ahora.current.alReleer?.();
        const r = (await pedir()) ?? (await pedir());
        leida = r?.semana.lectura ?? null;
        if (!r) {
          ahora.current.alFallar("No se pudo poner al día la pantalla. Vuelve a cargarla.");
          continue;
        }
        setVueltas((n) => n + 1);
        setCorta(null);
        // También en `ahora`: una lectura de unos cuantos que llegue antes de pintarse esto no se une a lo de antes.
        const { general: g } = ahora.current;
        const general = {
          ...g,
          cola: r.cola,
          ...r.avisos,
          lectura: r.semana.lectura,
          urgencias: r.urgencias === undefined ? g.urgencias : r.urgencias,
        };
        setGeneral(general);
        ahora.current = { ...ahora.current, general };
        const { lugar: esta, vigilado: vigila, carga: pagina } = ahora.current;
        // La dirección de la página abre su semana: de otra no se recuerda.
        if (mismo(d, pagina) && r.huella && r.huella !== HUELLA_INCOMPLETA)
          recordar?.({
            ...pagina,
            ...r.semana,
            ...r.avisos,
            cola: r.cola,
            mes: r.mes,
            huella: r.huella,
            urgencias: r.urgencias === undefined ? pagina.urgencias : r.urgencias,
          });
        // Si mientras tanto se pasó a otro lado, su lectura ya salió después de guardar.
        if (!mismo(esta, d) || vigila.desde !== v.desde || vigila.hasta !== v.hasta) continue;
        // Con cursor ya no se vuelve a leer la página: el mes que no se releyó se suelta.
        const sueltaElMes = !r.mes && esCursor(r.huella);
        if (sueltaElMes) setBase((b) => (b.mes ? { ...b, mes: undefined } : b));
        setPropio((x) => ({ semana: r.semana, mes: r.mes ?? (sueltaElMes ? undefined : x.mes) }));
        const nuevo = { ...v, huella: r.huella ?? null };
        setVigilado(nuevo);
        ahora.current = { ...ahora.current, vigilado: nuevo, semana: r.semana };
      }
      return leida;
    };
    otraVez.current = true;
    releyendo.current ??= leerTodo().finally(() => (releyendo.current = null));
    return releyendo.current;
  }, []);

  /**
   * Otra persona guardó: lee solo los renglones y los días de quienes cambiaron, y lo demás se queda. null o
   * false: no basta (cambió algo que no es de alguien, se ve el Mes, se va a otra semana, o lo que se ve
   * cambió mientras tanto) y se lee completo.
   */
  const releerUnos = useCallback<ReleerUnos>(
    (c, hasta, desde) => {
      const quienes = renglonesDe(c);
      const antes = ahora.current;
      const { lectura: vista } = antes.semana;
      if (!quienes || !vista || antes.lugar.vista === "mes" || pedido.current || releyendo.current)
        return null;
      const leerlos = async () => {
        const recordar = antes.alReleer?.();
        const r = await leerAparte("miServicioDeUnos", {
          ...quienes,
          desde,
          lunes: vista.lunes,
          programa: antes.programa,
        }).catch(fallaDeAccionCallada);
        if (!r || !llegaHasta(r.huella, hasta)) return false;
        const { semana: se, general: ge, vigilado: v, carga: pagina, lugar: esta } = ahora.current;
        if (se !== antes.semana || ge !== antes.general || pedido.current || releyendo.current)
          return !pedido.current && !releyendo.current && llegaHasta(v.huella, hasta);
        // Mientras tanto se pasó al Mes: la que lo trae al día es la completa.
        if (esta.vista === "mes") return false;
        const junto = unirLoDeUnos({ cola: ge.cola, semana: { ...se, lectura: vista } }, r);
        if (!junto) return false;
        const general = {
          ...ge,
          ...r.avisos,
          cola: junto.cola,
          urgencias: r.urgencias === undefined ? ge.urgencias : r.urgencias,
        };
        setVueltas((n) => n + 1);
        setCorta(r.huella);
        setGeneral(general);
        // El mes que se tenía ya no está al día.
        setBase((b) => (b.mes ? { ...b, mes: undefined } : b));
        setPropio({ semana: junto.semana });
        // La siguiente puede empezar antes de que esto se pinte: se une sobre lo de ahora.
        // El mes ya no se tiene: pasar a él en este instante lo lee.
        ahora.current = {
          ...ahora.current,
          ...{ general, semana: junto.semana, loTiene: () => false },
        };
        tirarSi(r.ids, quienes.dias);
        // Lo de los demás sigue siendo de la última lectura completa: esa huella se recuerda.
        if (mismo(esta, pagina))
          recordar?.({ ...pagina, ...general, ...junto.semana, mes: undefined, huella: v.huella });
        return puenteDe(desde, r.cambios, { ...quienes, ids: [...quienes.ids, ...r.ids] });
      };
      return leerlos();
    },
    [tirarSi],
  );

  /** Ir a un día, semana o mes. Lo que ya se tiene se abre en el acto. */
  const ir = (d: DestinoMs) => {
    // Si va en camino a otro lado, también se pide: manda lo último que se tocó.
    if (!camino && ahora.current.loTiene(d)) {
      setLugar(d);
      ahora.current = { ...ahora.current, lugar: d };
      window.history.replaceState(null, "", direccion(d));
    } else void leer({ ...d, parada: "nueva" });
  };

  // El botón atrás (y adelante): la dirección ya cambió; se abre lo que dice.
  useEffect(() => {
    const alVolver = () => {
      if (window.location.pathname !== ruta) return;
      const q = new URLSearchParams(window.location.search);
      const { lugar: esta, hoy: h, loTiene: tiene } = ahora.current;
      const d = destinoDe(q.get("vista"), q.get("fecha"), h);
      if (pedido.current || !tiene(d)) void leer({ ...d, parada: "misma" });
      else if (!mismo(d, esta)) {
        setLugar(d);
        ahora.current = { ...ahora.current, lugar: d };
      }
    };
    window.addEventListener("popstate", alVolver);
    return () => window.removeEventListener("popstate", alVolver);
  }, [ruta, leer]);

  useEffect(() => {
    if (!atrasado || camino) return;
    const t = window.setTimeout(() => {
      setAtrasado(false);
      // Con cursor, lo releído debe traer también la cola y los pendientes.
      if (esCursor(ahora.current.vigilado.huella)) void releer();
      else void leer({ ...ahora.current.lugar, parada: "misma" });
    }, 0);
    return () => window.clearTimeout(t);
  }, [atrasado, camino, leer, releer]);

  const deMemoria = !!camino && !!memoria;
  const aLaVista = deMemoria ? memoria : semana;
  // Lo que se ve ahora, para los avisos de Piso: la página se abrió con otra semana. Mientras se lee,
  // no se sabe quién está en ella.
  const enCamino = !!camino;
  const { cola, sinCierre, sinCodigo, faltaUsado, urgencias } = general;
  useEffect(
    () =>
      mostrarAhora({
        carga: enCamino ? null : [cola, sinCierre, sinCodigo, faltaUsado, urgencias, semana, mes],
        alDescartar: tirarSi,
      }),
    [enCamino, cola, sinCierre, sinCodigo, faltaUsado, urgencias, semana, mes, tirarSi],
  );
  const junta: CargaMiServicio = {
    ...general,
    ...(deMemoria ? { vista: camino.vista, dia: camino.dia } : lugar),
    hoy,
    lectura: aLaVista.lectura,
    mes,
    sinComoSale: aLaVista.sinComoSale,
    sinIngresar: aLaVista.sinIngresar,
    hojasImpresas: aLaVista.hojasImpresas,
  };
  return { carga: junta, vigilado, camino, deMemoria, ir, releer, releerUnos, vueltas };
}
