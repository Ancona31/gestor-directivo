"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import {
  CambiarTambienElEnlace,
  comoQuedoElEnlace,
  enlaceAlQuitar,
  type EnlaceAlQuitar,
} from "@/componentes/quirofano/mesa/oficial/CambiarTambienElEnlace";
import {
  Alerta,
  Avatar,
  Aviso,
  Boton,
  ControlSegmentado,
  EstadoVacio,
  FilaLista,
  Hoja,
  Insignia,
  Lista,
  Menu,
  Modal,
  Notificacion,
  Pantalla,
  useVisto,
  type ElementoMenu,
  useZona,
} from "@/componentes/ui";
import { textoEnvio } from "@/lib/acceso/accesos-jefatura";
import {
  ESTADOS_COLEGIADA,
  etiquetaColegiada,
  NOMBRE_GRUPO_COLEGIADA,
  type GrupoColegiada,
} from "@/lib/acceso/colegiada";
import type { TipoCodigo } from "@/lib/acceso/codigos";
import {
  escribirTexto,
  loDeAhora,
  textosDelChoque,
  type DatosDeColegiadaVistos,
} from "@/lib/acceso/guardado-datos";
import type { Resultado } from "@/lib/datos/jefatura/comun";
import { vistoTrasChoque, type Visto } from "@/lib/dominio/guardado";
import { avisoAlQuitar } from "@/lib/dominio/quirofano/colegiada-personas";
import { noSabemosSi } from "@/lib/dominio/quirofano/mesa/textos";
import { iniciales } from "@/lib/dominio/plantilla";
import { cuandoPaso, diaYMes } from "@/lib/acceso/cuando";
import type { Moderador, PersonaColegiada } from "@/lib/datos/colegiada/moderacion";
import { salirConCuidado } from "@/lib/navegacion/antes-de-salir";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import {
  cambiarDatosColegiada,
  cerrarEquiposColegiada,
  quitarEsperaColegiada,
} from "@/lib/servidor/colegiada";
import { quitarPersonaAccion } from "@/lib/servidor/quirofano/personas-colegiada";
import { salirDeLaCuenta } from "@/app/(personal)/_acceso/salir-de-la-cuenta";
import { CambiarTelefono } from "../_acceso/CambiarTelefono";
import { ImprimirHojaCodigos, type TiraCodigo } from "../_acceso/HojaCodigos";
import { MandarCodigo } from "../_acceso/MandarCodigo";
import { useTarjetaDeChoque } from "../jefatura/_componentes/useTarjetaDeChoque";
import { GrupoAjustes, RenglonCampo, RenglonSegmentos } from "../_piso/AjustesDelPendiente";
import { AgregarPersonas } from "./AgregarPersonas";
import { Moderadores } from "./Moderadores";

export type { Moderador, PersonaColegiada } from "@/lib/datos/colegiada/moderacion";

const GRUPOS = [
  { valor: "colegiada_medico", titulo: "Médico" },
  { valor: "colegiada_asistente", titulo: "Asistente" },
] as const;

const FILTROS = [
  { valor: "", etiqueta: "Todos" },
  { valor: "colegiada_medico", etiqueta: "Médicos" },
  { valor: "colegiada_asistente", etiqueta: "Asistentes" },
];

/** Quien aún no tiene un PIN que sirva recibe un código de alta; quien ya tiene, uno de PIN nuevo. */
function tipoDeCodigo(p: PersonaColegiada): TipoCodigo {
  return p.estado === "falta_pin" || p.estado === "codigo_vencido" || p.estado === "codigo_anulado"
    ? "alta"
    : "pin";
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
/** La tira de la hoja: el grupo y el servicio de origen de cada quien (no el anfitrión). */
function tiraDe(p: PersonaColegiada, codigo: string, venceEn: string): TiraCodigo {
  return {
    persona: p.id,
    nombre: p.nombre,
    grupo: NOMBRE_GRUPO_COLEGIADA[p.grupo],
    linea: `${NOMBRE_GRUPO_COLEGIADA[p.grupo]} · ${etiquetaColegiada(p.servicioOrigen)}`,
    codigo,
    venceEn,
  };
}

export function Moderacion({
  hospital,
  anfitrion,
  codigoHospital,
  origen,
  personas,
  moderadores,
  conCuentaPropia,
  telegram,
  incrustada = false,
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
  /** ¿Está configurado el envío de códigos por Telegram? */
  telegram: boolean;
  /**
   * Dentro de otra pantalla (Configuración › Personas y acceso › Colegiada, entrega 2A, cuando el
   * quirófano aún no se estrena): sin Pantalla propia, sin los moderadores (allá van arriba) ni
   * «Salir»; «Agregar personas» va arriba de la lista. Por omisión, la pantalla de siempre.
   */
  incrustada?: boolean;
}) {
  const zona = useZona();
  const [ahora] = useState(() => new Date());
  const [filtro, setFiltro] = useState("");
  const router = useRouter();
  const [, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | { titulo: string; mensaje: string } | null>(null);
  const [agregar, setAgregar] = useState(false);
  const [hoja, setHoja] = useState<TiraCodigo[] | null>(null);
  const [hojaAbierta, setHojaAbierta] = useState(false);
  const [codigo, setCodigo] = useState<PersonaColegiada | null>(null);
  const [telefono, setTelefono] = useState<PersonaColegiada | null>(null);
  const [baja, setBaja] = useState<(EnlaceAlQuitar & { p: PersonaColegiada }) | null>(null);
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

  function pedirBaja(p: PersonaColegiada) {
    setError(null);
    iniciar(async () => {
      const enlace = await enlaceAlQuitar();
      setBaja({ p, ...enlace });
    });
  }

  function acciones(p: PersonaColegiada): ElementoMenu[] {
    const mandar: ElementoMenu = {
      etiqueta:
        tipoDeCodigo(p) === "alta"
          ? "Mandar otro código de alta"
          : "Mandar código para crear PIN nuevo",
      icono: "enviar",
      alElegir: () => {
        setError(null);
        setCodigo(p);
      },
    };
    const tel: ElementoMenu = {
      etiqueta: p.telefonoTapado ? `Teléfono: ${p.telefonoTapado}` : "Agregar teléfono",
      icono: "telefono",
      alElegir: () => {
        setError(null);
        setTelefono(p);
      },
    };
    const cerrar = {
      etiqueta: "Cerrar sus equipos",
      icono: "telefono" as const,
      alElegir: () =>
        iniciar(async () => {
          setError(null);
          const r = await cerrarEquiposColegiada(p.id).catch(
            siFallaLaAccion(() => ({
              ok: false as const,
              error: noSabemosSi("se cerraron sus equipos"),
            })),
          );
          if (r.ok) setAviso("Sus equipos se cerraron. Su PIN sigue sirviendo.");
          else setError(r.error);
        }),
    };
    const esperar = {
      etiqueta: "Quitar la espera del PIN",
      icono: "candado" as const,
      alElegir: () =>
        iniciar(async () => {
          setError(null);
          const r = await quitarEsperaColegiada(p.id).catch(
            siFallaLaAccion(() => ({
              ok: false as const,
              error: noSabemosSi("se quitó la espera"),
            })),
          );
          if (r.ok) setAviso("Ya puede volver a intentar con su PIN.");
          else setError(r.error);
        }),
    };
    if (p.estado === "baja") return [];
    return [
      mandar,
      tel,
      ...(p.estado === "activo" ? [cerrar, esperar] : []),
      { etiqueta: "Cambiar datos", icono: "lapiz", alElegir: () => setDatos(p) },
      "separador",
      { etiqueta: "Dar de baja", icono: "basura", destructiva: true, alElegir: () => pedirBaja(p) },
    ];
  }

  function ultimo(p: PersonaColegiada): string {
    if (p.estado === "baja") return "Ya no entra";
    if (p.estado === "codigo_anulado") return "Mándale otro código";
    if (p.estado === "falta_pin" && p.codigoVence && p.codigoTipo === "alta")
      return (
        textoEnvio(
          { codigo: { tipo: "alta", venceEn: p.codigoVence }, envio: p.envio },
          ahora,
          zona,
        ) ?? "Aún no entra"
      );
    if (p.estado === "codigo_vencido" && p.vencioEn)
      return `Venció el ${diaYMes(p.vencioEn, zona)}`;
    if (p.ultimoIngreso) return `Entró ${cuandoPaso(p.ultimoIngreso, ahora, zona)}`;
    return "Aún no entra";
  }

  const salir = () =>
    salirConCuidado(() =>
      iniciar(async () => {
        setError(null);
        await salirDeLaCuenta().catch(
          siFallaLaAccion(() => setError(noSabemosSi("se cerró tu sesión"))),
        );
      }),
    );

  const botonAgregar = (
    <Boton icono="mas" tamano="compacto" onClick={() => setAgregar(true)}>
      Agregar personas
    </Boton>
  );
  const envolver = (contenido: ReactNode) =>
    incrustada ? (
      <>{contenido}</>
    ) : (
      <Pantalla
        titulo="Colegiada"
        subtitulo={[anfitrion, hospital].filter(Boolean).join(" · ") || undefined}
        ancho="amplio"
        acciones={botonAgregar}
      >
        {contenido}
      </Pantalla>
    );

  return envolver(
    <>
      <div className="flex flex-col gap-8 pb-10">
        {incrustada ? <div className="self-start">{botonAgregar}</div> : null}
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
              descripcion="Agrégalas con su teléfono en «Agregar personas»: a cada quien le llega su código por Telegram."
              accion={
                <Boton icono="mas" onClick={() => setAgregar(true)}>
                  Agregar personas
                </Boton>
              }
            />
          ) : (
            <Lista
              aria-label="Personas de la colegiada"
              pie="Los PIN olvidados los resuelve cada quien con su huella. Solo si alguien no trae su teléfono, le mandas un código desde «⋯»."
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

        {incrustada ? null : <Moderadores moderadores={moderadores} />}

        {conCuentaPropia && !incrustada ? (
          <Boton variante="plano" ancho="completo" onClick={salir}>
            Salir
          </Boton>
        ) : null}
      </div>

      <ImprimirHojaCodigos
        abierta={hojaAbierta && pendientes > 0}
        tiras={hoja ?? []}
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
        telegram={telegram}
        datosHoja={{
          hospital: hospital ?? "",
          servicio: anfitrion ?? "Colegiada",
          codigoHospital,
          origen,
        }}
      />

      {/* Mandarle un código (maqueta acceso-telegram.html, 4A y 5A): las piezas de _acceso/. */}
      <Hoja
        abierto={codigo !== null}
        alCerrar={() => setCodigo(null)}
        titulo={codigo?.nombre ?? ""}
        tituloLargo
        tamano="mediano"
      >
        {codigo ? (
          <MandarCodigo
            key={codigo.id}
            persona={{
              id: codigo.id,
              nombre: codigo.nombre,
              telefonoTapado: codigo.telefonoTapado,
            }}
            tipo={tipoDeCodigo(codigo)}
            telegram={telegram}
            alCerrar={() => setCodigo(null)}
            alCancelar={() => setCodigo(null)}
            alAviso={setAviso}
            alImprimir={(c, venceEn) => {
              const p = codigo;
              setCodigo(null);
              setHoja([tiraDe(p, c, venceEn)]);
              setHojaAbierta(true);
            }}
          />
        ) : null}
      </Hoja>

      <Hoja
        abierto={telefono !== null}
        alCerrar={() => setTelefono(null)}
        titulo={telefono?.nombre ?? ""}
        tituloLargo
        tamano="mediano"
      >
        {telefono ? (
          <CambiarTelefono
            key={telefono.id}
            persona={{ id: telefono.id, nombre: telefono.nombre }}
            tieneTelefono={Boolean(telefono.telefonoTapado)}
            alCancelar={() => setTelefono(null)}
            alAviso={setAviso}
            alGuardado={() => setTelefono(null)}
          />
        ) : null}
      </Hoja>

      <CambiarDatos persona={datos} alCerrar={() => setDatos(null)} alGuardar={setAviso} />

      <Alerta
        abierto={baja !== null}
        alCerrar={() => setBaja(null)}
        titulo={baja ? `¿Dar de baja a ${baja.p.nombre}?` : ""}
        mensaje={
          <>
            Deja de entrar desde este momento, en todos sus equipos.
            <CambiarTambienElEnlace
              de={baja}
              alCambiar={(cambiar) => setBaja((b) => b && { ...b, cambiar })}
            />
          </>
        }
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setBaja(null) },
          {
            etiqueta: "Dar de baja",
            estilo: "destructiva",
            alElegir: () => {
              const b = baja;
              setBaja(null);
              if (!b) return;
              const { p } = b;
              const visto = b.cambiar ? b.enlace : null;
              iniciar(async () => {
                setError(null);
                const r = await quitarPersonaAccion(p.id, visto).catch(
                  siFallaLaAccion(() => ({
                    ok: false as const,
                    error: `${noSabemosSi("se dio de baja")}${visto ? " Revisa también el enlace en Configuración › Colegiada." : ""}`,
                  })),
                );
                router.refresh();
                if (!r.ok) return setError(r.error);
                const enlace = visto && (await comoQuedoElEnlace(visto, r.enlace, zona));
                setAviso(avisoAlQuitar(nombreSinApellido2(p.nombre), r.yaQuitada, enlace, zona));
              });
            },
          },
        ]}
      />

      <Notificacion
        visible={aviso !== null}
        alCerrar={() => setAviso(null)}
        titulo={typeof aviso === "string" ? aviso : (aviso?.titulo ?? "")}
        mensaje={typeof aviso === "string" ? undefined : aviso?.mensaje}
        icono="cheque"
        tono="verde"
        duracion={aviso && typeof aviso !== "string" ? 7000 : 2600}
      />
    </>,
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

const NOMBRES_DE_DATOS = {
  nombre: { nombre: "Nombre", cambio: "El nombre ya cambió" },
  grupo: { nombre: "Grupo", cambio: "El grupo ya cambió" },
  servicio_origen: { nombre: "Servicio de origen", cambio: "El servicio de origen ya cambió" },
};

const enUnRenglon = (texto: string) => texto.replace(/\s+/g, " ").trim();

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
  const { visto, clave, guardado } = useVisto<DatosDeColegiadaVistos>(persona.id, {
    nombre: persona.nombre,
    grupo: persona.grupo,
    servicio_origen: persona.servicioOrigen,
  });
  const { abrir, tarjeta } = useTarjetaDeChoque();

  /** Manda solo lo que cambió, comparado con lo que se vio. */
  function guardar(v: Visto<DatosDeColegiadaVistos>) {
    setError(null);
    const mio = {
      nombre: enUnRenglon(nombre),
      grupo,
      servicio_origen: enUnRenglon(origen) || null,
    };
    const cambios = {
      ...(mio.nombre !== enUnRenglon(v.nombre) ? { nombre: mio.nombre } : {}),
      ...(grupo !== v.grupo ? { grupo } : {}),
      ...(mio.servicio_origen !== (enUnRenglon(v.servicio_origen ?? "") || null)
        ? { servicioOrigen: origen }
        : {}),
    };
    if (!Object.keys(cambios).length) {
      alCerrar();
      return alGuardar("Datos guardados.");
    }
    iniciar(async () => {
      const r: Resultado = await cambiarDatosColegiada(persona.id, cambios, {
        visto: v,
        clave: clave([cambios, v]),
      }).catch(siFallaLaAccion(() => ({ ok: false as const, error: noSabemosSi() })));
      if (r.ok) {
        alCerrar();
        return alGuardar("Datos guardados.");
      }
      const choque = r.choque;
      if (!choque) return setError(r.error);
      abrir(choque, {
        modo: "elegir",
        descripcion: persona.nombre,
        ...textosDelChoque(choque, {
          nombres: NOMBRES_DE_DATOS,
          escribir: (dato, valor) =>
            dato === "grupo"
              ? (GRUPOS.find((g) => g.valor === valor)?.titulo ?? "")
              : escribirTexto(valor),
          mio,
          visto: v,
        }),
        alPoner: () => guardar(guardado(vistoTrasChoque(v, choque))),
        alDejar: () => {
          const ahora = vistoTrasChoque(v, choque);
          guardado(ahora);
          const datos = loDeAhora(choque);
          if ("nombre" in datos) setNombre(ahora.nombre);
          if ("grupo" in datos) setGrupo(ahora.grupo);
          if ("servicio_origen" in datos) setOrigen(ahora.servicio_origen ?? "");
        },
      });
    });
  }

  return (
    <form
      className="flex flex-col gap-4 pb-4"
      onSubmit={(e) => {
        e.preventDefault();
        guardar(visto);
      }}
    >
      {tarjeta}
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
