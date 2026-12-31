import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { ocupar } from "./momento-seguro";
import { avisarVersionNueva, esClienteDesactualizado } from "./version-nueva";

/**
 * Ayudante ÚNICO para llamar acciones de servidor desde el cliente (fallas de fondo del 6 dic,
 * punto 4). Antes, ~46 llamadas hacían `.catch(() => null)`: si la PWA quedó abierta durante un
 * despliegue, la acción ya no existe en el servidor y la interfaz fallaba en silencio. Ahora:
 *
 * - Cliente desactualizado (acción inexistente, fragmento que ya no está): «hay versión nueva»,
 *   y la app se recarga sola en el siguiente momento seguro (AvisoVersionNueva).
 * - Cualquier otro error (sin red, el servidor tronó): queda un aviso visible («No se pudo
 *   completar…»), salvo en lecturas de fondo (fallaDeAccionCallada) o cuando quien llama ya
 *   muestra su propio mensaje (siFallaLaAccion).
 * - Guardar algo (guardarAccion, enviarAccion): si se perdió la respuesta no se sabe si la base
 *   guardó. No se afirma ni que sí ni que no: queda un aviso que no se quita solo
 *   (src/app/AvisoSinRespuesta.tsx) con «Reintentar» (misma clave, mismos datos) o, si repetir no
 *   es seguro, «Actualizar y revisar».
 *
 * La guarda src/lib/navegacion/sin-errores-mudos.test.ts impide volver a `.catch(() => …)`.
 */

/** Evento de ventana con el que se pide el aviso de «no se pudo completar». */
export const EVENTO_FALLO_ACCION = "gestor:fallo-accion";

/** ¿Es el error de un cliente de otra versión? */
export function esErrorDeVersion(error: unknown): boolean {
  return unstable_isUnrecognizedActionError(error) || esClienteDesactualizado(error);
}

/** Si el error es de versión, lo atiende (recarga segura) y dice true. */
function atenderVersion(error: unknown): boolean {
  if (!esErrorDeVersion(error)) return false;
  avisarVersionNueva();
  return true;
}

function avisarFallo() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENTO_FALLO_ACCION));
}

/**
 * Para `.catch(fallaDeAccion)` donde antes había `.catch(() => null)`: devuelve null como antes,
 * pero el error ya no se calla.
 */
export function fallaDeAccion(error: unknown): null {
  if (!atenderVersion(error)) {
    console.error(error);
    avisarFallo();
  }
  return null;
}

/**
 * Lecturas de fondo (sondeos, latidos, precargas que se reintentan solas): un fallo pasajero no
 * merece aviso, pero el cliente desactualizado sí se atiende.
 */
export function fallaDeAccionCallada(error: unknown): null {
  atenderVersion(error);
  return null;
}

/**
 * `.catch(sinConexionCallada)` al leer la huella del en vivo: undefined es «no llegó la respuesta»,
 * distinto de null, «el servidor contestó y no la tiene».
 */
export function sinConexionCallada(error: unknown): undefined {
  atenderVersion(error);
  return undefined;
}

/**
 * Para quien ya muestra su propio mensaje de error con el valor de respaldo
 * (`.catch(siFallaLaAccion(() => ({ ok: false, error: "No hubo conexión." })))`): el cliente
 * desactualizado se atiende y no se repite el aviso genérico.
 */
export function siFallaLaAccion<T>(respaldo: () => T): (error: unknown) => T {
  return (error: unknown) => {
    atenderVersion(error);
    return respaldo();
  };
}

interface SinRespuesta {
  ok: false;
  codigo: "red";
  error: string;
  sesionVencida?: undefined;
  yaHecho?: undefined;
  bloqueo?: undefined;
  sinPin?: undefined;
}

/** Para quien muestra el error en su propio lugar y se perdió la respuesta de algo que guardaba. */
export const TEXTO_SIN_RESPUESTA =
  "No sabemos si se guardó. Lo escrito sigue aquí; revísalo antes de repetir.";

/**
 * `.catch(noHuboRespuesta)` al entrar, desbloquear o poner el PIN: volver a intentarlo es lo que toca (nada se
 * duplica) y el PIN nunca se guarda en el aviso. Trae los campos de las respuestas de acceso.
 */
export function noHuboRespuesta(
  error: unknown,
): SinRespuesta & { resultado: "error"; mensaje: string } {
  const r = noSabemos(error);
  const texto = "No llegó la respuesta. Revisa la conexión y vuelve a intentarlo.";
  return { ...r, error: texto, resultado: "error", mensaje: texto };
}

/** Para `useActionState`: sin respuesta, el formulario sigue en pie y lo dice en su error. */
export function formularioEnPie<E extends { error?: string | null }>(
  accion: (estado: E, datos: FormData) => Promise<E>,
): (estado: E, datos: FormData) => Promise<E> {
  return (estado, datos) =>
    accion(estado, datos).catch((e: unknown) => {
      // El formulario se vacía al terminar: el correo se devuelve, como en un intento fallido.
      const correo = datos.get("correo");
      return {
        ...estado,
        ...(typeof correo === "string" ? { correo } : {}),
        error: noHuboRespuesta(e).error,
      };
    });
}

/** El título del error de una hoja, según su código: solo afirma que no se guardó si así fue. */
export function tituloDeError(codigo: string | null | undefined): string {
  if (codigo === "sesion") return "Tu sesión terminó";
  return codigo === "red" ? "No llegó la respuesta" : "No se guardó";
}

/**
 * `.catch(noSabemos)` en las hojas que enseñan su error con lo escrito a la vista: no afirma si se
 * guardó. El código «red» distingue esto de un rechazo.
 */
export function noSabemos(error: unknown): SinRespuesta {
  unstable_rethrow(error);
  atenderVersion(error);
  return { ok: false, codigo: "red", error: TEXTO_SIN_RESPUESTA };
}

/**
 * Llama una acción ya iniciada (`await llamarAccion(guardarAccion(x))`): mientras está en curso,
 * la app no se recarga sola (es un «envío en curso»). Si falla, como fallaDeAccion (o callada).
 */
export async function llamarAccion<T>(
  promesa: Promise<T>,
  opciones: { callada?: boolean } = {},
): Promise<T | null> {
  const soltar = ocupar("envio");
  try {
    return await promesa;
  } catch (error) {
    return opciones.callada ? fallaDeAccionCallada(error) : fallaDeAccion(error);
  } finally {
    soltar();
  }
}

// ── Guardar sin dudas: guardado, rechazado o no sabemos ───────────────────────

/**
 * Cómo terminó una acción que guarda:
 * - `guardado`: la base lo confirmó.
 * - `rechazado`: el servidor contestó que no, con su motivo (también la sesión vencida, que cada
 *   pantalla trata como siempre con lo que trae `respuesta`).
 * - `no-sabemos`: no llegó la respuesta; pudo guardarse o no.
 * - `otra-version`: el servidor ya no conoce la acción de este cliente; no corrió. Lo atiende el
 *   aviso de versión nueva.
 */
export type Desenlace<R> =
  | { estado: "guardado"; respuesta: R }
  | { estado: "rechazado"; respuesta: R; motivo: string | null }
  | { estado: "no-sabemos" }
  | { estado: "otra-version" };

export interface PedidoDeAccion<A extends unknown[], R> {
  /** Qué se está guardando, para el aviso: «Agregar pendiente». */
  nombre: string;
  accion: (...args: A) => Promise<R>;
  /**
   * Los argumentos de la acción. `clave` es la de idempotencia: la misma mientras no se sepa que
   * estos datos se guardaron, y otra en cuanto cambian. Si la acción no lleva clave, se ignora.
   */
  args: (clave: string) => [...NoInfer<A>];
  /** Datos que no se ven en `args` (un FormData, p. ej.): distinguen un envío de otro. */
  datos?: unknown;
  /**
   * ¿Mandarla otra vez con los mismos datos deja lo mismo que mandarla una? Sí si la base respeta
   * la clave, o si repetir no cambia nada (deja el mismo valor, «ya estaba hecho»). Si no, el aviso
   * no ofrece reintentar: ofrece «Actualizar y revisar».
   */
  repetible: boolean;
  /**
   * Lo que cambia, si otro cambio puede dejarlo atrás: «serie:<id>», «alta:<estancia>». Al guardarse
   * algo sobre lo mismo, lo que se quedó sin respuesta ya no vale: se olvida su clave (repetirlo con
   * ella contestaría el resultado viejo) y su aviso (reintentarlo pisaría lo nuevo).
   */
  sobre?: string;
  /** Lo que espera detrás de este envío y se manda al reintentarlo: el aviso lo nombra. */
  detras?: () => string | null;
  /** La acción no devuelve nada (cerrar sesión): una respuesta vacía es que sí terminó. */
  sinValor?: boolean;
}

/** Un envío del que no se sabe si se guardó. */
export interface EnvioSinRespuesta {
  id: string;
  nombre: string;
  /** De qué paciente es, si se sabe y el nombre no lo dice ya. */
  paciente: string | null;
  /** Lo que tampoco se ha guardado porque iba detrás. */
  detras: string | null;
  /** Cerrar sesión y parecidos: no se guarda nada, se hace. */
  sinValor: boolean;
  /** Lo vuelve a mandar igual; null si repetirlo no es seguro. */
  reintentar: (() => void) | null;
  /** Se está mandando otra vez. */
  enviando: boolean;
}

/** Pacientes que tiene una pantalla: sus ids (su internamiento, sus pendientes) y su nombre. */
export type PacientesALaVista = () => Iterable<{ ids: readonly string[]; nombre: string }>;
const aLaVista = new Set<PacientesALaVista>();
/** La pantalla dice qué pacientes tiene, para que el aviso de un envío diga de quién es. */
export function decirDeQuien(pacientes: PacientesALaVista): () => void {
  aLaVista.add(pacientes);
  return () => aLaVista.delete(pacientes);
}
const ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
/** El paciente de un envío, por los ids que manda. Si no se reconoce, o son varios, no se dice ninguno. */
function deQuienEs(envio: string): string | null {
  const ids = new Set(envio.match(ID));
  if (!ids.size) return null;
  const nombres = new Set<string>();
  for (const pacientes of aLaVista)
    for (const p of pacientes()) if (p.ids.some((x) => ids.has(x))) nombres.add(p.nombre);
  const [nombre] = nombres;
  return nombres.size === 1 ? nombre : null;
}

/** Claves de los envíos que aún no se confirman: por acción y datos. Solo en memoria. */
const claves = new Map<string, { clave: string; sobre: string | null }>();
let sinRespuesta: readonly EnvioSinRespuesta[] = [];
const oyentes = new Set<() => void>();

function ponerSinRespuesta(lista: readonly EnvioSinRespuesta[]) {
  sinRespuesta = lista;
  for (const f of oyentes) f();
}

/** Lo que falta por saber, para el aviso (useSyncExternalStore). */
export const enviosSinRespuesta = () => sinRespuesta;
const NINGUNO: readonly EnvioSinRespuesta[] = [];
export const sinEnviosEnElServidor = () => NINGUNO;
export function alCambiarSinRespuesta(f: () => void): () => void {
  oyentes.add(f);
  return () => oyentes.delete(f);
}
/** La persona cierra el aviso. La clave se conserva: repetirlo a mano tampoco duplica. */
export function descartarSinRespuesta(id: string) {
  if (sinRespuesta.some((x) => x.id === id))
    ponerSinRespuesta(sinRespuesta.filter((x) => x.id !== id));
}

/** Cambia con la persona: lo que se quede sin respuesta después de eso ya no es de quien mira. */
let persona = 0;

/** Cambió la persona: lo que mandó la anterior no se reintenta ni se le enseña a quien sigue. */
export function olvidarSinRespuesta() {
  persona += 1;
  claves.clear();
  dudosos.clear();
  if (sinRespuesta.length) ponerSinRespuesta(NINGUNO);
}

/** Los que alguna vez quedaron sin respuesta y siguen sin saberse (aunque se cierre su aviso). */
const dudosos = new Set<string>();

/** Los envíos en camino, para decir «Guardando» mientras la base no contesta (AvisosDeGuardado). */
let enCamino: readonly { desde: number }[] = [];
const oyentesDeCamino = new Set<() => void>();
function ponerEnCamino(lista: typeof enCamino) {
  enCamino = lista;
  for (const f of oyentesDeCamino) f();
}
export const hayEnviosEnCamino = () => enCamino.length > 0;
/** Cuándo se mandó el que más lleva esperando; null si no hay ninguno. */
export const esperandoDesde = () => enCamino[0]?.desde ?? null;
export function alCambiarEnviosEnCamino(f: () => void): () => void {
  oyentesDeCamino.add(f);
  return () => oyentesDeCamino.delete(f);
}

/** Se guardó algo más nuevo sobre lo mismo: lo que se quedó sin respuesta ya no se repite. */
function dejarAtras(sobre: string) {
  for (const [id, c] of claves)
    if (c.sobre === sobre) {
      claves.delete(id);
      dudosos.delete(id);
      descartarSinRespuesta(id);
    }
}

function clasificar<R>(respuesta: R, sinValor: boolean): Desenlace<R> {
  if (respuesta === undefined || respuesta === null)
    return sinValor ? { estado: "guardado", respuesta } : { estado: "no-sabemos" };
  const r = respuesta as { ok?: unknown; error?: unknown; mensaje?: unknown };
  if (typeof respuesta !== "object" || r.ok !== false) return { estado: "guardado", respuesta };
  const motivo = [r.error, r.mensaje].find((x) => typeof x === "string") as string | undefined;
  return { estado: "rechazado", respuesta, motivo: motivo ?? null };
}

/** Lo que distingue un envío de otro: la acción y sus datos, sin la clave. */
export function identidad<A extends unknown[], R>(
  p: Pick<PedidoDeAccion<A, R>, "nombre" | "args" | "datos">,
): string {
  return `${p.nombre}\n${JSON.stringify([p.args(""), p.datos ?? null])}`;
}

/** ¿Quedó sin respuesta un envío igual? Entonces pudo guardarse: nada puede afirmar que no. */
export function quedoSinRespuesta<A extends unknown[], R>(p: PedidoDeAccion<A, R>): boolean {
  const id = identidad(p);
  return dudosos.has(id);
}

/** El servidor ya no conoce la acción: seguro que no corrió. */
function esAccionInexistente(error: unknown): boolean {
  return (
    unstable_isUnrecognizedActionError(error) ||
    (error instanceof Error && error.name === "UnrecognizedActionError")
  );
}

/** Manda la acción y dice cómo terminó. Una redirección de Next sigue su camino. */
export async function desenlaceDe<A extends unknown[], R>(
  p: PedidoDeAccion<A, R>,
  reintentar?: () => void,
): Promise<Desenlace<R>> {
  const id = identidad(p);
  const suya = persona;
  // Al mandarlo: cuando falta la respuesta puede estar a la vista otro paciente.
  const paciente =
    sinRespuesta.find((x) => x.id === id)?.paciente ?? deQuienEs(`${p.sobre ?? ""} ${id}`);
  const clave = claves.get(id)?.clave ?? crypto.randomUUID();
  claves.set(id, { clave, sobre: p.sobre ?? null });
  if (sinRespuesta.some((x) => x.id === id))
    ponerSinRespuesta(sinRespuesta.map((x) => (x.id === id ? { ...x, enviando: true } : x)));
  const soltar = ocupar("envio");
  const este = { desde: Date.now() };
  if (!p.sinValor) ponerEnCamino([...enCamino, este]);
  let d: Desenlace<R>;
  try {
    d = clasificar(await p.accion(...p.args(clave)), p.sinValor ?? false);
  } catch (error) {
    try {
      unstable_rethrow(error);
    } catch (deNext) {
      claves.delete(id);
      descartarSinRespuesta(id);
      throw deNext;
    }
    // Un fragmento que ya no está también es de otra versión, pero la acción sí pudo correr.
    const noCorrio = esAccionInexistente(error);
    if (!atenderVersion(error)) console.error(error);
    d = { estado: noCorrio ? "otra-version" : "no-sabemos" };
  } finally {
    soltar();
    if (!p.sinValor) ponerEnCamino(enCamino.filter((x) => x !== este));
  }
  if (suya !== persona) return d;
  if (d.estado === "no-sabemos") {
    dudosos.add(id);
    const envio: EnvioSinRespuesta = {
      id,
      nombre: p.nombre,
      paciente: paciente && !p.nombre.includes(paciente) ? paciente : null,
      detras: p.detras?.() ?? null,
      sinValor: p.sinValor ?? false,
      reintentar: p.repetible ? (reintentar ?? null) : null,
      enviando: false,
    };
    ponerSinRespuesta([...sinRespuesta.filter((x) => x.id !== id), envio]);
  } else {
    // Ya guardado, lo siguiente igual es otro envío. Un rechazo conserva la clave: no estorba.
    if (d.estado === "guardado") {
      claves.delete(id);
      dudosos.delete(id);
      if (p.sobre) dejarAtras(p.sobre);
    }
    descartarSinRespuesta(id);
  }
  return d;
}

/**
 * La respuesta del servidor (guardado o rechazado, como siempre), o null si no se sabe: el aviso ya
 * quedó puesto y la pantalla solo deja las cosas como estaban, con lo escrito. `reintentar` vuelve
 * a hacer lo mismo con los mismos datos.
 */
export async function enviarAccion<A extends unknown[], R>(
  p: PedidoDeAccion<A, R>,
  reintentar?: () => void,
): Promise<R | null> {
  const d = await desenlaceDe(p, reintentar);
  return d.estado === "guardado" || d.estado === "rechazado" ? d.respuesta : null;
}

/**
 * En lugar de una transición, para lo que se pinta antes de que conteste la base: mientras una
 * transición espera, React retiene las demás, también la navegación, y con mala red no se podía
 * cambiar de pantalla hasta que se guardara.
 */
export function enSegundoPlano(f: () => Promise<void>): void {
  f().catch((e: unknown) => {
    try {
      unstable_rethrow(e);
    } catch {
      // Una redirección de la acción: Next ya navegó.
      return;
    }
    console.error(e);
  });
}

/**
 * Para lo que corre en una transición: `guardarAccion(iniciar, {…}, (r) => …)`. `alResponder` recibe
 * lo que contestó el servidor; `alNoSaber`, si hace falta, quita lo que se pintó antes de tiempo.
 * «Reintentar» repite todo esto tal cual: mismos datos, misma clave y lo mismo al terminar.
 */
export function guardarAccion<A extends unknown[], R>(
  iniciar: (f: () => Promise<void>) => void,
  p: PedidoDeAccion<A, R>,
  alResponder: (r: R) => unknown,
  alNoSaber?: () => void,
) {
  const enviar = () =>
    iniciar(async () => {
      const d = await desenlaceDe(p, enviar);
      if (d.estado === "guardado" || d.estado === "rechazado") await alResponder(d.respuesta);
      else alNoSaber?.();
    });
  enviar();
}
