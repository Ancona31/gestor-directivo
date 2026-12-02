"use client";

/**
 * Entrega de guardia (maqueta de salidas v2, decisión del 29-nov): embudo de orden fijo. Cada
 * sección abre con su portada (ícono, "Ingresos de la guardia · 4", para qué sirve y las camas)
 * y luego un paciente por pantalla en una tarjeta que se lee en voz alta. Un solo botón grande,
 * "Siguiente"; "‹" regresa. Al final, la entrega es de guardia a guardia (decisión del dueño,
 * 1 dic): "Guardia A entrega a Guardia B" según la rotación (no se elige a nadie ni se corrige),
 * con los integrantes en una franja de iniciales que se despliega (ronda del 2 dic, punto 30), y
 * UN botón, "Entregar guardia", que la cierra y la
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
  Aviso,
  BotonPie,
  clasesBoton,
  CuadroIcono,
  EmbudoGuiado,
  FilaResumen,
  GrupoResumen,
  ListaPortada,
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
  fueraSinCama,
  lugarEspera,
  tiempoEsperaDe,
  UMBRAL_FUERA_FABRICA,
  diaYHora,
  horaEgresoReal,
  marcaEgreso,
  textoTipoEgreso,
  type EgresosDeHoy,
  type EntregaDeGuardiaCrudo,
  type SeccionEntrega,
} from "@/lib/dominio/censo";
import { entregarGuardiaAccion } from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import type { EstadoEntrega, RelevoDeLaEntrega } from "@/lib/datos/guardias";
import { concentradoDePendientes, corteDeLaEntrega } from "@/lib/dominio/entrega";
import { fechaHoraCorta, lineaDeEntrega } from "@/lib/dominio/tablero";
import { ConcentradoPendientes } from "./ConcentradoPendientes";
import { FranjaGuardias } from "./FranjaGuardias";
import { Hecho } from "./Hecho";
import { TarjetaEntrega } from "./TarjetaEntrega";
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

/** Pantalla del concentrado de pendientes, antes de la revisión final (punto 28). */
const CONCENTRADO = "c_pendientes";

const RUTA_GUARDIAS = "/jefatura/guardias";

/** "Guardia A → Guardia B · 1 dic 07:12 · 24 pacientes": lo que dice "Hecho" al cerrar. */
const lineaEntregaCerrada = (c: {
  entrega: string | null;
  recibe: string | null;
  en: string;
  pacientes: number;
}) => `${lineaDeEntrega(c)} · ${c.pacientes} ${c.pacientes === 1 ? "paciente" : "pacientes"}`;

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
  const ahora = useMemo(() => new Date(entrega.generado_en), [entrega.generado_en]);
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
        ...pantallas.map((p) => p.id),
        // Sin pendientes no hay concentrado que leer: la revisión final dice «Ninguno».
        ...(concentrado.total ? [CONCENTRADO] : []),
        RESUMEN,
      ],
    }),
    [pantallas, concentrado.total],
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
  // D7: la hora de corte y lo que falta, a la vista desde la primera pantalla. El reloj es el del
  // aparato (como el acceso, punto 3); lo que diga la base (vencida) manda. Al pasar el corte con
  // la pantalla abierta, se avisa en ese momento y se piden datos frescos (el botón se va).
  const limite = estado?.limite ?? null;
  const horaCorte = limite ? fechaHoraCorta(limite).slice(-5) : "";
  const [reloj, setReloj] = useState<number | null>(null);
  const [vencioAqui, setVencioAqui] = useState(false);
  const vigilarCorte = !!relevo && !!estado && !yaCerrada && !estado.vencida && !!limite;
  useEffect(() => {
    if (!vigilarCorte || !limite) return;
    const fin = Date.parse(limite);
    const marcar = () => {
      const t = Date.now();
      setReloj(t);
      if (t >= fin) {
        setVencioAqui(true);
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
  const avisoCorte = corte?.vencida ? (
    <div className="mb-3" data-aviso-corte="">
      <Aviso tono="atencion" titulo={`Ya pasó la hora de corte (${horaCorte})`} anunciar="urgente">
        Esta entrega ya no se puede cerrar: puedes recorrerla para leerla.
      </Aviso>
    </div>
  ) : null;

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
      <TarjetaEntrega
        p={p}
        parrafos={parrafosEntrega(p, actual.seccion)}
        ahora={ahora}
        umbralFuera={umbralFuera}
        esJefe={esJefe}
      />
    );
    posicion = {
      texto: donde,
      textoFaltan: "",
      fraccion: pantallas.length ? indice / pantallas.length : 0,
    };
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
    // Una sola por relevo y hasta la hora de corte (0219): lo dice la base en app.estado_entrega.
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
        : estado?.vencida || vencioAqui
          ? `No se entregó: se podía cerrar hasta las ${horaCorte || "09:00"} · le tocaba a la Guardia ${cierraRecibe ? relevo.recibe.guardia : relevo.entrega.guardia}`
          : puedeCerrar
            ? cierraRecibe
              ? `Nadie de la Guardia ${relevo.entrega.guardia} estuvo: la cierra la Guardia ${relevo.recibe.guardia} y queda anotado · ${pacientes}`
              : `Entrega toda la guardia${horaCorte ? `, hasta las ${horaCorte}` : ""} · ${pacientes}`
            : `La cierra la Guardia ${cierraRecibe ? relevo.recibe.guardia : relevo.entrega.guardia} · ${pacientes}`;
    contenido = (
      <div className="flex flex-col">
        {relevo ? (
          // Quién entrega y quién recibe: una franja con iniciales que se despliega (punto 30).
          <FranjaGuardias entrega={relevo.entrega} recibe={relevo.recibe} />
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
  // D7: «Corte 09:00 · quedan 40 min» arriba a la derecha, discreto, en cada pantalla de quien la
  // cierra; y si el corte ya pasó, el aviso antes del primer paciente (y donde pase).
  if (flujo.actual !== RESUMEN && corte && (puedeCerrar || corte.vencida))
    posicion = { ...posicion, textoFaltan: corte.texto };
  if (flujo.actual !== RESUMEN && avisoCorte && (indice === 0 || vencioAqui))
    contenido = (
      <>
        {avisoCorte}
        {contenido}
      </>
    );
  const pie =
    flujo.actual === RESUMEN ? (
      // Un solo botón: la guardia entrega a la guardia. Sin él en lectura y sin guardias.
      relevo && puedeCerrar && !corte?.vencida ? (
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
