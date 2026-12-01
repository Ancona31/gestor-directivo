"use client";

/**
 * Entrega de guardia (maqueta de salidas v2, decisión del 29-nov): embudo de orden fijo. Cada
 * sección abre con su portada (ícono, "Ingresos de la guardia · 4", para qué sirve y las camas)
 * y luego un paciente por pantalla en una tarjeta que se lee en voz alta. Un solo botón grande,
 * "Siguiente"; "‹" regresa. Al final, "¿Quién recibe la guardia?": quien entrega toca a quien
 * recibe en la lista del personal y ese toque cierra la entrega y la deja registrada (entrevista 3),
 * con el resumen por secciones debajo.
 */
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertaEnLinea,
  Aviso,
  BotonPie,
  CuadroIcono,
  EmbudoGuiado,
  FilaResumen,
  GrupoOpcionesEmbudo,
  Icono,
  GrupoResumen,
  ListaPortada,
  OpcionEmbudo,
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
  tiempoEspera,
  textoFuera,
  textoHistorialSalida,
  UMBRAL_FUERA_FABRICA,
  type EntregaDeGuardiaCrudo,
  type SeccionEntrega,
} from "@/lib/dominio/censo";
import { CLASE_TEXTO_CAMA_AJENA } from "@/app/(personal)/_piso/piezas";
import { registrarEntregaAccion } from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import { TiraEstudios } from "./montaje-estudios";
import { Hecho } from "./Hecho";
import { PORTADA_ENTREGA, RESUMEN, parrafosEntrega } from "./flujo-salidas";

type Paciente = EntregaDeGuardiaCrudo["secciones"][number]["pacientes"][number];

/** Alguien del personal activo del servicio que puede recibir la guardia. */
export interface PersonaQueRecibe {
  id: string;
  nombre: string;
  tipo: string | null;
  /** "R2 · Guardia A" (residentes). */
  detalle?: string | null;
}

/**
 * Propuesta del rol de guardias (app.guardia_en, 0174): qué guardia entrega y cuál recibe en el
 * relevo de las 07:00 más cercano, y los residentes presentes de la que recibe.
 */
export interface RelevoPropuesto {
  entrega: string | null;
  recibe: string | null;
  /** Ids de los residentes presentes de la guardia que recibe (quien falta no se propone). */
  propuestos: string[];
}

const ETIQUETA_TIPO: Record<string, string> = {
  residente: "Residente",
  medico_base: "Médico de base",
  jefe: "Jefe de servicio",
};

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

const horaAhora = () =>
  new Date().toLocaleTimeString("es-MX", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "America/Merida",
  });

export function EntregaGuardia({
  entrega,
  quien,
  personal,
  relevo = null,
}: {
  entrega: EntregaDeGuardiaCrudo;
  quien: string;
  /** A quién se puede entregar (sin quien entrega). */
  personal: PersonaQueRecibe[];
  /** Propuesta según el rol de guardias; corregible de un toque (cualquiera de la lista). */
  relevo?: RelevoPropuesto | null;
}) {
  const router = useRouter();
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
  const [cerrada, setCerrada] = useState<{ hora: string; recibe: string | null } | null>(null);
  const [cerrando, setCerrando] = useState<string | null>(null);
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
  const salir = () => {
    if (window.history.length > 1) router.back();
    else router.replace("/hoy");
  };

  if (cerrada)
    return (
      <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col">
        <Hecho
          titulo="Entrega cerrada"
          detalle={[
            `${total} ${total === 1 ? "paciente" : "pacientes"}`,
            cerrada.recibe ? `la recibe ${cerrada.recibe}` : null,
            cerrada.hora,
          ]
            .filter(Boolean)
            .join(" · ")}
          icono="cheque"
          color="verde"
          deshacer={{
            etiqueta: "Volver a la entrega",
            hacer: async () => {
              clave.current = crypto.randomUUID();
              setCerrada(null);
              setAbierto(true);
              return null;
            },
          }}
          alTerminar={() => router.replace("/hoy")}
        />
      </main>
    );

  async function cerrarCon(x: PersonaQueRecibe) {
    if (cerrando) return;
    setCerrando(x.id);
    setErrorCierre(null);
    const r = await registrarEntregaAccion(
      x.id,
      clave.current,
      total,
      Object.fromEntries(conteo),
    ).catch(() => null);
    setCerrando(null);
    if (r?.ok) setCerrada({ hora: horaAhora(), recibe: x.nombre });
    else setErrorCierre(r?.error ?? "No hubo conexión. Toca de nuevo a quien recibe.");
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
            `${camaAjena(p) ? `${p.cama ?? "Sin cama"} (otro servicio)` : (p.cama ?? (p.espera_cama ? `${lugarEspera(p.espera_cama)} · ${tiempoEspera(p.espera_cama.desde)}` : "En espera"))} · ${p.paciente.nombre}${p.fuera ? (fueraSinCama(p) ? " · fuera de la unidad · cama liberada" : " · fuera de la unidad") : ""}`,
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
                // Esperando cama (0182): dónde y cuánto lleva; pasado el umbral, tono de atención.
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
                      {tiempoEspera(p.espera_cama.desde)}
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
    seccion = "Último paso";
    pregunta = personal.length ? "¿Quién recibe la guardia?" : "Entrega completa";
    const relevoTexto =
      relevo?.entrega && relevo.recibe
        ? `Guardia ${relevo.entrega} entrega a Guardia ${relevo.recibe}`
        : null;
    ayuda = personal.length
      ? `${relevoTexto ? `${relevoTexto} · ` : ""}Toca a quien recibe: con eso se cierra y queda registrado · ${total} ${total === 1 ? "paciente" : "pacientes"}`
      : `Todo el servicio · ${total} ${total === 1 ? "paciente" : "pacientes"}`;
    const propuestos = relevo ? personal.filter((x) => relevo.propuestos.includes(x.id)) : [];
    const otros = personal.filter((x) => !propuestos.includes(x));
    const opcion = (x: PersonaQueRecibe, propuesto: boolean) => (
      <OpcionEmbudo
        key={x.id}
        id={`o-recibe-${x.id}`}
        tamano="chica"
        icono="persona"
        color={propuesto ? "verde" : "gris"}
        titulo={x.nombre}
        descripcion={
          [x.tipo ? ETIQUETA_TIPO[x.tipo] : null, x.detalle].filter(Boolean).join(" · ") ||
          undefined
        }
        seleccionada={cerrando === x.id}
        disabled={cerrando !== null}
        onClick={() => void cerrarCon(x)}
      />
    );
    contenido = (
      <div className="flex flex-col">
        {propuestos.length ? (
          <div data-propuesta-relevo className="mb-4">
            <GrupoOpcionesEmbudo titulo={`Recibe la Guardia ${relevo?.recibe} (según el rol)`}>
              {propuestos.map((x) => opcion(x, true))}
            </GrupoOpcionesEmbudo>
          </div>
        ) : null}
        {otros.length ? (
          <GrupoOpcionesEmbudo
            titulo={propuestos.length ? "Otra persona" : undefined}
            etiqueta="Quién recibe la guardia"
          >
            {otros.map((x) => opcion(x, false))}
          </GrupoOpcionesEmbudo>
        ) : null}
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
        <p className="mx-1.5 mt-4 text-pie text-texto-secundario">
          Las eventualidades de la guardia se dicen de palabra; no van aquí. Entrega de {quien}.
        </p>
      </div>
    );
    posicion = { texto: "Revisión final", textoFaltan: "", fraccion: 1 };
  }
  const pie =
    flujo.actual === RESUMEN ? (
      // Con personal, el toque en quien recibe cierra; sin lista (no debería pasar) se cierra igual.
      personal.length ? undefined : (
        <BotonPie
          id="f-confirm"
          icono="cheque"
          onClick={() => setCerrada({ hora: horaAhora(), recibe: null })}
        >
          Cerrar entrega
        </BotonPie>
      )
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
