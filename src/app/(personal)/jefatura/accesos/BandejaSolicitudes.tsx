"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Alerta,
  Avatar,
  Boton,
  ControlSegmentado,
  EnlaceTransicion,
  EstadoVacio,
  Icono,
  Notificacion,
  clases,
  useZona,
} from "@/componentes/ui";
import {
  avisoAlResolver,
  desdeQueVale,
  idsParaTodos,
  noSePuedeAutorizar,
  SEGUNDOS_DESHACER,
  esDeColegiada,
  textoCategoria,
  textoEstadoSolicitud,
  unirNombres,
  type AltaDeResidente,
  type SolicitudBandeja,
  type SolicitudesVistas,
} from "@/lib/acceso/registro";
import { aunNoEntra, type PersonaAcceso } from "@/lib/acceso/accesos-jefatura";
import { rutaFichaPersona } from "@/lib/navegacion/configuracion";
import { haceCuanto } from "@/lib/dominio/censo/antiguedad";
import { aLasSiete, fechaCorta, iniciales, TIPOS_PERSONAL } from "@/lib/dominio/plantilla";
import { diaDeGuardiaEn, fechaEn } from "@/lib/dominio/fechas";
import { congelar, vistoTrasChoque, type Visto } from "@/lib/dominio/guardado";
import { cuandoPaso } from "@/lib/acceso/cuando";
import type { TipoPersonal } from "@/lib/dominio/plantilla";
import {
  autorizarAlResidente,
  autorizarSolicitudes,
  autorizarSolicitudesColegiada,
  rechazarSolicitudes,
  rechazarSolicitudesColegiada,
} from "./acciones-registro";
import { AutorizarResidente } from "./AutorizarResidente";
import { useTarjetaDeChoque } from "../_componentes/useTarjetaDeChoque";
import { noSabemos } from "@/lib/navegacion/acciones";

type Filtro = "" | "residente" | "medico_base" | "colegiada";

interface Pendiente {
  ids: string[];
  accion: "autorizar" | "rechazar";
  texto: string;
  /** A quién se resuelve (o cuántas), para decir qué pasó. */
  nombre: string;
  /** Cómo estaba cada una al tocarla: aunque la lista se refresque, es lo que se comparará. */
  visto: Visto<SolicitudesVistas>;
  /** Un residente se autoriza solo, con su grado, su guardia y su periodo. */
  alta?: AltaDeResidente;
}

const vistas = (xs: readonly SolicitudBandeja[]): Visto<SolicitudesVistas> =>
  congelar(Object.fromEntries(xs.map((s) => [s.id, s.estado])));

/**
 * «Esperan tu autorización» (maqueta acceso-registro.html, pantalla 4), arriba de «Personal».
 * «Autorizar» y «No autorizar» de un toque; al residente, tocando su guardia (o «Asignar después»).
 * «Autorizar a los de base» con confirmación (se salta los posibles duplicados). Durante 5 s se puede deshacer: lo tocado se manda al terminar ese tiempo, al
 * tocar otra cosa o al salir de la página (si se pierde, la solicitud sigue pendiente). Debajo,
 * las no autorizadas de los últimos 30 días.
 */
export function BandejaSolicitudes({
  solicitudes,
  guardias = [],
  servicio,
  generadoEn,
  alError,
  de = "jefatura",
  personas,
}: {
  solicitudes: SolicitudBandeja[];
  /** Las activas del servicio, para dársela al residente. El moderador no la necesita. */
  guardias?: readonly { id: string; nombre: string }[];
  servicio: string;
  generadoEn: string;
  alError: (texto: string) => void;
  /**
   * Quién autoriza: la jefatura (jefe o suplente, su servicio) o el moderador de la colegiada (solo
   * las de la colegiada de su unidad, 1101). Elige las acciones; nunca llega un servicio del cliente.
   */
  de?: "jefatura" | "colegiada";
  /** Las del servicio, para abrir la ficha de quien se parece. El moderador no las tiene. */
  personas?: readonly PersonaAcceso[];
}) {
  const id = useId();
  const zona = useZona();
  const ahora = new Date(generadoEn);
  const hoy = fechaEn(ahora, zona);
  const anio = Number(hoy.slice(0, 4));
  const [filtro, setFiltro] = useState<Filtro>("");
  const [todos, setTodos] = useState(false);
  const [verRechazadas, setVerRechazadas] = useState(false);
  const [enCurso, setEnCurso] = useState<Pendiente | null>(null);
  // Lo ya mandado se oculta mientras la página vuelve a leer la bandeja.
  const [enviadas, setEnviadas] = useState<ReadonlySet<string>>(() => new Set());
  const { abrir: abrirChoque, tarjeta: tarjetaDeChoque } = useTarjetaDeChoque();
  const actual = useRef<Pendiente | null>(null);
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);
  const avisarError = useRef(alError);
  useEffect(() => {
    avisarError.current = alError;
  }, [alError]);

  const pendientes = solicitudes.filter((s) => s.estado === "pendiente" && !enviadas.has(s.id));
  const rechazadas = solicitudes.filter((s) => s.estado === "rechazada" && !enviadas.has(s.id));
  const hayColegiada = pendientes.some((s) => esDeColegiada(s.categoria));
  const visibles = filtro
    ? pendientes.filter((s) =>
        filtro === "colegiada" ? esDeColegiada(s.categoria) : s.categoria === filtro,
      )
    : pendientes;
  const paraTodos = idsParaTodos(visibles, de);
  const nombresTodos = visibles.filter((s) => paraTodos.includes(s.id)).map((s) => s.nombre);
  const aparte = visibles.filter(
    (s) => s.aparte && (de === "colegiada" || s.categoria === "medico_base"),
  );
  const saltadas = aparte.map((s) => s.nombre);

  function mandar(p: Pendiente) {
    const accion =
      de === "colegiada"
        ? p.accion === "autorizar"
          ? autorizarSolicitudesColegiada
          : rechazarSolicitudesColegiada
        : p.accion === "autorizar"
          ? autorizarSolicitudes
          : rechazarSolicitudes;
    const alta = p.alta;
    void (alta ? autorizarAlResidente(p.ids[0]!, alta, p.visto) : accion(p.ids, p.visto)).then(
      (r) => {
        if (r.ok && r.valor >= p.ids.length) return;
        // No todo quedó como se pidió: lo que sigue ahí se vuelve a ver, como está ahora.
        setEnviadas((e) => new Set([...e].filter((id) => !p.ids.includes(id))));
        const aviso = avisoAlResolver(p, r, zona);
        if (aviso) return avisarError.current(aviso);
        const choque = r.ok ? undefined : r.choque;
        if (choque)
          abrirChoque(choque, {
            modo: "elegir",
            titulo: "Alguien ya no la autorizó",
            descripcion: p.nombre,
            escribir: (_, estado) => textoEstadoSolicitud(estado),
            tuyo: "Autorizar",
            textoDejar: "Dejar sin autorizar",
            textoPoner: "Autorizar",
            alPoner: () => {
              setEnviadas((e) => new Set([...e, ...p.ids]));
              mandar({ ...p, visto: vistoTrasChoque(p.visto, choque) });
            },
          });
      },
      (e: unknown) => {
        noSabemos(e);
        avisarError.current(
          "No sabemos si se guardó. Actualiza la página y revísalo antes de repetir.",
        );
      },
    );
  }

  function confirmar() {
    const p = actual.current;
    if (reloj.current) clearTimeout(reloj.current);
    reloj.current = null;
    actual.current = null;
    if (!p) return;
    setEnCurso(null);
    setEnviadas((e) => new Set([...e, ...p.ids]));
    mandar(p);
  }

  function hacer(p: Pendiente) {
    confirmar();
    actual.current = p;
    setEnCurso(p);
    reloj.current = setTimeout(confirmar, SEGUNDOS_DESHACER * 1000);
  }

  function deshacer() {
    if (reloj.current) clearTimeout(reloj.current);
    reloj.current = null;
    actual.current = null;
    setEnCurso(null);
  }

  function autorizar(s: SolicitudBandeja, alta: AltaDeResidente) {
    // Con el reloj de este momento: la página pudo quedarse abierta toda la noche.
    const ya = new Date();
    const guardia = guardias.find((g) => g.id === alta.guardia);
    const desde = desdeQueVale(diaDeGuardiaEn(ya, zona), alta.inicio);
    hacer({
      ids: [s.id],
      accion: "autorizar",
      texto: `${s.nombre}: acceso autorizado; ${guardia ? `entra a la ${guardia.nombre} ${aLasSiete(desde, fechaEn(ya, zona))}` : "queda sin guardia"}`,
      nombre: s.nombre,
      visto: vistas([s]),
      alta,
    });
  }

  // Al salir de la página (o de la pantalla) lo tocado se manda.
  useEffect(() => {
    const salir = () => confirmar();
    window.addEventListener("pagehide", salir);
    return () => {
      window.removeEventListener("pagehide", salir);
      confirmar();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saliendo = new Set(enCurso?.ids ?? []);
  const cuantas = filtro
    ? `(${visibles.length} de ${pendientes.length})`
    : `(${pendientes.length})`;

  return (
    <section
      id="solicitudes"
      aria-labelledby={`${id}-titulo`}
      data-bandeja-solicitudes=""
      className="flex scroll-mt-24 flex-col gap-3 @container"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5">
        <h2
          id={`${id}-titulo`}
          className="px-4 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase"
        >
          Esperan tu autorización {pendientes.length ? <span>{cuantas}</span> : null}
        </h2>
        {paraTodos.length > 1 ? (
          <Boton
            variante="tintado"
            tamano="compacto"
            icono="cheque"
            onClick={() => setTodos(true)}
            data-autorizar-todos=""
          >
            {de === "colegiada" ? "Autorizar a todos" : "Autorizar a los de base"} (
            {paraTodos.length})
          </Boton>
        ) : null}
      </div>
      {pendientes.length && de === "jefatura" ? (
        <ControlSegmentado
          etiqueta="Categoría"
          opciones={[
            { valor: "", etiqueta: "Todas" },
            { valor: "residente", etiqueta: "Residentes" },
            { valor: "medico_base", etiqueta: "De base" },
            ...(hayColegiada ? [{ valor: "colegiada", etiqueta: "Colegiada" }] : []),
          ]}
          valor={filtro}
          alCambiar={(v) => setFiltro(v as Filtro)}
          // Con «Colegiada» son cuatro: en el teléfono, a todo lo ancho y con menos relleno para
          // que ningún texto se corte a 390 px.
          className={clases(
            "max-w-full self-start overflow-x-auto",
            hayColegiada && "max-sm:w-full max-sm:[&_label]:px-1",
          )}
        />
      ) : null}

      <div className="esquina-continua overflow-hidden rounded-grupo bg-superficie">
        {pendientes.length === 0 ? (
          <EstadoVacio
            icono="cheque"
            titulo="Nadie espera autorización"
            descripcion="Cuando alguien pida acceso con tu enlace o tu QR, aparecerá aquí y en el tablero."
            className="py-8"
          />
        ) : visibles.length === 0 ? (
          <p className="px-4 py-4 text-cuerpo text-texto-secundario">Nadie en esta categoría.</p>
        ) : (
          <ul
            role="list"
            aria-label="Solicitudes"
            className="list-none divide-y divide-separador pl-0"
          >
            {visibles.map((s) => (
              <Renglon
                key={s.id}
                s={s}
                personas={personas}
                enUno={s.categoria === "residente" && !s.rotante && guardias.length <= 4}
                controles={
                  s.categoria === "residente" ? (
                    <AutorizarResidente
                      s={s}
                      guardias={guardias}
                      hoy={hoy}
                      bloqueado={saliendo.has(s.id)}
                      alAutorizar={(alta) => autorizar(s, alta)}
                    />
                  ) : null
                }
                detalle={`${categoriaDe(s, servicio)} · ${haceCuanto(s.creadaEn, ahora)}`}
                saliendo={saliendo.has(s.id)}
                anio={anio}
                acciones={
                  <>
                    <Boton
                      variante="gris"
                      tamano="compacto"
                      disabled={saliendo.has(s.id)}
                      onClick={() =>
                        hacer({
                          ids: [s.id],
                          accion: "rechazar",
                          texto: `${s.nombre} no autorizada`,
                          nombre: s.nombre,
                          visto: vistas([s]),
                        })
                      }
                      className="text-texto!"
                    >
                      No autorizar
                    </Boton>
                    {s.categoria === "residente" ? null : (
                      <button
                        type="button"
                        disabled={saliendo.has(s.id) || noSePuedeAutorizar(s)}
                        onClick={() =>
                          hacer({
                            ids: [s.id],
                            accion: "autorizar",
                            texto: `${s.nombre} autorizada`,
                            nombre: s.nombre,
                            visto: vistas([s]),
                          })
                        }
                        aria-label={`Autorizar a ${s.nombre}`}
                        className="relative inline-flex h-9 items-center justify-center rounded-full bg-verde px-3.5 text-subencabezado font-semibold text-sobre-verde transition-transform duration-(--duracion-corta) active:scale-[0.97] disabled:opacity-40 motion-reduce:transition-none"
                      >
                        Autorizar
                      </button>
                    )}
                  </>
                }
              />
            ))}
          </ul>
        )}
      </div>
      {pendientes.length ? (
        <p className="px-4 text-pie text-pretty text-texto-secundario">
          {guardias.length && visibles.some((s) => s.categoria === "residente")
            ? `Al tocar una guardia, el residente queda autorizado y entra a ella ${aLasSiete(desdeQueVale(diaDeGuardiaEn(ahora, zona), null), hoy)}. Si su rotación empieza después, entra ese día. `
            : ""}
          Las solicitudes sin respuesta caducan a los 14 días.
        </p>
      ) : null}

      {rechazadas.length ? (
        <div className="esquina-continua overflow-hidden rounded-grupo bg-superficie">
          <button
            type="button"
            aria-expanded={verRechazadas}
            onClick={() => setVerRechazadas((v) => !v)}
            className="flex min-h-12 w-full items-center gap-2.5 px-4 text-left active:bg-relleno"
          >
            <span className="flex-1 text-cuerpo text-texto">
              No autorizadas ({rechazadas.length})
            </span>
            <span className="text-subencabezado text-texto-secundario">últimos 30 días</span>
            <Icono
              nombre={verRechazadas ? "chevron-arriba" : "chevron-abajo"}
              tamano={16}
              grosor={2.4}
              className="text-texto-terciario"
            />
          </button>
          {verRechazadas ? (
            <>
              <ul
                role="list"
                aria-label="No autorizadas"
                className="list-none divide-y divide-separador pl-0 shadow-[inset_0_0.5px_0_var(--color-separador)]"
              >
                {rechazadas.map((s) => (
                  <Renglon
                    key={s.id}
                    s={s}
                    personas={personas}
                    enUno={s.categoria === "residente" && !s.rotante && guardias.length <= 4}
                    controles={
                      s.categoria === "residente" ? (
                        <AutorizarResidente
                          s={s}
                          guardias={guardias}
                          hoy={hoy}
                          bloqueado={saliendo.has(s.id)}
                          alAutorizar={(alta) => autorizar(s, alta)}
                        />
                      ) : null
                    }
                    detalle={`${categoriaDe(s, servicio)} · no autorizada ${s.resueltaEn ? cuandoPaso(s.resueltaEn, ahora, zona) : ""}`}
                    saliendo={saliendo.has(s.id)}
                    anio={anio}
                    acciones={
                      s.categoria === "residente" ? null : (
                        <Boton
                          variante="tintado"
                          tamano="compacto"
                          disabled={saliendo.has(s.id) || noSePuedeAutorizar(s)}
                          onClick={() =>
                            hacer({
                              ids: [s.id],
                              accion: "autorizar",
                              texto: `${s.nombre} autorizada`,
                              nombre: s.nombre,
                              visto: vistas([s]),
                            })
                          }
                          className="col-span-2"
                        >
                          Autorizar de todos modos
                        </Boton>
                      )
                    }
                  />
                ))}
              </ul>
              <p className="px-4 pt-1 pb-3 text-pie text-texto-secundario">
                Su PIN se borra al no autorizar: si la autorizas, le das un código desde su ficha. A
                los 30 días se limpia también el nombre y desaparecen de aquí.
              </p>
            </>
          ) : null}
        </div>
      ) : null}

      <Alerta
        abierto={todos}
        alCerrar={() => setTodos(false)}
        titulo={`¿Autorizar a ${paraTodos.length} personas?`}
        mensaje={`${unirNombres(nombresTodos, 4)} podrán entrar con su nombre y su PIN.${
          saltadas.length
            ? ` ${unirNombres(saltadas, 3)} no se ${saltadas.length === 1 ? "incluye" : "incluyen"}: ${
                aparte.every((s) => s.parecido)
                  ? `se ${saltadas.length === 1 ? "parece" : "parecen"} a alguien que ya está.`
                  : `${saltadas.length === 1 ? "revísala" : "revísalas"} por separado.`
              }`
            : ""
        }`}
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setTodos(false) },
          {
            etiqueta: "Autorizar",
            alElegir: () => {
              setTodos(false);
              hacer({
                ids: paraTodos,
                accion: "autorizar",
                texto: `${paraTodos.length} personas autorizadas`,
                nombre: `${paraTodos.length} personas`,
                visto: vistas(visibles.filter((s) => paraTodos.includes(s.id))),
              });
            },
          },
        ]}
      />

      <Notificacion
        visible={enCurso !== null}
        alCerrar={confirmar}
        titulo={enCurso?.texto ?? ""}
        icono={enCurso?.accion === "rechazar" ? "cruz" : "cheque"}
        tono={enCurso?.accion === "rechazar" ? "naranja" : "verde"}
        duracion={SEGUNDOS_DESHACER * 1000}
        accion={{ etiqueta: "Deshacer", alElegir: deshacer }}
      />
      {tarjetaDeChoque}
    </section>
  );
}

/** Al residente se le ve el grado en su botón, no dos veces; al médico de base, su matrícula. */
const categoriaDe = (s: SolicitudBandeja, servicio: string) =>
  textoCategoria(s.categoria === "residente" ? { ...s, grado: null } : s, servicio) +
  (s.matricula ? ` · matrícula ${s.matricula}` : "");

/** Por qué no se puede autorizar, si no es por alguien de su lista (eso lo dice «Tiene la matrícula de»). */
const faltaDe = (s: SolicitudBandeja): { titulo: string; texto: string } | null =>
  s.matriculaDe === "otro_servicio"
    ? {
        titulo: "Su matrícula ya es de alguien de otro servicio",
        texto: "Revísala con la persona. Si la escribió mal, no la autorices y que mande otra.",
      }
    : s.categoria === "medico_base" && !s.matricula
      ? {
          titulo: "No trae su matrícula",
          texto: "No la autorices y pídele que mande otra con el enlace.",
        }
      : null;

function Renglon({
  s,
  personas = [],
  detalle,
  saliendo,
  anio,
  acciones,
  controles = null,
  enUno = false,
}: {
  s: SolicitudBandeja;
  personas?: readonly PersonaAcceso[];
  detalle: string;
  saliendo: boolean;
  anio: number;
  acciones: ReactNode;
  /** Lo del residente (grado, periodo y guardia), debajo de su nombre. */
  controles?: ReactNode;
  /** A lo ancho, todo en un renglón (el rotante no cabe: lleva su periodo). */
  enUno?: boolean;
}) {
  const zona = useZona();
  const falta = faltaDe(s);
  const p = falta ? null : s.parecido;
  // Su ficha solo si ese nombre es de una sola persona del servicio.
  const suyas = p && !p.esSolicitud ? personas.filter((x) => x.nombre === p.nombre) : [];
  const el = suyas.length === 1 ? suyas[0]! : null;
  const ruta =
    el && (el.grupo === "residente" || el.grupo === "medico_base")
      ? rutaFichaPersona(el.grupo, el.id)
      : null;
  const grupo = p?.tipo ? (TIPOS_PERSONAL[p.tipo as TipoPersonal] ?? null) : null;
  const desde = p?.desde ? fechaCorta(fechaEn(new Date(p.desde), zona), anio) : null;
  return (
    <li
      data-solicitud={s.id}
      className={clases(
        "grid grid-cols-[36px_minmax(0,1fr)] items-center gap-x-3 gap-y-1 px-4 py-3 transition-opacity duration-(--duracion-media) motion-reduce:transition-none @[640px]:grid-cols-[36px_minmax(0,1fr)_auto]",
        enUno && "@[900px]:grid-cols-[36px_minmax(0,1fr)_auto_auto]",
        saliendo && "opacity-45",
      )}
    >
      <Avatar texto={iniciales(s.nombre)} semilla={s.id} tamano="chico" />
      <span className="flex min-w-0 flex-col">
        <b className="text-cuerpo font-semibold text-texto [overflow-wrap:anywhere]">{s.nombre}</b>
        <small className="text-subencabezado text-texto-secundario [overflow-wrap:anywhere]">
          {detalle}
        </small>
      </span>
      <span
        className={clases(
          "col-span-2 grid grid-cols-2 gap-2 pt-1.5 @[640px]:col-span-1 @[640px]:flex @[640px]:pt-0",
          saliendo && "invisible",
        )}
      >
        {acciones}
      </span>
      {controles ? (
        <span
          className={clases(
            "col-span-2 pt-1.5 @[640px]:col-start-2 @[640px]:col-end-4",
            enUno && "@[900px]:col-start-4 @[900px]:col-end-5 @[900px]:pt-0",
            saliendo && "invisible",
          )}
        >
          {controles}
        </span>
      ) : null}
      {p ? (
        <span className="col-span-2 mt-1 @[640px]:col-start-2 @[640px]:-col-end-1" data-parecido="">
          <span className="flex items-start gap-2.5 rounded-[12px] bg-naranja-suave px-3 py-2.5 text-subencabezado text-pretty text-naranja-texto">
            <Icono nombre="atencion" tamano={18} grosor={2} className="mt-px shrink-0" />
            <span className="min-w-0">
              <b className="block font-semibold">
                {s.matriculaDe ? "Tiene la matrícula de" : "Se parece a"} {p.nombre}
              </b>
              {p.esSolicitud
                ? "Otra solicitud que espera. Puede ser la misma persona dos veces."
                : `${[grupo, desde ? `en el servicio desde el ${desde}` : null].filter(Boolean).join(" · ")}. ${
                    s.matriculaDe === "baja"
                      ? "Está de baja. Si es la misma persona, no la autorices: reactívala en su ficha."
                      : el?.fuera !== undefined
                        ? "Es suplente de fuera. Si es la misma persona, no la autorices: abre su ficha y ponle turno. Queda como médico de base con su historial."
                        : aunNoEntra(el)
                          ? "Ya está en la lista y aún no entra. Si es la misma persona, no la autorices: mándale otro código y conserva su lugar."
                          : "Si es la misma persona y olvidó su PIN, no la autorices: restablece su PIN."
                  }${s.matriculaDe ? " Si es otra, escribió mal su matrícula: que mande otra solicitud." : ""}`}
              {ruta ? (
                <EnlaceTransicion
                  href={ruta}
                  className="mt-0.5 flex min-h-11 w-fit items-center font-semibold underline underline-offset-2"
                >
                  Abrir su ficha
                </EnlaceTransicion>
              ) : null}
            </span>
          </span>
        </span>
      ) : falta ? (
        <span className="col-span-2 mt-1 @[640px]:col-start-2 @[640px]:-col-end-1" data-falta="">
          <span className="flex items-start gap-2.5 rounded-[12px] bg-naranja-suave px-3 py-2.5 text-subencabezado text-pretty text-naranja-texto">
            <Icono nombre="atencion" tamano={18} grosor={2} className="mt-px shrink-0" />
            <span className="min-w-0">
              <b className="block font-semibold">{falta.titulo}</b>
              {falta.texto}
            </span>
          </span>
        </span>
      ) : s.aparte ? (
        <span className="col-span-2 mt-1 @[640px]:col-start-2 @[640px]:-col-end-1" data-aparte="">
          <span className="flex items-start gap-2.5 rounded-[12px] bg-relleno px-3 py-2.5 text-subencabezado text-pretty text-texto">
            <Icono nombre="info" tamano={18} grosor={2} className="mt-px shrink-0" />
            <b className="min-w-0 font-semibold">Revísala por separado</b>
          </span>
        </span>
      ) : null}
    </li>
  );
}
