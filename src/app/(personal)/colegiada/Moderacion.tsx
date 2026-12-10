"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  Alerta,
  Avatar,
  Aviso,
  Boton,
  ControlSegmentado,
  EstadoVacio,
  FilaLista,
  Insignia,
  Lista,
  Menu,
  Modal,
  Notificacion,
  Pantalla,
  type ElementoMenu,
} from "@/componentes/ui";
import {
  diaCorto,
  ESTADOS_COLEGIADA,
  etiquetaColegiada,
  NOMBRE_GRUPO_COLEGIADA,
  type EstadoColegiada,
  type GrupoColegiada,
} from "@/lib/acceso/colegiada";
import { usarPasskey } from "@/lib/acceso/passkey-cliente";
import { iniciales } from "@/lib/dominio/plantilla";
import { cuandoCorto } from "@/lib/dominio/tablero";
import {
  anularCodigoColegiada,
  bajaColegiada,
  cambiarDatosColegiada,
  cerrarEquiposColegiada,
  darCodigoPinColegiada,
  nuevoCodigoAltaColegiada,
  type PersonaDeLaHoja,
} from "@/lib/servidor/colegiada";
import { salirJefe } from "@/lib/servidor/jefatura";
import { opcionesVerificacionCuenta, verificarCuenta } from "@/lib/servidor/passkeys";
import { GrupoAjustes, RenglonCampo, RenglonSegmentos } from "../_piso/AjustesDelPendiente";
import { AgregarPersonas } from "./AgregarPersonas";
import { ImprimirHojaCodigos, type TiraCodigo } from "../_acceso/HojaCodigos";
import { Moderadores } from "./Moderadores";

export interface PersonaColegiada {
  id: string;
  nombre: string;
  grupo: GrupoColegiada;
  servicioOrigen: string | null;
  estado: EstadoColegiada;
  codigoVence: string | null;
  /** Código vencido: cuándo venció su código de alta (0814). */
  vencioEn: string | null;
  ultimoIngreso: string | null;
  equipos: number;
}

export interface Moderador {
  /** Membresía (nulo: el jefe titular del anfitrión, de fábrica). */
  id: string | null;
  personaId: string;
  nombre: string;
  servicio: string;
  desde: string | null;
  deFabrica: boolean;
  esYo: boolean;
  /** Moderador sin cuenta en otro servicio: se le puede dar el enlace de su cuenta. */
  conEnlace: boolean;
}

const GRUPOS = [
  { valor: "colegiada_medico", titulo: "Médico" },
  { valor: "colegiada_asistente", titulo: "Asistente" },
] as const;

const FILTROS = [
  { valor: "", etiqueta: "Todos" },
  { valor: "colegiada_medico", etiqueta: "Médicos" },
  { valor: "colegiada_asistente", etiqueta: "Asistentes" },
];

type CodigoPin = { persona: PersonaColegiada; codigo: string; venceEn: string };

/** «Vence en 9:41»: cuenta regresiva del código de 10 minutos (maqueta F1). */
function Cuenta({ hasta }: { hasta: string }) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const resta = Math.max(0, Math.round((Date.parse(hasta) - ahora) / 1000));
  return (
    <b className="tabular-nums">
      {Math.floor(resta / 60)}:{String(resta % 60).padStart(2, "0")}
    </b>
  );
}

function nombreSinApellido2(nombre: string): string {
  return nombre.split(/\s+/).slice(0, 3).join(" ");
}

/**
 * Vista del moderador de la colegiada (0810; maqueta J, K y F, en su versión para la colegiada):
 * quién ya entra, a quién le falta y qué hacer. «Agregar personas» acepta una lista pegada y saca
 * la hoja de códigos; el «⋯» de cada renglón tiene las acciones (código nuevo de la hoja, código
 * de 10 minutos con la huella del moderador, cerrar equipos, cambiar datos, dar de baja). Abajo,
 * los moderadores.
 */
/** Las tiras de la hoja: el grupo y el servicio de origen de cada quien (no el anfitrión). */
function tirasDe(personas: PersonaDeLaHoja[]): TiraCodigo[] {
  return personas.map((p) => ({
    persona: p.personaId,
    nombre: p.nombre,
    grupo: NOMBRE_GRUPO_COLEGIADA[p.grupo],
    linea: `${NOMBRE_GRUPO_COLEGIADA[p.grupo]} · ${etiquetaColegiada(p.servicioOrigen)}`,
    codigo: p.codigo,
    venceEn: p.venceEn,
  }));
}

export function Moderacion({
  hospital,
  anfitrion,
  codigoHospital,
  origen,
  personas,
  moderadores,
  conCuentaPropia,
}: {
  hospital: string | null;
  anfitrion: string | null;
  /** Código de la dirección fija del hospital (/h/<código>); null si aún no tiene. */
  codigoHospital: string | null;
  /** Origen público de la app (dirección y QR de la hoja). */
  origen: string;
  personas: PersonaColegiada[];
  moderadores: Moderador[];
  /** Moderador sin jefatura: esta es su única pantalla, aquí sale «Salir». */
  conCuentaPropia: boolean;
}) {
  const [ahora] = useState(() => new Date());
  const [filtro, setFiltro] = useState("");
  const [ocupado, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [agregar, setAgregar] = useState(false);
  const [hoja, setHoja] = useState<PersonaDeLaHoja[] | null>(null);
  const [hojaAbierta, setHojaAbierta] = useState(false);
  const [confirmarPin, setConfirmarPin] = useState<PersonaColegiada | null>(null);
  const [codigoPin, setCodigoPin] = useState<CodigoPin | null>(null);
  const [baja, setBaja] = useState<PersonaColegiada | null>(null);
  const [datos, setDatos] = useState<PersonaColegiada | null>(null);

  const visibles = useMemo(
    () => personas.filter((p) => !filtro || p.grupo === filtro),
    [personas, filtro],
  );
  const activas = personas.filter((p) => p.estado !== "baja");
  const conPin = activas.filter((p) => p.estado === "activo").length;

  // Códigos sin imprimir: avisar antes de salir de la página (se perderían).
  const pendientes = hoja?.length ?? 0;
  useEffect(() => {
    if (!pendientes) return;
    const antes = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", antes);
    return () => window.removeEventListener("beforeunload", antes);
  }, [pendientes]);

  function mostrarHoja(personasDeLaHoja: PersonaDeLaHoja[]) {
    setHoja(personasDeLaHoja);
    setHojaAbierta(true);
  }

  function codigoAlta(p: PersonaColegiada) {
    setError(null);
    iniciar(async () => {
      const r = await nuevoCodigoAltaColegiada(p.id);
      if (!r.ok) return setError(r.error);
      mostrarHoja([
        {
          orden: 1,
          personaId: p.id,
          nombre: p.nombre,
          grupo: p.grupo,
          servicioOrigen: p.servicioOrigen,
          codigo: r.codigo,
          venceEn: r.venceEn,
        },
      ]);
    });
  }

  function acciones(p: PersonaColegiada): ElementoMenu[] {
    const dar = {
      etiqueta: "Dar código para crear PIN nuevo",
      icono: "candado" as const,
      alElegir: () => {
        setError(null);
        setConfirmarPin(p);
      },
    };
    const cerrar = {
      etiqueta: "Cerrar sus equipos",
      icono: "telefono" as const,
      alElegir: () =>
        iniciar(async () => {
          const r = await cerrarEquiposColegiada(p.id);
          if (r.ok) setAviso("Sus equipos se cerraron. Su PIN sigue sirviendo.");
          else setError(r.error);
        }),
    };
    const porEstado: Record<Exclude<EstadoColegiada, "baja">, ElementoMenu[]> = {
      falta_pin: [
        { etiqueta: "Reimprimir su código", icono: "imprimir", alElegir: () => codigoAlta(p) },
      ],
      codigo_vencido: [
        { etiqueta: "Imprimir código nuevo", icono: "imprimir", alElegir: () => codigoAlta(p) },
      ],
      pin_apagado: [dar],
      activo: [dar, cerrar],
    };
    if (p.estado === "baja") return [];
    return [
      ...porEstado[p.estado],
      { etiqueta: "Cambiar datos", icono: "lapiz", alElegir: () => setDatos(p) },
      "separador",
      { etiqueta: "Dar de baja", icono: "basura", destructiva: true, alElegir: () => setBaja(p) },
    ];
  }

  function ultimo(p: PersonaColegiada): string {
    if (p.estado === "baja") return "Ya no entra";
    if (p.estado === "falta_pin" && p.codigoVence)
      return `Código hasta el ${diaCorto(p.codigoVence)}`;
    if (p.estado === "codigo_vencido" && p.vencioEn) return `Venció el ${diaCorto(p.vencioEn)}`;
    if (p.ultimoIngreso) return `Entró ${cuandoCorto(p.ultimoIngreso, ahora)}`;
    return "Aún no entra";
  }

  return (
    <Pantalla
      titulo="Colegiada"
      subtitulo={[anfitrion, hospital].filter(Boolean).join(" · ") || undefined}
      ancho="amplio"
      acciones={
        <Boton icono="mas" tamano="compacto" onClick={() => setAgregar(true)}>
          Agregar personas
        </Boton>
      }
    >
      <div className="flex flex-col gap-8 pb-10">
        {error ? (
          <Aviso tono="error" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
        {pendientes && !hojaAbierta ? (
          <Aviso
            tono="info"
            accion={
              <Boton variante="tintado" tamano="compacto" onClick={() => setHojaAbierta(true)}>
                Ver hoja
              </Boton>
            }
          >
            {pendientes === 1
              ? "1 código listo para imprimir."
              : `${pendientes} códigos listos para imprimir.`}
          </Aviso>
        ) : null}

        <div className="flex flex-col gap-3">
          {activas.length ? (
            <p className="px-1 text-subencabezado text-texto-secundario">
              <b className="text-texto">
                {conPin} de {activas.length}
              </b>{" "}
              ya crearon su PIN
            </p>
          ) : null}
          <ControlSegmentado
            etiqueta="Grupo"
            opciones={FILTROS}
            valor={filtro}
            alCambiar={setFiltro}
            className="self-start"
          />
          {personas.length === 0 ? (
            <EstadoVacio
              icono="personas"
              titulo="Aún no hay nadie en la colegiada"
              descripcion="Pega la lista de nombres en «Agregar personas» e imprime la hoja de códigos."
              accion={
                <Boton icono="mas" onClick={() => setAgregar(true)}>
                  Agregar personas
                </Boton>
              }
            />
          ) : (
            <Lista
              aria-label="Personas de la colegiada"
              pie="Los PIN olvidados los resuelve cada quien con su huella. Solo si alguien no trae su teléfono, le das un código desde «⋯»."
            >
              {visibles.map((p) => {
                const e = ESTADOS_COLEGIADA[p.estado];
                return (
                  <FilaLista
                    key={p.id}
                    inicio={<Avatar texto={iniciales(p.nombre)} semilla={p.id} />}
                    titulo={p.nombre}
                    detalle={
                      <span className="flex flex-col items-start gap-1">
                        <span>
                          {NOMBRE_GRUPO_COLEGIADA[p.grupo]} · {etiquetaColegiada(p.servicioOrigen)}
                        </span>
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <Insignia tono={e.tono} intensidad="suave">
                            {e.texto}
                          </Insignia>
                          <span>{ultimo(p)}</span>
                        </span>
                      </span>
                    }
                    extremo={
                      p.estado === "baja" ? undefined : (
                        <Menu etiqueta={`Acciones para ${p.nombre}`} opciones={acciones(p)} />
                      )
                    }
                  />
                );
              })}
            </Lista>
          )}
        </div>

        <Moderadores moderadores={moderadores} />

        {conCuentaPropia ? (
          <Boton variante="plano" ancho="completo" onClick={() => iniciar(() => salirJefe())}>
            Salir
          </Boton>
        ) : null}
      </div>

      <ImprimirHojaCodigos
        abierta={hojaAbierta && pendientes > 0}
        tiras={hoja ? tirasDe(hoja) : []}
        datos={{
          hospital: hospital ?? "",
          servicio: anfitrion ?? "Colegiada",
          codigoHospital,
          origen,
        }}
        alCerrar={() => setHojaAbierta(false)}
        alTerminar={() => {
          setHojaAbierta(false);
          setHoja(null);
        }}
      />

      <AgregarPersonas
        abierto={agregar}
        alCerrar={() => setAgregar(false)}
        existentes={personas}
        alAgregar={(nuevas) => {
          setAgregar(false);
          if (nuevas.length) mostrarHoja(nuevas);
        }}
      />

      {/* Código de 10 minutos: confirmar con la huella del moderador (maqueta F1). */}
      <Modal
        abierto={confirmarPin !== null}
        alCerrar={() => setConfirmarPin(null)}
        titulo={confirmarPin ? `¿Dar un código a ${nombreSinApellido2(confirmarPin.nombre)}?` : ""}
        tamano="chico"
        acciones={
          <>
            <Boton
              tamano="grande"
              icono="escudo"
              cargando={ocupado}
              onClick={() => {
                const p = confirmarPin;
                if (!p) return;
                iniciar(async () => {
                  const e = await usarPasskey(opcionesVerificacionCuenta, verificarCuenta);
                  if (e) {
                    setConfirmarPin(null);
                    return setError(e);
                  }
                  const r = await darCodigoPinColegiada(p.id);
                  setConfirmarPin(null);
                  if (!r.ok) return setError(r.error);
                  setCodigoPin({ persona: p, codigo: r.codigo, venceEn: r.venceEn });
                });
              }}
            >
              Confirmar con huella o cara
            </Boton>
            <Boton variante="plano" tamano="grande" onClick={() => setConfirmarPin(null)}>
              Cancelar
            </Boton>
          </>
        }
      >
        {confirmarPin ? (
          <div className="flex flex-col gap-3 pb-1">
            <Aviso tono="info">
              Solo sirve para alguien que ya está en la colegiada. No da de alta a nadie.
            </Aviso>
            <GrupoAjustes>
              <FilaValor etiqueta="Sirve para" valor="Crear un PIN nuevo" />
              <FilaValor etiqueta="Dura" valor="10 minutos, una vez" />
              <FilaValor etiqueta="Se avisa a" valor={nombreSinApellido2(confirmarPin.nombre)} />
            </GrupoAjustes>
            <p className="px-1 text-pie text-texto-secundario">
              Dáselo en persona. Queda registrado quién lo dio y cuándo.
            </p>
          </div>
        ) : null}
      </Modal>

      <Modal
        abierto={codigoPin !== null}
        alCerrar={() => setCodigoPin(null)}
        titulo={codigoPin ? `Código para ${nombreSinApellido2(codigoPin.persona.nombre)}` : ""}
        tamano="chico"
        cerrarConVelo={false}
        acciones={
          <>
            <Boton tamano="grande" onClick={() => setCodigoPin(null)}>
              Listo
            </Boton>
            <Boton
              variante="plano"
              tamano="grande"
              onClick={() => {
                const c = codigoPin;
                if (!c) return;
                iniciar(async () => {
                  const r = await anularCodigoColegiada(c.persona.id);
                  setCodigoPin(null);
                  if (r.ok) setAviso("Código anulado. Ya no sirve.");
                  else setError(r.error);
                });
              }}
            >
              Anular este código
            </Boton>
          </>
        }
      >
        {codigoPin ? (
          <div className="flex flex-col items-center gap-3 pb-1 text-center">
            <p
              data-codigo-pin=""
              aria-label={codigoPin.codigo.replace(/\s/g, "").split("").join(" ")}
              className="font-mono text-[2.5rem] leading-tight font-bold tracking-[0.12em] text-texto"
            >
              {codigoPin.codigo}
            </p>
            <p className="text-subencabezado text-texto-secundario">
              Vence en <Cuenta hasta={codigoPin.venceEn} />
            </p>
            <p className="text-pie text-balance text-texto-secundario">
              Díctaselo o enséñale la pantalla. Lo escribe en «Olvidé mi PIN».
            </p>
            <Aviso tono="info">
              Se le avisará a {nombreSinApellido2(codigoPin.persona.nombre)} y queda en su registro.
            </Aviso>
          </div>
        ) : null}
      </Modal>

      <CambiarDatos persona={datos} alCerrar={() => setDatos(null)} alGuardar={setAviso} />

      <Alerta
        abierto={baja !== null}
        alCerrar={() => setBaja(null)}
        titulo={baja ? `¿Dar de baja a ${baja.nombre}?` : ""}
        mensaje="Deja de entrar desde este momento, en todos sus equipos."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setBaja(null) },
          {
            etiqueta: "Dar de baja",
            estilo: "destructiva",
            alElegir: () => {
              const p = baja;
              setBaja(null);
              if (!p) return;
              iniciar(async () => {
                const r = await bajaColegiada(p.id);
                if (r.ok) setAviso(`${nombreSinApellido2(p.nombre)} ya no puede entrar.`);
                else setError(r.error);
              });
            },
          },
        ]}
      />

      <Notificacion
        visible={aviso !== null}
        alCerrar={() => setAviso(null)}
        titulo={aviso ?? ""}
        icono="cheque"
        tono="verde"
        duracion={2600}
      />
    </Pantalla>
  );
}

function FilaValor({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 px-4 py-2">
      <span className="text-cuerpo text-texto">{etiqueta}</span>
      <span className="text-right text-subencabezado text-texto-secundario">{valor}</span>
    </div>
  );
}

/** «Cambiar datos» (lista de ajustes): nombre, grupo y servicio de origen, sin código nuevo. */
function CambiarDatos({
  persona,
  alCerrar,
  alGuardar,
}: {
  persona: PersonaColegiada | null;
  alCerrar: () => void;
  alGuardar: (aviso: string) => void;
}) {
  return (
    <Modal
      abierto={persona !== null}
      alCerrar={alCerrar}
      titulo="Cambiar datos"
      descripcion="Sin código nuevo: sigue entrando con su mismo PIN."
      tamano="chico"
    >
      {persona ? (
        <FormularioDatos
          key={persona.id}
          persona={persona}
          alCerrar={alCerrar}
          alGuardar={alGuardar}
        />
      ) : null}
    </Modal>
  );
}

function FormularioDatos({
  persona,
  alCerrar,
  alGuardar,
}: {
  persona: PersonaColegiada;
  alCerrar: () => void;
  alGuardar: (aviso: string) => void;
}) {
  const [nombre, setNombre] = useState(persona.nombre);
  const [grupo, setGrupo] = useState<GrupoColegiada>(persona.grupo);
  const [origen, setOrigen] = useState(persona.servicioOrigen ?? "");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  return (
    <form
      className="flex flex-col gap-4 pb-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        iniciar(async () => {
          const r = await cambiarDatosColegiada(persona.id, {
            nombre,
            grupo,
            servicioOrigen: origen,
          });
          if (!r.ok) return setError(r.error);
          alCerrar();
          alGuardar("Datos guardados.");
        });
      }}
    >
      <GrupoAjustes>
        <RenglonCampo
          etiqueta="Nombre"
          value={nombre}
          autoComplete="off"
          onChange={(e) => setNombre(e.currentTarget.value)}
        />
        <RenglonSegmentos
          etiqueta="Grupo"
          opciones={GRUPOS}
          elegida={grupo}
          alElegir={(v) => v && setGrupo(v as GrupoColegiada)}
        />
        <RenglonCampo
          etiqueta="Servicio de origen"
          placeholder="Anestesiología, Urología, enfermería…"
          value={origen}
          autoComplete="off"
          onChange={(e) => setOrigen(e.currentTarget.value)}
        />
      </GrupoAjustes>
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}
      <Boton type="submit" tamano="grande" cargando={ocupado}>
        Guardar
      </Boton>
    </form>
  );
}
