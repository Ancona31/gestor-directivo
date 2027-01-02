"use client";

/**
 * Pase de visita (propuesta §2; decisiones del 3 dic). Dos presentaciones de la misma tarjeta:
 *  - teléfono (< 768 px): pantalla completa encima de las pestañas, con su barra («✕ Salir»,
 *    «Censo»), filtros, la tira (‹ 3 de 38 · faltan 12 ›, un punto por paciente), la galería que
 *    se desliza con el dedo (scroll-snap nativo: sigue al dedo, se acomoda sola, se interrumpe a
 *    medio camino y rebota en los extremos) y, fijos abajo, «＋ Pendiente» y «Visto ›».
 *  - iPad y computadora (≥ 768 px): el riel angosto de camas y la tarjeta en grande (p16). Con el
 *    contenedor ancho (computadora, Variante 1), además el historial en un panel fijo a la derecha;
 *    el corte sale del ancho REAL del contenedor (con la barra lateral abierta o plegada cambia),
 *    no del ancho de la ventana.
 * Teclado: ← → (↑ ↓ en el riel) cambian de paciente; V visto; P pendiente; I sigue igual; 1 2 3
 * cambian de sección; H historial; Enter completa (o abre) el primer pendiente; Esc sale.
 * Movimiento reducido: el cambio de tarjeta es instantáneo.
 * Quien se está viendo se queda en pantalla aunque egrese o lo reasignen, con lo escrito, hasta que la
 * persona escoja a otro: ninguna tecla, botón ni hoja cae en el siguiente. Si egresó, se dice y los
 * atajos no hacen nada, salvo las flechas (escoger).
 * La dirección lleva al paciente actual (`?paciente=`): «atrás» o la pastilla regresan a él.
 *
 * En vivo (u4; Ángel, 4 dic): lo que otra persona del servicio cambia aparece solo en 1–2 s
 * (`useEnVivo`, montado una vez en el marco: `useEnVivoDelPiso`, modo «directo»). Los datos
 * frescos nunca cambian de paciente a nadie (se sigue por su id), no recolocan el carril si no
 * cambió quién está en él (ni bajo el dedo), no cierran la ficha, las hojas ni los embudos, y
 * respetan la lista congelada de «Faltan de ver». Lo que cambió otra
 * persona se resalta un instante.
 */
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useDireccionPropia } from "@/componentes/navegacion/useDireccionPropia";
import { useConsultaMedia } from "@/componentes/calendario/useConsultaMedia";
import {
  Boton,
  clases,
  ControlSegmentado,
  EnlaceTransicion,
  Icono,
  Pantalla,
} from "@/componentes/ui";
import { useCarril, useLugarEnLista } from "@/componentes/ui/useCarril";
import type { CensoDelDia, PacienteDelCenso } from "@/lib/datos/censo";
import type { LoDelPase } from "@/lib/datos/piso";
import {
  iniciarProtocoloALaVista,
  TITULO_ACCION_PROTOCOLO,
  textoEsperaCama,
  umbralEsperaCama,
  firmaDeAntecedentes,
} from "@/lib/dominio/censo";
import {
  alDia,
  cambiosDePase,
  conElQueSeVe,
  firmasDePendientes,
  SIN_CAMBIOS,
  yaEgreso,
} from "@/lib/dominio/pase/en-vivo";
import {
  esMio,
  filtrarPase,
  filtroInicial,
  vistosPorPaciente,
  type FiltroPase,
  type RolPase,
} from "@/lib/dominio/pase/pase";
import { RUTA_PENDIENTES_DE_HOY, RUTA_RESUMEN_PISO } from "@/lib/navegacion/bloques";
import { ProveedorPiso, usePiso } from "../../_piso/contexto";
import { useLlegando } from "../../_piso/AlInstante";
import { AgregarPendiente } from "../../_piso/Ficha";
import { BotonDarDeAlta, darDeAltaALaVista, HojaParaCuando } from "../../_piso/DarDeAlta";
import { TarjetaPaciente } from "../../_piso/TarjetaPaciente";
import { SinConexionEnVivo } from "../../_piso/SinConexionEnVivo";
import { useEnVivoDelPiso } from "../../_piso/EnVivo";
import { usePorPaciente } from "../../_piso/por-paciente";
import { horaDelToque } from "../../_piso/espera-propia";
import { BajoElDedo, SinToquesDePaso, type Cambios } from "../../_piso/recien-movido";
import { anularVistoAccion, marcarVistoAccion } from "./acciones";
import { guardarRetorno, olvidarRetorno } from "./retorno";
import {
  TarjetaPase,
  type SeccionTarjeta,
  type VarianteTarjeta,
  type VistoLocal,
} from "./TarjetaPase";
import { ProveedorEvidencia } from "./Evidencia";
import { ProveedorHistorialPase } from "./datos-historial";
import { PanelHistorial } from "./HistorialDelPase";
import { RielCamas, type MarcasCama } from "./RielCamas";
import { crearEscritos } from "./escritos";
import { diaDeGuardiaEn } from "@/lib/dominio/corte-guardia";
import { ahoraDelServidor } from "@/lib/dominio/reloj";
import { enSegundoPlano, guardarAccion } from "@/lib/navegacion/acciones";
import { leerAparte } from "@/lib/navegacion/fila";

interface PropsPase extends LoDelPase {
  censo: CensoDelDia;
  rol: RolPase;
  esJefe: boolean;
  yo: string | null;
  pacienteInicial: string | null;
  filtroPedido: string | null;
}

const leer = (estancias: string[]) => leerAparte("pasePorPaciente", { estancias });

/**
 * Cada visita al pase empieza de nuevo desde su dirección (paciente y filtro); con «atrás» o
 * «adelante» se conserva como estaba (Next guarda la ruta oculta; patrón de EmbudoIngreso).
 */
export function PaseDeVisita({
  resto,
  ...pagina
}: Omit<PropsPase, keyof LoDelPase> & { resto: LoDelPase }) {
  const { bfcacheId } = useRouter();
  const alDia = usePorPaciente(pagina.censo, resto, leer);
  const censo = alDia.censo ?? pagina.censo;
  const props = { ...pagina, censo, ...alDia.resto };
  return (
    <ProveedorPiso
      configLabs={censo.configLabs}
      esJefe={props.esJefe}
      rol={props.rol}
      pacientes={censo.pacientes}
      versionCenso={censo.generadoEn}
      versionDatos={censo.generadoEn}
      cuotaAdjuntos={{
        archivos: censo.config.adjuntos_max_por_estancia,
        mb: censo.config.adjuntos_mb_por_estancia,
      }}
      umbralAntiguedad={censo.config.alerta_pendiente_horas}
      umbralFuera={censo.config.fuera_alerta_horas}
      umbralEspera={umbralEsperaCama(censo.config)}
    >
      <PaseDeEstaVisita key={bfcacheId} {...props} />
    </ProveedorPiso>
  );
}

const ETIQUETA_FILTRO: Record<FiltroPase, string> = {
  todos: "Todo el piso",
  mios: "Mis pacientes",
  faltan: "Faltan de ver",
};

/** Lo que tarda en entrar la tarjeta siguiente: en ese rato «Visto» no marca. */
const ENTRA_LA_TARJETA_MS = 400;

const cama = (p: PacienteDelCenso) =>
  p.cama ??
  (p.espera_cama ? textoEsperaCama(p.espera_cama).replace("Espera cama · ", "") : "Sin cama");

/** Computadora o tableta: ancha y con alto. Las clases de abajo dicen lo mismo en CSS. */
const CONSULTA_MESA = "(min-width: 768px) and (min-height: 500px)";

/**
 * Ancho del contenedor (px) desde el que va la Variante 1 de la computadora: riel, tarjeta e
 * historial al lado. Por debajo (iPad, o la computadora con poco espacio), riel y tarjeta con
 * pestañas.
 */
const ANCHO_VARIANTE_COMP = 900;

function PaseDeEstaVisita({
  censo,
  lectura,
  novedades,
  rol,
  yo,
  pacienteInicial,
  filtroPedido,
}: PropsPase) {
  const piso = usePiso();
  const { lugarAviso } = piso;
  const router = useRouter();
  // La vista de computadora pide ancho Y alto: un teléfono acostado (844×390, 667×375) es ancho
  // pero bajo, y con la de computadora la tarjeta y sus botones quedaban fuera de la pantalla.
  // Va con la del teléfono (barra arriba, tarjeta que se desplaza por dentro, botones abajo).
  const ancho = useConsultaMedia(CONSULTA_MESA);
  const reducido = useConsultaMedia("(prefers-reduced-motion: reduce)") === true;
  const acostado = useConsultaMedia("(max-height: 460px) and (min-width: 480px)") === true;
  // La pestaña de la tarjeta (Pendientes, Resultados, Historial): la misma al cambiar de cama.
  const [seccion, setSeccion] = useState<SeccionTarjeta>("pendientes");
  const ahora = lectura?.generado_en || censo.generadoEn;
  const zona = lectura?.zona ?? null;

  // ── En vivo: lo que cambia otra persona llega solo; se resalta un instante ──
  const { sinConexion, deOtros } = useEnVivoDelPiso();
  const firmas = useMemo(() => firmasDePendientes(censo.pacientes), [censo.pacientes]);
  const [firmasVistas, setFirmasVistas] = useState(firmas);
  const [cambios, setCambios] = useState(SIN_CAMBIOS);
  if (firmasVistas !== firmas) {
    setFirmasVistas(firmas);
    const c = cambiosDePase(firmasVistas, firmas, deOtros);
    if (c !== SIN_CAMBIOS) setCambios(c);
  }
  useEffect(() => {
    if (cambios === SIN_CAMBIOS) return;
    const t = setTimeout(() => setCambios(SIN_CAMBIOS), 1900);
    return () => clearTimeout(t);
  }, [cambios]);

  // ── Vistos: los de la lectura y los marcados aquí (null = anulado aquí) ──
  const vistos = useMemo(() => vistosPorPaciente(lectura?.vistos ?? []), [lectura]);
  const [locales, setLocales] = useState<ReadonlyMap<string, VistoLocal | null>>(() => new Map());
  const vistoMio = useCallback(
    (id: string): VistoLocal | null => {
      if (locales.has(id)) return locales.get(id) ?? null;
      const v = vistos.get(id)?.mio;
      return v ? { id: v.id, visto_en: v.visto_en } : null;
    },
    [locales, vistos],
  );

  // ── Filtro y lista ──
  const misPacientes = useMemo(
    () => censo.pacientes.filter((p) => esMio(p, yo)).length,
    [censo.pacientes, yo],
  );
  const [filtro, setFiltro] = useState<FiltroPase>(() =>
    filtroInicial(rol, filtroPedido, misPacientes),
  );
  const [congelados, setCongelados] = useState<ReadonlySet<string> | null>(() =>
    filtro === "faltan"
      ? new Set(censo.pacientes.filter((p) => !vistoMio(p.estancia_id)).map((p) => p.estancia_id))
      : null,
  );
  // Se abrió con lo último mientras llegaba lo de ahora: «Faltan de ver» se cuenta de nuevo con lo
  // que llegó (alguien que ingresó entre tanto no puede quedarse fuera).
  const llegando = useLlegando();
  const [llegaba, setLlegaba] = useState(llegando);
  if (llegaba && !llegando) {
    setLlegaba(false);
    if (filtro === "faltan")
      setCongelados(
        new Set(censo.pacientes.filter((p) => !vistoMio(p.estancia_id)).map((p) => p.estancia_id)),
      );
  }
  const deLaLectura = useMemo(
    () =>
      filtrarPase(censo.pacientes, filtro, {
        yo,
        vistoPorMi: (id) => vistoMio(id) !== null,
        congelados: congelados ?? undefined,
      }),
    [censo.pacientes, filtro, yo, vistoMio, congelados],
  );
  // Lo que se pinta: los de la lectura y quien se está viendo, aunque ya no venga en ella (más abajo).
  const [enLista, setEnLista] = useState<readonly PacienteDelCenso[]>(deLaLectura);
  const lista = useMemo(() => alDia(enLista, censo.pacientes), [enLista, censo.pacientes]);
  if (lista !== enLista) setEnLista(lista);
  const internados = useMemo(
    () => new Set(censo.pacientes.map((p) => p.estancia_id)),
    [censo.pacientes],
  );
  const siguen = lista.filter((p) => internados.has(p.estancia_id));
  const delPiso = siguen.length;
  const faltan = siguen.filter((p) => !vistoMio(p.estancia_id)).length;

  // ── Paciente actual (lista.length = la tarjeta del final) ──
  // Datos frescos con otros pacientes en la lista (ingresó, egresó, se reasignó): se sigue en el
  // MISMO paciente por su id. Un cambio de filtro acomoda el índice por su cuenta (cambiarFiltro).
  const idsLista = useMemo(() => lista.map((p) => p.estancia_id), [lista]);
  const {
    indice,
    lista: claveLista,
    setIndice,
    ponerEn,
  } = useLugarEnLista(
    idsLista,
    () => Math.max(0, pacienteInicial ? idsLista.indexOf(pacienteInicial) : -1),
    true,
  );
  const actual: PacienteDelCenso | null = lista[indice] ?? null;
  const alFinal = indice >= lista.length;
  const egresado = actual !== null && !internados.has(actual.estancia_id);

  // La dirección y la pastilla «Volver al pase» siguen al paciente actual.
  const ruta = usePathname();
  const consulta = new URLSearchParams({
    ...(actual ? { paciente: actual.estancia_id } : {}),
    filtro,
  }).toString();
  const camaActual = actual ? cama(actual) : null;
  useEffect(() => {
    if (camaActual) guardarRetorno({ href: `${ruta}?${consulta}`, cama: camaActual });
  }, [ruta, consulta, camaActual]);
  useDireccionPropia(`${ruta}?${consulta}`);

  // ── Ficha encima y «＋ Pendiente» ──
  const [fichaDe, setFichaDe] = useState<string | null>(null);
  const deLaFicha = (p: PacienteDelCenso) => p.estancia_id === fichaDe;
  const ficha = lista.find(deLaFicha) ?? censo.pacientes.find(deLaFicha) ?? null;
  const [agregando, setAgregando] = useState(false);
  // Lo escrito en el renglón «Agregar pendiente…» de cada paciente, y con qué abrió la hoja.
  const [escritos] = useState(crearEscritos);
  const [textoAgregar, setTextoAgregar] = useState<string | undefined>(undefined);
  const abrirAgregar = useCallback((texto?: string) => {
    setTextoAgregar(texto);
    setAgregando(true);
  }, []);
  // «Dar de alta» (0530): a la vista solo con el paciente al corriente (Ángel, 4-dic).
  const [paraCuando, setParaCuando] = useState(false);
  const altaALaVista = !!actual && !alFinal && !egresado && darDeAltaALaVista(actual, piso.oculto);
  // «Iniciar protocolo quirúrgico» (t5): la misma regla que la ficha (en evolución, sin operarse y
  // sin nada del protocolo abierto). Al volver del embudo, el pase sigue en este paciente.
  const protocoloALaVista = !!actual && !alFinal && !egresado && iniciarProtocoloALaVista(actual);
  // ── Galería del teléfono ──
  const telefono = ancho === false;
  // «Visto» espera un momento a que entre la tarjeta siguiente; moverse a mano termina esa espera.
  const avanzoVisto = useRef(false);
  const entro = useRef(Number.NEGATIVE_INFINITY);
  const sinEspera = useCallback(() => {
    avanzoVisto.current = false;
    entro.current = Number.NEGATIVE_INFINITY;
  }, []);
  const {
    carril,
    irA: llevarA,
    aLaVista,
    alQuedarQuieto,
  } = useCarril({
    activo: telefono,
    lista: claveLista,
    indice,
    alinear: "centro",
    reducido,
    setIndice,
    alTocar: sinEspera,
  });
  // Lo de la lectura entra antes de pintar, sin quitar a quien se está viendo. Si el dedo está moviendo
  // el carril, espera a que se detenga: quitar o meter a alguien ahí cambiaba la tarjeta bajo él.
  const destino = useMemo(
    () => conElQueSeVe(lista, deLaLectura, actual?.estancia_id ?? null),
    [lista, deLaLectura, actual?.estancia_id],
  );
  const [vuelta, setVuelta] = useState(0);
  // Cuántas veces cambió la tira sin que nadie la filtrara.
  const [recorrida, setRecorrida] = useState(0);
  useLayoutEffect(() => {
    if (destino.length === lista.length && destino.every((p, i) => p === lista[i])) return;
    const dejar = alQuedarQuieto(() => setVuelta((v) => v + 1));
    if (dejar) return dejar;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- depende de si el carril se mueve
    setEnLista(destino);
    setRecorrida((n) => n + 1);
  }, [destino, lista, alQuedarQuieto, vuelta, indice]);
  const avanzar = useCallback(
    (n: number, instantaneo = false) =>
      llevarA(Math.max(0, Math.min(lista.length, n)), instantaneo),
    [llevarA, lista.length],
  );
  const irA = useCallback(
    (n: number, instantaneo = false) => {
      sinEspera();
      avanzar(n, instantaneo);
    },
    [avanzar, sinEspera],
  );

  // ── Visto ──
  const [aviso, setAviso] = useState("");
  // El segundo toque de un doble toque caería en un paciente que nadie alcanzó a ver: tras avanzar con
  // «Visto», no cuenta hasta un momento después de pintar la tarjeta siguiente.
  useEffect(() => {
    if (avanzoVisto.current) entro.current = performance.now();
    avanzoVisto.current = false;
  }, [indice]);
  const marcarVisto = useCallback(() => {
    if (horaDelToque() - entro.current < ENTRA_LA_TARJETA_MS) return;
    // Nunca se marca a uno distinto del que se está viendo.
    const seVe = aLaVista();
    if (seVe !== null && seVe !== indice) return;
    entro.current = performance.now();
    avanzoVisto.current = true;
    const p = lista[indice];
    if (!p) {
      avanzar(0);
      return;
    }
    if (egresado || vistoMio(p.estancia_id)) {
      avanzar(indice + 1);
      return;
    }
    const en = ahoraDelServidor().toISOString();
    setLocales((m) => new Map(m).set(p.estancia_id, { id: null, visto_en: en }));
    setAviso(`Visto: ${cama(p)}, ${p.paciente.nombre}`);
    avanzar(indice + 1);
    const aparato: "telefono" | "computadora" | null =
      ancho === false ? "telefono" : ancho ? "computadora" : null;
    const quitarLocal = () =>
      setLocales((m) => {
        const n = new Map(m);
        n.delete(p.estancia_id);
        return n;
      });
    guardarAccion(
      enSegundoPlano,
      {
        nombre: `Visto · ${p.paciente.nombre}`,
        sobre: `visto:${p.estancia_id}`,
        accion: marcarVistoAccion,
        args: (clave) => [p.estancia_id, clave, aparato],
        repetible: true,
      },
      (r) => {
        if (r.ok) {
          setLocales((m) =>
            new Map(m).set(p.estancia_id, { id: r.valor.id, visto_en: r.valor.vistoEn }),
          );
          return;
        }
        quitarLocal();
        piso.revisar(r);
      },
      quitarLocal,
    );
  }, [lista, indice, egresado, avanzar, aLaVista, vistoMio, ancho, piso]);

  const deshacerVisto = useCallback(
    (p: PacienteDelCenso) => {
      const v = vistoMio(p.estancia_id);
      if (!v?.id) return;
      const id = v.id;
      setLocales((m) => new Map(m).set(p.estancia_id, null));
      const regresar = () => setLocales((m) => new Map(m).set(p.estancia_id, v));
      guardarAccion(
        enSegundoPlano,
        {
          nombre: `Deshacer el visto · ${p.paciente.nombre}`,
          sobre: `visto:${p.estancia_id}`,
          accion: anularVistoAccion,
          args: () => [id],
          repetible: false,
        },
        (r) => {
          if (r.ok) {
            setAviso(`Se deshizo el visto: ${cama(p)}`);
            return;
          }
          regresar();
          piso.revisar(r);
        },
        regresar,
      );
    },
    [vistoMio, piso],
  );

  function cambiarFiltro(f: FiltroPase) {
    const id = actual?.estancia_id ?? null;
    const nuevos =
      f === "faltan"
        ? new Set(censo.pacientes.filter((p) => !vistoMio(p.estancia_id)).map((p) => p.estancia_id))
        : null;
    const siguiente = filtrarPase(censo.pacientes, f, {
      yo,
      vistoPorMi: (x) => vistoMio(x) !== null,
      congelados: nuevos ?? undefined,
    });
    setCongelados(nuevos);
    setFiltro(f);
    setEnLista(siguiente);
    const i = id ? siguiente.findIndex((p) => p.estancia_id === id) : -1;
    ponerEn(
      siguiente.map((p) => p.estancia_id),
      Math.max(0, i),
    );
  }

  function salir() {
    olvidarRetorno();
    router.push(RUTA_RESUMEN_PISO);
  }

  // ── Teclado ──
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function alTeclear(e: KeyboardEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [contenteditable='true'], dialog")) return;
      // Un diálogo que ya sale (inerte desde su primer cuadro de salida) no se traga el teclado.
      if (document.querySelector("dialog[open]:not([inert]):not([data-cerrando])")) return;
      if (fichaDe) return;
      const tarjeta = () =>
        raiz.current?.querySelector<HTMLElement>("[data-actual][data-tarjeta-pase]") ?? null;
      const siguiente = e.key === "ArrowRight" || (ancho && e.key === "ArrowDown");
      const anterior = e.key === "ArrowLeft" || (ancho && e.key === "ArrowUp");
      if (siguiente || anterior) {
        // El control segmentado y las pestañas usan las flechas para sí; un recuadro que se
        // desplaza, ↑ ↓ para desplazarse.
        if (t?.closest("[role='radiogroup'], [role='tablist'], [data-filtros-historial]")) return;
        if ((e.key === "ArrowUp" || e.key === "ArrowDown") && t?.closest("[data-caja-desplaza]"))
          return;
        e.preventDefault();
        if (egresado && e.repeat) return;
        irA(indice + (siguiente ? 1 : -1));
        return;
      }
      if (egresado) return;
      const tecla = e.key.toLowerCase();
      if (tecla === "v") {
        e.preventDefault();
        // Dejarla apretada no recorre la lista marcando a todos.
        if (!e.repeat) marcarVisto();
      } else if (tecla === "p" && actual) {
        e.preventDefault();
        abrirAgregar();
      } else if ((tecla === "1" || tecla === "2" || tecla === "3") && actual) {
        e.preventDefault();
        setSeccion((["pendientes", "resultados", "historial"] as const)[Number(tecla) - 1]);
      } else if (tecla === "h" && actual) {
        e.preventDefault();
        const panel = raiz.current?.querySelector<HTMLElement>("[data-desplaza-historial]");
        if (panel) panel.focus({ preventScroll: true });
        else setSeccion("historial");
      } else if (tecla === "i") {
        if (e.repeat) return;
        const b = tarjeta()?.querySelector<HTMLElement>("[data-sigue-igual] button");
        if (b) {
          e.preventDefault();
          b.click();
        }
      } else if (e.key === "Enter") {
        // Dejarla apretada no completa uno tras otro.
        if (e.repeat || t?.closest("button, a")) return;
        const b = tarjeta()?.querySelector<HTMLElement>("[data-renglon-accion]");
        if (b) {
          e.preventDefault();
          b.click();
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        salir();
      }
    }
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  });

  const comunTarjeta = (p: PacienteDelCenso, i: number, variante: VarianteTarjeta) => ({
    p,
    vistos: vistos.get(p.estancia_id),
    mioLocal: locales.has(p.estancia_id) ? (locales.get(p.estancia_id) ?? null) : undefined,
    ahora,
    zona,
    variante,
    actual: i === indice,
    egresado: !internados.has(p.estancia_id),
    seccion,
    alSeccion: setSeccion,
    alAbrirFicha: () => setFichaDe(p.estancia_id),
    alAgregar: abrirAgregar,
    escritos,
    alDeshacerVisto: () => deshacerVisto(p),
    resaltados: cambios.renglones,
  });

  // ── Marcas del riel: visto (tuyo o de otro) y lo cerrado hoy (de la lectura) ──
  const hechosHoy = useMemo(() => {
    const m = new Map<string, number>();
    if (!lectura) return m;
    for (const u of lectura.ultimos)
      if (u.clase === "pendiente" && diaDeGuardiaEn(u.en, zona) === lectura.fecha)
        m.set(u.estancia_id, (m.get(u.estancia_id) ?? 0) + 1);
    return m;
  }, [lectura, zona]);
  const marcas = (p: PacienteDelCenso): MarcasCama => ({
    vistoMio: vistoMio(p.estancia_id) !== null,
    vistoOtro: (vistos.get(p.estancia_id)?.otros.length ?? 0) > 0,
    hechosHoy: hechosHoy.get(p.estancia_id) ?? 0,
    nuevosDesdePase: novedades?.[p.estancia_id] ?? 0,
  });

  // ── Ancho real del contenedor de la mesa (la barra lateral abierta o plegada lo cambia) ──
  const contenedor = useRef<HTMLDivElement>(null);
  const [anchoMesa, setAnchoMesa] = useState(0);
  useLayoutEffect(() => {
    const c = contenedor.current;
    if (!c || typeof ResizeObserver === "undefined") return;
    setAnchoMesa(c.clientWidth);
    const o = new ResizeObserver(([e]) => setAnchoMesa(Math.round(e.contentRect.width)));
    o.observe(c);
    return () => o.disconnect();
  }, [ancho]);
  const varianteMesa: VarianteTarjeta = anchoMesa >= ANCHO_VARIANTE_COMP ? "comp" : "ipad";

  const filtros = (
    <ControlSegmentado
      etiqueta="Qué pacientes"
      anchoCompleto
      valor={filtro}
      alCambiar={(v) => cambiarFiltro(v as FiltroPase)}
      opciones={(["todos", "mios", "faltan"] as const)
        .filter((f) => f !== "mios" || misPacientes > 0)
        .map((f) => ({ valor: f, etiqueta: ETIQUETA_FILTRO[f] }))}
    />
  );

  const vistoBoton = (clase?: string) => (
    <Boton
      data-visto=""
      onClick={marcarVisto}
      disabled={lista.length === 0}
      className={clase}
      aria-keyshortcuts="V"
    >
      {alFinal
        ? "Volver al inicio"
        : actual && (egresado || vistoMio(actual.estancia_id))
          ? "Siguiente ›"
          : "Visto ›"}
    </Boton>
  );
  const pendienteBoton = (clase?: string) => (
    <Boton
      variante="gris"
      data-agregar-pase=""
      onClick={() => abrirAgregar()}
      disabled={!actual || egresado}
      className={clase}
      aria-keyshortcuts="P"
    >
      ＋ Pendiente
    </Boton>
  );

  // Arriba de «＋ Pendiente» y «Visto», en un renglón propio: «Dar de alta» y/o «Iniciar
  // protocolo». Con los dos, mitad y mitad (en 320 el texto baja a dos renglones, no se corta).
  const ambos = altaALaVista && protocoloALaVista;
  const filaArriba =
    altaALaVista || protocoloALaVista ? (
      <div
        data-fila-pase=""
        className={clases("col-span-full grid gap-2", ambos ? "grid-cols-2" : "grid-cols-1")}
      >
        {altaALaVista ? (
          <BotonDarDeAlta alTocar={() => setParaCuando(true)} compacto={ambos} className="w-full" />
        ) : null}
        {protocoloALaVista && actual ? (
          <EnlaceTransicion
            href={`/censo/${actual.estancia_id}/iniciar-protocolo`}
            transicion="presentar"
            data-protocolo-pase=""
            aria-label={TITULO_ACCION_PROTOCOLO.iniciar}
            className={clases(
              "boton-resorte esquina-continua inline-flex min-h-toque w-full items-center justify-center gap-1.5 rounded-full bg-relleno py-1 text-center font-semibold text-acento active:bg-relleno-fuerte",
              ambos ? "px-2 text-subencabezado leading-tight" : "px-4 text-cuerpo",
            )}
          >
            <Icono nombre="tijeras" tamano={18} grosor={2.2} />
            {/* Corto a la vista (cabe en medio renglón a 320); el nombre completo, para lectores. */}
            <span>Iniciar protocolo</span>
          </EnlaceTransicion>
        ) : null}
      </div>
    ) : null;

  const fin = (
    <SinToquesDePaso datos={censo}>
      <FinDelPase lista={lista} vistoMio={vistoMio} alIr={(i) => irA(i)} total={lista.length} />
    </SinToquesDePaso>
  );

  const vivo = (
    <p role="status" aria-live="polite" className="sr-only">
      {egresado && actual ? yaEgreso(actual.paciente.nombre) : aviso}
    </p>
  );

  // ── Teléfono: pantalla completa, encima de las pestañas ──
  // Vive SIEMPRE en su lugar, dentro de la escena, desde el servidor (o1). Antes se pintaba aquí al
  // hidratar y en seguida se mudaba al body con un portal: React la desmontaba y la volvía a montar
  // entera justo después de hidratar (se perdía el toque, el foco y el desplazamiento del carril, y
  // «Dar de alta» se desprendía bajo el dedo). Lo que el portal evitaba (que la escena retraída o
  // empujada la encogiera o la volviera relativa a ella) lo impide `globals.css`: mientras el pase
  // del teléfono se ve, la escena que lo contiene no se transforma.
  // Con el pase del teléfono encima, la página de abajo no se desplaza: en pantallas bajas (o
  // acostado) su pie y sus pestañas la hacían más alta que la pantalla, y un dedo sobre la barra
  // movía lo de atrás (y la barra de Safari).
  useEffect(() => {
    if (ancho !== false) return;
    const raizDoc = document.documentElement;
    const antes = raizDoc.style.overflow;
    raizDoc.style.overflow = "hidden";
    return () => {
      raizDoc.style.overflow = antes;
    };
  }, [ancho]);
  const pantallaTelefono =
    ancho === true ? null : (
      <div
        ref={ancho === false ? raiz : undefined}
        data-pase-telefono=""
        className="fixed inset-0 z-[31] flex flex-col bg-fondo pt-[var(--zona-superior)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] [@media(min-width:768px)_and_(min-height:500px)]:hidden"
      >
        <div className="flex h-11 shrink-0 items-center justify-between px-2">
          <button
            type="button"
            onClick={salir}
            className="boton-resorte inline-flex h-11 items-center gap-1 px-2 text-cuerpo text-acento"
          >
            <Icono nombre="cruz" tamano={16} grosor={2.4} /> Salir
          </button>
          <h1 className={acostado ? "sr-only" : "text-encabezado text-texto"}>Pase de visita</h1>
          {/* Acostado (o muy bajo): los filtros suben a la barra y la tarjeta gana ese alto. */}
          {acostado ? <div className="mx-2 max-w-md min-w-0 flex-1">{filtros}</div> : null}
          <EnlaceTransicion
            href={actual ? `/censo?paciente=${actual.estancia_id}` : "/censo"}
            className="boton-resorte inline-flex h-11 items-center px-2 text-cuerpo text-acento"
          >
            Censo
          </EnlaceTransicion>
        </div>
        {acostado ? null : <div className="shrink-0 px-3.5 pb-2">{filtros}</div>}
        <Tira
          lista={lista}
          indice={indice}
          faltan={faltan}
          vistoMio={vistoMio}
          alIr={irA}
          cambios={{
            ajeno: recorrida,
            propio: `${filtro} ${actual?.estancia_id ?? "fin"}`,
            ocupado: false,
          }}
        />
        <SinConexionEnVivo
          visible={sinConexion}
          className={sinConexion ? "-mt-1 block shrink-0 px-4 pb-1.5 text-center" : undefined}
        />
        <div
          ref={carril}
          data-carril-pase=""
          className="flex min-h-0 flex-1 snap-x snap-mandatory gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain px-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {lista.map((p, i) => (
            <div
              key={p.estancia_id}
              className="flex min-w-0 shrink-0 basis-[calc(100%-4px)] snap-center snap-always"
            >
              <div className="flex min-h-0 w-full flex-col [&>article]:h-full">
                <TarjetaPase {...comunTarjeta(p, i, "telefono")} />
              </div>
            </div>
          ))}
          <div className="flex shrink-0 basis-[calc(100%-4px)] snap-center">{fin}</div>
        </div>
        {/* El aviso («Resuelto · Deshacer») sale aquí, justo encima de «＋ Pendiente» y «Visto»:
            arriba tapaba «Salir», «Censo» y los filtros. */}
        <div ref={lugarAviso} className="relative z-50 h-0 shrink-0" />
        <div className="grid shrink-0 grid-cols-[auto_1fr] gap-2 px-3 pt-2.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          {filaArriba}
          {pendienteBoton("px-4")}
          {vistoBoton()}
        </div>
        {vivo}
      </div>
    );

  // ── Computadora: lista de camas y tarjeta en grande ──
  const mesa =
    ancho === false ? null : (
      <div
        ref={ancho === true ? raiz : undefined}
        className="hidden [@media(min-width:768px)_and_(min-height:500px)]:block"
      >
        <Pantalla
          titulo="Pase de visita"
          ancho="amplio"
          compactoEscritorio
          subtitulo={
            <>
              {lista.length === 0
                ? "Sin pacientes"
                : alFinal
                  ? "Fin"
                  : `${indice + 1} de ${lista.length}`}
              {" · "}
              {faltan ? `faltan ${faltan} de ver` : "todos vistos"}
              {sinConexion ? " · " : null}
              <SinConexionEnVivo visible={sinConexion} />
            </>
          }
          acciones={
            <button
              type="button"
              onClick={salir}
              aria-keyshortcuts="Escape"
              className="vidrio vidrio-barra boton-resorte texto-sobre-vidrio inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-subencabezado font-semibold text-acento"
            >
              <Icono nombre="cruz" tamano={14} grosor={2.4} /> Salir
            </button>
          }
        >
          <div ref={contenedor} data-mesa-pase={varianteMesa} className="flex flex-col gap-3 pb-8">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="w-full max-w-md min-w-0">{filtros}</div>
              <EnlaceTransicion
                href={RUTA_PENDIENTES_DE_HOY}
                transicion="presentar"
                className="boton-resorte ml-auto inline-flex h-9 items-center gap-1 text-subencabezado font-semibold text-acento"
              >
                Pendientes de hoy
                <Icono nombre="chevron-derecha" tamano={14} grosor={2.4} />
              </EnlaceTransicion>
            </div>
            <div className="flex items-start gap-3 lg:gap-4">
              <SinToquesDePaso datos={censo} renglon="[data-cama-lista]">
                <RielCamas
                  lista={lista}
                  indice={indice}
                  marcas={marcas}
                  alElegir={(i) => setIndice(i)}
                  cambiados={cambios.estancias}
                />
              </SinToquesDePaso>
              <div className="min-w-0 flex-1">
                {actual ? (
                  <TarjetaPase
                    key={actual.estancia_id}
                    {...comunTarjeta(actual, indice, varianteMesa)}
                    pie={
                      // Fijos abajo aunque la tarjeta sea más alta que la pantalla.
                      <div
                        data-pie-pase=""
                        className="sticky bottom-0 z-[2] mt-auto grid grid-cols-[auto_1fr] gap-2 bg-superficie pt-2 pb-[max(0.25rem,env(safe-area-inset-bottom))]"
                      >
                        {filaArriba}
                        {pendienteBoton("px-5")}
                        {vistoBoton()}
                      </div>
                    }
                  />
                ) : (
                  <div className="esquina-continua flex min-h-80 rounded-[20px] bg-superficie p-5">
                    {fin}
                  </div>
                )}
              </div>
              {varianteMesa === "comp" && actual ? (
                <PanelHistorial key={actual.estancia_id} p={actual} ahora={ahora} zona={zona} />
              ) : null}
            </div>
            <p className="px-1 text-leyenda text-texto-terciario">
              ↑ ↓ cambian de paciente · V visto · P pendiente · I sigue igual ·{" "}
              {varianteMesa === "comp" ? "H historial" : "1 2 3 secciones · H historial"} · Enter
              completa el primer pendiente · Esc sale
            </p>
          </div>
          {vivo}
        </Pantalla>
      </div>
    );

  // Se vuelve a leer el historial cuando cambian los pendientes de ESTE paciente (se cerró uno) o lo
  // anotado en sus antecedentes.
  const firmaActual = actual
    ? `${actual.pendientes.map((x) => x.id).join(",")}|${firmaDeAntecedentes(actual)}`
    : "";

  const listaTarjeta = useMemo(
    () => ({
      titulo: "Pase de visita",
      // Quien egresó sigue a la vista, pero ya no cuenta.
      subtitulo: `${delPiso - faltan} de ${delPiso} vistos`,
      pacientes: lista,
      visto: (id: string) => vistoMio(id) !== null,
      egresado: (id: string) => !internados.has(id),
      detalle: (p: PacienteDelCenso) => (internados.has(p.estancia_id) ? undefined : "Egresó"),
    }),
    [lista, delPiso, faltan, vistoMio, internados],
  );
  const elegirEnTarjeta = useCallback(
    (id: string) => {
      setFichaDe(id);
      const i = lista.findIndex((p) => p.estancia_id === id);
      if (i >= 0) irA(i, true);
    },
    [lista, irA],
  );

  const idsEvidencia = useMemo(
    () =>
      [lista[indice], lista[indice + 1], lista[indice - 1]].flatMap((p) =>
        p ? [p.estancia_id] : [],
      ),
    [lista, indice],
  );

  return (
    // La evidencia (n2) se lee de la tarjeta visible y de sus dos vecinas (solo metadatos).
    <ProveedorEvidencia ids={idsEvidencia}>
      {/* Historial, resultados y estudios: solo del paciente actual (una lectura a la vez). */}
      <ProveedorHistorialPase estanciaId={actual?.estancia_id ?? null} firma={firmaActual}>
        {mesa}
        {pantallaTelefono}
      </ProveedorHistorialPase>
      {/* La tarjeta del paciente encima del pase: se pasa de paciente con la lista del pase (y
          el pase la sigue); al cerrarla, el pase queda en ese paciente. */}
      <TarjetaPaciente
        p={ficha}
        lista={listaTarjeta}
        alElegir={elegirEnTarjeta}
        alCerrar={() => setFichaDe(null)}
        volverEtiqueta="Pase"
      />
      {actual ? (
        // ENGANCHE a1: «＋ Pendiente» usa el diálogo de la ficha (con «¿Para un residente?» y
        // «Prioritario» del jefe, y la asignación del médico de base). Cuando el pendiente traiga
        // su origen, este lugar lo marca como «nació en el pase de visita».
        <AgregarPendiente
          abierto={agregando}
          alCerrar={() => setAgregando(false)}
          p={actual}
          egresado={egresado}
          textoInicial={textoAgregar}
          eligeTipo
          alCancelar={(con, texto) => escritos.devolver(actual.estancia_id, con, texto)}
          alMandar={(con) => escritos.salio(actual.estancia_id, con)}
        />
      ) : null}
      {actual ? (
        <HojaParaCuando
          abierto={paraCuando}
          alCerrar={() => setParaCuando(false)}
          p={actual}
          egresado={egresado}
        />
      ) : null}
    </ProveedorEvidencia>
  );
}

// ── Piezas ─────────────────────────────────────────────────────────────────────
function Tira({
  lista,
  indice,
  faltan,
  vistoMio,
  alIr,
  cambios,
}: {
  lista: readonly PacienteDelCenso[];
  indice: number;
  faltan: number;
  vistoMio: (id: string) => VistoLocal | null;
  alIr: (n: number) => void;
  cambios: Cambios;
}) {
  const flecha =
    "boton-resorte grid h-[30px] w-[34px] place-items-center rounded-[9px] bg-relleno text-acento disabled:opacity-35";
  return (
    <BajoElDedo cambios={cambios} className="flex shrink-0 flex-col gap-1.5 px-3.5 pb-2">
      <div className="flex items-center justify-between text-pie text-texto-secundario">
        <button
          type="button"
          className={flecha}
          aria-label="Paciente anterior"
          disabled={indice === 0}
          onClick={() => alIr(indice - 1)}
        >
          <Icono nombre="chevron-derecha" tamano={16} grosor={2.6} className="rotate-180" />
        </button>
        <span data-cuenta-pase="">
          <b className="font-[family-name:var(--font-redondeada)] text-texto tabular-nums">
            {indice >= lista.length ? "Fin" : `${indice + 1} de ${lista.length}`}
          </b>
          {" · "}
          {faltan ? `faltan ${faltan} de ver` : "todos vistos"}
        </span>
        <button
          type="button"
          className={flecha}
          aria-label="Paciente siguiente"
          disabled={indice >= lista.length}
          onClick={() => alIr(indice + 1)}
        >
          <Icono nombre="chevron-derecha" tamano={16} grosor={2.6} />
        </button>
      </div>
      <div className="flex gap-1" role="group" aria-label="Ir a un paciente">
        {lista.map((p, i) => {
          const visto = vistoMio(p.estancia_id) !== null;
          return (
            <button
              key={p.estancia_id}
              type="button"
              aria-label={`${p.cama ? `Cama ${p.cama}` : cama(p)}${visto ? ", visto" : ""}${p.grave ? ", grave" : ""}`}
              aria-current={i === indice ? "true" : undefined}
              data-punto={visto ? "visto" : p.grave ? "grave" : ""}
              onClick={() => alIr(i)}
              className="grid h-[18px] min-w-0 flex-1 place-items-center"
            >
              <u
                className={clases(
                  "block w-full rounded-full no-underline",
                  i === indice ? "h-2.5 outline-2 outline-offset-1 outline-acento-solido" : "h-1.5",
                  visto ? "bg-verde" : p.grave ? "bg-rojo" : "bg-separador",
                )}
              />
            </button>
          );
        })}
      </div>
    </BajoElDedo>
  );
}

function FinDelPase({
  lista,
  vistoMio,
  alIr,
  total,
}: {
  lista: readonly PacienteDelCenso[];
  vistoMio: (id: string) => VistoLocal | null;
  alIr: (i: number) => void;
  total: number;
}) {
  const sinVer = lista.map((p, i) => ({ p, i })).filter(({ p }) => !vistoMio(p.estancia_id));
  return (
    <div
      data-fin-pase=""
      className="flex w-full flex-col justify-center gap-2.5 px-2.5 text-center"
    >
      <h2 className="text-titulo-2 text-texto">
        {total === 0
          ? "Sin pacientes"
          : sinVer.length
            ? `Faltan ${sinVer.length} de ver`
            : "Pase completo"}
      </h2>
      <p className="text-subencabezado text-texto-secundario">
        {total === 0
          ? "No hay pacientes con este filtro."
          : sinVer.length
            ? "Toca una cama para ir directo."
            : `Viste a los ${total}. Lo que salió en el pase ya está en los pendientes del piso.`}
      </p>
      {sinVer.length ? (
        <ul className="esquina-continua mt-1.5 max-h-[50dvh] overflow-y-auto rounded-2xl bg-superficie text-left">
          {sinVer.map(({ p, i }, n) => (
            <li
              key={p.estancia_id}
              className={clases(n > 0 && "border-t-[0.5px] border-separador")}
            >
              <button
                type="button"
                onClick={() => alIr(i)}
                className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-subencabezado"
              >
                <span className="rounded-[7px] bg-relleno px-1.5 py-0.5 font-[family-name:var(--font-redondeada)] text-pie font-bold tabular-nums">
                  {cama(p)}
                </span>
                <span className="truncate">{p.paciente.nombre}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {total > 0 ? (
        <EnlaceTransicion
          href={RUTA_PENDIENTES_DE_HOY}
          transicion="presentar"
          data-pendientes-de-hoy=""
          className="boton-resorte mx-auto mt-1 inline-flex min-h-toque items-center gap-1.5 px-3 text-cuerpo font-semibold text-acento"
        >
          <Icono nombre="lista" tamano={18} grosor={2.2} />
          Pendientes
        </EnlaceTransicion>
      ) : null}
    </div>
  );
}
