import { randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { esPinValido, problemaPinNuevo } from "@/lib/acceso/pin";
import {
  codigoDeInvitacion,
  COOKIE_REGISTRO,
  gradoYRotante,
  limpiarNombre,
  problemaSolicitud,
  esDeColegiada,
  type DatosSolicitud,
  type ServicioDelHospital,
  type EstadoSolicitud,
  type MiSolicitud,
  type ResultadoRegistro,
} from "@/lib/acceso/registro";
import { leer, SIN_LEER } from "@/lib/acceso/sin-comprobar";
import { huellaEquipo } from "@/lib/servidor/equipo";
import { ipDelCliente, origenDeIp } from "@/lib/servidor/origen";
import { claveDeIntento } from "./acceso";
import { clientePrivilegiado } from "./cliente";
import { cookiesDelHospital } from "./entrada";
import { esFaltaDePimienta, prehashParaBase } from "./pimienta";
import { normalizarMatricula } from "@/lib/dominio/plantilla";

/**
 * Registro con un enlace o un QR (1003–1004), con la clave de servicio: quien abre el enlace no
 * tiene sesión. Sin ids libres: lo primero siempre es el código del enlace (de la URL o de la
 * cookie httpOnly gd_registro que deja /r/<código>), que la base canjea por su servicio; y el
 * teléfono (cookie gd_equipo, a la base solo su SHA-256). El servicio y la unidad nunca vienen
 * del cliente. Nada se escribe antes de comprobar que el código existe y está encendido.
 *
 * Frenos (claves propias, nunca las de la entrada con PIN):
 *  - registro_enlace: cada apertura de /r/<código>, 600 cada 10 min por red (como /h/).
 *  - registro_red: solicitudes enviadas, 30 cada hora por red y enlace (todo el servicio comparte
 *    la red del hospital: una reunión en la que se registran 20 pasa entera).
 *  - En la base: 3 por teléfono al día y 30 pendientes por servicio.
 */

const UN_ANIO = 400 * 24 * 60 * 60;

const FRENO = {
  registro_enlace: { maximo: 600, ventana: "600 seconds" },
  registro_red: { maximo: 30, ventana: "3600 seconds" },
} as const;

async function dentroDelFreno(operacion: keyof typeof FRENO, extra = ""): Promise<boolean> {
  const origen = origenDeIp(ipDelCliente(await headers()));
  // Sin dirección de red (fuera de Vercel sin cabecera confiable) no se junta todo en una clave.
  if (!origen) return true;
  const { maximo, ventana } = FRENO[operacion];
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("freno_por_ip", {
      p_clave: claveDeIntento(operacion, `${origen}|${extra}`),
      p_maximo: maximo,
      p_ventana: ventana,
      p_sumar: true,
    });
  if (error) throw new Error(`freno_por_ip falló: ${error.message}`);
  return data === true;
}

function opcionesCookie(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

export interface Invitacion {
  hospital: string;
  servicio: string;
  recibe: boolean;
  lleno: boolean;
  /** Dirección del hospital de esa unidad (para recordarla en este equipo; nunca se muestra). */
  hospitalCodigo: string | null;
}

/** El enlace vigente de ese código, o null (no existe o ya se cambió). Solo lee. */
async function invitacionDe(codigo: string): Promise<Invitacion | null> {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("invitacion_de_codigo", { p_codigo: codigo });
  if (error) throw new Error(`invitacion_de_codigo falló: ${error.message}`);
  const fila = data?.[0];
  if (!fila) return null;
  return {
    hospital: fila.hospital,
    servicio: fila.servicio,
    recibe: fila.recibe,
    lleno: fila.lleno,
    hospitalCodigo: fila.hospital_codigo ?? null,
  };
}

/**
 * /r/<código>: comprueba el código (tras el freno por red) y devuelve las cookies que se dejan en
 * este teléfono: el código del enlace (para el formulario y su espera) y, si el enlace está
 * vigente, la dirección del hospital (como /h/: la persona autorizada entra por el flujo normal).
 * Un código que no es de ningún servicio no deja nada. Lanza si no se pudo leer si lo es.
 */
export async function recibirEnlace(texto: string) {
  const codigo = codigoDeInvitacion(texto);
  if (!codigo || !(await dentroDelFreno("registro_enlace"))) return [];
  const leida = await leer(invitacionDe(codigo));
  const invitacion = leida === SIN_LEER ? null : leida;
  // Quien ya pidió con un enlace que luego se cambió sigue viendo cómo va su solicitud.
  const vigente = Boolean(invitacion);
  const deEsteEquipo = vigente ? null : await leer(estadoConCodigo(codigo, false));
  if (deEsteEquipo === SIN_LEER || (leida === SIN_LEER && !deEsteEquipo))
    throw new Error("No se pudo leer el enlace de registro");
  if (!vigente && !deEsteEquipo) return [];
  await huellaEquipo(true);
  return [
    { nombre: COOKIE_REGISTRO, valor: codigo, opciones: opcionesCookie(UN_ANIO) },
    ...(invitacion?.hospitalCodigo ? cookiesDelHospital(invitacion.hospitalCodigo) : []),
  ];
}

/** El código del enlace que este teléfono abrió (cookie gd_registro), o null. */
export async function codigoRecordado(): Promise<string | null> {
  return codigoDeInvitacion((await cookies()).get(COOKIE_REGISTRO)?.value);
}

async function estadoConCodigo(codigo: string, crear: boolean): Promise<MiSolicitud | null> {
  const equipo = await huellaEquipo(crear);
  if (!equipo) return null;
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("estado_de_mi_solicitud", { p_codigo: codigo, p_equipo: equipo });
  if (error) throw new Error(`estado_de_mi_solicitud falló: ${error.message}`);
  const f = data?.[0];
  if (!f) return null;
  return {
    estado: f.estado as EstadoSolicitud,
    nombre: f.nombre,
    categoria: (["medico_base", "colegiada_medico", "colegiada_asistente"].includes(f.categoria)
      ? f.categoria
      : "residente") as MiSolicitud["categoria"],
    grado: f.grado ?? null,
    rotante: f.rotante,
    creadaEn: f.creada_en,
    resueltaEn: f.resuelta_en ?? null,
    zonaHoraria: f.zona_horaria,
    persona:
      f.estado === "autorizada" && f.persona
        ? {
            ref: f.persona,
            nombre: f.nombre,
            grupo: f.persona_tipo ?? f.categoria,
            detalle: f.persona_detalle ?? null,
          }
        : null,
  };
}

export interface PantallaRegistro {
  invitacion: Invitacion | null;
  solicitud: MiSolicitud | null;
  /** La lista cerrada de servicios del hospital (vacía si la unidad no tiene colegiada). */
  servicios: ServicioDelHospital[];
}

/**
 * La lista cerrada de servicios del hospital del enlace (1101 → Quirófano 1007). La unidad la saca
 * la base del código del enlace vigente; vacía si no hay colegiada (el formulario no ofrece esas
 * categorías). Solo lee.
 */
async function serviciosDe(codigo: string): Promise<ServicioDelHospital[]> {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("servicios_de_registro", { p_codigo: codigo });
  if (error) throw new Error(`servicios_de_registro falló: ${error.message}`);
  return (data ?? []).map((f) => ({ id: f.id, nombre: f.nombre, opera: f.opera }));
}

/** Lo que ve /registro: el enlace de este teléfono y su última solicitud. Solo lee. */
export async function pantallaRegistro(): Promise<PantallaRegistro> {
  const codigo = await codigoRecordado();
  if (!codigo) return { invitacion: null, solicitud: null, servicios: [] };
  const [invitacion, solicitud] = await Promise.all([
    invitacionDe(codigo),
    estadoConCodigo(codigo, false),
  ]);
  // La lista solo con el enlace vigente y encendido, y tras el freno de cada apertura.
  const servicios =
    invitacion?.recibe && (await dentroDelFreno("registro_enlace").catch(() => false))
      ? await serviciosDe(codigo).catch(() => [])
      : [];
  return { invitacion, solicitud, servicios };
}

/**
 * Manda la solicitud: el código de este teléfono (cookie), los datos y el PIN de 6 ya confirmado.
 * El id de la solicitud lo genera el servidor (es el que tendrá la persona) y el PIN viaja solo
 * como prehash atado a él. La respuesta nunca dice si el nombre ya existe.
 */
export async function registrarSolicitud(
  datos: DatosSolicitud,
  pin: string,
): Promise<ResultadoRegistro> {
  const codigo = await codigoRecordado();
  if (!codigo) return "apagado";
  // Primero el enlace: si no existe o está apagado, nada se escribe.
  const invitacion = await invitacionDe(codigo);
  if (!invitacion || !invitacion.recibe) return "apagado";
  if (invitacion.lleno) return "lleno";
  if (problemaSolicitud(datos) || !esPinValido(pin) || problemaPinNuevo(pin)) return "error";
  if (!(await dentroDelFreno("registro_red", codigo))) return "demasiadas";
  const equipo = await huellaEquipo(true);
  if (!equipo) return "error";
  const id = randomUUID();
  let prehash: string;
  try {
    prehash = prehashParaBase(id, pin);
  } catch (e) {
    if (esFaltaDePimienta(e)) return "configuracion";
    throw e;
  }
  const { grado, rotante } = gradoYRotante(datos);
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("fn_registrar_solicitud", {
      p_codigo: codigo,
      p_id: id,
      p_nombre: limpiarNombre(datos.nombre),
      p_categoria: datos.categoria ?? "",
      p_grado: grado as string,
      p_rotante: rotante,
      p_prehash: prehash,
      p_equipo: equipo,
      p_servicio_hospital: esDeColegiada(datos.categoria)
        ? (datos.servicioHospital ?? undefined)
        : undefined,
      p_matricula:
        datos.categoria === "medico_base" ? normalizarMatricula(datos.matricula ?? "") : undefined,
    });
  // 22023 de la colegiada: un servicio que ya no está, de otra unidad o que solo asiste.
  if (error) return error.code === "22023" && esDeColegiada(datos.categoria) ? "servicio" : "error";
  return (
    ["recibida", "ya_pendiente", "apagado", "lleno", "demasiadas"].includes(data ?? "")
      ? data
      : "error"
  ) as ResultadoRegistro;
}

/** La persona retira su solicitud pendiente (desde este teléfono). */
export async function retirarSolicitud(): Promise<boolean> {
  const codigo = await codigoRecordado();
  const equipo = await huellaEquipo(false);
  if (!codigo || !equipo) return false;
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("fn_retirar_solicitud", { p_codigo: codigo, p_equipo: equipo });
  return !error && data === true;
}
