"use client";

/**
 * Entrega de guardia (maqueta de salidas v2; entrevista del 2 dic, puntos 10–12): una tarjeta por
 * paciente y nada más. Sin portadas de sección ni secciones vacías: la sección va como etiqueta
 * discreta en la tarjeta («Ingresos · 2 de 6») y como separador ligero al cambiar; las vacías solo
 * se nombran en la revisión final. Un solo avance («5 de 13») y un solo botón, «Siguiente».
 *
 * Graves primero (0330): todos los graves del servicio, aunque no caigan en otra sección, y sin
 * repetirse. En cada tarjeta, «Qué vigilar» opcional (sugerencias de un toque y texto libre) para
 * quien cierra; quien recibe lo lee en la misma tarjeta.
 *
 * Al final, la entrega es de guardia a guardia (1 dic): «Guardia A entrega a Guardia B», la franja
 * de integrantes (punto 30) y UN botón, «Entregar guardia», que la cierra. La cierra la guardia que
 * entrega (o la que recibe si nadie de la que entrega estuvo, 0219): lo dice la base con
 * app.estado_entrega y lo vuelve a exigir al cerrar, también el horario (de las 05:00 al corte).
 * Fuera del horario se recorre en lectura, con la última entrega y su acuse. Ya cerrada, alguien
 * de la guardia que recibe toca «Recibido» (un acuse aparte: no cierra ni bloquea nada).
 */
import { enOrden } from "@/app/(personal)/_piso/cierres-en-orden";
import { RUTA_GUARDIAS } from "@/lib/navegacion/configuracion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useReloj } from "@/componentes/RelojDelHospital";
import {
  Aviso,
  Boton,
  BotonPie,
  clasesBoton,
  CuadroIcono,
  EmbudoGuiado,
  FilaResumen,
  GrupoResumen,
  avanzarFlujo,
  iniciarFlujo,
  retrocederFlujo,
  anotarReanudar,
  tomarReanudar,
  useZona,
  type DefinicionFlujo,
  type EstadoFlujo,
} from "@/componentes/ui";
import {
  UMBRAL_FUERA_FABRICA,
  camaDelEgreso,
  diaYHora,
  horaEgresoReal,
  marcaEgreso,
  textoTipoEgreso,
  type EgresosDeHoy,
  type EntregaDeGuardiaCrudo,
  type SeccionEntrega,
  type VigilarEntrega,
} from "@/lib/dominio/censo";
import {
  acusarEntregaAccion,
  entregarGuardiaAccion,
  guardarVigilarAccion,
} from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import type { EntregaRegistrada, EstadoEntrega, RelevoDeLaEntrega } from "@/lib/datos/guardias";
import {
  concentradoDePendientes,
  corteDeLaEntrega,
  RUTA_ENTREGA_POR_RECIBIR,
  textoPeriodoDelRelevo,
  textosPorRecibir,
} from "@/lib/dominio/entrega";
import { paredEn } from "@/lib/dominio/fechas";
import { lineaDeEntrega, textoAcuse } from "@/lib/dominio/tablero";
import { useEntregaAbierta } from "@/componentes/navegacion/ventana-entrega";
import { ConcentradoPendientes } from "./ConcentradoPendientes";
import {
  corto,
  dondeEsta,
  haceCuanto,
  TEXTO_MOTIVO,
  textoDe,
  type Prioritario,
} from "@/lib/dominio/prioritarios";
import { FranjaGuardias } from "./FranjaGuardias";
import { Hecho } from "./Hecho";
import { TarjetaEntrega } from "./TarjetaEntrega";
import { VigilarTarjeta } from "./VigilarTarjeta";
import {
  cirugiasSinRenglon,
  cuentaDeCirugias,
  renglonCirugiaAparte,
} from "@/lib/dominio/censo/salidas";
import { textoDiaDeGuardia } from "@/lib/dominio/corte-guardia";
import { PORTADA_ENTREGA, RESUMEN, parrafosEntrega } from "./flujo-salidas";
import { pantallasEntrega, seccionesEntrega, separarPorOperar } from "./pantallas-entrega";
import { noSabemos, siFallaLaAccion } from "@/lib/navegacion/acciones";

const RUTA_ENTREGA = "/hoy/entrega";

/** Pantalla del concentrado de pendientes, antes de la revisión final (punto 28). */
const CONCENTRADO = "c_pendientes";
/** Primera pantalla: los prioritarios del jefe sin resolver (0380), si hay. */
const PRIORITARIOS = "c_prioritarios";

/** El color de la sección (etiqueta y separador), del mismo sistema que sus íconos. */
const colorSeccion = (s: SeccionEntrega) => `var(--color-sistema-${PORTADA_ENTREGA[s].color})`;

/** "Guardia A → Guardia B · 1 dic 07:12 · 24 pacientes": lo que dice "Hecho" al cerrar. */
const lineaEntregaCerrada = (
  c: { entrega: string | null; recibe: string | null; en: string; pacientes: number },
  zona: string,
) => `${lineaDeEntrega(c, zona)} · ${c.pacientes} ${c.pacientes === 1 ? "paciente" : "pacientes"}`;

/** «Recibida por … a las …» / «Sin acuse» de una entrega registrada. */
const acuseDe = (e: EntregaRegistrada | null | undefined, zona: string) =>
  textoAcuse(e?.recibida ? { por: e.recibida.por.nombre, en: e.recibida.en } : null, zona);

/**
 * «Recibido» de una entrega (0330) y cómo quedó, en la primera pantalla y en la última. Una pieza
 * por entrega: junto a la propia puede estar la tardía de la guardia anterior (1403). `seQueda`: si la
 * base ya no la acepta, se dice aquí y no se cambia de pantalla.
 */
function useAcuse(cerrada: EntregaRegistrada | null, puedoRecibir: boolean, seQueda = false) {
  const router = useRouter();
  const [acuse, setAcuse] = useState<{ por: string; en: string } | null>(null);
  const [acusando, setAcusando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** La base ya no la acepta: tocar otra vez no sirve. Su aviso se queda hasta que se cierre. */
  const [rechazada, setRechazada] = useState(false);
  const recibida =
    acuse ??
    (cerrada?.recibida ? { por: cerrada.recibida.por.nombre, en: cerrada.recibida.en } : null);
  async function recibir() {
    if (!cerrada || acusando) return;
    setAcusando(true);
    setError(null);
    const r = await acusarEntregaAccion(cerrada.id).catch(siFallaLaAccion(() => null));
    setAcusando(false);
    if (r?.ok) setAcuse({ por: r.valor.por, en: r.valor.en });
    else {
      setError(r?.error ?? "No hubo conexión. Toca «Recibido» de nuevo.");
      if (r?.codigo === "regla") {
        setRechazada(true);
        if (!seQueda) router.refresh();
      }
    }
  }
  return {
    recibida,
    puede: !!cerrada && puedoRecibir && !recibida && !rechazada,
    acusando,
    error,
    rechazada,
    recibir,
    cerrarError: () => setError(null),
  };
}

function TarjetaAcuse({
  cerrada,
  a,
  zona,
  titulo,
  detalle,
  ver,
  vigente,
}: {
  cerrada: EntregaRegistrada;
  a: ReturnType<typeof useAcuse>;
  zona: string;
  titulo: string;
  /** Qué se confirma o de qué guardia es. */
  detalle: string;
  /** Adónde se lee, si no es la de esta pantalla. */
  ver?: string;
  /** Adónde está la entrega de ahora, si esta pantalla es de otra: se va con un toque, nunca sola. */
  vigente?: string;
}) {
  // El toque es al pie y el aviso sale arriba: se trae a la vista.
  const aviso = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (a.error) aviso.current?.scrollIntoView({ block: "nearest" });
  }, [a.error]);
  const irALaVigente = vigente ? (
    <Link
      href={vigente}
      replace
      className={clasesBoton({ variante: "tintado", tamano: "compacto" })}
    >
      Ver la entrega de ahora
    </Link>
  ) : null;
  const boton = (
    <Boton
      data-recibido=""
      // Junto a la propia, el botón que manda es «Entregar guardia».
      variante={ver ? "tintado" : undefined}
      tamano="compacto"
      icono="cheque"
      cargando={a.acusando}
      onClick={() => void a.recibir()}
    >
      Recibido
    </Boton>
  );
  return (
    <div className="mb-3" data-acuse={ver ? "aparte" : ""}>
      {a.puede ? (
        <Aviso
          tono="info"
          titulo={titulo}
          accion={
            ver ? (
              <span className="flex flex-wrap items-center gap-2">
                <Link
                  href={ver}
                  className={clasesBoton({ variante: "tintado", tamano: "compacto" })}
                >
                  Ver
                </Link>
                {boton}
              </span>
            ) : (
              boton
            )
          }
        >
          {detalle}
        </Aviso>
      ) : (
        <p
          data-acuse-entrega={a.recibida ? "recibida" : "sin-acuse"}
          className="flex items-center gap-1.5 px-1 text-pie text-texto-secundario"
        >
          <span
            className={a.recibida ? "text-verde-texto" : "text-texto-terciario"}
            aria-hidden="true"
          >
            {a.recibida ? "✓" : "○"}
          </span>
          {ver ? `${titulo} · ` : `Entregada a las ${horaDe(cerrada.entregada_en, zona)} · `}
          {textoAcuse(a.recibida, zona)}
        </p>
      )}
      {a.error ? (
        <div ref={aviso} className="mt-2" data-acuse-rechazado={a.rechazada ? "" : undefined}>
          <Aviso
            tono="error"
            titulo="No quedó el acuse"
            anunciar="urgente"
            accion={
              a.rechazada ? (
                <span className="flex flex-wrap items-center gap-2">
                  {irALaVigente}
                  <Boton variante="gris" tamano="compacto" onClick={a.cerrarError}>
                    Cerrar
                  </Boton>
                </span>
              ) : undefined
            }
          >
            {a.error}
          </Aviso>
        </div>
      ) : !a.puede && irALaVigente ? (
        <div className="mt-2">{irALaVigente}</div>
      ) : null}
    </div>
  );
}

/** «05:30» en la zona de la unidad. */
const horaDe = (iso: string, zona: string) => paredEn(new Date(iso), zona).slice(11, 16);

type PropsEntregaGuardia = Parameters<typeof EntregaGuardia>[0];

/**
 * La entrega que se pidió. Si es la otra (1403), se queda a la vista aunque una relectura ya no la
 * traiga (la recibió, o dieron las 07:00): si cambiara sola a la propia, «Entregar guardia» quedaría
 * donde estaba «Recibido». A la de ahora se va con un toque.
 */
export function EntregaPedida({
  pidioPorRecibir,
  ...leida
}: PropsEntregaGuardia & { /** La dirección pide la otra. */ pidioPorRecibir: boolean }) {
  const [vista, setVista] = useState<PropsEntregaGuardia>(leida);
  const [ultima, setUltima] = useState(leida.entrega);
  if (ultima !== leida.entrega) {
    setUltima(leida.entrega);
    const esOtra = !leida.porRecibir || leida.estado?.cerrada?.id !== vista.estado?.cerrada?.id;
    if (!(pidioPorRecibir && vista.porRecibir && esOtra)) setVista(leida);
  }
  return <EntregaGuardia key={vista.porRecibir ? "por-recibir" : "propia"} {...vista} />;
}

export function EntregaGuardia({
  entrega: leida,
  relevo,
  estado,
  esJefe = false,
  egresos = null,
  ultima = null,
  prioritarios = [],
  fotos,
  porRecibir = false,
}: {
  /**
   * Es la otra entrega que le hicieron a su guardia (1403): se lee y se recibe, nada más. La propia
   * la avisa arriba, con su «Recibido».
   */
  porRecibir?: boolean;
  /** Fotos de perfil de los residentes del relevo (un lote por pantalla, 0809). */
  fotos?: Record<string, string>;
  /**
   * Prioritarios del jefe abiertos (0380): encabezan la entrega y pasan a la guardia que entra,
   * fijos y con su realerta hasta que se resuelvan.
   */
  prioritarios?: Prioritario[];
  entrega: EntregaDeGuardiaCrudo;
  /**
   * Egresos de la guardia (app.egresos_de_la_guardia, 0221) con su hora real y la marca
   * «registrado después» (auditoría de cierre de Piso, hallazgo 7); null si no se pudo leer.
   */
  egresos?: EgresosDeHoy | null;
  /** Guardia que entrega y guardia que recibe según la rotación; null sin guardias configuradas. */
  relevo: RelevoDeLaEntrega | null;
  /**
   * La entrega del relevo de ahora según la base (app.estado_entrega): si quien mira puede
   * cerrarla, si puede dar el «Recibido», el horario y si ya se cerró. null: nadie cierra aquí.
   */
  estado: EstadoEntrega | null;
  /** Sin guardias, el jefe ve el enlace para configurarlas. */
  esJefe?: boolean;
  /** La última entrega cerrada del servicio con su acuse: el historial fuera del horario. */
  ultima?: EntregaRegistrada | null;
}) {
  const router = useRouter();
  const entrega = useMemo(() => separarPorOperar(leida), [leida]);
  const yaCerrada = estado?.cerrada ?? null;
  // El horario (0330, 0592): de las 05:00 a las 07:00 siguientes (pasada la hora de corte, como
  // tardía). La base lo exige al cerrar; aquí, con el reloj del aparato (como el acceso, punto 3),
  // también se quita el botón al salir de él.
  const inicioVentana = estado?.inicio ?? null;
  const finVentana = estado?.hasta ?? estado?.limite ?? null;
  const ventana = useMemo(
    () => (inicioVentana && finVentana ? { inicio: inicioVentana, fin: finVentana } : null),
    [inicioVentana, finVentana],
  );
  const enHorario = useEntregaAbierta(ventana, entrega.generado_en);
  const puedeCerrar =
    !!relevo &&
    !!estado?.puedo_cerrar &&
    !yaCerrada &&
    !estado?.vencida &&
    !estado?.antes_de_hora &&
    (enHorario || !ventana);
  const pantallas = useMemo(() => pantallasEntrega(entrega), [entrega]);
  const orden = useMemo(() => seccionesEntrega(entrega), [entrega]);
  const conteo = useMemo(() => {
    const m = new Map<SeccionEntrega, number>();
    for (const s of entrega.secciones) m.set(s.clave, s.pacientes.length);
    return m;
  }, [entrega]);
  const total = pantallas.length;
  const ahora = useMemo(() => new Date(entrega.generado_en), [entrega.generado_en]);
  const hospital = useReloj();
  const zona = useZona();
  // Concentrado de pendientes (puntos 28 y 29): cada paciente una vez, aunque esté en dos secciones.
  const concentrado = useMemo(
    () => concentradoDePendientes(entrega.secciones.flatMap((s) => s.pacientes)),
    [entrega],
  );
  const umbralFuera = Number(
    entrega.secciones.find((x) => x.clave === "fuera")?.umbral_horas ?? UMBRAL_FUERA_FABRICA,
  );
  const def = useMemo<DefinicionFlujo<null>>(
    () => ({
      pasos: () => [
        ...(prioritarios.length ? [PRIORITARIOS] : []),
        ...pantallas.map((p) => p.id),
        // Sin pendientes no hay concentrado que leer: la revisión final dice «Ninguno».
        ...(concentrado.total ? [CONCENTRADO] : []),
        RESUMEN,
      ],
    }),
    [pantallas, concentrado.total, prioritarios.length],
  );
  const primero = prioritarios.length
    ? PRIORITARIOS
    : (pantallas[0]?.id ?? (concentrado.total ? CONCENTRADO : RESUMEN));
  const [flujo, setFlujo] = useState<EstadoFlujo>(() => iniciarFlujo(primero));
  const [dir, setDir] = useState<1 | -1 | 0>(0);
  const [abierto, setAbierto] = useState(true);
  const [cerrada, setCerrada] = useState<{
    en: string;
    entrega: string | null;
    recibe: string | null;
    pacientes: number;
  } | null>(null);
  const [cerrando, setCerrando] = useState(false);
  const [errorCierre, setErrorCierre] = useState<string | null>(null);
  // «Qué vigilar» guardado en esta pantalla (al regresar a la tarjeta se ve lo último).
  const [vigilar, setVigilar] = useState<Record<string, VigilarEntrega>>({});
  // Una clave por cierre: el doble toque no duplica; "Volver a la entrega" abre otro cierre.
  const clave = useRef<string>(crypto.randomUUID());

  // Bloqueo por inactividad a media entrega: al desbloquear vuelve al mismo paciente.
  useEffect(() => {
    if (porRecibir) return;
    const id = tomarReanudar(RUTA_ENTREGA);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage solo existe en el navegador
    if (id && pantallas.some((x) => x.id === id)) setFlujo(iniciarFlujo(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (porRecibir || cerrada || flujo.actual === primero) return;
    const alIrse = () => anotarReanudar(RUTA_ENTREGA, flujo.actual);
    window.addEventListener("pagehide", alIrse);
    return () => window.removeEventListener("pagehide", alIrse);
  }, [porRecibir, cerrada, flujo.actual, primero]);
  // El relevo de quien mira cambia solo (19:00, 05:00 o 07:00 siguientes, 0592): la pantalla se
  // pone al día sola (y si alguien toca antes, la base lo rechaza y también se pone al día).
  // Y a las 07:00, cuando la otra entrega ya no se acusa (1403).
  const vigenteHasta = porRecibir ? null : relevo?.vigenteHasta;
  const acuseHasta = porRecibir ? null : estado?.por_recibir?.hasta;
  useEffect(() => {
    const relojes = [vigenteHasta, acuseHasta].map((x) => {
      const faltan = x ? Date.parse(x) - Date.now() + 1_000 : 0;
      return faltan > 0 && faltan <= 2 ** 31 - 1
        ? window.setTimeout(() => router.refresh(), faltan)
        : undefined;
    });
    return () => relojes.forEach((t) => window.clearTimeout(t));
  }, [vigenteHasta, acuseHasta, router]);
  // D7: la hora de corte y lo que falta, a la vista desde la primera pantalla. El reloj es el del
  // aparato (como el acceso, punto 3); lo que diga la base (vencida) manda. Al pasar el corte con
  // la pantalla abierta, se avisa en ese momento que la entrega va tardía (0592: el botón se queda).
  const limite = estado?.limite ?? null;
  const horaCorte = limite ? horaDe(limite, zona) : "";
  const [reloj, setReloj] = useState<number | null>(null);
  const [tardeAqui, setTardeAqui] = useState(false);
  const vigilarCorte =
    !!relevo && !!estado && !yaCerrada && !estado.vencida && !estado.tarde && !!limite;
  useEffect(() => {
    if (!vigilarCorte || !limite) return;
    const fin = Date.parse(limite);
    const marcar = () => {
      const t = Date.now();
      setReloj(t);
      if (t >= fin) {
        setTardeAqui(true);
        router.refresh();
        return true;
      }
      return false;
    };
    if (marcar()) return;
    const id = window.setInterval(() => {
      if (marcar()) window.clearInterval(id);
    }, 20_000);
    return () => window.clearInterval(id);
  }, [vigilarCorte, limite, router]);
  const corte =
    relevo && estado && !yaCerrada && limite
      ? corteDeLaEntrega(
          limite,
          horaCorte,
          reloj ?? Date.parse(entrega.generado_en),
          estado.vencida,
        )
      : null;
  // Fuera del horario y sin cerrar: lectura, con la última entrega y su acuse (historial).
  const antesDeHora =
    !!relevo && !!estado && !yaCerrada && !corte?.vencida && (!!estado.antes_de_hora || !enHorario);
  const historial = ultima
    ? `Última: ${
        ultima.relevo
          ? `${textoPeriodoDelRelevo(ultima.relevo).replace(/^Guardia/, "guardia")}, `
          : ""
      }${lineaDeEntrega(
        {
          entrega: ultima.guardia_entrega?.nombre ?? null,
          recibe: ultima.guardia_recibe?.nombre ?? null,
          en: ultima.entregada_en,
        },
        zona,
      )} · ${acuseDe(ultima, zona)}`
    : "Aún no se ha entregado ninguna guardia.";
  const avisoHorario = corte?.vencida ? (
    <div className="mb-3" data-aviso-corte="vencida">
      <Aviso tono="atencion" titulo="Ya le toca entregar a la guardia siguiente" anunciar="urgente">
        Esta entrega quedó como no entregada: puedes recorrerla para leerla.
      </Aviso>
    </div>
  ) : corte?.tarde && puedeCerrar ? (
    <div className="mb-3" data-aviso-corte="tarde">
      <Aviso tono="atencion" titulo={`Ya pasó la hora de corte (${horaCorte})`} anunciar="urgente">
        Todavía puedes entregarla: queda como tardía y cuenta como entrega no hecha.
      </Aviso>
    </div>
  ) : antesDeHora ? (
    <div className="mb-3" data-aviso-fuera-de-horario="">
      <Aviso tono="info" titulo="Fuera del horario de la entrega">
        Se entrega desde las 05:00 (a tiempo, hasta las {horaCorte || "09:00"}); mientras, aquí solo
        se lee. <span data-historial-entrega="">{historial}</span>
      </Aviso>
    </div>
  ) : null;

  // «Recibido»: ya cerrada, alguien de la guardia que recibe confirma con un toque.
  const acuse = useAcuse(yaCerrada, !!estado?.puedo_recibir, porRecibir);
  const tarjetaAcuse = yaCerrada ? (
    <TarjetaAcuse
      cerrada={yaCerrada}
      a={acuse}
      zona={zona}
      titulo={`La Guardia ${yaCerrada.guardia_entrega?.nombre ?? ""} la entregó a las ${horaDe(yaCerrada.entregada_en, zona)}`}
      detalle={
        porRecibir && estado
          ? `Confirma que tu guardia la recibió · ${textosPorRecibir({ ...estado, tarde: false }, "").detalle}`
          : "Confirma que tu guardia la recibió."
      }
      vigente={porRecibir ? RUTA_ENTREGA : undefined}
    />
  ) : null;
  // La otra que le hicieron a su guardia (1403): se avisa arriba; no estorba para cerrar la propia.
  const [otra] = useState(() => estado?.por_recibir ?? null);
  const otraEntrega = estado?.por_recibir ?? otra;
  const acuseOtra = useAcuse(otraEntrega?.cerrada ?? null, !!estado?.por_recibir);
  const textosOtra = otraEntrega?.cerrada
    ? textosPorRecibir(
        { ...otraEntrega, tarde: !!otraEntrega.cerrada.tarde },
        horaDe(otraEntrega.cerrada.entregada_en, zona),
      )
    : null;
  const tarjetaOtra =
    otraEntrega?.cerrada && textosOtra ? (
      <TarjetaAcuse
        cerrada={otraEntrega.cerrada}
        a={acuseOtra}
        zona={zona}
        titulo={textosOtra.titulo}
        detalle={textosOtra.detalle}
        ver={RUTA_ENTREGA_POR_RECIBIR}
      />
    ) : null;
  // Las que no van en la tarjeta de un paciente (1403): quien no se internó y las de guardias
  // anteriores que ninguna entrega ha dicho.
  const cirugiasAparte = [
    {
      clave: "anterior",
      titulo: "De guardias anteriores",
      lista: (entrega.cirugias_aparte ?? []).filter((c) => c.guardia),
    },
    {
      clave: "sin-internar",
      titulo: "Operados sin internarse",
      lista: (entrega.cirugias_aparte ?? []).filter((c) => !c.guardia && !c.sin_cerrar),
    },
    {
      clave: "por-operar",
      titulo: "Por operar, sin internarse",
      lista: (entrega.cirugias_aparte ?? []).filter((c) => !c.guardia && c.sin_cerrar),
    },
  ];

  const salir = () => {
    if (window.history.length > 1) router.back();
    else router.replace("/hoy");
  };

  if (cerrada)
    return (
      <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col">
        <Hecho
          titulo="Entrega cerrada"
          detalle={lineaEntregaCerrada(cerrada, zona)}
          icono="cheque"
          color="verde"
          deshacer={{
            etiqueta: "Volver a la entrega",
            hacer: async () => {
              // Una sola entrega por relevo (0219): vuelve a recorrerla en lectura, con lo que
              // ahora dice la base («Ya se entregó a las…», sin botón).
              clave.current = crypto.randomUUID();
              setCerrada(null);
              setAbierto(true);
              router.refresh();
              return null;
            },
          }}
          alTerminar={() => router.replace("/hoy")}
        />
      </main>
    );

  async function entregar() {
    if (cerrando) return;
    setCerrando(true);
    setErrorCierre(null);
    const r = await enOrden(entregarGuardiaAccion, { de: () => "todos", cierra: false })(
      clave.current,
      total,
      Object.fromEntries(conteo),
      relevo ? { entrega: relevo.entrega.id, recibe: relevo.recibe.id } : null,
    ).catch(siFallaLaAccion(() => null));
    setCerrando(false);
    // Regla (otra guardia, el relevo cambió, fuera del horario): la pantalla se pone al día.
    if (r && !r.ok && r.codigo === "regla") router.refresh();
    if (r?.ok)
      setCerrada({
        en: r.valor.entregadaEn,
        entrega: r.valor.guardiaEntrega,
        recibe: r.valor.guardiaRecibe,
        pacientes: r.valor.pacientes,
      });
    else setErrorCierre(r?.error ?? "No hubo conexión. Toca «Entregar guardia» de nuevo.");
  }

  const actual = pantallas.find((p) => p.id === flujo.actual) ?? null;
  const siguiente = () => {
    setFlujo((f) => avanzarFlujo(def, null, f));
    setDir(1);
  };

  let seccion = "";
  let pregunta: React.ReactNode = "";
  let ayuda: string | undefined;
  let icono: React.ReactNode = undefined;
  let contenido: React.ReactNode = null;
  let posicion = { texto: "", textoFaltan: "", fraccion: 1 as number | null };

  if (actual) {
    const p = actual.paciente;
    const t = PORTADA_ENTREGA[actual.seccion];
    const color = colorSeccion(actual.seccion);
    // La tarjeta ya dice el nombre: la pregunta solo nombra la pantalla para el lector de pantalla.
    pregunta = <span className="sr-only">{p.paciente.nombre}</span>;
    const v = vigilar[p.estancia_id] ?? p.vigilar ?? null;
    contenido = (
      <>
        {actual.i === 0 ? (
          // Separador ligero al cambiar de sección (sin pantalla propia).
          <div
            data-separador-seccion={actual.seccion}
            style={{ "--c": color } as CSSProperties}
            className="mb-2.5 flex items-center gap-2 px-1"
          >
            <span className="size-2 shrink-0 rounded-full bg-(--c)" aria-hidden="true" />
            <span className="text-pie font-semibold text-texto-secundario">
              {t.titulo} · {actual.n}
            </span>
            <span className="h-px flex-1 bg-separador" aria-hidden="true" />
          </div>
        ) : null}
        <TarjetaEntrega
          p={p}
          parrafos={parrafosEntrega(p, actual.seccion, {
            ahora: hospital.ahora(),
            zona,
          })}
          ahora={ahora}
          umbralFuera={umbralFuera}
          esJefe={esJefe}
          etiqueta={{ texto: `${t.titulo} · ${actual.i + 1} de ${actual.n}`, color }}
        >
          <VigilarTarjeta
            // Distinta de la de las fotos: con la misma llave React enseñaba este botón dos veces.
            key={`vigilar-${p.estancia_id}`}
            valor={v}
            editable={puedeCerrar}
            alGuardar={async (x) => {
              const r = await guardarVigilarAccion(p.estancia_id, x.etiquetas, x.texto).catch(
                noSabemos,
              );
              if (r.ok) {
                setVigilar((m) => ({ ...m, [p.estancia_id]: r.valor }));
                return { ok: true, valor: r.valor };
              }
              return { ok: false, error: r.error };
            }}
          />
        </TarjetaEntrega>
      </>
    );
    posicion = {
      texto: `${actual.k + 1} de ${total}`,
      textoFaltan: "",
      fraccion: total ? actual.k / total : 0,
    };
  } else if (flujo.actual === PRIORITARIOS) {
    seccion = "Primero";
    pregunta = `Prioritarios del jefe sin resolver · ${prioritarios.length}`;
    ayuda =
      "Pasan a la guardia que entra: siguen fijos, con su realerta, hasta que se resuelvan. Quien entra dice «Voy yo».";
    icono = <CuadroIcono icono="bandera" color="rojo" tamano="enorme" />;
    contenido = (
      <ul className="flex list-none flex-col gap-2 pl-0" data-entrega-prioritarios="">
        {prioritarios.map((x) => (
          <li
            key={x.id}
            className="esquina-continua flex flex-col rounded-grupo border-l-4 border-rojo bg-superficie px-3.5 py-2.5"
          >
            <span className="text-pie font-semibold text-rojo-texto">
              El jefe marcó esto como prioritario · {haceCuanto(x.marcadaEn, ahora)}
            </span>
            <span className="text-subencabezado font-semibold text-texto">
              {textoDe(x)} · {dondeEsta(x)}
            </span>
            <span className="text-pie text-texto-secundario">
              {[
                x.loTiene
                  ? `Lo tenía ${corto(x.loTiene)}`
                  : x.para
                    ? `Para ${corto(x.para)}`
                    : "Nadie lo ha tomado",
                x.noSePudo
                  ? `último «no se pudo»: ${TEXTO_MOTIVO[x.noSePudo.motivo].toLowerCase()}${x.noSePudo.nota ? ` («${x.noSePudo.nota}»)` : ""}`
                  : null,
                x.nota ? `«${x.nota}»` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </li>
        ))}
      </ul>
    );
    posicion = { texto: "Prioritarios del jefe", textoFaltan: "", fraccion: 0 };
  } else if (flujo.actual === CONCENTRADO) {
    seccion = "Antes de cerrar";
    pregunta = `Pendientes · ${concentrado.total}`;
    ayuda = "Lo que queda por hacer, por tipo: cama y paciente.";
    icono = <CuadroIcono icono="lista" color="azul" tamano="enorme" />;
    contenido = <ConcentradoPendientes concentrado={concentrado} />;
    posicion = { texto: "Concentrado de pendientes", textoFaltan: "", fraccion: 1 };
  } else {
    const pacientes = `${total} ${total === 1 ? "paciente" : "pacientes"}`;
    seccion = "Último paso";
    pregunta = relevo
      ? `Guardia ${relevo.entrega.guardia} entrega a Guardia ${relevo.recibe.guardia}`
      : "Faltan las guardias";
    // Una sola por relevo, de las 05:00 a la hora de corte (0219, 0330): lo dice la base.
    const cierraRecibe = estado?.cierra === "recibe";
    ayuda = !relevo
      ? `Todo el servicio · ${pacientes}`
      : yaCerrada
        ? `Ya se entregó a las ${horaDe(yaCerrada.entregada_en, zona)} · ${lineaDeEntrega(
            {
              entrega: yaCerrada.guardia_entrega?.nombre ?? null,
              recibe: yaCerrada.guardia_recibe?.nombre ?? null,
              en: yaCerrada.entregada_en,
            },
            zona,
          )}${yaCerrada.cerro_quien_recibe ? " · la cerró quien recibía" : ""}`
        : estado?.vencida
          ? `No se entregó: le tocaba a la Guardia ${cierraRecibe ? relevo.recibe.guardia : relevo.entrega.guardia}`
          : antesDeHora
            ? `Se entrega desde las 05:00, a tiempo hasta las ${horaCorte || "09:00"} · la cierra la Guardia ${cierraRecibe ? relevo.recibe.guardia : relevo.entrega.guardia} · ${pacientes}`
            : puedeCerrar
              ? `${
                  cierraRecibe
                    ? `Nadie de la Guardia ${relevo.entrega.guardia} estuvo: la cierra la Guardia ${relevo.recibe.guardia} y queda anotado`
                    : corte?.tarde || tardeAqui
                      ? `Entrega tardía: la hora de corte era las ${horaCorte}`
                      : `Entrega toda la guardia${horaCorte ? `, a tiempo hasta las ${horaCorte}` : ""}`
                } · ${pacientes}`
              : `La cierra la Guardia ${cierraRecibe ? relevo.recibe.guardia : relevo.entrega.guardia} · ${pacientes}`;
    contenido = (
      <div className="flex flex-col">
        {tarjetaOtra}
        {tarjetaAcuse}
        {relevo ? (
          // Quién entrega y quién recibe: una franja con iniciales que se despliega (punto 30).
          <FranjaGuardias entrega={relevo.entrega} recibe={relevo.recibe} fotos={fotos} />
        ) : (
          <div data-sin-guardias>
            <Aviso
              tono="atencion"
              titulo="Faltan las guardias del servicio"
              accion={
                esJefe ? (
                  <Link
                    href={RUTA_GUARDIAS}
                    className={clasesBoton({ variante: "tintado", tamano: "compacto" })}
                  >
                    Configurar guardias
                  </Link>
                ) : undefined
              }
            >
              {esJefe
                ? "Configura las guardias y su rotación para que la entrega diga qué guardia entrega y cuál recibe."
                : "La entrega se puede recorrer, pero no cerrar: el jefe de servicio configura las guardias en Configuración › Personas y acceso › Residentes."}
            </Aviso>
          </div>
        )}
        {entrega.guardia.corte ? (
          // El periodo que cubre esta entrega (0331): la guardia que entrega, no la que entra.
          <p data-periodo-entrega="" className="mx-1.5 mt-3 text-pie text-texto-secundario">
            {textoPeriodoDelRelevo(entrega.guardia.corte)}
          </p>
        ) : null}
        {antesDeHora ? (
          <p data-historial-entrega="" className="mx-1.5 mt-3 text-pie text-texto-secundario">
            {historial}
          </p>
        ) : null}
        {errorCierre ? (
          <div className="mt-3">
            <Aviso tono="error" titulo="No se cerró" anunciar="urgente">
              {errorCierre}
            </Aviso>
          </div>
        ) : null}
        <GrupoResumen titulo="Lo que se entregó">
          {orden.map((c, i) => {
            const n = conteo.get(c) ?? 0;
            return (
              <FilaResumen
                key={c}
                id={`s-${c}`}
                clave={`${i + 1}. ${PORTADA_ENTREGA[c].titulo}`}
                valor={n ? `${n} ${n === 1 ? "paciente" : "pacientes"}` : "Sin pacientes"}
                tono={n ? undefined : "apagado"}
                disabled
              />
            );
          })}
          <FilaResumen
            id="s-pendientes"
            data-resumen-pendientes=""
            clave="Pendientes"
            valor={
              concentrado.total
                ? `${concentrado.total} ${concentrado.total === 1 ? "pendiente" : "pendientes"}`
                : "Ninguno"
            }
            tono={concentrado.total ? undefined : "apagado"}
            disabled
          />
          {entrega.cirugias ? (
            // La misma cuenta que «Cómo va la guardia» (Ángel, 26 dic; 1403).
            <FilaResumen
              id="s-cirugias"
              data-resumen-cirugias={entrega.cirugias.total}
              clave="Cirugías"
              valor={cuentaDeCirugias(entrega.cirugias)}
              detalle={cirugiasSinRenglon(entrega) ?? undefined}
              tono={entrega.cirugias.total ? undefined : "apagado"}
              disabled
            />
          ) : null}
        </GrupoResumen>
        {cirugiasAparte.map(({ clave, titulo, lista }) =>
          lista.length ? (
            <div key={clave} data-cirugias-aparte={clave}>
              <GrupoResumen titulo={`${titulo} · ${lista.length}`}>
                {lista.map((c) => {
                  const r = renglonCirugiaAparte(c, {
                    ahora: hospital.ahora(),
                    zona,
                  });
                  return (
                    <FilaResumen
                      key={c.cirugia_id}
                      id={`cx-${c.cirugia_id}`}
                      clave={c.nombre}
                      valor={r.procedimiento}
                      detalle={[
                        r.detalle,
                        c.guardia
                          ? `De la guardia${c.guardia.nombre ? ` ${c.guardia.nombre}` : ""} del ${textoDiaDeGuardia(c.guardia.dia)}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                      disabled
                    />
                  );
                })}
              </GrupoResumen>
            </div>
          ) : null,
        )}
        {egresos && egresos.egresos.length ? (
          <div data-egresos-guardia="">
            <GrupoResumen titulo={`Egresos de la guardia · ${egresos.egresos.length}`}>
              {egresos.egresos.map((e) => {
                const ahora = new Date(egresos.generado_en);
                // La zona de la unidad con la que la base calculó la guardia (0280).
                const marca = marcaEgreso(e, ahora, "en la guardia", egresos.zona);
                return (
                  <FilaResumen
                    key={e.estancia_id}
                    id={`eg-${e.estancia_id}`}
                    clave={camaDelEgreso(e)}
                    valor={e.nombre}
                    detalle={[
                      textoTipoEgreso(e),
                      e.salio_antes
                        ? diaYHora(e.egreso_en, ahora, egresos.zona)
                        : horaEgresoReal(e, egresos.zona),
                      marca,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    data-registrado-despues={marca ? "" : undefined}
                    disabled
                  />
                );
              })}
            </GrupoResumen>
          </div>
        ) : null}
        <p className="mx-1.5 mt-4 text-pie text-texto-secundario">
          Las eventualidades de la guardia se dicen de palabra; no van aquí.
        </p>
      </div>
    );
    posicion = { texto: "Revisión final", textoFaltan: "", fraccion: 1 };
  }
  // D7: «Corte 09:00 · quedan 40 min» («ya pasó: tardía») arriba a la derecha, discreto, en cada
  // pantalla de quien la cierra; y si el corte ya pasó o aún no es hora, el aviso en la primera.
  if (flujo.actual !== RESUMEN && corte && (puedeCerrar || corte.vencida))
    posicion = { ...posicion, textoFaltan: corte.texto };
  const enLaPrimera = flujo.actual === primero && flujo.actual !== RESUMEN;
  if (enLaPrimera || (flujo.actual !== RESUMEN && tardeAqui))
    contenido = (
      <>
        {enLaPrimera ? tarjetaOtra : null}
        {enLaPrimera && yaCerrada ? tarjetaAcuse : null}
        {avisoHorario}
        {contenido}
      </>
    );
  const pie =
    flujo.actual === RESUMEN ? (
      // Un solo botón: la guardia entrega a la guardia (o «Recibido» de la que entra).
      relevo && puedeCerrar && !corte?.vencida ? (
        <BotonPie
          id="f-entregar"
          icono="cheque"
          cargando={cerrando}
          onClick={() => void entregar()}
        >
          Entregar guardia
        </BotonPie>
      ) : acuse.puede ? (
        <BotonPie
          id="f-recibido"
          icono="cheque"
          cargando={acuse.acusando}
          onClick={() => void acuse.recibir()}
        >
          Recibido
        </BotonPie>
      ) : undefined
    ) : (
      <BotonPie id="f-siguiente" onClick={siguiente}>
        Siguiente
      </BotonPie>
    );

  return (
    <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col">
      <EmbudoGuiado
        abierto={abierto}
        titulo="Entrega de guardia"
        paso={flujo.actual}
        direccion={dir}
        seccion={seccion || undefined}
        icono={icono}
        pregunta={pregunta}
        ayuda={ayuda}
        pie={pie}
        posicion={posicion}
        iconoResuelto="lista"
        resuelto={
          <>
            <b className="font-semibold text-texto">Todo el servicio</b> · {total}{" "}
            {total === 1 ? "paciente" : "pacientes"}
          </>
        }
        alAtras={() => {
          const f = retrocederFlujo(def, null, flujo);
          if (!f) setAbierto(false);
          else {
            setFlujo(f);
            setDir(-1);
          }
        }}
        alCerrar={() => setAbierto(false)}
        alCerrado={() => {
          if (!cerrada) salir();
        }}
      >
        {contenido}
      </EmbudoGuiado>
    </main>
  );
}
