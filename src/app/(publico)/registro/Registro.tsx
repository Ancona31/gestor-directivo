"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type ReactNode } from "react";
import {
  Alerta,
  Avatar,
  Aviso,
  Boton,
  Campo,
  clases,
  clasesBoton,
  ControlSegmentado,
  Icono,
  IconoRecuadro,
  type ColorSistema,
  type NombreIcono,
} from "@/componentes/ui";
import { FlujoCrearPin } from "@/app/(personal)/_acceso/FlujoCrearPin";
import { RUTA_ENTRADA } from "@/lib/acceso/rutas-acceso";
import {
  mensajeRegistro,
  primerNombre,
  problemaSolicitud,
  textoCategoria,
  esDeColegiada,
  nombreBuscable,
  serviciosPara,
  type CategoriaSolicitud,
  type MiSolicitud,
  type ServicioDelHospital,
} from "@/lib/acceso/registro";
import { cuandoPaso } from "@/lib/acceso/cuando";
import { TEXTO_HOSPITAL_SIN_LEER, TEXTO_REGISTRO_SIN_LEER } from "@/lib/acceso/sin-comprobar";
import { GRADOS, iniciales, type Grado } from "@/lib/dominio/plantilla";
import { pedirAcceso, retirarMiSolicitud } from "@/lib/servidor/registro";
import { Entrada } from "../entrada/Entrada";
import { noHuboRespuesta, guardarAccion } from "@/lib/navegacion/acciones";

interface InvitacionVisible {
  hospital: string;
  servicio: string;
  recibe: boolean;
  lleno: boolean;
}

/** Encabezado centrado de cada pantalla (ícono o avatar, título y detalle). */
function Cabecera({
  icono,
  color = "azul",
  grande = false,
  inicio,
  titulo,
  detalle,
}: {
  icono?: NombreIcono;
  color?: ColorSistema;
  /** Ícono redondo grande (las pantallas de estado). */
  grande?: boolean;
  inicio?: ReactNode;
  titulo: ReactNode;
  detalle?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 pt-2 text-center">
      {inicio ??
        (icono && grande ? (
          <span
            className={clases(
              "grid size-[72px] place-items-center rounded-full",
              color === "verde"
                ? "bg-verde-suave text-verde-texto"
                : color === "gris"
                  ? "bg-relleno text-texto-secundario"
                  : "bg-acento-suave text-acento",
            )}
          >
            <Icono nombre={icono} tamano={38} grosor={2.2} />
          </span>
        ) : icono ? (
          <IconoRecuadro icono={icono} color={color} className="size-14! rounded-[14px]!" />
        ) : null)}
      <div className="flex flex-col gap-1">
        <h1 className="text-titulo-1 text-balance text-texto">{titulo}</h1>
        {detalle ? (
          <p className="text-subencabezado text-balance text-texto-secundario">{detalle}</p>
        ) : null}
      </div>
    </div>
  );
}

/** Tarjeta con quién pidió y qué (nunca otras personas). */
function Resumen({
  nombre,
  detalle,
  extremo,
}: {
  nombre: string;
  detalle: string;
  extremo?: ReactNode;
}) {
  return (
    <div className="esquina-continua flex items-center gap-3 rounded-grupo bg-superficie px-4 py-3">
      <Avatar texto={iniciales(nombre)} semilla={nombre} tamano="chico" />
      <span className="flex min-w-0 flex-1 flex-col">
        <b className="text-cuerpo font-semibold text-texto [overflow-wrap:anywhere]">{nombre}</b>
        <small className="text-pie text-texto-secundario">{detalle}</small>
      </span>
      {extremo}
    </div>
  );
}

function Marca({ hospital }: { hospital: string | null }) {
  return (
    <p className="mt-auto pt-2 text-center text-pie text-texto-terciario">
      Argus{hospital ? ` · ${hospital}` : ""}
    </p>
  );
}

function Paso({ n, hecho, children }: { n: number; hecho?: boolean; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5 text-subencabezado text-texto-secundario">
      <span
        className={clases(
          "grid size-6 shrink-0 place-items-center rounded-full font-redondeada text-[0.8125rem] font-bold",
          hecho ? "bg-verde text-sobre-verde" : "bg-relleno text-texto",
        )}
        aria-hidden="true"
      >
        {hecho ? <Icono nombre="cheque" tamano={14} grosor={2.6} /> : n}
      </span>
      <span className="min-w-0 pt-0.5 text-pretty">{children}</span>
    </li>
  );
}

export function Registro({
  sinLeer = false,
  invitacion,
  servicios = [],
  solicitud,
  hospitalRecordado,
  hospitalSinLeer = false,
  generadoEn,
}: {
  /** No se pudo leer el enlace: no se sabe si recibe solicitudes. */
  sinLeer?: boolean;
  /** El enlace que abrió este teléfono, si sigue vigente. */
  invitacion: InvitacionVisible | null;
  /** La lista cerrada de servicios del hospital del enlace (vacía sin colegiada). */
  servicios?: ServicioDelHospital[];
  /** La última solicitud de este teléfono con ese enlace. */
  solicitud: MiSolicitud | null;
  /** Nombre del hospital que este equipo recuerda (para entrar). */
  hospitalRecordado: string | null;
  /** No se pudo leer el hospital que recuerda. */
  hospitalSinLeer?: boolean;
  generadoEn: string;
}) {
  const router = useRouter();
  const ahora = new Date(generadoEn);
  const hospital = invitacion?.hospital ?? hospitalRecordado;
  const [otra, setOtra] = useState(false);
  const [retirar, setRetirar] = useState(false);
  const [ocupado, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const estado = solicitud?.estado ?? null;
  const puedePedir = Boolean(invitacion?.recibe && !invitacion.lleno);

  // Autorizada: la entrada de siempre, con su nombre ya puesto (solo su PIN).
  if (estado === "autorizada" && solicitud?.persona) {
    if (!hospitalRecordado)
      return (
        <EnlaceEntrar
          titulo={`Ya tienes acceso, ${primerNombre(solicitud.nombre)}`}
          detalle={
            hospitalSinLeer
              ? TEXTO_HOSPITAL_SIN_LEER
              : "Abre la dirección de tu hospital (la del QR de tu servicio) y entra con tu nombre y tu PIN."
          }
          hospital={hospital}
        />
      );
    return <Entrada hospital={hospitalRecordado} inicial="nombre" autorizada={solicitud.persona} />;
  }

  if (estado === "pendiente" && solicitud) {
    return (
      <div className="flex flex-col gap-6 animate-paso-adelante" data-registro="enviada">
        <Cabecera
          icono="reloj"
          grande
          titulo="Tu solicitud está con Jefatura"
          detalle="En cuanto la autoricen podrás entrar con tu nombre y tu PIN."
        />
        <Resumen
          nombre={solicitud.nombre}
          detalle={`${textoCategoria(solicitud)} · enviada ${cuandoPaso(solicitud.creadaEn, ahora, solicitud.zonaHoraria)}`}
        />
        <ol className="flex list-none flex-col gap-2.5 pl-0">
          <Paso n={1} hecho>
            <b className="font-semibold text-texto">Solicitud enviada</b> con tu PIN guardado.
          </Paso>
          <Paso n={2}>
            <b className="font-semibold text-texto">Jefatura la autoriza.</b> No tienes que esperar
            en esta pantalla.
          </Paso>
          <Paso n={3}>
            <b className="font-semibold text-texto">Vuelve a abrir este enlace</b> (o el QR) en este
            teléfono para entrar.
          </Paso>
        </ol>
        {error ? (
          <Aviso tono="error" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
        <Boton variante="gris" ancho="completo" cargando={ocupado} onClick={() => setRetirar(true)}>
          Retirar mi solicitud
        </Boton>
        <Marca hospital={hospital} />
        <Alerta
          abierto={retirar}
          alCerrar={() => setRetirar(false)}
          titulo="¿Retirar tu solicitud?"
          mensaje="Tu PIN se borra. Podrás enviar otra con este mismo enlace."
          acciones={[
            { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setRetirar(false) },
            {
              etiqueta: "Retirar",
              estilo: "destructiva",
              alElegir: () => {
                setRetirar(false);
                guardarAccion(
                  iniciar,
                  {
                    nombre: "Retirar la solicitud",
                    accion: retirarMiSolicitud,
                    args: () => [],
                    repetible: false,
                  },
                  (ok) => {
                    if (!ok) setError("No se pudo retirar. Vuelve a intentarlo.");
                    else router.refresh();
                  },
                );
              },
            },
          ]}
        />
      </div>
    );
  }

  if (estado === "rechazada" && solicitud && !otra) {
    return (
      <div className="flex flex-col gap-6 animate-paso-adelante" data-registro="no-autorizada">
        <Cabecera
          icono="cruz"
          color="gris"
          grande
          titulo="Jefatura no autorizó esta solicitud"
          detalle="Si crees que es un error, habla con tu jefatura. Tu PIN se borró."
        />
        <Resumen
          nombre={solicitud.nombre}
          detalle={`${textoCategoria(solicitud)} · enviada ${cuandoPaso(solicitud.creadaEn, ahora, solicitud.zonaHoraria)}`}
        />
        {puedePedir ? (
          <Boton variante="tintado" ancho="completo" onClick={() => setOtra(true)}>
            Enviar otra solicitud
          </Boton>
        ) : null}
        <Marca hospital={hospital} />
      </div>
    );
  }

  if (!invitacion || !invitacion.recibe || invitacion.lleno) {
    return (
      <div className="flex flex-col gap-6 animate-paso-adelante" data-registro="apagado">
        <Cabecera
          icono="candado"
          color="gris"
          grande
          titulo={
            invitacion?.lleno && invitacion.recibe
              ? "Jefatura tiene muchas solicitudes por revisar"
              : sinLeer
                ? TEXTO_REGISTRO_SIN_LEER
                : "Este enlace no está recibiendo solicitudes"
          }
          detalle={
            invitacion?.lleno && invitacion.recibe
              ? "Vuelve a abrir este enlace más tarde."
              : sinLeer
                ? "Abre otra vez el enlace o el QR."
                : "Pídele a tu jefatura el enlace o el QR nuevo."
          }
        />
        <Link
          href={RUTA_ENTRADA}
          className={clasesBoton({ variante: "tintado", ancho: "completo" })}
        >
          ¿Ya tienes acceso? Entrar
        </Link>
        <Marca hospital={hospital} />
      </div>
    );
  }

  return (
    <Formulario
      invitacion={invitacion}
      servicios={servicios}
      aviso={
        estado === "vencida"
          ? "Tu solicitud anterior caducó sin respuesta. Puedes enviar otra."
          : null
      }
      alEnviar={() => router.refresh()}
    />
  );
}

function EnlaceEntrar({
  titulo,
  detalle,
  hospital,
}: {
  titulo: string;
  detalle: string;
  hospital: string | null;
}) {
  return (
    <div className="flex flex-col gap-6 animate-paso-adelante" data-registro="autorizada">
      <Cabecera icono="cheque" color="verde" grande titulo={titulo} detalle={detalle} />
      <Link href={RUTA_ENTRADA} className={clasesBoton({ ancho: "completo" })}>
        Entrar
      </Link>
      <Marca hospital={hospital} />
    </div>
  );
}

/** «Pide tu acceso» y «Crea tu PIN»: tres toques más escribir su nombre y su PIN dos veces. */
function Formulario({
  invitacion,
  servicios,
  aviso,
  alEnviar,
}: {
  invitacion: InvitacionVisible;
  /** La lista cerrada de servicios del hospital (vacía: la unidad no tiene colegiada). */
  servicios: ServicioDelHospital[];
  aviso: string | null;
  alEnviar: () => void;
}) {
  const id = useId();
  const [paso, setPaso] = useState<"datos" | "pin">("datos");
  const [nombre, setNombre] = useState("");
  const [categoria, setCategoria] = useState<CategoriaSolicitud | null>(null);
  const [grado, setGrado] = useState<Grado | null>(null);
  const [rotante, setRotante] = useState(false);
  const [servicioHospital, setServicioHospital] = useState<string | null>(null);
  const [matricula, setMatricula] = useState("");
  const datos = { nombre, categoria, grado, rotante, servicioHospital, matricula };
  const listo = !problemaSolicitud(datos);
  const elegido = servicios.find((x) => x.id === servicioHospital) ?? null;
  const resumenCategoria = textoCategoria({
    categoria: categoria ?? "residente",
    grado,
    rotante,
    servicioHospital: elegido?.nombre ?? null,
  });

  function elegir(c: CategoriaSolicitud) {
    setCategoria(c);
    if (c !== "residente") {
      setGrado(null);
      setRotante(false);
    }
    // Un servicio que solo asiste no vale para un médico: se vuelve a elegir.
    if (!serviciosPara(c, servicios).some((x) => x.id === servicioHospital))
      setServicioHospital(null);
  }

  if (paso === "pin")
    return (
      <div className="flex flex-col gap-6 animate-paso-adelante" data-registro="pin">
        <Cabecera
          inicio={<Avatar texto={iniciales(nombre)} semilla={nombre} tamano="grande" />}
          titulo={`Crea tu PIN, ${primerNombre(nombre)}`}
          detalle="6 números. Con él entrarás cuando Jefatura autorice tu acceso."
        />
        <Resumen
          nombre={nombre.replace(/\s+/g, " ").trim()}
          detalle={
            categoria === "medico_base"
              ? textoCategoria({ categoria, grado: null, rotante: false }, invitacion.servicio)
              : esDeColegiada(categoria)
                ? `${resumenCategoria} · Colegiada`
                : `${resumenCategoria} · ${invitacion.servicio}`
          }
          extremo={
            <button
              type="button"
              onClick={() => setPaso("datos")}
              className="shrink-0 rounded-md px-1 text-subencabezado text-acento active:opacity-50"
            >
              Cambiar
            </button>
          }
        />
        <FlujoCrearPin
          alGuardar={async (pin) => {
            const r = await pedirAcceso(datos, pin).catch(noHuboRespuesta);
            const mensaje = typeof r === "string" ? mensajeRegistro(r) : r.mensaje;
            if (mensaje) return mensaje;
            alEnviar();
            return null;
          }}
        />
      </div>
    );

  return (
    <form
      className="flex flex-col gap-6 animate-paso-adelante"
      data-registro="formulario"
      onSubmit={(e) => {
        e.preventDefault();
        if (listo) setPaso("pin");
      }}
    >
      <Cabecera
        icono="persona-mas"
        titulo="Pide tu acceso"
        detalle={
          <>
            {invitacion.servicio}
            <br />
            {invitacion.hospital}
          </>
        }
      />
      {aviso ? <Aviso tono="info">{aviso}</Aviso> : null}
      <Campo
        etiqueta="Nombre completo"
        placeholder="Nombre y apellidos"
        autoComplete="name"
        autoCapitalize="words"
        maxLength={200}
        value={nombre}
        onChange={(e) => setNombre(e.target.value)}
        ayuda="Como aparece en tu gafete. Así te encontrará Jefatura."
      />
      <div className="flex flex-col gap-1.5">
        <span id={`${id}-categoria`} className="px-1 text-pie text-texto-secundario">
          Tu categoría
        </span>
        <div
          role="radiogroup"
          aria-labelledby={`${id}-categoria`}
          className="esquina-continua flex flex-col overflow-hidden rounded-grupo bg-superficie"
        >
          <OpcionCategoria
            elegida={categoria === "residente"}
            titulo="Residente"
            detalle="Del servicio o rotante"
            alElegir={() => elegir("residente")}
          />
          {categoria === "residente" ? (
            <div className="flex flex-col gap-2 pr-3.5 pb-3.5 pl-12" data-dato-extra="grado">
              <ControlSegmentado
                etiqueta="¿Eres del servicio o rotante?"
                opciones={[
                  { valor: "", etiqueta: "Del servicio" },
                  { valor: "rotante", etiqueta: "Rotante" },
                ]}
                valor={rotante ? "rotante" : ""}
                alCambiar={(v) => setRotante(v === "rotante")}
                anchoCompleto
              />
              <span id={`${id}-grado`} className="pt-1 text-pie text-texto-secundario">
                ¿Qué grado?
              </span>
              <div
                role="group"
                aria-labelledby={`${id}-grado`}
                className="grid grid-cols-4 gap-1.5"
              >
                {GRADOS.map((o) => (
                  <button
                    key={o}
                    type="button"
                    aria-pressed={grado === o}
                    onClick={() => setGrado(o)}
                    className={clases(
                      "min-h-11 rounded-full px-3 text-subencabezado font-semibold transition-colors duration-(--duracion-corta) motion-reduce:transition-none",
                      grado === o ? "bg-acento-solido text-sobre-acento" : "bg-relleno text-texto",
                    )}
                  >
                    {o}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <OpcionCategoria
            elegida={categoria === "medico_base"}
            titulo={`Médico de base de ${invitacion.servicio}`}
            alElegir={() => elegir("medico_base")}
            separada
          />
          {categoria === "medico_base" ? (
            <div className="pr-3.5 pb-3.5 pl-12" data-dato-extra="matricula">
              <Campo
                etiqueta="Tu matrícula"
                placeholder="00000000"
                inputMode="numeric"
                autoComplete="off"
                enterKeyHint="next"
                maxLength={20}
                value={matricula}
                onChange={(e) => setMatricula(e.target.value)}
              />
            </div>
          ) : null}
          {servicios.length ? (
            <>
              <OpcionCategoria
                elegida={categoria === "colegiada_medico"}
                titulo="Médico de otra especialidad u otro servicio"
                detalle="Para la programación colegiada"
                alElegir={() => elegir("colegiada_medico")}
                separada
              />
              {categoria === "colegiada_medico" ? (
                <ListaServicios
                  servicios={serviciosPara("colegiada_medico", servicios)}
                  elegido={servicioHospital}
                  alElegir={setServicioHospital}
                />
              ) : null}
              <OpcionCategoria
                elegida={categoria === "colegiada_asistente"}
                titulo="Asistente de la colegiada"
                detalle="Enfermería, almacén, CEyE y otros"
                alElegir={() => elegir("colegiada_asistente")}
                separada
              />
              {categoria === "colegiada_asistente" ? (
                <ListaServicios
                  servicios={serviciosPara("colegiada_asistente", servicios)}
                  elegido={servicioHospital}
                  alElegir={setServicioHospital}
                />
              ) : null}
            </>
          ) : null}
        </div>
      </div>
      <Boton type="submit" ancho="completo" tamano="grande" disabled={!listo}>
        Continuar
      </Boton>
      <p className="-mt-2 text-center text-pie text-texto-secundario">
        ¿Ya tienes acceso?{" "}
        <Link href={RUTA_ENTRADA} className="font-semibold text-acento">
          Entrar
        </Link>
      </p>
    </form>
  );
}

/**
 * «¿De qué servicio?» (maqueta, pantalla 2): la lista cerrada del hospital, de un toque; con muchos,
 * un buscador que solo filtra la misma lista (nunca texto libre).
 */
function ListaServicios({
  servicios,
  elegido,
  alElegir,
}: {
  servicios: ServicioDelHospital[];
  elegido: string | null;
  alElegir: (id: string) => void;
}) {
  const id = useId();
  const [filtro, setFiltro] = useState("");
  const buscado = nombreBuscable(filtro);
  const visibles = buscado
    ? servicios.filter((s) => nombreBuscable(s.nombre).includes(buscado))
    : servicios;
  return (
    <div className="flex flex-col gap-2 pr-3.5 pb-3.5 pl-12" data-dato-extra="servicio">
      <span id={`${id}-servicio`} className="text-pie text-texto-secundario">
        ¿De qué servicio?
      </span>
      {servicios.length > 6 ? (
        <label className="flex min-h-10 items-center gap-2 rounded-[10px] bg-relleno px-2.5 text-subencabezado text-texto-secundario">
          <Icono nombre="lupa" tamano={16} grosor={2} />
          <input
            type="search"
            value={filtro}
            onChange={(e) => setFiltro(e.target.value)}
            placeholder="Buscar servicio"
            aria-label="Buscar servicio"
            className="min-w-0 flex-1 bg-transparent text-texto outline-none"
          />
        </label>
      ) : null}
      <div
        role="radiogroup"
        aria-labelledby={`${id}-servicio`}
        className="flex max-h-64 flex-col overflow-y-auto rounded-[10px] bg-fondo"
      >
        {visibles.length ? (
          visibles.map((s, i) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={elegido === s.id}
              onClick={() => alElegir(s.id)}
              className={clases(
                "flex min-h-11 items-center justify-between gap-2 px-3 text-left text-subencabezado active:bg-relleno",
                i > 0 && "shadow-[inset_0_0.5px_0_var(--color-separador)]",
                elegido === s.id ? "font-semibold text-acento" : "text-texto",
              )}
            >
              <span className="min-w-0 [overflow-wrap:anywhere]">{s.nombre}</span>
              {elegido === s.id ? <Icono nombre="cheque" tamano={16} grosor={2.4} /> : null}
            </button>
          ))
        ) : (
          <p className="px-3 py-2.5 text-subencabezado text-texto-secundario">
            Ningún servicio con ese nombre.
          </p>
        )}
      </div>
    </div>
  );
}

function OpcionCategoria({
  elegida,
  titulo,
  detalle,
  alElegir,
  separada = false,
}: {
  elegida: boolean;
  titulo: string;
  detalle?: string;
  alElegir: () => void;
  separada?: boolean;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={elegida}
      onClick={alElegir}
      className={clases(
        "flex min-h-[52px] w-full items-center gap-3 px-3.5 py-2 text-left active:bg-relleno",
        separada && "shadow-[inset_0_0.5px_0_var(--color-separador)]",
      )}
    >
      <span
        aria-hidden="true"
        className={clases(
          "grid size-[22px] shrink-0 place-items-center rounded-full border-2",
          elegida ? "border-acento-solido bg-acento-solido" : "border-relleno-fuerte",
        )}
      >
        {elegida ? <span className="size-2 rounded-full bg-sobre-acento" /> : null}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-cuerpo text-texto [overflow-wrap:anywhere]">{titulo}</span>
        {detalle ? <small className="text-pie text-texto-secundario">{detalle}</small> : null}
      </span>
    </button>
  );
}
