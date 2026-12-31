"use client";

import { useMemo, useState, type KeyboardEvent } from "react";
import {
  Alerta,
  Boton,
  BurbujaIcono,
  EstadoVacio,
  Hoja,
  Icono,
  Interruptor,
  useZona,
} from "@/componentes/ui";
import {
  CambiarTambienElEnlace,
  comoQuedoElEnlace,
  enlaceAlQuitar,
  type EnlaceAlQuitar,
} from "@/componentes/quirofano/mesa/oficial/CambiarTambienElEnlace";
import {
  avisoAlQuitar,
  envioDe,
  estadoCanal,
  faltantes,
  FILTROS_PAPEL,
  filtrarPersonas,
  iniciales,
  leerListaPegada,
  NOMBRE_PAPEL,
  recibePorCorreo,
  recibePorTelegram,
  resumenPersonas,
  textoAcceso,
  textoEnvio,
  type Directorio,
  type FiltroPapel,
  type PersonaColegiada,
  type ServicioDirectorio,
} from "@/lib/dominio/quirofano/colegiada-personas";
import { noSabemosSi } from "@/lib/dominio/quirofano/mesa/textos";
import { fallaDeAccion, fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  agregarPersonasAccion,
  guardarPersonaAccion,
  leerDirectorioAccion,
  quitarPersonaAccion,
  type CambiosPersona,
  type HojaDeCodigos,
  type PersonaNueva,
} from "@/lib/servidor/quirofano/personas-colegiada";
import { cerrarEquiposColegiada, quitarEsperaColegiada } from "@/lib/servidor/colegiada";
import { CambiarTelefono } from "../../../_acceso/CambiarTelefono";
import { ImprimirHojaCodigos, type DatosHoja, type TiraCodigo } from "../../../_acceso/HojaCodigos";
import { MandarCodigo } from "../../../_acceso/MandarCodigo";
import { useChoque } from "@/componentes/quirofano/useChoque";
import { useAMedias } from "@/componentes/quirofano/useAMedias";
import type { DatoCambiado, Visto } from "@/lib/dominio/guardado";
import {
  cambiosDePersona,
  ESCRITOS_PERSONA,
  sinElTocado,
  textosDePersona,
  vistoDePersona,
  type EscritoPersona,
  type PersonaVista,
} from "@/lib/dominio/quirofano/choque-persona";
import { useAviso, type DatosAviso } from "./estado";
import { Abreviatura, Pie, Segmentos, Titulo, estiloServicio } from "./Piezas";
import "./personas.css";
import { soloLeer } from "@/lib/navegacion/fila";

/**
 * Personas de la colegiada (E4C; especificación §6.6 «Personas»; maqueta quirofano-colegiada.html,
 * `cfgPersonas`, opción A que eligió Ángel): UN solo panel, una sola lista. A la izquierda la lista
 * ANGOSTA (buscador, filtros por servicio y papel, iconos de por dónde recibe el enlace y del
 * acceso); a la derecha el editor ANCHO de la persona elegida. En teléfono, tocar una persona abre
 * su pantalla con «Atrás». Arriba el resumen. Cada dato se guarda al soltarlo.
 *
 * Consume Acceso sin tocarlo: el alta y sus códigos (la hoja de códigos y «Dar código» son sus
 * piezas), el nombre y el grupo, y las tres acciones que tenía su lista de /colegiada: cambiar el
 * teléfono (`CambiarTelefono`), cerrar sus equipos y quitar la espera del PIN (sus acciones de
 * servidor, con las mismas reglas: la base comprueba al moderador). Los moderadores se nombran en
 * la pantalla de Acceso.
 */
export function PanelPersonas({
  inicial,
  hoja,
  telegram,
  editable,
}: {
  inicial: Directorio;
  /** Datos de la hoja de códigos (hospital, dirección fija). */
  hoja: DatosHoja;
  /** ¿Está configurado el envío de códigos por Telegram? */
  telegram: boolean;
  /** Solo el moderador cambia algo (la base lo vuelve a comprobar). */
  editable: boolean;
}) {
  const [dir, setDir] = useState(inicial);
  // Si la página se vuelve a leer (p. ej. el moderador autorizó una solicitud en la bandeja de
  // arriba y la acción hizo `refresh()`), la lista toma el directorio nuevo sin recargar a mano.
  const [leido, setLeido] = useState(inicial);
  if (inicial !== leido) {
    setLeido(inicial);
    setDir(inicial);
  }
  const { avisar, aviso } = useAviso();
  const choque = useChoque(useZona());
  const [q, setQ] = useState("");
  const [fsv, setFsv] = useState("");
  const [fpa, setFpa] = useState<FiltroPapel>("");
  const [elegida, setElegida] = useState<string | null>(inicial.personas[0]?.personalId ?? null);
  const [vista, setVista] = useState<"lista" | "persona">("lista");
  const [agregar, setAgregar] = useState<"una" | "varias" | null>(null);
  const [quitar, setQuitar] = useState<(EnlaceAlQuitar & { p: PersonaColegiada }) | null>(null);
  const zona = useZona();
  const [codigo, setCodigo] = useState<PersonaColegiada | null>(null);
  const [telefono, setTelefono] = useState<PersonaColegiada | null>(null);
  const [cerrar, setCerrar] = useState<PersonaColegiada | null>(null);
  const [tiras, setTiras] = useState<TiraCodigo[] | null>(null);
  // La hoja se cierra animada con sus tiras: se olvidan después (como en Acceso).
  const [hojaAbierta, setHojaAbierta] = useState(false);
  function abrirHoja(t: TiraCodigo[]) {
    setTiras(t);
    setHojaAbierta(t.length > 0);
  }
  const [ocupado, setOcupado] = useState(false);

  const porId = useMemo(() => new Map(dir.servicios.map((s) => [s.id, s])), [dir.servicios]);
  const lista = filtrarPersonas(dir.personas, dir.servicios, q, fsv, fpa);
  const persona =
    dir.personas.find((p) => p.personalId === elegida) ?? lista[0] ?? dir.personas[0] ?? null;
  const resumen = resumenPersonas(dir.personas);
  const conGente = dir.servicios.filter((s) =>
    dir.personas.some((p) => p.servicioHospitalId === s.id),
  );

  async function recargar() {
    const d = await soloLeer(leerDirectorioAccion).catch(fallaDeAccionCallada);
    if (d) setDir(d);
    return d;
  }

  async function pedirQuitar(p: PersonaColegiada) {
    setOcupado(true);
    const enlace = await enlaceAlQuitar();
    setOcupado(false);
    setQuitar({ p, ...enlace });
  }

  /** Quita y, si se pidió, cambia el enlace en el mismo guardado; dice cómo quedaron los dos. */
  async function quitarA({ p, enlace, cambiar }: NonNullable<typeof quitar>) {
    setQuitar(null);
    setOcupado(true);
    const visto = cambiar ? enlace : null;
    const r = await quitarPersonaAccion(p.personalId, visto).catch(fallaDeAccionCallada);
    const d = await recargar();
    // Sin respuesta, pero ya no está: sí se quitó.
    const sinRespuesta = !r && d && !d.personas.some((x) => x.personalId === p.personalId);
    if (!r?.ok && !sinRespuesta) {
      setOcupado(false);
      avisar({ titulo: r?.error ?? noSabemosSi("se quitó"), tono: "rojo" });
      return;
    }
    // Quitada de antes, o sin respuesta: el enlace se mira para decir cómo está.
    const texto = visto && (await comoQuedoElEnlace(visto, r?.ok ? r.enlace : null, zona));
    setOcupado(false);
    setVista("lista");
    setElegida(null);
    avisar(avisoAlQuitar(p.nombre, r?.ok ? r.yaQuitada : null, texto, zona));
  }

  function abrir(id: string) {
    setElegida(id);
    setVista("persona");
  }

  function mover(e: KeyboardEvent, i: number) {
    const otra = e.key === "ArrowDown" ? lista[i + 1] : e.key === "ArrowUp" ? lista[i - 1] : null;
    if (!otra) return;
    e.preventDefault();
    setElegida(otra.personalId);
    document.getElementById(`pe-${otra.personalId}`)?.focus();
  }

  /** Una acción de Acceso sobre la persona (cerrar equipos, quitar espera): avisa y recarga. */
  function deAcceso(
    accion: () => Promise<{ ok: true } | { ok: false; error: string }>,
    bien: string,
  ) {
    setOcupado(true);
    void (async () => {
      const r = await accion().catch(fallaDeAccion);
      setOcupado(false);
      if (!r) return;
      if (!r.ok) return avisar({ titulo: r.error, tono: "rojo" });
      avisar({ titulo: bien });
      await recargar();
    })();
  }

  function hojaDe(h: HojaDeCodigos[], nuevas: PersonaNueva[]): TiraCodigo[] {
    return h.map((x) => {
      const n = nuevas.find((y) => y.nombre === x.nombre);
      const s = n ? porId.get(n.servicioHospitalId) : null;
      return {
        persona: x.personaId,
        nombre: x.nombre,
        grupo: "Colegiada",
        linea: `Colegiada${s ? ` · ${s.nombre}` : ""}`,
        codigo: x.codigo,
        venceEn: x.venceEn,
      };
    });
  }

  async function darDeAlta(nuevas: PersonaNueva[]): Promise<string | null> {
    const r = await agregarPersonasAccion(nuevas).catch(fallaDeAccion);
    if (!r) return "No se pudo. Vuelve a intentarlo.";
    if (!r.ok) return r.error;
    await recargar();
    setAgregar(null);
    setQ("");
    setFsv("");
    setFpa("");
    if (r.hoja[0]) {
      setElegida(r.hoja[0].personaId);
      setVista("persona");
    }
    avisar({
      titulo:
        nuevas.length === 1
          ? `Se agregó a ${nuevas[0].nombre}.`
          : `Se agregaron ${r.hoja.length} personas.`,
      mensaje: "Imprime su código para que entre la primera vez.",
    });
    if (r.hoja.length) abrirHoja(hojaDe(r.hoja, nuevas));
    return null;
  }

  return (
    <>
      {aviso}
      {choque.tarjeta}
      <Resumen
        r={resumen}
        alFaltantes={() => {
          setFpa("falta_dato");
          setVista("lista");
        }}
      />
      <div className="cq-salas-envoltura">
        <div className="cq-salas pe" data-vista={persona && vista === "persona" ? "sala" : "lista"}>
          <nav className="cq-lista pe-lista" aria-label="Personas de la colegiada">
            <div className="pe-cab">
              <label className="pe-buscar">
                <Icono nombre="lupa" tamano={16} />
                <input
                  type="search"
                  value={q}
                  placeholder="Buscar nombre, cargo o servicio"
                  aria-label="Buscar persona"
                  autoComplete="off"
                  onChange={(e) => setQ(e.target.value)}
                />
              </label>
              <div className="pe-filtros">
                <select
                  className="cq-campo"
                  aria-label="Filtrar por servicio"
                  value={fsv}
                  onChange={(e) => setFsv(e.target.value)}
                >
                  <option value="">Servicio</option>
                  {conGente.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.abreviatura} · {s.nombre}
                    </option>
                  ))}
                </select>
                <select
                  className="cq-campo"
                  aria-label="Filtrar por papel"
                  value={fpa}
                  onChange={(e) => setFpa(e.target.value as FiltroPapel)}
                >
                  {FILTROS_PAPEL.map((f) => (
                    <option key={f.valor} value={f.valor}>
                      {f.valor ? f.texto : "Papel"}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="cq-lista-h">
              <span>
                {lista.length === dir.personas.length
                  ? `${dir.personas.length} ${plural(dir.personas.length, "persona", "personas")}`
                  : `${lista.length} de ${dir.personas.length}`}
              </span>
              <span>Enlace · acceso</span>
            </div>
            <div className="pe-sc">
              {lista.length ? (
                lista.map((p, i) => (
                  <Renglon
                    key={p.personalId}
                    p={p}
                    servicio={p.servicioHospitalId ? porId.get(p.servicioHospitalId) : undefined}
                    actual={p.personalId === persona?.personalId}
                    alAbrir={() => abrir(p.personalId)}
                    alTecla={(e) => mover(e, i)}
                  />
                ))
              ) : (
                <p className="pe-vacio">Nadie coincide con la búsqueda.</p>
              )}
            </div>
            {editable ? (
              <>
                <button
                  type="button"
                  className="cq-agregar"
                  disabled={ocupado}
                  onClick={() => setAgregar("una")}
                >
                  <Icono nombre="persona-mas" tamano={16} />
                  Agregar persona
                </button>
                <button
                  type="button"
                  className="cq-agregar"
                  disabled={ocupado}
                  onClick={() => setAgregar("varias")}
                >
                  <Icono nombre="lista" tamano={16} />
                  Agregar varias pegando una lista
                </button>
              </>
            ) : null}
          </nav>
          {persona ? (
            <Editor
              key={persona.personalId}
              p={persona}
              servicios={dir.servicios}
              editable={editable && !ocupado}
              sinPisar={choque.guardar}
              avisar={avisar}
              recargar={recargar}
              alGuardada={(p) =>
                setDir((d) => ({
                  ...d,
                  personas: d.personas.map((x) => (x.personalId === p.personalId ? p : x)),
                }))
              }
              alOcupar={setOcupado}
              alAtras={() => setVista("lista")}
              alCodigo={() => setCodigo(persona)}
              alTelefono={() => setTelefono(persona)}
              alCerrarEquipos={() => setCerrar(persona)}
              alQuitarEspera={() => {
                const id = persona.personalId;
                deAcceso(() => quitarEsperaColegiada(id), "Ya puede volver a intentar con su PIN.");
              }}
              alQuitar={() => void pedirQuitar(persona)}
            />
          ) : (
            <div className="cq-editor">
              <EstadoVacio
                icono="personas"
                titulo="Aún no hay personas"
                descripcion="Agrega a los médicos que programan y a quienes asisten a la junta."
              />
            </div>
          )}
        </div>
      </div>

      <AgregarUna
        abierta={agregar === "una"}
        servicios={dir.servicios}
        alCerrar={() => setAgregar(null)}
        alAgregar={(n) => darDeAlta([n])}
      />
      <AgregarVarias
        abierta={agregar === "varias"}
        servicios={dir.servicios}
        existentes={dir.personas}
        alCerrar={() => setAgregar(null)}
        alAgregar={darDeAlta}
      />

      <Alerta
        abierto={quitar !== null}
        alCerrar={() => setQuitar(null)}
        icono="persona"
        tonoIcono="rojo"
        titulo={quitar ? `¿Quitar a ${quitar.p.nombre}?` : ""}
        mensaje={
          <>
            Ya no puede entrar a la colegiada. Lo que hizo queda en el historial.
            <CambiarTambienElEnlace
              de={quitar}
              alCambiar={(cambiar) => setQuitar((q) => q && { ...q, cambiar })}
            />
          </>
        }
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setQuitar(null) },
          {
            etiqueta: "Quitar",
            estilo: "destructiva",
            alElegir: () => {
              if (quitar) void quitarA(quitar);
            },
          },
        ]}
      />

      {/* «Dar código»: la pieza de Acceso (código de alta o de PIN nuevo con la huella). */}
      <Hoja
        abierto={codigo !== null}
        alCerrar={() => setCodigo(null)}
        titulo={codigo?.nombre ?? ""}
        tituloLargo
        tamano="mediano"
      >
        {codigo ? (
          <MandarCodigo
            key={codigo.personalId}
            persona={{
              id: codigo.personalId,
              nombre: codigo.nombre,
              telefonoTapado: codigo.acceso?.telefonoTapado ?? null,
            }}
            tipo={codigo.acceso?.tienePin ? "pin" : "alta"}
            telegram={telegram}
            alCerrar={() => {
              setCodigo(null);
              void recargar();
            }}
            alCancelar={() => setCodigo(null)}
            alAviso={(t) => avisar({ titulo: t })}
            alImprimir={(c, venceEn) => {
              const p = codigo;
              setCodigo(null);
              const s = p.servicioHospitalId ? porId.get(p.servicioHospitalId) : null;
              abrirHoja([
                {
                  persona: p.personalId,
                  nombre: p.nombre,
                  grupo: "Colegiada",
                  linea: `Colegiada${s ? ` · ${s.nombre}` : ""}`,
                  codigo: c,
                  venceEn,
                },
              ]);
              void recargar();
            }}
          />
        ) : null}
      </Hoja>

      {/* «Teléfono»: la pieza de Acceso (número completo solo aquí; guardar o quitar). */}
      <Hoja
        abierto={telefono !== null}
        alCerrar={() => setTelefono(null)}
        titulo={telefono?.nombre ?? ""}
        tituloLargo
        tamano="mediano"
      >
        {telefono ? (
          <CambiarTelefono
            key={telefono.personalId}
            persona={{ id: telefono.personalId, nombre: telefono.nombre }}
            tieneTelefono={Boolean(telefono.acceso?.telefonoTapado)}
            alCancelar={() => setTelefono(null)}
            alAviso={(t) => avisar({ titulo: t })}
            alGuardado={() => {
              setTelefono(null);
              void recargar();
            }}
          />
        ) : null}
      </Hoja>

      <Alerta
        abierto={cerrar !== null}
        alCerrar={() => setCerrar(null)}
        icono="salir"
        tonoIcono="rojo"
        titulo={cerrar ? `¿Cerrar los equipos de ${cerrar.nombre}?` : ""}
        mensaje="Tendrá que volver a entrar. Su PIN sigue sirviendo."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setCerrar(null) },
          {
            etiqueta: "Cerrar equipos",
            estilo: "destructiva",
            alElegir: () => {
              const p = cerrar;
              setCerrar(null);
              if (!p) return;
              deAcceso(
                () => cerrarEquiposColegiada(p.personalId),
                "Sus equipos se cerraron. Su PIN sigue sirviendo.",
              );
            },
          },
        ]}
      />

      <ImprimirHojaCodigos
        abierta={hojaAbierta}
        tiras={tiras ?? []}
        datos={hoja}
        alCerrar={() => setHojaAbierta(false)}
        alTerminar={() => {
          setHojaAbierta(false);
          setTiras(null);
        }}
      />
    </>
  );
}

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

function Resumen({
  r,
  alFaltantes,
}: {
  r: ReturnType<typeof resumenPersonas>;
  alFaltantes: () => void;
}) {
  return (
    <p className="pe-resumen" aria-label="Resumen de personas">
      <span>
        <b>{r.total}</b> {plural(r.total, "persona", "personas")}
      </span>
      <span>
        <b>{r.programan}</b> programan
      </span>
      <span>
        <b>{r.asisten}</b> asisten
      </span>
      <span>
        <b>{r.moderadores}</b> {plural(r.moderadores, "moderador", "moderadores")}
      </span>
      <span>
        Para cuando se mande el enlace: <b>{r.porCorreo}</b> por correo, <b>{r.porTelegram}</b> por
        Telegram
      </span>
      {r.conFaltante ? (
        <button type="button" className="pe-falta" onClick={alFaltantes}>
          {r.conFaltante} con dato faltante
        </button>
      ) : null}
    </p>
  );
}

function IconoCorreo() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="M4 7l8 6 8-6" />
    </svg>
  );
}

const TITULO_CANAL = {
  correo: {
    si: "Por correo, cuando se mande",
    falta: "Falta su correo",
    no: "No recibe por correo",
  },
  telegram: {
    si: "Por Telegram, cuando se mande",
    falta: "Falta su usuario de Telegram",
    no: "No recibe por Telegram",
  },
} as const;

/** Los iconos del renglón (correo, Telegram y acceso), cada uno con su burbuja. */
function Marcas({ p }: { p: PersonaColegiada }) {
  const c = estadoCanal(p, "correo");
  const t = estadoCanal(p, "telegram");
  const a = textoAcceso(p);
  return (
    <span className="pe-marcas">
      <BurbujaIcono titulo={TITULO_CANAL.correo[c]} dentroDeControl>
        <span className="pe-canal" data-estado={c}>
          <IconoCorreo />
        </span>
      </BurbujaIcono>
      <BurbujaIcono titulo={TITULO_CANAL.telegram[t]} dentroDeControl>
        <span className="pe-canal" data-estado={t}>
          <Icono nombre="enviar" tamano={15} />
        </span>
      </BurbujaIcono>
      <BurbujaIcono titulo={a.corto} texto={a.largo} dentroDeControl>
        <i className="pe-punto" data-estado={p.acceso ? (a.listo ? "ok" : "pend") : "cuenta"} />
      </BurbujaIcono>
    </span>
  );
}

function Renglon({
  p,
  servicio,
  actual,
  alAbrir,
  alTecla,
}: {
  p: PersonaColegiada;
  servicio: ServicioDirectorio | undefined;
  actual: boolean;
  alAbrir: () => void;
  alTecla: (e: KeyboardEvent) => void;
}) {
  return (
    <button
      type="button"
      id={`pe-${p.personalId}`}
      className="cq-sala pe-renglon"
      aria-current={actual ? "true" : undefined}
      onClick={alAbrir}
      onKeyDown={alTecla}
    >
      <span className="n">{p.nombre}</span>
      <Marcas p={p} />
      <span className="s">
        <Abreviatura servicio={servicio} />
        <span>{p.cargo ?? NOMBRE_PAPEL[p.papel]}</span>
        {p.papel === "moderador" ? <span className="pe-mod">Moderador</span> : null}
      </span>
    </button>
  );
}

/** Un campo de texto que se guarda al soltarlo (o con Enter). */
function CampoAlSoltar({
  id,
  etiqueta,
  valor,
  marcador,
  tipo = "text",
  falta,
  deshabilitado,
  alEscribir,
  alSoltar,
  alOlvidar,
}: {
  id: string;
  etiqueta: string;
  valor: string;
  marcador?: string;
  tipo?: "text" | "email";
  falta?: boolean;
  deshabilitado?: boolean;
  alEscribir: (v: string) => void;
  alSoltar: () => void;
  alOlvidar: () => void;
}) {
  return (
    <input
      id={id}
      className="cq-campo pe-campo"
      type={tipo}
      value={valor}
      placeholder={marcador}
      aria-label={etiqueta}
      aria-invalid={falta ? true : undefined}
      autoComplete="off"
      disabled={deshabilitado}
      onChange={(e) => alEscribir(e.target.value)}
      onBlur={alSoltar}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") alOlvidar();
      }}
    />
  );
}

function Editor({
  p,
  servicios,
  editable,
  sinPisar,
  avisar,
  recargar,
  alGuardada,
  alOcupar,
  alAtras,
  alCodigo,
  alTelefono,
  alCerrarEquipos,
  alQuitarEspera,
  alQuitar,
}: {
  p: PersonaColegiada;
  servicios: readonly ServicioDirectorio[];
  editable: boolean;
  sinPisar: ReturnType<typeof useChoque>["guardar"];
  avisar: (a: DatosAviso) => void;
  recargar: () => Promise<unknown>;
  alGuardada: (p: PersonaColegiada) => void;
  alOcupar: (ocupado: boolean) => void;
  alAtras: () => void;
  alCodigo: () => void;
  alTelefono: () => void;
  alCerrarEquipos: () => void;
  alQuitarEspera: () => void;
  alQuitar: () => void;
}) {
  const s = servicios.find((x) => x.id === p.servicioHospitalId);
  const esModerador = p.papel === "moderador";
  const acceso = textoAcceso(p);
  const operan = servicios.filter((x) => x.opera);
  const apoyan = servicios.filter((x) => !x.opera);
  const correo = recibePorCorreo(p.envio);
  const tg = recibePorTelegram(p.envio);
  const f = faltantes(p);
  const aMedias = useAMedias<EscritoPersona>({
    nombre: p.nombre,
    cargo: p.cargo ?? "",
    correo: p.correo ?? "",
    telegram: p.telegram ?? "",
  });

  /**
   * Guarda lo que se tocó o el campo que se soltó. Al dejar un dato de otra persona se guarda lo demás que siga escrito
   * (p. ej. lo que se conservó con la X).
   */
  async function guardar(tocado: CambiosPersona, campos: readonly EscritoPersona[] = []) {
    let d = cambiosDePersona(p, tocado, aMedias.de, campos);
    if (!Object.keys(d).length) return;
    alOcupar(true);
    let textos = ESCRITOS_PERSONA.map((k) => [k, aMedias.de(k)?.texto] as const);
    const dejados: EscritoPersona[] = [];
    const paso = () => {
      const cambios = d;
      return {
        envio: [p.personalId, cambios],
        lanzar: (visto: Visto<Partial<PersonaVista>>, clave: string) =>
          guardarPersonaAccion(p.personalId, cambios, p.version, { visto, clave }).catch(
            fallaDeAccionCallada,
          ),
        textos: (c: DatoCambiado, visto: Visto<Partial<PersonaVista>>) =>
          textosDePersona(c, p, cambios, visto, servicios),
      };
    };
    const r = await sinPisar({
      ...paso(),
      visto: vistoDePersona(
        p,
        d,
        Object.fromEntries(ESCRITOS_PERSONA.map((k) => [k, aMedias.visto(k)])),
      ),
      alDejar: ({ dato, ahora }) => {
        const campo = ESCRITOS_PERSONA.find((k) => k === dato);
        if (campo) {
          dejados.push(campo);
          aMedias.dejar(campo, typeof ahora === "string" ? ahora : "");
        }
        tocado = sinElTocado(tocado, dato);
        d = cambiosDePersona(
          p,
          tocado,
          aMedias.de,
          ESCRITOS_PERSONA.filter((k) => !dejados.includes(k)),
        );
        textos = ESCRITOS_PERSONA.map((k) => [k, aMedias.de(k)?.texto] as const);
        return Object.keys(d).length ? paso() : null;
      },
    });
    if (r?.ok) alGuardada(r.persona);
    else {
      if (!r?.choque)
        avisar({ titulo: r?.error ?? "No se pudo. Vuelve a intentarlo.", tono: "rojo" });
      // Con la X, lo escrito sigue en su casilla y lo que se elige con un toque enseña lo de ahora.
      if (r) await recargar();
    }
    for (const [k, texto] of textos)
      if (dejados.includes(k) || (r?.ok && k in d)) aMedias.quedo(k, texto, texto ?? "");
    alOcupar(false);
  }
  const campo = (k: EscritoPersona) => ({
    valor: aMedias.valor(k),
    alEscribir: (v: string) => aMedias.escribir(k, v),
    alSoltar: () => {
      const y = aMedias.de(k);
      if (y && y.texto.replace(/\s+/g, " ").trim() === y.visto) aMedias.soltar(k);
      else void guardar({}, [k]);
    },
    alOlvidar: () => aMedias.soltar(k),
  });
  return (
    <section className="cq-editor pe-editor" aria-label={`Persona: ${p.nombre}`}>
      <button type="button" className="cq-atras" onClick={alAtras}>
        <Icono nombre="chevron-derecha" tamano={20} grosor={2.6} className="rotate-180" />
        Personas
      </button>
      <div className="pe-cabeza" style={estiloServicio(s)}>
        <span className="pe-avatar" aria-hidden="true">
          {iniciales(p.nombre)}
        </span>
        <div className="pe-cabeza-t">
          <h2>{p.nombre}</h2>
          <p>
            <Abreviatura servicio={s} />
            <span>{NOMBRE_PAPEL[p.papel]}</span>
            {p.deFabrica ? <span className="pe-mod">De fábrica</span> : null}
          </p>
        </div>
      </div>

      <Titulo>Datos</Titulo>
      <div className="cq-grupo">
        <label className="cq-fila" htmlFor="pe-nombre">
          <span className="cq-k">
            Nombre
            {esModerador ? <small>Se cambia en su cuenta</small> : null}
          </span>
          <CampoAlSoltar
            id="pe-nombre"
            etiqueta="Nombre"
            {...campo("nombre")}
            deshabilitado={!editable || esModerador}
          />
        </label>
        <label className="cq-fila" htmlFor="pe-cargo">
          <span className="cq-k">Cargo</span>
          <CampoAlSoltar
            id="pe-cargo"
            etiqueta="Cargo"
            {...campo("cargo")}
            marcador="Jefa de Urología"
            deshabilitado={!editable}
          />
        </label>
        <label className="cq-fila" htmlFor="pe-servicio">
          <span className="cq-k">
            Servicio del hospital
            <small>{s ? (s.opera ? "Opera" : "Solo asiste") : "Elige su servicio"}</small>
          </span>
          <select
            id="pe-servicio"
            className="cq-campo pe-campo"
            value={p.servicioHospitalId ?? ""}
            aria-invalid={!s ? true : undefined}
            disabled={!editable}
            onChange={(e) => {
              if (e.target.value) void guardar({ servicioHospitalId: e.target.value });
            }}
          >
            {!s ? <option value="">Elige…</option> : null}
            <optgroup label="Especialidades que operan">
              {operan.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.abreviatura} · {x.nombre}
                </option>
              ))}
            </optgroup>
            <optgroup label="Servicios de apoyo que asisten">
              {apoyan.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.abreviatura} · {x.nombre}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
      </div>

      <Titulo>Papel en la colegiada</Titulo>
      <div className="cq-grupo">
        {esModerador ? (
          <div className="cq-fila">
            <span className="cq-k">
              Moderador
              <small>
                {p.deFabrica
                  ? "De fábrica: es el jefe dueño de la plataforma."
                  : "Configura, mueve cualquier cirugía y cierra. Se nombra en Moderadores de la colegiada."}
              </small>
            </span>
          </div>
        ) : (
          <div className="cq-fila">
            <span className="cq-k">
              {NOMBRE_PAPEL[p.papel]}
              <small>
                {p.papel === "medico"
                  ? `Programa${s ? ` por ${s.abreviatura}` : ""}: carga y mueve sus cirugías`
                  : "Ve el tablero y sus compromisos; no marca nada"}
                {s && !s.opera ? " · su servicio solo asiste" : ""}
              </small>
            </span>
            <Segmentos
              etiqueta="Papel"
              opciones={[
                { valor: "medico", texto: "Médico" },
                { valor: "asistente", texto: "Asistente" },
              ]}
              valor={p.papel}
              deshabilitado={!editable || (s ? !s.opera : false)}
              alCambiar={(v) => void guardar({ papel: v as "medico" | "asistente" })}
            />
          </div>
        )}
      </div>

      <Titulo>Enlace público de cada semana</Titulo>
      <div className="cq-grupo">
        <div className="cq-fila pe-canal-fila">
          <span className="cq-k pe-canal-k">
            <IconoCorreo />
            Por correo
          </span>
          <CampoAlSoltar
            id="pe-correo"
            etiqueta="Correo"
            tipo="email"
            {...campo("correo")}
            marcador="nombre@ejemplo.mx"
            falta={correo && !p.correo}
            deshabilitado={!editable}
          />
          <Interruptor
            etiquetaAccesible="Enviar por correo"
            checked={correo}
            disabled={!editable}
            onChange={(e) => void guardar({ envio: envioDe(e.currentTarget.checked, tg) })}
          />
        </div>
        <div className="cq-fila pe-canal-fila">
          <span className="cq-k pe-canal-k">
            <Icono nombre="enviar" tamano={15} />
            Por Telegram
          </span>
          <CampoAlSoltar
            id="pe-telegram"
            etiqueta="Usuario de Telegram"
            {...campo("telegram")}
            marcador="@usuario"
            falta={tg && !p.telegram}
            deshabilitado={!editable}
          />
          <Interruptor
            etiquetaAccesible="Enviar por Telegram"
            checked={tg}
            disabled={!editable}
            onChange={(e) => void guardar({ envio: envioDe(correo, e.currentTarget.checked) })}
          />
        </div>
      </div>
      <Pie>
        {textoEnvio(p)}
        {f.length ? "" : "."} Todavía no sale ningún mensaje: el enlace lo comparte el moderador.
      </Pie>

      <Titulo>Acceso</Titulo>
      <div className="cq-grupo">
        <div className="cq-fila">
          <i
            className="pe-punto"
            data-estado={p.acceso ? (acceso.listo ? "ok" : "pend") : "cuenta"}
            aria-hidden="true"
          />
          <span className="cq-k">
            {acceso.corto}
            <small>{acceso.largo}</small>
          </span>
          {p.acceso && editable ? (
            <Boton variante="tintado" tamano="compacto" icono="llave" onClick={alCodigo}>
              {p.acceso.tienePin ? "Código para PIN nuevo" : "Dar código"}
            </Boton>
          ) : null}
        </div>
        {/* Lo que tenía la lista de Acceso en /colegiada: teléfono, equipos y espera del PIN. */}
        {p.acceso && p.acceso.estado !== "baja" ? (
          <>
            <div className="cq-fila">
              <span className="cq-k">
                Teléfono
                <small className="pe-tel">{p.acceso.telefonoTapado ?? "Sin teléfono"}</small>
              </span>
              <Boton
                variante="tintado"
                tamano="compacto"
                icono="telefono"
                aria-label={p.acceso.telefonoTapado ? "Cambiar teléfono" : "Agregar teléfono"}
                disabled={!editable}
                onClick={alTelefono}
              >
                {p.acceso.telefonoTapado ? "Cambiar" : "Agregar"}
              </Boton>
            </div>
            {p.acceso.estado === "activo" ? (
              <>
                <div className="cq-fila">
                  <span className="cq-k">
                    Sus equipos
                    <small>Su PIN sigue sirviendo</small>
                  </span>
                  <Boton
                    variante="peligro-tintado"
                    tamano="compacto"
                    icono="salir"
                    aria-label="Cerrar sus equipos"
                    disabled={!editable}
                    onClick={alCerrarEquipos}
                  >
                    Cerrar
                  </Boton>
                </div>
                <div className="cq-fila">
                  <span className="cq-k">
                    Espera del PIN
                    <small>Tras varios intentos fallidos</small>
                  </span>
                  <Boton
                    variante="tintado"
                    tamano="compacto"
                    icono="candado"
                    aria-label="Quitar la espera del PIN"
                    disabled={!editable}
                    onClick={alQuitarEspera}
                  >
                    Quitar
                  </Boton>
                </div>
              </>
            ) : null}
          </>
        ) : null}
      </div>

      {esModerador ? null : (
        <div className="cq-quitar">
          <Boton
            variante="peligro-tintado"
            tamano="compacto"
            icono="cruz"
            disabled={!editable}
            onClick={alQuitar}
          >
            Quitar de la colegiada
          </Boton>
          <p>Ya no puede entrar a la colegiada. Lo que hizo queda en el historial.</p>
        </div>
      )}
    </section>
  );
}

function OpcionesServicio({ servicios }: { servicios: readonly ServicioDirectorio[] }) {
  return (
    <>
      <optgroup label="Especialidades que operan">
        {servicios
          .filter((x) => x.opera)
          .map((x) => (
            <option key={x.id} value={x.id}>
              {x.abreviatura} · {x.nombre}
            </option>
          ))}
      </optgroup>
      <optgroup label="Servicios de apoyo que asisten">
        {servicios
          .filter((x) => !x.opera)
          .map((x) => (
            <option key={x.id} value={x.id}>
              {x.abreviatura} · {x.nombre}
            </option>
          ))}
      </optgroup>
    </>
  );
}

function AgregarUna({
  abierta,
  servicios,
  alCerrar,
  alAgregar,
}: {
  abierta: boolean;
  servicios: readonly ServicioDirectorio[];
  alCerrar: () => void;
  alAgregar: (n: PersonaNueva) => Promise<string | null>;
}) {
  const [n, setN] = useState({ nombre: "", cargo: "", servicio: "", correo: "", telegram: "" });
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const s = servicios.find((x) => x.id === n.servicio);
  const campo = (k: keyof typeof n) => ({
    value: n[k],
    onChange: (e: { target: { value: string } }) => setN((x) => ({ ...x, [k]: e.target.value })),
  });
  return (
    <Hoja
      abierto={abierta}
      alCerrar={alCerrar}
      titulo="Agregar persona"
      tamano="mediano"
      cerrarConGesto={!enviando}
      acciones={
        <>
          <Boton variante="gris" onClick={alCerrar} disabled={enviando}>
            Cancelar
          </Boton>
          <Boton
            cargando={enviando}
            onClick={async () => {
              if (n.nombre.trim().length < 3) return setError("Falta el nombre.");
              if (!n.servicio) return setError("Elige su servicio.");
              setEnviando(true);
              const e = await alAgregar({
                nombre: n.nombre,
                cargo: n.cargo || null,
                servicioHospitalId: n.servicio,
                correo: n.correo || null,
                telegram: n.telegram || null,
              });
              setEnviando(false);
              setError(e);
              if (!e) setN({ nombre: "", cargo: "", servicio: "", correo: "", telegram: "" });
            }}
          >
            Agregar
          </Boton>
        </>
      }
    >
      <div className="cq pe-form">
        <div className="cq-grupo">
          <label className="cq-fila">
            <span className="cq-k">Nombre</span>
            <input
              className="cq-campo pe-campo"
              autoComplete="off"
              placeholder="Dra. Ana Chablé Pech"
              {...campo("nombre")}
            />
          </label>
          <label className="cq-fila">
            <span className="cq-k">Cargo</span>
            <input
              className="cq-campo pe-campo"
              autoComplete="off"
              placeholder="Jefa de Urología"
              {...campo("cargo")}
            />
          </label>
          <label className="cq-fila">
            <span className="cq-k">Servicio</span>
            <select className="cq-campo pe-campo" {...campo("servicio")}>
              <option value="">Elige…</option>
              <OpcionesServicio servicios={servicios} />
            </select>
          </label>
        </div>
        <Pie>
          {s
            ? s.opera
              ? `Entra como médico de la colegiada: programa por ${s.abreviatura}.`
              : "Entra como asistente: su servicio solo asiste."
            : "Elige su servicio: si opera, programa; si no, asiste."}{" "}
          Se puede cambiar después.
        </Pie>
        <Titulo>Para mandarle el enlace (opcional)</Titulo>
        <div className="cq-grupo">
          <label className="cq-fila">
            <span className="cq-k">Correo</span>
            <input
              className="cq-campo pe-campo"
              type="email"
              autoComplete="off"
              placeholder="nombre@ejemplo.mx"
              {...campo("correo")}
            />
          </label>
          <label className="cq-fila">
            <span className="cq-k">Telegram</span>
            <input
              className="cq-campo pe-campo"
              autoComplete="off"
              placeholder="@usuario"
              {...campo("telegram")}
            />
          </label>
        </div>
        <Pie>Entra con su nombre y un PIN que crea con un código de un solo uso.</Pie>
        {error ? (
          <p className="cq-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Hoja>
  );
}

function AgregarVarias({
  abierta,
  servicios,
  existentes,
  alCerrar,
  alAgregar,
}: {
  abierta: boolean;
  servicios: readonly ServicioDirectorio[];
  existentes: readonly PersonaColegiada[];
  alCerrar: () => void;
  alAgregar: (n: PersonaNueva[]) => Promise<string | null>;
}) {
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const renglones = leerListaPegada(texto, servicios, existentes);
  const listos = renglones.filter((r) => !r.problemas.length && r.servicioHospitalId);
  const porId = new Map(servicios.map((s) => [s.id, s]));
  return (
    <Hoja
      abierto={abierta}
      alCerrar={alCerrar}
      titulo="Agregar varias personas"
      tamano="grande"
      cerrarConGesto={!enviando}
      acciones={
        <>
          <Boton variante="gris" onClick={alCerrar} disabled={enviando}>
            Cancelar
          </Boton>
          <Boton
            cargando={enviando}
            disabled={!listos.length}
            onClick={async () => {
              setEnviando(true);
              const e = await alAgregar(
                listos.map((r) => ({
                  nombre: r.nombre,
                  cargo: r.cargo,
                  servicioHospitalId: r.servicioHospitalId as string,
                  correo: r.correo,
                  telegram: r.telegram,
                })),
              );
              setEnviando(false);
              setError(e);
              if (!e) setTexto("");
            }}
          >
            {listos.length
              ? `Agregar ${listos.length} ${listos.length === 1 ? "persona" : "personas"}`
              : "Agregar"}
          </Boton>
        </>
      }
    >
      <div className="cq pe-form">
        <Pie>
          Una persona por renglón: <b>nombre, cargo, servicio</b> (y si quieres, correo y
          @telegram). El servicio puede ser su abreviatura o su nombre. Sirve copiar de una hoja de
          cálculo.
        </Pie>
        <textarea
          className="cq-campo pe-pegar"
          aria-label="Lista de personas"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder={
            "Dra. Ana Chablé Pech, Jefa de programación de Urología, URO\nEnf. Luis Pat Canul, Jefe de piso de Quirófano, ENF\nMario Cocom Ek, Auxiliar de Almacén, Almacén"
          }
        />
        {renglones.length ? (
          <>
            <Titulo>{`Vista previa · ${listos.length} de ${renglones.length} listas`}</Titulo>
            <div className="cq-grupo">
              {renglones.map((r) => {
                const s = r.servicioHospitalId ? porId.get(r.servicioHospitalId) : undefined;
                return (
                  <div className="cq-fila pe-previa" key={r.renglon}>
                    <Abreviatura servicio={s} />
                    <span className="cq-k">
                      {r.nombre || "—"}
                      {r.cargo ? <small>{r.cargo}</small> : null}
                    </span>
                    {r.problemas.length ? (
                      <span className="pe-mal">{r.problemas[0]}</span>
                    ) : (
                      <Icono nombre="cheque" tamano={16} className="text-verde" />
                    )}
                  </div>
                );
              })}
            </div>
          </>
        ) : null}
        {error ? (
          <p className="cq-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Hoja>
  );
}
