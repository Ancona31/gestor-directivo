/**
 * Quirófano sobre la pieza común de errores (src/lib/datos/errores.ts, `codigoDeSqlstate`): cada
 * traductor debe contestar EXACTAMENTE lo mismo que antes (texto, `codigo`, `campo`/`pista`, lo que
 * devuelve o lanza una lectura). Aquí van copias congeladas de cada traductor tal como estaba antes
 * del cambio (rama errores-piso, 17 dic 2026), decidiendo por el SQLSTATE crudo, y se comparan con
 * el resultado nuevo para cada SQLSTATE, sin código, con código nulo, con un error nulo (donde la
 * función puede recibirlo) y con las pistas y mensajes que cada uno mira.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { textoReglaDeFecha } from "@/lib/dominio/quirofano/mensajes-fecha";
import { envioAutomatico, generarAnexo, quitarFotoActa } from "./acta-colegiada-operaciones";
import { cerrarCirugia, NO_SE_PUDO_CERRAR, reprogramar } from "./cierre-operaciones";
import { leerActa, leerActas, leerDirectorio } from "./colegiada-directorio";
import { guardarJunta } from "./colegiada-operaciones";
import { leerMisPendientes, leerPendientesDeTodos } from "./colegiada-pendientes-operaciones";
import { fallo as falloPersonas, SIN_MODERADOR } from "./colegiada-personas-operaciones";
import { leerEstadoColegiada } from "./colegiada";
import { leerPanelColegiada, leerTableroColegiado } from "./colegiada-tablero";
import { fallo as falloTablero } from "./colegiada-tablero-operaciones";
import {
  leerCirugiasFuturasEnSala,
  leerConfiguracionQuirofano,
  leerDuenoDelTramo,
  leerUsoServicioHospital,
} from "./configuracion";
import { estrenarQuirofano } from "./configuracion-operaciones";
import { agregarFestivo } from "./festivos-operaciones";
import { deshacer, NO_SE_PUDO_PROGRAMAR } from "./programar";
import { publicarDia } from "./publicacion-operaciones";
import {
  enviarSolicitud,
  guardarVigencias,
  retirarSolicitud,
} from "./solicitud-externa-operaciones";
import { registrarUrgencia } from "./urgencias-operaciones";

const rpc = vi.fn();
const cliente = { schema: () => ({ rpc }) } as unknown as ClienteSupabase;
const ID = "00000000-0000-0000-0000-000000000001";
const SALA = "00000000-0000-0000-0000-000000000002";
const CLAVE = "00000000-0000-0000-0000-000000000003";

beforeEach(() => rpc.mockReset());

type ErrorPrueba = { code?: string; message?: string; hint?: string };

/** Los SQLSTATE que contesta la base, uno desconocido, sin código y código nulo. */
const CODIGOS: (string | null | undefined)[] = [
  "42501",
  "40001",
  "P0002",
  "22023",
  "P0001",
  "23505",
  "23514",
  "22P02",
  "23P01",
  "XX000",
  undefined,
  null,
];

/** Mensajes y pistas que algún traductor mira (fecha, `sin_nombre`, `protocolo`, 10 minutos…). */
const VARIANTES: { message?: string; hint?: string }[] = [
  { message: "La sala está ocupada" },
  { message: "Revisa la hora." },
  { message: "falta el nombre" },
  { message: "  " },
  {},
  { message: "Ya pasó", hint: "pasado" },
  { message: "Esa cirugía ya pasó", hint: "pasado" },
  { message: "No se desprograma hoy", hint: "hoy" },
  { message: "Solo de mañana en adelante" },
  { message: "Elige tu nombre", hint: "sin_nombre" },
  { message: "No es tuya", hint: "otra_cosa" },
  {
    message: "Todavía no se puede enviar. Falta la VPO. Faltan los laboratorios.",
    hint: "protocolo",
  },
  { message: "Pasaron más de 10 minutos desde que la cargaste" },
  { message: "«Sala 2» ocupada»" },
];

const ERRORES: ErrorPrueba[] = CODIGOS.flatMap((code) =>
  VARIANTES.map((v) => ({ code: code as string | undefined, ...v })),
);

const caso = (e: ErrorPrueba | null) => JSON.stringify(e);

/** El fallo de una función que devuelve su resultado o lanza (para las lecturas). */
async function salida(p: Promise<unknown>): Promise<{ valor: unknown } | { lanza: string }> {
  try {
    return { valor: await p };
  } catch (e) {
    return { lanza: (e as Error).message };
  }
}

/* ── Copias congeladas (antes del cambio) ──────────────────────────────────── */

const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";
const NO_SE_PUDO_CONEXION = "No se pudo. Revisa la conexión y vuelve a intentarlo.";

function falloProgramarAntes(error: { code?: string; message?: string; hint?: string } | null) {
  const m =
    textoReglaDeFecha(error?.hint, error?.message) ?? (error?.message?.trim() || NO_SE_PUDO);
  switch (error?.code) {
    case "42501":
      return {
        ok: false,
        mensaje: m.startsWith("Pasaron más de 10 minutos")
          ? m
          : "Solo el jefe del servicio y su suplente programan y mueven cirugías.",
        codigo: "sin_permiso",
      };
    case "40001":
      return {
        ok: false,
        mensaje: "Alguien la cambió mientras tanto. Vuelve a intentarlo.",
        codigo: "conflicto",
      };
    case "P0002":
      return { ok: false, mensaje: "Ya no está. Vuelve a cargar.", codigo: "no_existe" };
    case "22023":
      return { ok: false, mensaje: m, codigo: "datos" };
    case "P0001":
      return { ok: false, mensaje: m, codigo: "regla" };
    default:
      return { ok: false, mensaje: NO_SE_PUDO, codigo: null };
  }
}

const NO_SE_PUDO_GUARDAR = "No se pudo guardar. Vuelve a intentarlo.";

function falloCierreAntes(
  error: { code?: string; message?: string; hint?: string } | null,
  sinPermiso = "Solo el personal del servicio registra cómo terminó una cirugía.",
) {
  const m =
    textoReglaDeFecha(error?.hint, error?.message) ??
    (error?.message?.trim() || NO_SE_PUDO_GUARDAR);
  const campo = error?.hint ?? null;
  switch (error?.code) {
    case "42501":
      return { ok: false, mensaje: campo === "sin_nombre" ? m : sinPermiso, campo };
    case "40001":
      return { ok: false, mensaje: "Alguien la cambió mientras tanto. Vuelve a cargar.", campo };
    case "P0002":
      return { ok: false, mensaje: "Esa cirugía ya no está. Vuelve a cargar.", campo };
    case "22023":
    case "P0001":
      return { ok: false, mensaje: m, campo };
    default:
      return { ok: false, mensaje: NO_SE_PUDO_GUARDAR, campo: null };
  }
}

function falloColegiadaAntes(error: { code?: string; message?: string } | null) {
  const m = error?.message?.trim() || NO_SE_PUDO;
  const conPunto = /[.!?]$/.test(m) ? m : `${m}.`;
  switch (error?.code) {
    case "42501":
      return { ok: false, error: "Solo el moderador de la colegiada.", codigo: "sin_permiso" };
    case "40001":
      return {
        ok: false,
        error: "Alguien cambió esto mientras lo veías. Vuelve a cargar.",
        codigo: "conflicto",
      };
    case "P0002":
      return { ok: false, error: "Ya no existe. Vuelve a cargar.", codigo: "no_existe" };
    case "22023":
      return { ok: false, error: conPunto, codigo: "datos" };
    case "P0001":
      return { ok: false, error: conPunto, codigo: "regla" };
    default:
      return { ok: false, error: NO_SE_PUDO, codigo: null };
  }
}

function falloConfiguracionAntes(error: { code?: string; message?: string } | null) {
  const m = error?.message?.trim() || NO_SE_PUDO;
  switch (error?.code) {
    case "42501":
      return {
        ok: false,
        error: "Solo el jefe del servicio y su suplente configuran el quirófano.",
        codigo: "sin_permiso",
      };
    case "40001":
      return {
        ok: false,
        error: "Alguien cambió esto mientras lo editabas. Vuelve a cargar.",
        codigo: "conflicto",
      };
    case "P0002":
      return { ok: false, error: "Ya no existe. Vuelve a cargar.", codigo: "no_existe" };
    case "22023":
      return { ok: false, error: m, codigo: "datos" };
    case "23505":
      return { ok: false, error: m, codigo: "repetido" };
    case "P0001":
      return { ok: false, error: m, codigo: "regla" };
    default:
      return { ok: false, error: NO_SE_PUDO, codigo: null };
  }
}

function falloTableroAntes(error: { code?: string; message?: string; hint?: string } | null) {
  const m = error?.message?.trim() || NO_SE_PUDO;
  const conPunto = /[.!?»]$/.test(m) ? m : `${m}.`;
  const pista = error?.hint ?? null;
  switch (error?.code) {
    case "42501":
      return { ok: false, mensaje: conPunto, codigo: "sin_permiso", pista };
    case "40001":
      return {
        ok: false,
        mensaje: "Alguien la cambió mientras tanto. Vuelve a intentarlo.",
        codigo: "conflicto",
        pista,
      };
    case "P0002":
      return { ok: false, mensaje: "Ya no está. Vuelve a cargar.", codigo: "no_existe", pista };
    case "22023":
      return { ok: false, mensaje: conPunto, codigo: "datos", pista };
    case "P0001":
      return { ok: false, mensaje: conPunto, codigo: "regla", pista };
    default:
      return { ok: false, mensaje: NO_SE_PUDO, codigo: null, pista };
  }
}

function falloPersonasAntes(error: { code?: string; message?: string } | null) {
  const m = error?.message?.trim() ?? "";
  switch (error?.code) {
    case "42501":
      return { ok: false, error: SIN_MODERADOR };
    case "40001":
      return {
        ok: false,
        error: "Alguien cambió a esta persona mientras la veías. Vuelve a cargar.",
      };
    case "P0002":
      return { ok: false, error: "Esa persona ya no está en la colegiada." };
    case "22023":
    case "P0001":
      return {
        ok: false,
        error: m
          ? `${m.charAt(0).toUpperCase()}${m.slice(1)}${/[.!?]$/.test(m) ? "" : "."}`
          : NO_SE_PUDO,
      };
    default:
      return { ok: false, error: NO_SE_PUDO };
  }
}

function mensajeFestivosAntes(error: { code?: string; message?: string } | null): string {
  if (!error) return NO_SE_PUDO;
  if (error.code === "42501") return "Solo el jefe del servicio anfitrión o su suplente.";
  if (error.code === "40001") return "Alguien más lo cambió. Vuelve a cargar.";
  if (error.code === "P0002") return "Ese cambio ya no está. Vuelve a cargar.";
  if (error.code === "22023") return "Revisa la fecha y el nombre.";
  return NO_SE_PUDO;
}

function mensajeUrgenciasAntes(error: { code?: string; message?: string } | null): string {
  if (!error) return NO_SE_PUDO_CONEXION;
  if (error.code === "42501") return "Solo el personal médico del servicio registra urgencias.";
  if (error.code === "P0002") return "Ese paciente ya no está en el censo. Vuelve a cargar.";
  if ((error.code === "22023" || error.code === "P0001") && error.message) return error.message;
  return NO_SE_PUDO_CONEXION;
}

function mensajeExternaAntes(
  error: { code?: string; message?: string; hint?: string | null } | null,
): { error: string; faltas?: string[] } {
  if (!error) return { error: NO_SE_PUDO_CONEXION };
  if (error.code === "42501")
    return { error: "Solo los médicos de base y la jefatura mandan pacientes de la consulta." };
  if (error.code === "P0002") return { error: "Esa solicitud ya no está. Vuelve a cargar." };
  if (error.code === "40001") return { error: "Alguien más lo cambió. Vuelve a cargar." };
  if ((error.code === "22023" || error.code === "P0001") && error.message) {
    if (error.hint === "protocolo") {
      const cuerpo = error.message.replace(/^Todavía no se puede enviar\.\s*/, "");
      const faltas = cuerpo
        .split(/\.\s+(?=[A-ZÁÉÍÓÚ])/)
        .map((x) => x.replace(/\.$/, "").trim())
        .filter(Boolean);
      return { error: "Todavía no se puede enviar.", faltas };
    }
    return { error: error.message };
  }
  return { error: NO_SE_PUDO_CONEXION };
}

/** El `if (error || !data)` de `publicarDia`, congelado. */
function publicarAntes(error: { code?: string; message?: string; hint?: string } | null) {
  if (error?.code === "42501")
    return {
      ok: false,
      mensaje: "Solo el jefe del servicio y su suplente publican la programación.",
    };
  if (error?.code === "P0001" || error?.code === "22023")
    return {
      ok: false,
      mensaje:
        textoReglaDeFecha(error.hint, error.message) ?? (error.message || "No se pudo publicar."),
    };
  return { ok: false, mensaje: "No se pudo publicar. Vuelve a intentarlo." };
}

function generarAnexoAntes(error: { code?: string; message?: string }) {
  if (error.code === "42501") return { ok: false, error: "Solo el moderador genera el anexo." };
  if (error.code === "P0001") return { ok: false, error: `${error.message}.` };
  if (error.code === "P0002") return { ok: false, error: "Esa colegiada ya no existe." };
  return { ok: false, error: NO_SE_PUDO };
}

const soloModeradorAntes = (error: { code?: string }) => ({
  ok: false,
  error: error.code === "42501" ? "Solo el moderador." : NO_SE_PUDO,
});

/* ── Comparaciones ─────────────────────────────────────────────────────────── */

/** Una función nueva frente a su copia congelada, con la base contestando `error`. */
async function comparar(
  errores: (ErrorPrueba | null)[],
  nuevo: () => Promise<unknown>,
  antes: (e: ErrorPrueba | null) => unknown,
) {
  for (const e of errores) {
    rpc.mockReset();
    rpc.mockResolvedValue({ data: null, error: e });
    expect(await salida(nuevo()), caso(e)).toEqual(
      await salida(Promise.resolve().then(() => antes(e))),
    );
  }
}

const CON_NULO = [...ERRORES, null];

describe("Quirófano sobre codigoDeSqlstate = traductores de antes", () => {
  it("programar (fallo): deshacer y NO_SE_PUDO_PROGRAMAR", async () => {
    await comparar(ERRORES, () => deshacer(cliente, ID), falloProgramarAntes);
    expect(NO_SE_PUDO_PROGRAMAR).toEqual(falloProgramarAntes(null));
  });

  it("cierre (fallo con el texto de siempre): cerrarCirugia y NO_SE_PUDO_CERRAR", async () => {
    await comparar(
      ERRORES,
      () => cerrarCirugia(cliente, ID, { material: [] } as never, "qr", CLAVE),
      (e) => falloCierreAntes(e),
    );
    expect(NO_SE_PUDO_CERRAR).toEqual(falloCierreAntes(null));
  });

  it("cierre (fallo con su propio «sin permiso»): reprogramar", async () => {
    const d = { salaId: SALA, fecha: "2026-12-15", inicioMin: 480, duracionMin: 90, clave: CLAVE };
    await comparar(
      CON_NULO,
      () => reprogramar(cliente, ID, d),
      (e) => falloCierreAntes(e, "Solo el jefe del servicio y su suplente programan."),
    );
  });

  it("colegiada (fallo): guardarJunta", async () => {
    await comparar(CON_NULO, () => guardarJunta(cliente, null, {}), falloColegiadaAntes);
  });

  it("configuración (fallo, con 23505 repetido): estrenarQuirofano", async () => {
    await comparar(ERRORES, () => estrenarQuirofano(cliente), falloConfiguracionAntes);
  });

  it("tablero colegiado (fallo exportado, con pista)", () => {
    for (const e of CON_NULO) expect(falloTablero(e), caso(e)).toEqual(falloTableroAntes(e));
  });

  it("personas de la colegiada (fallo exportado)", () => {
    for (const e of CON_NULO) expect(falloPersonas(e), caso(e)).toEqual(falloPersonasAntes(e));
  });

  it("festivos (mensaje): agregarFestivo", async () => {
    await comparar(
      CON_NULO,
      () => agregarFestivo(cliente, "2026-12-15", "Fumigación"),
      (e) => ({ ok: false, error: mensajeFestivosAntes(e) }),
    );
  });

  it("urgencias (mensaje): registrarUrgencia", async () => {
    await comparar(
      CON_NULO,
      () =>
        registrarUrgencia(
          cliente,
          {
            p_paciente: { estancia_id: ID },
            p_datos: {
              diagnostico_texto: "Fractura ficticia",
              procedimiento_texto: "RAFI ficticia",
            },
          } as never,
          CLAVE,
        ),
      (e) => ({ ok: false, error: mensajeUrgenciasAntes(e) }),
    );
  });

  it("solicitud externa (mensaje, con la pista protocolo): enviarSolicitud", async () => {
    const carga = {
      p_paciente: {
        nss: "1234567890",
        agregado: "1M1990OR",
        nombre: "Paciente Ficticio",
        edad: 40,
      },
      p_cirugia: { diagnostico_texto: "Fractura ficticia", procedimiento_texto: "RAFI ficticia" },
    } as never;
    await comparar(
      CON_NULO,
      () => enviarSolicitud(cliente, carga, CLAVE),
      (e) => ({ ok: false, ...mensajeExternaAntes(e) }),
    );
  });

  it("solicitud externa: guardarVigencias y retirarSolicitud con su propio 42501", async () => {
    await comparar(
      ERRORES,
      () => guardarVigencias(cliente, { vpo: 6, vpa: 6, laboratorios: 3, espera: 20 }, 1),
      (e) =>
        e?.code === "42501"
          ? { ok: false, error: "Solo la jefatura y su suplente cambian las vigencias." }
          : { ok: false, ...mensajeExternaAntes(e) },
    );
    await comparar(
      ERRORES,
      () => retirarSolicitud(cliente, ID, "Se operó en otro hospital"),
      (e) =>
        e?.code === "42501"
          ? { ok: false, error: "Solo quien la mandó o la jefatura la retiran." }
          : { ok: false, ...mensajeExternaAntes(e) },
    );
  });

  it("publicación: publicarDia", async () => {
    await comparar(CON_NULO, () => publicarDia(cliente, "2026-12-15"), publicarAntes);
  });

  it("acta de la colegiada: generarAnexo, quitarFotoActa y envioAutomatico", async () => {
    await comparar(
      ERRORES,
      () => generarAnexo(cliente, ID, CLAVE),
      (e) => generarAnexoAntes(e!),
    );
    await comparar(
      ERRORES,
      () => quitarFotoActa(cliente, ID),
      (e) => soloModeradorAntes(e!),
    );
    await comparar(
      ERRORES,
      () => envioAutomatico(cliente, true),
      (e) => soloModeradorAntes(e!),
    );
  });
});

describe("Lecturas de Quirófano sobre codigoDeSqlstate = las de antes", () => {
  /** Lectura: nulo (o su objeto) en los SQLSTATE que antes lo daban; si no, lanza su texto. */
  const lectura =
    (nulo: string[], lanza: string, otro: Record<string, unknown> = {}) =>
    (e: ErrorPrueba | null) => {
      const code = e?.code ?? "";
      if (code in otro) return otro[code];
      if (nulo.includes(code)) return null;
      throw new Error(lanza);
    };

  it.each([
    {
      nombre: "leerDirectorio",
      nuevo: () => leerDirectorio(cliente),
      antes: lectura(["42501"], "No se pudo leer el directorio de la colegiada."),
    },
    {
      nombre: "leerActas",
      nuevo: () => leerActas(cliente),
      antes: lectura(["42501"], "No se pudieron leer las actas."),
    },
    {
      nombre: "leerActa",
      nuevo: () => leerActa(cliente, ID, "ver"),
      antes: lectura([], "No se pudo leer el acta.", {
        "42501": { error: "sin_permiso" },
        P0002: { error: "no_existe" },
      }),
    },
    {
      nombre: "leerEstadoColegiada",
      nuevo: () => leerEstadoColegiada(cliente),
      antes: lectura(["42501"], "No se pudo leer la colegiada."),
    },
    {
      nombre: "leerTableroColegiado",
      nuevo: () => leerTableroColegiado(cliente, "2026-12-14", "2026-12-18"),
      antes: lectura(["42501"], "No se pudo leer el tablero de la colegiada."),
    },
    {
      nombre: "leerPanelColegiada",
      nuevo: () => leerPanelColegiada(cliente, ID),
      antes: lectura(["42501", "P0002"], "No se pudo leer el panel de la colegiada."),
    },
    {
      nombre: "leerConfiguracionQuirofano",
      nuevo: () => leerConfiguracionQuirofano(cliente),
      antes: lectura(["42501"], "No se pudo leer la configuración del quirófano."),
    },
    {
      nombre: "leerDuenoDelTramo",
      nuevo: () => leerDuenoDelTramo(cliente, SALA, "2026-12-15", "matutino" as never),
      antes: lectura(["P0002"], "No se pudo leer el dueño del tramo."),
    },
    {
      nombre: "leerUsoServicioHospital",
      nuevo: () => leerUsoServicioHospital(cliente, ID),
      antes: lectura(["P0002", "42501"], "No se pudo revisar el servicio."),
    },
    {
      nombre: "leerCirugiasFuturasEnSala",
      nuevo: () => leerCirugiasFuturasEnSala(cliente, SALA),
      antes: lectura(["P0002", "42501"], "No se pudo revisar la sala."),
    },
    {
      nombre: "leerMisPendientes",
      nuevo: () => leerMisPendientes(cliente),
      antes: lectura(["42501", "P0001"], "No se pudieron leer tus cirugías pendientes."),
    },
    {
      nombre: "leerPendientesDeTodos",
      nuevo: () => leerPendientesDeTodos(cliente),
      antes: lectura(
        ["42501", "P0001"],
        "No se pudieron leer las cirugías pendientes de los servicios.",
      ),
    },
  ])("$nombre", async ({ nuevo, antes }) => {
    await comparar(ERRORES, nuevo, antes);
  });
});
