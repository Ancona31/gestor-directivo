import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import {
  errorDeCorreo,
  errorDeDatos,
  errorDeTelefono,
  leerInicio,
  LARGO_TEXTO,
  RUTA_PACIENTE,
  type LoDelPaciente,
  type PeticionDelPaciente,
  type RespuestaAlPaciente,
} from "@/lib/dominio/atencion-paciente";
import { lista, objeto, siHay, type TrazoQR } from "@/lib/dominio/atencion";
import { errorDelComprobante } from "@/lib/dominio/atencion-incapacidad";
import { TOKEN_ENLACE } from "@/lib/dominio/quirofano/acta-colegiada";
import { trazoQR } from "@/lib/pdf/trazo-qr";
import { clientePrivilegiado } from "./cliente";
import { direccionDelDocumento, direccionNueva } from "./documento-del-paciente";
import { hashDeToken } from "./enlace-colegiada";
import { comoBytea, esFaltaDePimienta, pimientas } from "./pimienta";

/**
 * La entrada del paciente (1439; docs/especificacion/atencion-a-pacientes.md §3), sin cuenta.
 *
 *  - La dirección es fija, una por servicio hasta que el jefe la cambie: HMAC-SHA256(pimienta, «argus:atencion:<id>»). La base guarda solo su sha256.
 *  - El QR de la tele es esa dirección más el sello del día: vale solo esa fecha del hospital. Es lo único que deja sacar turno.
 *  - Al entrar, el servidor firma quién es y con qué QR llegó. Esa sesión vive en la pestaña y vence sola; quien la cambie, o
 *    la lleve a otra dirección, no entra.
 *
 *  - El aparato lleva un valor al azar (1456); la base guarda solo su sha256.
 *
 * Sin ids libres: PRIMERO la forma del token y que su dirección abra; el id del paciente sale solo de lo firmado. La base
 * comprueba después que sea de ese servicio.
 */

export const PREFIJO_DEL_PACIENTE = "argus:atencion:";
const SELLO = "argus:atencion-dia:";
const SESION = "argus:atencion-sesion:";
/** Sin tocar nada. Cada paso la renueva. */
const VENCE_MS = 3 * 60 * 60_000;

type Clave = ReturnType<typeof pimientas>["vigente"];
const firma = (clave: Clave, texto: string) =>
  createHmac("sha256", clave.bytes).update(texto).digest("base64url");
const clavesDe = () => {
  const { vigente, anterior } = pimientas();
  return anterior ? [vigente, anterior] : [vigente];
};
const iguales = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

const selloDelDia = (clave: Clave, canal: string, dia: string) =>
  firma(clave, `${SELLO}${canal}:${dia}`).slice(0, 22);

/** El QR de hoy para esa tele. Null: a este servidor le falta su clave; la tele sigue sin él. */
export async function qrDelDia(tele: string, hoy: string, origen: string): Promise<TrazoQR | null> {
  let claves: Clave[];
  try {
    claves = clavesDe();
  } catch (e) {
    if (esFaltaDePimienta(e)) return null;
    throw e;
  }
  const app = clientePrivilegiado().schema("app");
  const buscar = { p_tele: tele, p_version: claves[0].version };
  let { data, error } = await app.rpc("atencion_canal_de_la_tele", buscar);
  if (!error && !data) {
    const id = randomUUID();
    const p_hash = comoBytea(hashDeToken(firma(claves[0], PREFIJO_DEL_PACIENTE + id)));
    ({ data, error } = await app.rpc("atencion_canal_de_la_tele", { ...buscar, p_id: id, p_hash }));
  }
  if (error) throw new Error("No se pudo armar el QR.");
  if (!data) return null;
  const { id } = data as { id: string };
  return trazoQR(
    `${origen.replace(/\/+$/, "")}${RUTA_PACIENTE}/${firma(claves[0], PREFIJO_DEL_PACIENTE + id)}?t=${selloDelDia(claves[0], id, hoy)}`,
    // Menos cuadros y más grandes: se lee desde más lejos.
    "L",
  );
}

const APARATO = /^[A-Za-z0-9_-]{43}$/;
/** El que ya traía ese aparato, o uno nuevo. */
export const delAparato = (valor: string | undefined) =>
  valor && APARATO.test(valor) ? valor : randomBytes(32).toString("base64url");

interface Sesion {
  /** Null: abrió, pero todavía no dice quién es. */
  persona: string | null;
  /** El número de afiliación que escribió, para que pueda revisarlo. */
  afiliacion?: string | null;
  /** De qué día es el QR con que llegó; null, llegó con la dirección fija. */
  dia: string | null;
  /** La queja que acaba de mandar. */
  queja?: string | null;
  vence: number;
}

function firmar(canal: string, s: Omit<Sesion, "vence">): string {
  const datos = Buffer.from(JSON.stringify({ ...s, vence: Date.now() + VENCE_MS })).toString(
    "base64url",
  );
  return `${datos}.${firma(clavesDe()[0], `${SESION}${canal}:${datos}`)}`;
}

function leerSesion(canal: string, sesion: string | null): Sesion | null {
  const [datos, sello, ...mas] = (sesion ?? "").split(".");
  if (!datos || !sello || mas.length) return null;
  if (!clavesDe().some((c) => iguales(sello, firma(c, `${SESION}${canal}:${datos}`)))) return null;
  const s = JSON.parse(Buffer.from(datos, "base64url").toString()) as Sesion;
  return s.vence > Date.now() ? s : null;
}

const NO_ENTRO = "Revise los datos y vuelva a intentar.";
/** Lo que contesta la base cuando no la recibe. */
const QUEJA_NO: Record<string, string> = {
  qr: "Para mandar su queja, escanee el QR de hoy en la pantalla del hospital.",
  ya: "Hoy ya recibimos una queja suya. Mañana puede mandar otra.",
};
const DEMASIADAS = "Se intentó muchas veces. Vuelva a intentar más tarde.";

/** Todo lo que el paciente hace pasa por aquí: comprueba la dirección y quién es, hace una cosa y contesta cómo quedó. */
export async function atenderAlPaciente(
  p: PeticionDelPaciente,
  ip: string | null,
  aparato: string,
): Promise<RespuestaAlPaciente> {
  if (!TOKEN_ENLACE.test(p.token)) return cerrada("no_disponible");
  const app = clientePrivilegiado().schema("app");
  const p_canal = comoBytea(hashDeToken(p.token));
  const p_ip = ip ?? "";
  const { data, error } = await app.rpc("atencion_canal", { p_canal, p_ip });
  if (error) throw new Error("No se pudo abrir la dirección.");
  const canal = data as {
    estado: LoDelPaciente["estado"];
    id: string;
    hoy: string;
    hospital: string;
    servicio: string;
  };
  // Su sesión sigue: al encender, vuelve sin poner otra vez sus datos.
  const apagada: RespuestaAlPaciente = { sesion: p.sesion, lo: { estado: "apagada" } };
  if (canal.estado === "apagada") return apagada;
  if (canal.estado !== "abierta") return cerrada(canal.estado);

  const previa = leerSesion(canal.id, p.sesion);
  let persona = previa?.persona ?? null;
  let afiliacion = previa?.afiliacion ?? null;
  // Con el sello de hoy, el QR es de hoy aunque la pestaña venga de otro día.
  const conSello =
    p.que === "abrir" &&
    p.sello !== null &&
    clavesDe().some((c) => iguales(p.sello!, selloDelDia(c, canal.id, canal.hoy)));
  const dia = conSello ? canal.hoy : (previa?.dia ?? null);
  const conQr = dia === canal.hoy;
  // Con el QR de otro día, la de antes ya quedó: puede mandar una nueva.
  let queja = dia === (previa?.dia ?? null) ? (previa?.queja ?? null) : null;

  const responder = async (
    mas: { error?: string; hecho?: true } = {},
  ): Promise<RespuestaAlPaciente> => {
    const nada = { data: null, error: null };
    const [r, suya] = await Promise.all([
      persona ? app.rpc("atencion_inicio", { p_canal, p_persona: persona }) : nada,
      persona && queja
        ? app.rpc("atencion_su_queja", { p_canal, p_persona: persona, p_queja: queja })
        : nada,
    ]);
    if (r.error || suya.error) throw new Error("No se pudo leer su información.");
    // Ya no contesta por quien había entrado: la apagaron entre un paso y otro.
    if (persona && !r.data) {
      const ahora = await app.rpc("atencion_canal", { p_canal, p_ip });
      if (ahora.error) throw new Error("No se pudo abrir la dirección.");
      if (objeto(ahora.data).estado === "apagada") return apagada;
    }
    const inicio = leerInicio(
      r.data && { ...objeto(r.data), afiliacion },
      conQr,
      direccionDelDocumento,
      suya.data,
    );
    return {
      sesion: firmar(canal.id, {
        persona: inicio ? persona : null,
        afiliacion: inicio && afiliacion,
        dia,
        queja: inicio && queja,
      }),
      lo: { estado: "abierta", hospital: canal.hospital, servicio: canal.servicio, inicio },
      ...mas,
    } satisfies RespuestaAlPaciente;
  };
  /** Lo que contestó la base al guardar. 22023: un dato que la pantalla ya debió detener. */
  const segun = (r: { data: unknown; error: { code: string } | null }, mal: string) => {
    if (r.error && codigoDeSqlstate(r.error.code) !== "dato_invalido")
      throw new Error("No se pudo guardar.");
    if (r.error) return responder({ error: mal });
    if (!r.data) return responder();
    return (r.data as { estado?: string }).estado === "espera"
      ? responder({ error: DEMASIADAS })
      : responder({ hecho: true });
  };

  if (p.que === "abrir") return responder();
  if (p.que === "entrar") {
    // Al corregir sus datos, si no se pudo se queda con los que ya tenía.
    const mal = errorDeDatos(p.datos);
    if (mal) return responder({ error: mal.texto });
    const r = await app.rpc("atencion_entrar", {
      p_canal,
      p_nombre: p.datos.nombre,
      p_nss: p.datos.afiliacion,
      p_curp: p.datos.curp,
      p_ip,
      p_aparato: comoBytea(createHash("sha256").update(aparato).digest()),
    });
    if (objeto(r.data).estado === "apagada") return apagada;
    const entro = (r.data as { persona?: string } | null)?.persona;
    if (entro) {
      // La misma persona sigue con la que acaba de mandar.
      if (entro !== persona) queja = null;
      persona = entro;
      afiliacion = p.datos.afiliacion.trim().slice(0, 30);
    }
    return segun(r, NO_ENTRO);
  }
  // Lo demás es de quien ya entró; vencida, vuelve a poner sus datos.
  if (!persona) return responder();
  if (p.que === "contacto") {
    const mal = errorDeTelefono(p.telefono) ?? errorDeCorreo(p.correo);
    if (mal) return responder({ error: mal });
    return segun(
      await app.rpc("atencion_contacto", {
        p_canal,
        p_persona: persona,
        p_telefono: p.telefono,
        p_correo: p.correo,
      }),
      "Revise su teléfono y su correo.",
    );
  }
  if (p.que === "turno") {
    // Sin el QR de hoy no hay turno; la pantalla ya lo dice.
    if (!conQr || (p.opcion === "queja" && !queja)) return responder();
    if (p.opcion === "piso") {
      const r = await app.rpc("atencion_turno_piso", { p_canal, p_persona: persona });
      // Si ya no está en piso, se vuelve a leer cómo va: el teléfono ya lo puso.
      return r.error && codigoDeSqlstate(r.error.code) === "dato_invalido"
        ? responder()
        : segun(r, "");
    }
    return segun(
      p.opcion === "queja"
        ? await app.rpc("atencion_turno_queja", {
            p_canal,
            p_persona: persona,
            p_queja: queja!,
          })
        : await app.rpc("atencion_turno_incapacidad", {
            p_canal,
            p_persona: persona,
            p_opcion: p.opcion,
          }),
      "Ponga primero su teléfono.",
    );
  }
  if (p.que === "comprobante") {
    const mal = errorDelComprobante(p.tipo, p.datos);
    if (mal) return responder({ error: mal.texto });
    const suyo = async () => {
      const r = await app.rpc("atencion_inicio", { p_canal, p_persona: persona! });
      if (r.error) throw new Error("No se pudo leer su información.");
      return lista(objeto(r.data).comprobantes).find((c) => c.tipo === p.tipo);
    };
    const guardarCon = (id: string) => {
      const nueva = direccionNueva(id);
      return app.rpc("atencion_comprobante", {
        p_canal,
        p_persona: persona!,
        p_tipo: p.tipo,
        p_medico: p.datos.medico,
        p_detalle: p.datos.detalle,
        p_empresa: p.datos.empresa,
        // Sin fecha va nulo; los tipos generados no lo dicen.
        p_de: (p.datos.de || null) as string,
        p_a: (p.datos.a || null) as string,
        p_id: id,
        p_hash: nueva.hash,
        p_version: nueva.version,
      });
    };
    let r = await guardarCon(String((await suyo())?.id ?? randomUUID()));
    // Lo mandó dos veces a la vez y ya quedó el otro: se corrige ese.
    if ((r.data as { estado?: string } | null)?.estado === "otro")
      r = await guardarCon(String((await suyo())?.id));
    return segun(r, "Revise lo que escribió.");
  }
  if (p.que === "queja") {
    const r = await app.rpc("atencion_queja", {
      p_canal,
      p_persona: persona,
      p_medico: p.medico,
      p_texto: p.texto,
      // La base lo compara con el día del hospital. Sin QR va nulo; los tipos generados no lo dicen.
      p_dia: dia as string,
      p_ip,
    });
    const no = QUEJA_NO[String(objeto(r.data).estado)];
    if (no) return responder({ error: no });
    queja = siHay(objeto(r.data).id) ?? queja;
    return segun(r, "Elija a su médico y cuéntenos qué pasó.");
  }
  if (p.que === "fecha" || p.que === "quiero")
    return segun(
      await app.rpc(p.que === "fecha" ? "atencion_vio_fecha" : "atencion_quiere_fecha", {
        p_canal,
        p_persona: persona,
      }),
      "Vuelva a abrir su fecha.",
    );
  if (p.que === "cambio") {
    // La que acaba de mandar: va firmada, no la dice la pantalla.
    if (!queja) return responder();
    const nueva = direccionNueva(queja);
    return segun(
      await app.rpc("atencion_cambio_de_medico", {
        p_canal,
        p_persona: persona,
        p_queja: queja,
        p_motivo: p.texto,
        p_hash: nueva.hash,
        p_version: nueva.version,
      }),
      "Escriba por qué quiere cambiar de médico.",
    );
  }
  const largo = p.texto.trim().length;
  if (largo < 3 || largo > LARGO_TEXTO) return responder({ error: "Escriba qué necesita." });
  return segun(
    await app.rpc("atencion_escribir", {
      p_canal,
      p_persona: persona,
      p_motivo: "otro",
      p_texto: p.texto,
      p_con_turno: conQr && p.conTurno,
      p_ip,
    }),
    "Escriba qué necesita.",
  );
}

const cerrada = (estado: "no_disponible" | "espera"): RespuestaAlPaciente => ({
  sesion: null,
  lo: { estado },
});
