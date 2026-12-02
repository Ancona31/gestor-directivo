"use client";

/**
 * Entrega de guardia (maqueta de salidas v2, decisión del 29-nov): embudo de orden fijo. Cada
 * sección abre con su portada (ícono, "Ingresos de la guardia · 4", para qué sirve y las camas)
 * y luego un paciente por pantalla en una tarjeta que se lee en voz alta. Un solo botón grande,
 * "Siguiente"; "‹" regresa. Al final, la entrega es de guardia a guardia (decisión del dueño,
 * 1 dic): "Guardia A entrega a Guardia B" según la rotación (no se elige a nadie ni se corrige),
 * con los integrantes de cada una como dato, y UN botón, "Entregar guardia", que la cierra y la
 * deja registrada. Solo la cierran los residentes de la guardia que entrega (0187: lo dice la
 * base con app.estado_entrega y lo vuelve a exigir al cerrar); a todos los demás (otras guardias,
 * sin guardia, médicos de base, jefe) se les muestra en lectura con «La cierra la Guardia A». Sin
 * guardias configuradas se recorre, pero no se cierra. Si el relevo cambia con la pantalla
 * abierta (las 19:00, o el jefe movió el ancla), la pantalla se actualiza y la base no registra
 * otro relevo que el que se veía.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertaEnLinea,
  Aviso,
  BotonPie,
  clasesBoton,
  CuadroIcono,
  EmbudoGuiado,
  EtiquetaNeutra,
  FilaResumen,
  Icono,
  GrupoResumen,
  ListaPortada,
  TarjetaLectura,
  avanzarFlujo,
  iniciarFlujo,
  retrocederFlujo,
  anotarReanudar,
  tomarReanudar,
  type DefinicionFlujo,
  type EstadoFlujo,
} from "@/componentes/ui";
import {
  camaAjena,
  fueraPasaDelUmbral,
  haceCuantoFuera,
  queYDonde,
  esperaPasaDelUmbral,
  fueraSinCama,
  lugarEspera,
  tiempoEsperaDe,
  textoFuera,
  textoHistorialSalida,
  UMBRAL_FUERA_FABRICA,
  diaYHora,
  horaEgresoReal,
  marcaEgreso,
  textoTipoEgreso,
  type EgresosDeHoy,
  type EntregaDeGuardiaCrudo,
  type SeccionEntrega,
} from "@/lib/dominio/censo";
import { CLASE_TEXTO_CAMA_AJENA } from "@/app/(personal)/_piso/piezas";
import { entregarGuardiaAccion } from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import type { EquipoDelRelevo, EstadoEntrega, RelevoDeLaEntrega } from "@/lib/datos/guardias";
import { textoAusencia } from "@/lib/dominio/plantilla";
import { fechaHoraCorta, lineaDeEntrega } from "@/lib/dominio/tablero";
import { TiraEstudios } from "./montaje-estudios";
import { Hecho } from "./Hecho";
import { PORTADA_ENTREGA, RESUMEN, parrafosEntrega } from "./flujo-salidas";

type Paciente = EntregaDeGuardiaCrudo["secciones"][number]["pacientes"][number];

interface Pantalla {
  id: string;
  seccion: SeccionEntrega;
  /** Índice de la sección (0…) y, en pantallas de paciente, su número dentro de ella. */
  s: number;
  i: number | null;
  paciente: Paciente | null;
}

const ORDEN: SeccionEntrega[] = [
  "ingresos",
  "posoperados",
  "altas",
  "prealtas",
  "detenidos",
  "fuera",
  "laboratorios",
];

/** El orden fijo lo da la base (app.entrega_de_guardia); sin secciones, el de la maqueta. */
export const ordenEntrega = (e: EntregaDeGuardiaCrudo): SeccionEntrega[] =>
  (e.secciones.length
    ? e.secciones.map((s) => s.clave).filter((c) => c in PORTADA_ENTREGA)
    : ORDEN
  ).filter(
    // "Fuera de la unidad" vacía no agrega portada ni toque: solo se entrega si hubo algo.
    (c) => c !== "fuera" || e.secciones.some((s) => s.clave === "fuera" && s.pacientes.length > 0),
  );

/** Las pantallas en su orden fijo: portada de cada sección (aunque esté vacía) y sus pacientes. */
export function pantallasEntrega(e: EntregaDeGuardiaCrudo): Pantalla[] {
  const porClave = new Map(e.secciones.map((s) => [s.clave, s.pacientes]));
  const lista: Pantalla[] = [];
  ordenEntrega(e).forEach((clave, s) => {
    const ps = porClave.get(clave) ?? [];
    lista.push({ id: `c_${clave}`, seccion: clave, s, i: null, paciente: null });
    ps.forEach((p, i) =>
      lista.push({ id: `e_${clave}_${p.estancia_id}`, seccion: clave, s, i, paciente: p }),
    );
  });
  return lista;
}

const RUTA_ENTREGA = "/hoy/entrega";

const RUTA_GUARDIAS = "/jefatura/guardias";

/** "Guardia A → Guardia B · 1 dic 07:12 · 24 pacientes": lo que dice "Hecho" al cerrar. */
const lineaEntregaCerrada = (c: {
  entrega: string | null;
  recibe: string | null;
  en: string;
  pacientes: number;
}) => `${lineaDeEntrega(c)} · ${c.pacientes} ${c.pacientes === 1 ? "paciente" : "pacientes"}`;

/**
 * «Falta · Vacaciones» para quien puede ver el motivo (jefe, su suplente o la propia persona);
 * «Ausente» para los demás: la base no les manda el motivo (0270).
 */
const ausenciaEnRelevo = (m: string | null) => (m ? `Falta · ${textoAusencia(m)}` : "Ausente");

/**
 * Una guardia del relevo: su nombre y sus integrantes de ese día (grado y nombre; quien falta,
 * marcado como ausente, con su motivo solo si quien consulta puede verlo). Solo informativo.
 */
function EquipoRelevo({ papel, equipo }: { papel: "Entrega" | "Recibe"; equipo: EquipoDelRelevo }) {
  const nadie = !equipo.presentes.length && !equipo.ausentes.length;
  return (
    <div data-equipo={papel === "Entrega" ? "entrega" : "recibe"} data-guardia={equipo.guardia}>
      <GrupoResumen titulo={`${papel} · Guardia ${equipo.guardia}`}>
        <ul role="list" aria-label={`Integrantes de la Guardia ${equipo.guardia}`}>
          {equipo.presentes.map((x) => (
            <Integrante key={x.id} grado={x.grado} nombre={x.nombre} />
          ))}
          {equipo.ausentes.map((x) => (
            <Integrante
              key={x.id}
              grado={x.grado}
              nombre={x.nombre}
              ausencia={ausenciaEnRelevo(x.motivo)}
            />
          ))}
          {nadie ? (
            <li className="flex min-h-12 items-center px-3.5 py-2 text-[15px] text-texto-cuaternario">
              Sin residentes asignados
            </li>
          ) : null}
        </ul>
      </GrupoResumen>
    </div>
  );
}

function Integrante({
  grado,
  nombre,
  ausencia,
}: {
  grado: string | null;
  nombre: string;
  ausencia?: string;
}) {
  return (
    <li
      data-integrante=""
      data-ausente={ausencia ? "" : undefined}
      className="relative flex min-h-12 items-center gap-2.5 py-2 pr-3.5 pl-3.5 [&+&]:before:absolute [&+&]:before:top-0 [&+&]:before:right-0 [&+&]:before:left-3.5 [&+&]:before:h-px [&+&]:before:bg-separador [&+&]:before:content-['']"
    >
      <span className="w-8 shrink-0">
        {grado ? <EtiquetaNeutra>{grado}</EtiquetaNeutra> : null}
      </span>
      <span
        className={
          ausencia
            ? "min-w-0 flex-1 text-[15px] leading-[19px] font-medium text-texto-cuaternario [overflow-wrap:anywhere]"
            : "min-w-0 flex-1 text-[15px] leading-[19px] font-semibold text-texto [overflow-wrap:anywhere]"
        }
      >
        {nombre}
      </span>
      {ausencia ? (
        <span className="shrink-0 text-pie font-semibold text-naranja-texto">{ausencia}</span>
      ) : null}
    </li>
  );
}

export function EntregaGuardia({
  entrega,
  relevo,
  estado,
  esJefe = false,
  egresos = null,
}: {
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
   * cerrarla (solo la guardia que entrega) y si ya se cerró. null: nadie cierra desde aquí.
   */
  estado: EstadoEntrega | null;
  /** Sin guardias, el jefe ve el enlace para configurarlas. */
  esJefe?: boolean;
}) {
  const router = useRouter();
  // La base ya dice false si se cerró o pasó la hora de corte (0219): el botón desaparece.
  const puedeCerrar = !!relevo && !!estado?.puedo_cerrar && !estado?.cerrada && !estado?.vencida;
  const yaCerrada = estado?.cerrada ?? null;
  const orden = useMemo(() => ordenEntrega(entrega), [entrega]);
  const pantallas = useMemo(() => pantallasEntrega(entrega), [entrega]);
  const conteo = useMemo(() => {
    const m = new Map<SeccionEntrega, number>();
    for (const s of entrega.secciones) m.set(s.clave, s.pacientes.length);
    return m;
  }, [entrega]);
  const total = pantallas.filter((p) => p.paciente).length;
  const umbralFuera = Number(
    entrega.secciones.find((x) => x.clave === "fuera")?.umbral_horas ?? UMBRAL_FUERA_FABRICA,
  );
  const def = useMemo<DefinicionFlujo<null>>(
    () => ({ pasos: () => [...pantallas.map((p) => p.id), RESUMEN] }),
    [pantallas],
  );
  const [flujo, setFlujo] = useState<EstadoFlujo>(() => iniciarFlujo(pantallas[0]?.id ?? RESUMEN));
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
  // Una clave por cierre: el doble toque no duplica; "Volver a la entrega" abre otro cierre.
  const clave = useRef<string>(crypto.randomUUID());

  // Bloqueo por inactividad a media entrega: al desbloquear vuelve al mismo paciente.
  useEffect(() => {
    const id = tomarReanudar(RUTA_ENTREGA);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage solo existe en el navegador
    if (id && pantallas.some((x) => x.id === id)) setFlujo(iniciarFlujo(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (cerrada || flujo.actual === pantallas[0]?.id) return;
    const alIrse = () => anotarReanudar(RUTA_ENTREGA, flujo.actual);
    window.addEventListener("pagehide", alIrse);
    return () => window.removeEventListener("pagehide", alIrse);
  }, [cerrada, flujo.actual, pantallas]);
  // A las 19:00 el relevo pasa a ser el de la mañana siguiente: la pantalla se pone al día sola
  // (y si alguien toca antes de que llegue, la base lo rechaza y también se pone al día).
  const vigenteHasta = relevo?.vigenteHasta;
  useEffect(() => {
    if (!vigenteHasta) return;
    const faltan = Date.parse(vigenteHasta) - Date.now() + 1_000;
    if (faltan <= 0 || faltan > 2 ** 31 - 1) return;
    const t = window.setTimeout(() => router.refresh(), faltan);
    return () => window.clearTimeout(t);
  }, [vigenteHasta, router]);
  const salir = () => {
    if (window.history.length > 1) router.back();
    else router.replace("/hoy");
  };

  if (cerrada)
    return (
      <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col">
        <Hecho
          titulo="Entrega cerrada"
          detalle={lineaEntregaCerrada(cerrada)}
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
    const r = await entregarGuardiaAccion(
      clave.current,
      total,
      Object.fromEntries(conteo),
      relevo ? { entrega: relevo.entrega.id, recibe: relevo.recibe.id } : null,
    ).catch(() => null);
    setCerrando(false);
    // Regla (otra guardia, el relevo cambió): la pantalla se pone al día con lo que dice la base.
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

  const indice = pantallas.findIndex((p) => p.id === flujo.actual);
  const actual = indice >= 0 ? pantallas[indice] : null;
  const siguiente = () => {
    setFlujo((f) => avanzarFlujo(def, null, f));
    setDir(1);
  };
  const portada = actual && !actual.paciente ? PORTADA_ENTREGA[actual.seccion] : null;
  const n = actual ? (conteo.get(actual.seccion) ?? 0) : 0;

  let seccion = "";
  let pregunta: React.ReactNode = "";
  let ayuda: string | undefined;
  let icono: React.ReactNode = undefined;
  let contenido: React.ReactNode = null;
  let posicion = { texto: "", textoFaltan: "", fraccion: 1 as number | null };

  if (actual && portada) {
    const ps = entrega.secciones.find((s) => s.clave === actual.seccion)?.pacientes ?? [];
    seccion = `Sección ${actual.s + 1} de ${orden.length}`;
    pregunta = `${portada.titulo} · ${n}`;
    ayuda = portada.para;
    icono = <CuadroIcono icono={portada.icono} color={portada.color} tamano="enorme" />;
    contenido = (
      <ListaPortada
        renglones={ps.map(
          (p) =>
            `${camaAjena(p) ? `${p.cama ?? "Sin cama"} (otro servicio)` : (p.cama ?? (p.espera_cama ? `${lugarEspera(p.espera_cama)} · ${tiempoEsperaDe(p.espera_cama)}` : "En espera"))} · ${p.paciente.nombre}${p.fuera ? (fueraSinCama(p) ? " · fuera de la unidad · cama liberada" : " · fuera de la unidad") : ""}`,
        )}
        vacio="Nada que entregar en esta sección."
      />
    );
    posicion = {
      texto: seccion,
      textoFaltan: "",
      fraccion: pantallas.length ? indice / pantallas.length : 0,
    };
  } else if (actual?.paciente) {
    const p = actual.paciente;
    const t = PORTADA_ENTREGA[actual.seccion];
    const donde = `${t.titulo} · ${actual.i! + 1} de ${n}`;
    seccion = "";
    // La tarjeta ya dice el nombre: la pregunta solo nombra la pantalla para el lector de pantalla.
    pregunta = <span className="sr-only">{p.paciente.nombre}</span>;
    contenido = (
      <TarjetaLectura
        cama={
          camaAjena(p) ? (
            <span
              className={`flex flex-col items-center leading-none ${CLASE_TEXTO_CAMA_AJENA}`}
              title="Cama de otro servicio"
            >
              <Icono nombre="edificio" tamano={13} grosor={2} />
              <span className="mt-0.5 max-w-11 truncate text-[11px]">{p.cama ?? "Sin cama"}</span>
            </span>
          ) : (
            (p.cama ?? "—")
          )
        }
        nombre={p.paciente.nombre}
        detalle={[
          p.medico_tratante?.nombre,
          `${p.dias_estancia} ${p.dias_estancia === 1 ? "día" : "días"}`,
        ]
          .filter(Boolean)
          .join(" · ")}
        alertas={
          p.paciente.alergias.length ||
          p.anticoagulante ||
          p.grave ||
          p.fuera ||
          p.espera_cama ||
          p.salidas_guardia?.length ? (
            <>
              {p.paciente.alergias.length ? (
                <AlertaEnLinea tipo="alergia">
                  Alergia: {p.paciente.alergias.join(", ")}
                </AlertaEnLinea>
              ) : null}
              {p.anticoagulante ? (
                <AlertaEnLinea tipo="anticoagulante">
                  {p.anticoagulante_detalle ?? "Anticoagulante"}
                </AlertaEnLinea>
              ) : null}
              {p.grave ? (
                <span className="text-pie font-semibold text-rojo-texto">
                  Grave{p.grave_motivo ? ` · ${p.grave_motivo}` : ""}
                </span>
              ) : null}
              {p.espera_cama ? (
                // Esperando cama (0193): dónde y cuánto lleva; pasado el umbral, tono de atención.
                <span
                  data-espera-cama=""
                  className="inline-flex items-center gap-1 text-pie text-texto-secundario"
                >
                  <Icono nombre="reloj-arena" tamano={13} grosor={2.2} />
                  <span suppressHydrationWarning>
                    Espera cama · {lugarEspera(p.espera_cama)} ·{" "}
                    <span
                      data-tiempo-espera=""
                      data-alerta={
                        esperaPasaDelUmbral(p.espera_cama, p.espera_cama.umbral_horas ?? undefined)
                          ? ""
                          : undefined
                      }
                      className={
                        esperaPasaDelUmbral(p.espera_cama, p.espera_cama.umbral_horas ?? undefined)
                          ? "font-bold text-naranja-texto"
                          : undefined
                      }
                    >
                      {tiempoEsperaDe(p.espera_cama)}
                    </span>
                  </span>
                </span>
              ) : null}
              {p.fuera ? (
                // Sobria: su cama apartada (o "sin cama" si se liberó); grave sigue siendo lo que grita.
                <span
                  data-fuera=""
                  className="inline-flex items-center gap-1 text-pie text-texto-secundario"
                >
                  <Icono nombre="salir" tamano={13} grosor={2.2} />
                  <span suppressHydrationWarning>
                    {textoFuera(p.fuera, new Date(), fueraSinCama(p))} ·{" "}
                    <span
                      data-antiguedad-fuera=""
                      data-alerta={fueraPasaDelUmbral(p.fuera, umbralFuera) ? "" : undefined}
                      className={
                        fueraPasaDelUmbral(p.fuera, umbralFuera)
                          ? "font-bold text-naranja-texto"
                          : undefined
                      }
                    >
                      {haceCuantoFuera(p.fuera)}
                    </span>
                  </span>
                </span>
              ) : null}
              {(p.salidas_guardia ?? []).map((x) => (
                <span
                  key={x.id}
                  data-regreso=""
                  className="inline-flex items-center gap-1 text-pie text-texto-secundario"
                >
                  <Icono nombre="entrar" tamano={13} grosor={2.2} />
                  Regresó · {queYDonde(x)} · {textoHistorialSalida(x)}
                </span>
              ))}
            </>
          ) : undefined
        }
        parrafos={parrafosEntrega(p, actual.seccion)}
        pie={
          (p.adjuntos?.estudios ?? 0) + (p.adjuntos?.documentos ?? 0) > 0 ? (
            // Solo el conteo: la lista y la imagen se piden al tocar; el visor se abre encima
            // sin cambiar de paso ni el progreso.
            <TiraEstudios estanciaId={p.estancia_id} conteo={p.adjuntos} />
          ) : undefined
        }
      />
    );
    posicion = {
      texto: donde,
      textoFaltan: "",
      fraccion: pantallas.length ? indice / pantallas.length : 0,
    };
  } else {
    const pacientes = `${total} ${total === 1 ? "paciente" : "pacientes"}`;
    seccion = "Último paso";
    pregunta = relevo
      ? `Guardia ${relevo.entrega.guardia} entrega a Guardia ${relevo.recibe.guardia}`
      : "Faltan las guardias";
    // Una sola por relevo y hasta la hora de corte (0219): lo dice la base en app.estado_entrega.
    const corte = estado?.limite ? fechaHoraCorta(estado.limite).slice(-5) : null;
    const cierraRecibe = estado?.cierra === "recibe";
    ayuda = !relevo
      ? `Todo el servicio · ${pacientes}`
      : yaCerrada
        ? `Ya se entregó a las ${fechaHoraCorta(yaCerrada.entregada_en).slice(-5)} · ${lineaDeEntrega(
            {
              entrega: yaCerrada.guardia_entrega?.nombre ?? null,
              recibe: yaCerrada.guardia_recibe?.nombre ?? null,
              en: yaCerrada.entregada_en,
            },
          )}${yaCerrada.cerro_quien_recibe ? " · la cerró quien recibía" : ""}`
        : estado?.vencida
          ? `No se entregó: se podía cerrar hasta las ${corte ?? "09:00"} · le tocaba a la Guardia ${cierraRecibe ? relevo.recibe.guardia : relevo.entrega.guardia}`
          : puedeCerrar
            ? cierraRecibe
              ? `Nadie de la Guardia ${relevo.entrega.guardia} estuvo: la cierra la Guardia ${relevo.recibe.guardia} y queda anotado · ${pacientes}`
              : `Entrega toda la guardia${corte ? `, hasta las ${corte}` : ""} · ${pacientes}`
            : `La cierra la Guardia ${cierraRecibe ? relevo.recibe.guardia : relevo.entrega.guardia} · ${pacientes}`;
    contenido = (
      <div className="flex flex-col">
        {relevo ? (
          <div data-relevo className="flex flex-col">
            <EquipoRelevo papel="Entrega" equipo={relevo.entrega} />
            <EquipoRelevo papel="Recibe" equipo={relevo.recibe} />
          </div>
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
                : "La entrega se puede recorrer, pero no cerrar: el jefe de servicio configura las guardias en Configuración › Guardias."}
            </Aviso>
          </div>
        )}
        {errorCierre ? (
          <div className="mt-3">
            <Aviso tono="error" titulo="No se cerró" anunciar="urgente">
              {errorCierre}
            </Aviso>
          </div>
        ) : null}
        <GrupoResumen titulo="Lo que se entregó">
          {orden.map((clave, i) => {
            const c = conteo.get(clave) ?? 0;
            return (
              <FilaResumen
                key={clave}
                id={`s-${clave}`}
                clave={`${i + 1}. ${PORTADA_ENTREGA[clave].titulo}`}
                valor={c ? `${c} ${c === 1 ? "paciente" : "pacientes"}` : "Sin pacientes"}
                tono={c ? undefined : "apagado"}
                disabled
              />
            );
          })}
        </GrupoResumen>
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
                    clave={e.cama ?? "Sin cama"}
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
  const pie =
    flujo.actual === RESUMEN ? (
      // Un solo botón: la guardia entrega a la guardia. Sin él en lectura y sin guardias.
      relevo && puedeCerrar ? (
        <BotonPie
          id="f-entregar"
          icono="cheque"
          cargando={cerrando}
          onClick={() => void entregar()}
        >
          Entregar guardia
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
