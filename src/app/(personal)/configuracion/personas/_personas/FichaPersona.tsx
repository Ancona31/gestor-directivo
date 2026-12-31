"use client";

import { useEffect, useId, useState, useTransition, type ReactNode } from "react";
import {
  Alerta,
  Avatar,
  Boton,
  clases,
  FilaLista,
  Icono,
  Insignia,
  Menu,
  Notificacion,
  useZona,
} from "@/componentes/ui";
import {
  aparato,
  aunNoEntra,
  cuandoFue,
  diaCorto,
  diasDeLaHoja,
  insigniasDe,
  nombreTres,
  sinPin,
  textoDeSuCodigo,
  textoEnvio,
  textoUltimoIngreso,
  textoSinCodigo,
  tipoDeCodigoPara,
  type PersonaAcceso,
} from "@/lib/acceso/accesos-jefatura";
import { horaDe } from "@/lib/acceso/cuando";
import { fechaHoraEn } from "@/lib/dominio/fechas";
import {
  DIAS_SEMANA,
  empiezaEl,
  entraA,
  fechaCorta,
  GRADOS,
  iniciales,
  listaDias,
  cuandoCierra,
  periodo,
  terminoRotacion,
  textoPeriodo,
  TIPOS_AUSENCIA,
  TURNOS_LABORALES,
  type ActividadSemanal,
  type TurnoLaboral,
} from "@/lib/dominio/plantilla";
import { pestanaPersonas, RUTA_ROL_TRATANTE } from "@/lib/navegacion/configuracion";
import { quitarFotoDePersona } from "@/lib/servidor/acciones-foto";
import { anularCodigos } from "@/lib/servidor/codigos-jefatura";
import { crearInstalacionSuplente } from "@/lib/servidor/jefatura";
import { ImprimirHojaCodigos, type DatosHoja, type TiraCodigo } from "../../../_acceso/HojaCodigos";
import {
  anularSuplencia,
  cerrarDispositivosDe,
  desbloquearPin,
  revocarDispositivo,
  revocarEnlacePersona,
  type CampoPersona,
} from "../../../jefatura/acciones";
import { EnlaceNuevo } from "../../../jefatura/_componentes/EnlaceNuevo";
import { LetraDeGuardia, LetrasDeGuardia } from "../../../jefatura/_componentes/LetraDeGuardia";
import { Pregunta, type DefinicionPregunta } from "../../../jefatura/_componentes/Pregunta";
import { useCambios } from "../../../jefatura/_componentes/useCambios";
import { useGuardadosDePersona } from "../../../jefatura/_componentes/useGuardadosDePersona";
import { fichaDeAcceso, type EquipoDePersona } from "../../../jefatura/accesos/acciones";
import { EditarRotacion } from "../../../jefatura/accesos/EditarRotacion";
import { FichaAcceso } from "../../../jefatura/accesos/FichaAcceso";
import { TONO_INSIGNIA } from "../../../jefatura/accesos/tonos";
import type { GuardiaCatalogo, PersonaFicha } from "../../../jefatura/datos";
import { CandadoTitular } from "../../_comun/candado";
import { noHuboRespuesta, guardarAccion } from "@/lib/navegacion/acciones";
import { soloLeer } from "@/lib/navegacion/fila";

interface EdicionAbierta {
  titulo: string;
  /** Debajo del título; si no, el nombre de la persona. */
  descripcion?: string;
  definicion: DefinicionPregunta;
  vaciable?: boolean;
  guardar: (valor: string | number | null | string[]) => void;
}

const OPCIONES_DIAS = DIAS_SEMANA.map((d) => ({ valor: String(d.dia), etiqueta: d.nombre }));
const TITULOS_CAMPO: Record<CampoPersona, string> = {
  nombre_completo: "Nombre completo",
  matricula: "Matrícula",
  grado: "Grado",
  turno: "Turno laboral",
  telegram_usuario: "Usuario de Telegram",
};
const BOTON_MENU =
  "relative inline-flex size-9 items-center justify-center rounded-full text-acento active:bg-relleno after:absolute after:-inset-1 after:content-['']";

/**
 * Ficha única de una persona del servicio (Configuración › Personas y acceso, entrega 2A; maqueta
 * configuracion-organizacion.html, sección B): en secciones que se abren al tocarlas, lo que antes
 * estaba en la ficha de Plantilla o Residentes y en la de Accesos: Datos, Acceso, Equipos, Papeles,
 * Ausencias y Dar de baja. No tiene lógica propia: llama a las MISMAS acciones del servidor
 * (jefatura/acciones, Accesos) y abre las MISMAS hojas (Pregunta, «Mandar código» y «Teléfono» de
 * Accesos, el enlace de la cuenta del suplente). Quién puede qué lo decide la base, como hoy; la
 * suplencia solo la nombra el jefe titular (al suplente le sale el candado).
 */
export function FichaPersona({
  persona: p,
  acceso,
  foto,
  guardias,
  relevo,
  esModerador,
  titular,
  telegram,
  datosHoja,
  hoy,
  conNombre = true,
  alReactivarRotacion,
}: {
  persona: PersonaFicha;
  /** Su estado de acceso (Accesos); null si no está activa. */
  acceso: PersonaAcceso | null;
  foto: string | null;
  guardias: GuardiaCatalogo[];
  /** El día de las 07:00 siguientes: desde ahí vale un cambio de guardia. */
  relevo: string;
  /** ¿Modera la colegiada? null si quien mira no puede saberlo. */
  esModerador: boolean | null;
  titular: boolean;
  telegram: boolean;
  datosHoja: DatosHoja;
  hoy: string;
  /** El nombre en la cabecera de la ficha (en el teléfono ya va en el título grande). */
  conNombre?: boolean;
  /** «Reactivar rotación» de quien ya terminó la suya. */
  alReactivarRotacion?: () => void;
}) {
  const zona = useZona();
  const anio = Number(hoy.slice(0, 4));
  const esBase = p.tipo === "medico_base";
  // Terminó su rotación: sigue activo en la plantilla, pero ya no entra ni tiene guardia.
  const termino = p.activo && terminoRotacion(p, hoy);
  const cierra = p.finRotacion
    ? cuandoCierra({ finRotacion: p.finRotacion, cierre: p.cierre }, anio, zona)
    : null;
  // Aún entrega su última guardia: su acceso se cierra hoy mismo, a la hora de corte.
  const porCerrar = termino && p.cierre !== null && new Date(p.cierre.en) > new Date();
  const { guardar, ocupado, avisos, error, limpiar } = useCambios();
  const [edicion, setEdicion] = useState<EdicionAbierta | null>(null);
  // Con las letras de su guardia abiertas: cómo guardarla, con lo que se veía al abrirlas.
  const [cambiarGuardia, setCambiarGuardia] = useState<((id: string) => void) | null>(null);
  const idLetras = useId();
  const protegidos = useGuardadosDePersona({
    cambios: { guardar, limpiar },
    guardias,
    hoy,
    cerrarPregunta: () => {
      setEdicion(null);
      setCambiarGuardia(null);
      setGuardarPeriodo(null);
    },
  });
  // Con «Rotación» abierta: cómo guardarla, con lo que se veía al abrirla.
  const [guardarPeriodo, setGuardarPeriodo] = useState<ReturnType<
    typeof protegidos.periodoDeRotacion
  > | null>(null);
  const [confirmar, setConfirmar] = useState<"baja" | "equipos" | "revocar" | "foto" | null>(null);
  const [vistaAcceso, setVistaAcceso] = useState<"codigo" | "telefono" | null>(null);
  const [enlaceNuevo, setEnlaceNuevo] = useState<{
    url: string;
    titulo: string;
    descripcion: string;
  } | null>(null);
  const [pendientes, setPendientes] = useState<TiraCodigo[]>([]);
  const [hojaAbierta, setHojaAbierta] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [equipos, setEquipos] = useState<EquipoDePersona[] | null>(null);
  const [, iniciar] = useTransition();

  // Sus equipos (la misma lectura que la ficha de Accesos), al abrir la sección.
  function leerEquipos() {
    void soloLeer(fichaDeAcceso, p.id)
      .catch(noHuboRespuesta)
      .then((r) => {
        if (r.ok) setEquipos(r.equipos);
      });
  }

  // Códigos impresos pendientes: avisar antes de salir de la página (se perderían).
  useEffect(() => {
    if (!pendientes.length) return;
    const antes = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", antes);
    return () => window.removeEventListener("beforeunload", antes);
  }, [pendientes.length]);

  function editarCampo(campo: CampoPersona) {
    const definicion: DefinicionPregunta =
      campo === "grado"
        ? {
            tipo: "opcion",
            valor: p.grado,
            opciones: GRADOS.map((g) => ({ valor: g, etiqueta: g })),
          }
        : campo === "turno"
          ? {
              tipo: "opcion",
              valor: p.turno,
              opciones: Object.entries(TURNOS_LABORALES).map(([valor, etiqueta]) => ({
                valor,
                etiqueta,
              })),
            }
          : campo === "matricula"
            ? {
                tipo: "texto",
                valor: p.matricula ?? "",
                teclado: "numeric",
                marcador: "Solo números",
              }
            : campo === "telegram_usuario"
              ? { tipo: "texto", valor: p.telegram ?? "", marcador: "@usuario o teléfono" }
              : { tipo: "texto", valor: p.nombre, autocompletar: "off" };
    const guardarDato = protegidos.dato(p, campo, TITULOS_CAMPO[campo]);
    setEdicion({
      titulo: TITULOS_CAMPO[campo],
      ...(campo === "turno" && deFuera
        ? {
            descripcion: `Con su turno, ${p.nombre} queda como médico de base: conserva su historial y su acceso ya no termina con la suplencia.`,
          }
        : {}),
      definicion,
      vaciable: campo === "telegram_usuario" || (campo === "matricula" && !esBase),
      guardar: (valor) => guardarDato(valor === null ? null : String(valor)),
    });
  }

  function editarDias(actividad: ActividadSemanal) {
    const guardarDias = protegidos.dias(p, actividad);
    setEdicion({
      titulo: actividad === "quirofano" ? "Días de quirófano" : "Días de consulta",
      definicion: { tipo: "varias", valor: p.dias[actividad].map(String), opciones: OPCIONES_DIAS },
      guardar: (valor) => guardarDias((Array.isArray(valor) ? valor : []).map(Number)),
    });
  }

  function alternarLetras() {
    if (cambiarGuardia) return setCambiarGuardia(null);
    const cambiar = protegidos.guardia(p);
    setCambiarGuardia(() => cambiar);
  }

  /** Rotación: de planta, o rotante con su primer y su último día. */
  function editarRotacion() {
    const guardarRotacion = protegidos.periodoDeRotacion(p);
    setGuardarPeriodo(() => guardarRotacion);
  }

  // Quien ya terminó no cambia su fecha: vuelve con otro periodo.
  const cambiarRotacion = termino ? alReactivarRotacion : editarRotacion;

  function pedirSuplencia() {
    const guardarSuplencia = protegidos.suplencia(p);
    setEdicion({
      titulo: "Suplente desde",
      definicion: { tipo: "fecha", valor: hoy, minimo: hoy },
      guardar: (desde) => {
        if (typeof desde !== "string") return;
        setEdicion({
          titulo: "Suplente hasta",
          definicion: { tipo: "fecha", valor: desde, minimo: desde },
          guardar: (hasta) => {
            if (typeof hasta !== "string") return;
            guardarSuplencia(desde, hasta);
          },
        });
      },
    });
  }

  function enlaceDeCuenta() {
    guardar(
      async () => {
        const r = await crearInstalacionSuplente(p.id);
        return r.ok ? { ok: true as const, valor: r.enlace } : r;
      },
      (url) => {
        setEnlaceNuevo({
          url,
          titulo: p.tieneCuenta ? "Enlace para contraseña nueva" : `Cuenta de ${p.nombre}`,
          descripcion:
            "Sirve una sola vez y vence en 72 horas. Entrégaselo en persona: con él pone su contraseña y registra su huella o cara.",
        });
        return null;
      },
    );
  }

  function avisar(texto: string) {
    setAviso(texto);
  }

  const estadoAcceso = acceso ? insigniasDe(acceso, anio) : [];
  const sinCodigo = acceso && textoSinCodigo(acceso, hoy, anio);
  // Al suplente de fuera que hoy no puede tener código no le falta nada: se dicen sus fechas.
  const faltaPin = sinPin(acceso) && !sinCodigo;
  const deFuera = Boolean(acceso && acceso.fuera !== undefined);
  const faltaEntrar = p.activo && !termino && !sinCodigo && aunNoEntra(acceso);
  const envio = acceso && !acceso.ultimoIngreso ? textoEnvio(acceso, new Date(), zona) : null;
  const tipoCodigo = acceso ? tipoDeCodigoPara(acceso) : "alta";
  const nEquipos = equipos?.length ?? acceso?.equipos ?? p.dispositivos;
  const suplenteHoy = p.suplencias.some((x) => x.desde <= hoy && hoy <= x.hasta);
  const papeles = [
    p.suplencias.length ? (suplenteHoy ? "Suplente de jefatura" : "Suplente por fechas") : null,
    esModerador ? "Moderador de la colegiada" : null,
  ].filter(Boolean) as string[];

  return (
    <article className="flex min-w-0 flex-col gap-3" data-ficha-persona={p.id}>
      <header className="flex items-center gap-3 px-1 pb-2">
        <Avatar texto={iniciales(p.nombre)} semilla={p.id} tamano="grande" foto={foto} />
        <div className="flex min-w-0 flex-col gap-1">
          {conNombre ? (
            <h2 className="text-titulo-2 font-semibold text-balance text-texto [overflow-wrap:anywhere]">
              {p.nombre}
            </h2>
          ) : null}
          <p className="text-subencabezado text-texto-secundario">
            {esBase
              ? ["Médico de base", datosHoja.servicio].filter(Boolean).join(" · ")
              : [
                  p.grado ? `Residente ${p.grado}` : "Residente",
                  p.guardia ? `guardia ${p.guardia.nombre}` : entraA(p, hoy),
                  empiezaEl(p, hoy),
                ]
                  .filter(Boolean)
                  .join(" · ")}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {!p.activo ? <Insignia tono="gris">Dado de baja</Insignia> : null}
            {termino && p.finRotacion ? (
              <Insignia tono="gris">
                Terminó su rotación el {fechaCorta(p.finRotacion, anio)}
              </Insignia>
            ) : null}
            {papeles.map((x) => (
              <Insignia key={x} tono="acento">
                {x}
              </Insignia>
            ))}
            {p.ausenteHoy ? (
              <Insignia tono="naranja" icono="calendario">
                {TIPOS_AUSENCIA[p.ausenteHoy.tipo]} hasta el {fechaCorta(p.ausenteHoy.hasta, anio)}
              </Insignia>
            ) : null}
            {faltaEntrar ? <Insignia tono="naranja">Aún no entra</Insignia> : null}
            {(termino || (faltaEntrar && !deFuera)
              ? []
              : estadoAcceso.slice(faltaEntrar ? -1 : 0)
            ).map((i) => (
              <Insignia key={i.texto} tono={TONO_INSIGNIA[i.tono]}>
                {i.texto}
              </Insignia>
            ))}
          </div>
        </div>
      </header>

      {avisos}

      {termino ? (
        <div className="esquina-continua flex flex-col gap-3 rounded-grupo bg-superficie px-4 py-3.5">
          <p className="text-cuerpo text-pretty text-texto">
            {porCerrar
              ? `Terminó su rotación y salió de su guardia. Su acceso se cierra ${cierra}, para que alcance a entregarla. Su historial se conserva.`
              : `Se dio de baja al terminar su rotación. Su acceso se cerró ${cierra} y salió de su guardia. Su historial se conserva.`}
          </p>
          <Boton onClick={alReactivarRotacion} data-reactivar="">
            Reactivar rotación
          </Boton>
        </div>
      ) : null}

      {faltaEntrar && acceso ? (
        <div
          className="esquina-continua flex flex-col gap-3 rounded-grupo bg-superficie px-4 py-3.5"
          data-aun-no-entra=""
        >
          <p className="text-cuerpo text-pretty text-texto">
            Aún no entra. Se agregó el {diaCorto(p.agregadoEn, new Date(), zona)} y{" "}
            {textoDeSuCodigo(acceso, new Date(), zona)}. Conserva su lugar
            {esBase ? "" : " y su guardia"}: entra con su código y ahí crea su PIN.
          </p>
          <Boton onClick={() => setVistaAcceso("codigo")}>
            {acceso.codigo || acceso.vencioEn || acceso.estado === "codigo_anulado"
              ? "Mandar otro código"
              : "Mandar código"}
          </Boton>
        </div>
      ) : null}

      <Seccion
        id="datos"
        titulo="Datos"
        abierta
        estado={
          esBase
            ? p.turno
              ? TURNOS_LABORALES[p.turno as TurnoLaboral]
              : "Sin turno"
            : termino
              ? (p.grado ?? "Sin grado")
              : p.guardia
                ? `${p.grado ?? "Sin grado"} · guardia ${p.guardia.nombre}`
                : (entraA(p, hoy) ?? "Sin guardia")
        }
        atencion={!esBase && !p.guardia && !p.proximaGuardia && p.activo && !termino}
      >
        <FilaLista
          titulo="Nombre"
          detalle={p.nombre}
          onClick={() => editarCampo("nombre_completo")}
        />
        <FilaLista
          titulo="Matrícula"
          valor={p.matricula ?? "Sin matrícula"}
          onClick={() => editarCampo("matricula")}
        />
        {esBase ? (
          <>
            <FilaLista
              titulo="Turno laboral"
              detalle={deFuera ? "Al ponérselo queda como médico de base" : undefined}
              valor={p.turno ? TURNOS_LABORALES[p.turno as TurnoLaboral] : "Sin turno"}
              onClick={() => editarCampo("turno")}
            />
            <FilaLista
              titulo="Días de quirófano"
              detalle={listaDias(p.dias.quirofano)}
              onClick={() => editarDias("quirofano")}
            />
            <FilaLista
              titulo="Días de consulta"
              detalle={listaDias(p.dias.consulta)}
              onClick={() => editarDias("consulta")}
            />
            {p.activo ? (
              <FilaLista
                titulo="Lugar en el rol"
                valor={p.ordenRol ? `${p.ordenRol}.º` : "Fuera del rol"}
                href={RUTA_ROL_TRATANTE}
              />
            ) : null}
          </>
        ) : (
          <>
            <FilaLista
              titulo="Grado"
              valor={p.grado ?? "Sin grado"}
              onClick={() => editarCampo("grado")}
            />
            {!p.activo || termino ? (
              <FilaLista
                titulo="Guardia"
                detalle={termino ? "Salió de su guardia al terminar" : undefined}
                valor={termino ? undefined : (p.guardia?.nombre ?? "Sin guardia")}
              />
            ) : (
              <>
                <FilaLista
                  titulo="Guardia"
                  detalle={
                    p.proximaGuardia ? (
                      <span className="text-acento">{entraA(p, hoy)}</span>
                    ) : undefined
                  }
                  accesorio={
                    <LetraDeGuardia
                      persona={p}
                      abierta={cambiarGuardia !== null}
                      controla={idLetras}
                      alAlternar={alternarLetras}
                    />
                  }
                />
                {cambiarGuardia ? (
                  <li>
                    <LetrasDeGuardia
                      id={idLetras}
                      persona={p}
                      guardias={guardias}
                      relevo={relevo}
                      hoy={hoy}
                      ocupado={ocupado}
                      alElegir={cambiarGuardia}
                      alCerrar={() => setCambiarGuardia(null)}
                    />
                  </li>
                ) : null}
              </>
            )}
            <FilaLista
              titulo="Rotación"
              detalle={textoPeriodo(p, anio)}
              onClick={p.activo ? cambiarRotacion : undefined}
            />
            {p.rotacionesAnteriores.length ? (
              <FilaLista
                titulo="Rotaciones anteriores"
                detalle={p.rotacionesAnteriores
                  .map((r) =>
                    r.inicio
                      ? periodo(r.inicio, r.fin, anio)
                      : `hasta el ${fechaCorta(r.fin, anio)}`,
                  )
                  .join(" · ")}
              />
            ) : null}
          </>
        )}
      </Seccion>

      <Seccion
        id="acceso"
        titulo="Acceso"
        estado={
          !p.activo
            ? "Ya no entra"
            : termino
              ? porCerrar
                ? "Se cierra hoy"
                : "Cerrado"
              : faltaPin
                ? "Falta su PIN"
                : acceso
                  ? (estadoAcceso.at(deFuera ? -1 : 0)?.texto ?? "Activo")
                  : "Activo"
        }
        atencion={p.activo && !termino && (faltaPin || Boolean(p.pinBloqueadoHasta))}
        abierta
      >
        {acceso ? (
          <>
            <FilaLista
              icono="candado"
              colorIcono={sinPin(acceso) ? "naranja" : "verde"}
              titulo="Estado del PIN"
              detalle={
                envio ??
                (sinPin(acceso)
                  ? "Aún no lo crea"
                  : [
                      "Ya lo creó",
                      acceso.ultimoIngreso ? textoUltimoIngreso(acceso, new Date(), zona) : null,
                    ]
                      .filter(Boolean)
                      .join(" · "))
              }
            />
            {termino ? null : sinCodigo ? (
              <FilaLista icono="reloj" colorIcono="gris" titulo={sinCodigo} />
            ) : (
              <FilaLista
                icono="enviar"
                colorIcono="azul"
                titulo={
                  <span className="text-acento">
                    {tipoCodigo === "alta" ? "Mandar otro código" : "Restablecer PIN"}
                  </span>
                }
                detalle={
                  tipoCodigo === "alta"
                    ? "Para su primer ingreso; dura 7 días"
                    : "Le das un código y crea su PIN nuevo"
                }
                onClick={() => setVistaAcceso("codigo")}
              />
            )}
            <FilaLista
              icono="telefono"
              colorIcono="gris"
              titulo="Teléfono"
              detalle={
                <span className="tabular-nums">{acceso.telefonoTapado ?? "Sin teléfono"}</span>
              }
              onClick={() => setVistaAcceso("telefono")}
            />
            {acceso.codigo ? (
              <FilaLista
                icono="reloj"
                colorIcono="gris"
                titulo="Anular su código"
                detalle={
                  acceso.codigo.tipo === "alta"
                    ? `Código de alta · válido hasta el ${diaCorto(acceso.codigo.venceEn, new Date(), zona)}`
                    : `Código para PIN nuevo · vence a las ${horaDe(acceso.codigo.venceEn, zona)}`
                }
                onClick={() =>
                  guardar(
                    async () => {
                      const r = await anularCodigos(p.id);
                      return r.ok
                        ? { ok: true as const, valor: undefined }
                        : { ok: false as const, error: "No se pudo anular. Vuelve a intentarlo." };
                    },
                    () => ({ mensaje: "Código anulado. Ya no sirve." }),
                  )
                }
              />
            ) : null}
          </>
        ) : null}
        {p.activo && p.pinBloqueadoHasta ? (
          <>
            <FilaLista
              icono="candado"
              colorIcono="rojo"
              titulo="PIN bloqueado"
              detalle={`Cinco intentos fallidos. Se libera solo a las ${fechaHoraEn(new Date(p.pinBloqueadoHasta), zona)}.`}
            />
            <FilaLista
              accion
              titulo={ocupado ? "Desbloqueando…" : "Desbloquear PIN"}
              deshabilitada={ocupado}
              onClick={() =>
                guardar(
                  () => desbloquearPin(p.id),
                  () => ({ mensaje: `${p.nombre} ya puede volver a usar su PIN.` }),
                )
              }
            />
          </>
        ) : null}
        {esBase ? (
          <FilaLista
            icono="enviar"
            colorIcono="gris"
            titulo="Telegram"
            valor={p.telegram ?? "Sin registrar"}
            onClick={() => editarCampo("telegram_usuario")}
          />
        ) : null}
        {!esBase && p.activo ? (
          <FilaLista
            icono="calendario"
            colorIcono="gris"
            titulo="Acceso hasta"
            valor={cierra ? undefined : "Sin fecha"}
            detalle={
              cierra
                ? termino && !porCerrar
                  ? `Se cerró ${cierra}`
                  : `${cierra[0].toUpperCase()}${cierra.slice(1)}${p.cierre?.deGuardia ? ": su último día está de guardia y alcanza a entregarla" : ""}`
                : undefined
            }
            onClick={termino ? undefined : editarRotacion}
          />
        ) : null}
        {p.activo && p.enlace ? (
          <>
            <FilaLista
              icono="escudo"
              colorIcono={p.enlace.agotado ? "naranja" : "gris"}
              titulo="Enlace personal anterior"
              detalle={
                p.enlace.agotado
                  ? "Llegó al máximo de dispositivos: ya no abre. Entra con su nombre y su PIN."
                  : `Creado el ${fechaHoraEn(new Date(p.enlace.desde), zona)}`
              }
            />
            <FilaLista
              accion
              destructiva
              titulo="Revocar enlace…"
              onClick={() => setConfirmar("revocar")}
            />
          </>
        ) : null}
        {foto && p.activo ? (
          <FilaLista
            icono="persona"
            colorIcono="gris"
            titulo="Quitar foto"
            onClick={() => setConfirmar("foto")}
          />
        ) : null}
        {!p.activo ? (
          <Renglon>Al darlo de baja se cerraron sus equipos y se apagó su PIN.</Renglon>
        ) : null}
      </Seccion>

      {p.activo ? (
        <Seccion
          id="equipos"
          titulo="Equipos"
          alAbrir={leerEquipos}
          estado={nEquipos ? `${nEquipos} ${nEquipos === 1 ? "abierto" : "abiertos"}` : "Ninguno"}
        >
          {equipos?.length ? (
            equipos.map((e) => {
              const a = aparato(e.navegador);
              return (
                <FilaLista
                  key={e.id}
                  icono={e.compartida ? "barra-lateral" : a.icono}
                  colorIcono="gris"
                  titulo={e.compartida ? "Computadora del piso" : (e.etiqueta ?? a.nombre)}
                  detalle={`Último uso: ${cuandoFue(e.ultimoUso, new Date(), zona).toLowerCase()}`}
                  extremo={
                    e.compartida ? undefined : (
                      <Boton
                        variante="gris"
                        tamano="compacto"
                        onClick={() =>
                          guardarAccion(
                            iniciar,
                            {
                              nombre: "Cerrar el equipo",
                              accion: revocarDispositivo,
                              args: () => [e.id],
                              repetible: false,
                            },
                            (r) => {
                              if (!r.ok) return avisar(r.error);
                              setEquipos((xs) => (xs ? xs.filter((x) => x.id !== e.id) : xs));
                              avisar("Equipo cerrado.");
                            },
                          )
                        }
                      >
                        Cerrar
                      </Boton>
                    )
                  }
                />
              );
            })
          ) : (
            <Renglon>
              {equipos === null && nEquipos
                ? "Cargando sus equipos…"
                : "Todavía no abre la aplicación en ningún equipo."}
            </Renglon>
          )}
          {nEquipos > 0 ? (
            <FilaLista
              accion
              destructiva
              titulo="Cerrar todos sus equipos…"
              onClick={() => setConfirmar("equipos")}
            />
          ) : null}
        </Seccion>
      ) : null}

      {esBase && p.activo ? (
        <Seccion
          id="papeles"
          titulo="Papeles"
          estado={papeles.length ? papeles.join(" · ") : "Ninguno"}
        >
          {p.suplencias.map((x) => (
            <FilaLista
              key={x.id}
              icono="persona"
              colorIcono="indigo"
              titulo="Suplente de jefatura"
              detalle={periodo(x.desde, x.hasta, anio)}
              accesorio={
                titular ? (
                  <Menu
                    etiqueta={`Opciones de la suplencia ${periodo(x.desde, x.hasta, anio)}`}
                    claseDisparador={BOTON_MENU}
                    opciones={[
                      {
                        etiqueta: "Anular suplencia",
                        icono: "basura",
                        destructiva: true,
                        alElegir: () =>
                          guardar(
                            () => anularSuplencia(x.id),
                            () => ({ mensaje: `Se anuló la suplencia de ${p.nombre}.` }),
                          ),
                      },
                    ]}
                  />
                ) : undefined
              }
            />
          ))}
          {titular ? (
            <FilaLista accion titulo="Nombrar suplente…" onClick={pedirSuplencia} />
          ) : (
            <FilaLista
              icono="persona"
              colorIcono="gris"
              titulo="Nombrar suplente"
              detalle="Solo lo nombra el jefe titular"
              accesorio={<CandadoTitular />}
            />
          )}
          {p.suplencias.length > 0 || p.tieneCuenta ? (
            <FilaLista
              accion
              titulo={p.tieneCuenta ? "Enlace para contraseña nueva" : "Crear su cuenta"}
              deshabilitada={ocupado}
              onClick={enlaceDeCuenta}
            />
          ) : null}
          {esModerador !== null ? (
            <FilaLista
              icono="personas"
              colorIcono="indigo"
              titulo="Moderador de la colegiada"
              valor={esModerador ? "Sí" : "No"}
              href={pestanaPersonas("colegiada").href}
            />
          ) : null}
        </Seccion>
      ) : null}

      {p.activo || p.ausencias.length ? (
        <Seccion
          id="ausencias"
          titulo="Ausencias"
          estado={
            p.ausencias.length
              ? `${p.ausencias.length} ${p.ausencias.length === 1 ? "próxima" : "próximas"}`
              : "Ninguna"
          }
        >
          {p.ausencias.map((a) => (
            <FilaLista
              key={a.id}
              icono="calendario"
              colorIcono={a.tipo === "vacaciones" ? "verde" : "naranja"}
              titulo={TIPOS_AUSENCIA[a.tipo]}
              detalle={periodo(a.desde, a.hasta, anio)}
              accesorio={
                <Menu
                  etiqueta={`Opciones de la ausencia ${periodo(a.desde, a.hasta, anio)}`}
                  claseDisparador={BOTON_MENU}
                  opciones={[
                    {
                      etiqueta: "Quitar ausencia",
                      icono: "basura",
                      destructiva: true,
                      alElegir: () => protegidos.quitarAusencia(p, a),
                    },
                  ]}
                />
              }
            />
          ))}
          {p.activo ? (
            <FilaLista
              accion
              titulo="Registrar ausencia…"
              href={`/jefatura/plantilla/${p.id}/ausencia?volver=configuracion`}
              transicion="presentar"
            />
          ) : null}
        </Seccion>
      ) : null}

      <Seccion id="baja" titulo={p.activo ? "Dar de baja" : "Reactivar"}>
        {p.activo ? (
          <>
            <Renglon>Ya no podrá entrar. Su historial se conserva.</Renglon>
            <FilaLista
              accion
              destructiva
              titulo="Dar de baja…"
              onClick={() => setConfirmar("baja")}
            />
          </>
        ) : (
          <FilaLista
            accion
            titulo="Reactivar"
            deshabilitada={ocupado}
            onClick={() => protegidos.cambiarA(p, true)}
          />
        )}
      </Seccion>

      <Pregunta
        abierta={edicion !== null}
        titulo={edicion?.titulo ?? ""}
        descripcion={edicion?.descripcion ?? p.nombre}
        definicion={edicion?.definicion ?? null}
        vaciable={edicion?.vaciable}
        alCerrar={() => setEdicion(null)}
        alGuardar={(v) => edicion?.guardar(v)}
        guardando={ocupado}
        error={error}
      />
      <EditarRotacion
        persona={p}
        guardar={guardarPeriodo}
        hoy={hoy}
        ocupado={ocupado}
        error={error}
        alCerrar={() => setGuardarPeriodo(null)}
      />
      {protegidos.tarjeta}

      {acceso ? (
        <FichaAcceso
          persona={vistaAcceso ? acceso : null}
          foto={foto}
          vistaInicial={vistaAcceso ?? "codigo"}
          telegram={telegram}
          restablecer
          alCerrar={() => setVistaAcceso(null)}
          alPedir={() => setVistaAcceso(null)}
          alAviso={avisar}
          alImprimir={(x, codigo, venceEn) => {
            setPendientes((ts) => [
              ...ts.filter((t) => t.persona !== x.id),
              {
                persona: x.id,
                nombre: x.nombre,
                grupo: esBase ? "Médico de base" : "Residente",
                codigo,
                venceEn,
                ...diasDeLaHoja(x),
              },
            ]);
            setHojaAbierta(true);
          }}
        />
      ) : null}

      <ImprimirHojaCodigos
        abierta={hojaAbierta && pendientes.length > 0}
        tiras={pendientes}
        datos={datosHoja}
        alCerrar={() => setHojaAbierta(false)}
        alTerminar={() => {
          setHojaAbierta(false);
          setPendientes([]);
        }}
      />

      <Alerta
        abierto={confirmar === "baja"}
        alCerrar={() => setConfirmar(null)}
        icono="persona"
        tonoIcono="rojo"
        titulo={`¿Dar de baja a ${p.nombre}?`}
        mensaje={
          esBase
            ? "Sale de la lista de nombres y del rol de médico tratante. No se borra nada: lo puedes reactivar."
            : "Sale de la lista de nombres. No se borra nada: lo puedes reactivar."
        }
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmar(null) },
          {
            etiqueta: "Dar de baja",
            estilo: "destructiva",
            alElegir: () => protegidos.cambiarA(p, false, () => setConfirmar(null)),
          },
        ]}
      />

      <Alerta
        abierto={confirmar === "equipos"}
        alCerrar={() => setConfirmar(null)}
        icono="telefono"
        tonoIcono="rojo"
        titulo={`¿Cerrar los equipos de ${nombreTres(p.nombre)}?`}
        mensaje="Su PIN sigue sirviendo: entra otra vez con su nombre y su PIN."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmar(null) },
          {
            etiqueta: "Cerrar",
            estilo: "destructiva",
            alElegir: () =>
              guardar(
                () => cerrarDispositivosDe(p.id),
                (n) => {
                  setEquipos((xs) => (xs ? xs.filter((x) => x.compartida) : xs));
                  return {
                    mensaje: `Se cerraron ${n} equipo${n === 1 ? "" : "s"} de ${p.nombre}.`,
                  };
                },
                () => setConfirmar(null),
              ),
          },
        ]}
      />

      <Alerta
        abierto={confirmar === "revocar"}
        alCerrar={() => setConfirmar(null)}
        icono="escudo"
        tonoIcono="rojo"
        titulo={`¿Revocar el enlace de ${p.nombre}?`}
        mensaje="Deja de servir y sus dispositivos quedan fuera hasta que entre con su nombre y su PIN."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmar(null) },
          {
            etiqueta: "Revocar",
            estilo: "destructiva",
            alElegir: () =>
              guardar(
                () => revocarEnlacePersona(p.id),
                (n) => ({
                  mensaje: `Enlace de ${p.nombre} revocado${n ? `; se cerraron ${n} dispositivo${n === 1 ? "" : "s"}` : ""}.`,
                }),
                () => setConfirmar(null),
              ),
          },
        ]}
      />

      <Alerta
        abierto={confirmar === "foto"}
        alCerrar={() => setConfirmar(null)}
        titulo="¿Quitar la foto?"
        mensaje={`Se quitará la foto de ${p.nombre}. Si es residente, tendrá que subir otra al volver a entrar.`}
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmar(null) },
          {
            etiqueta: "Quitar",
            estilo: "destructiva",
            alElegir: () => {
              setConfirmar(null);
              guardar(
                async () => {
                  const r = await quitarFotoDePersona(p.id);
                  return r.ok ? { ok: true as const, valor: undefined } : r;
                },
                () => ({ mensaje: "Foto quitada." }),
              );
            },
          },
        ]}
      />

      <EnlaceNuevo
        enlace={enlaceNuevo?.url ?? null}
        nombre={p.nombre}
        titulo={enlaceNuevo?.titulo}
        descripcion={enlaceNuevo?.descripcion}
        alCerrar={() => setEnlaceNuevo(null)}
      />

      <Notificacion
        visible={aviso !== null}
        alCerrar={() => setAviso(null)}
        titulo={aviso ?? ""}
        icono="cheque"
        tono="verde"
        duracion={2600}
      />
    </article>
  );
}

/**
 * Una sección de la ficha que se abre al tocarla (maqueta: Datos, Acceso, Equipos…): su nombre,
 * cómo está (en una línea) y, dentro, sus renglones.
 */
function Seccion({
  id,
  titulo,
  estado,
  atencion = false,
  abierta = false,
  alAbrir,
  children,
}: {
  id: string;
  titulo: string;
  estado?: string;
  atencion?: boolean;
  abierta?: boolean;
  /** Al abrirla (p. ej. leer sus equipos solo cuando se miran). */
  alAbrir?: () => void;
  children: ReactNode;
}) {
  return (
    <details
      open={abierta}
      onToggle={(e) => {
        if (e.currentTarget.open) alAbrir?.();
      }}
      data-seccion={id}
      className="group esquina-continua overflow-hidden rounded-grupo bg-superficie"
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-2.5 select-none active:bg-resaltado [&::-webkit-details-marker]:hidden">
        <span className="shrink-0 text-cuerpo font-semibold text-texto">{titulo}</span>
        <span
          className={clases(
            "min-w-0 flex-1 text-right text-subencabezado text-pretty",
            atencion ? "font-semibold text-naranja-texto" : "text-texto-secundario",
          )}
        >
          {estado}
        </span>
        <Icono
          nombre="chevron-derecha"
          tamano={15}
          grosor={2.6}
          className="shrink-0 text-texto-terciario transition-transform duration-(--duracion-corta) group-open:rotate-90 motion-reduce:transition-none"
        />
      </summary>
      <ul role="list" className="list-none border-t border-separador pl-0">
        {children}
      </ul>
    </details>
  );
}

/** Un renglón de texto dentro de una sección (explicación breve, sin acción). */
function Renglon({ children }: { children: ReactNode }) {
  return (
    <li className="px-4 py-3 text-subencabezado text-pretty text-texto-secundario">{children}</li>
  );
}
