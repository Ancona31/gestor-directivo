/**
 * Jefatura sobre la pieza común de errores (src/lib/datos/errores.ts, `codigoDeSqlstate`): cada
 * traductor debe contestar EXACTAMENTE lo mismo que antes (el `Resultado` sin `codigo` y la marca
 * `refrescar`). Aquí van copias congeladas de cada traductor tal como estaba antes del cambio (rama
 * errores-quirofano, 17 dic 2026), decidiendo por el SQLSTATE crudo, y se comparan con el resultado
 * nuevo, por su función pública con un cliente falso, para cada SQLSTATE, sin código, con código
 * nulo, con un error nulo (donde la función puede recibirlo) y con los mensajes que cada uno mira
 * («matricula», «guardia»).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { congelar } from "@/lib/dominio/guardado";
import {
  altaMedicoBase,
  altaResidente,
  crearGuardia,
  iniciarGuardias,
  mensajeDeBase,
  mensajeDeEnlacePersona,
  nombrarSuplente,
  ordenarRol,
  registrarAusencia,
  renombrarGuardia,
  type SesionJefe,
} from "./operaciones";

type ErrorPrueba = { code?: string | null; message: string };

/** Los SQLSTATE que contesta la base, uno desconocido, sin código y código nulo. */
const CODIGOS: (string | null | undefined)[] = [
  "42501",
  "PT409",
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

/** Mensajes que algún traductor mira («matricula» en mensajeDeBase, «guardia» en altaResidente). */
const MENSAJES = [
  "dup",
  'duplicate key value violates unique constraint "medicos_base_matricula_key"',
  "La guardia no está activa",
  "La fecha de fin ya pasó",
  "",
];

const ERRORES: ErrorPrueba[] = CODIGOS.flatMap((code) =>
  MENSAJES.map((message) => (code === undefined ? { message } : { code, message })),
);
const CON_NULO: (ErrorPrueba | null)[] = [...ERRORES, null];

const CLAVE = "00000000-0000-4000-8000-000000000001";
const caso = (e: ErrorPrueba | null) => JSON.stringify(e);

/** Cliente falso: `rpc` y la cadena de `from` contestan lo que diga `respuesta`. */
const respuesta: { data: unknown; error: ErrorPrueba | null } = { data: null, error: null };
const rpc = vi.fn(async () => respuesta);
const cadena: Record<string, unknown> = {};
for (const m of ["select", "update", "insert", "eq", "is"]) cadena[m] = vi.fn(() => cadena);
cadena.single = vi.fn(async () => respuesta);
cadena.maybeSingle = vi.fn(async () => respuesta);
const s = {
  cliente: { schema: () => ({ rpc }), from: () => cadena },
  jefe: { id: "j1", nombre: "Jefa", servicioId: "s1", unidadId: "u1", titular: true },
} as unknown as SesionJefe;

beforeEach(() => {
  respuesta.data = null;
  respuesta.error = null;
});

/* ── Copias congeladas (antes del cambio) ──────────────────────────────────── */

type SalidaAntes = {
  resultado: { ok: boolean; error?: string; valor?: unknown };
  refrescar: boolean;
};
const malAntes = (error: string): SalidaAntes => ({
  resultado: { ok: false, error },
  refrescar: false,
});
const malRefrescandoAntes = (error: string): SalidaAntes => ({
  resultado: { ok: false, error },
  refrescar: true,
});

function mensajeDeBaseAntes(error: { code?: string | null; message: string }): string {
  if (error.code === "23505" && error.message.includes("matricula"))
    return "Ya hay alguien con esa matrícula en la unidad.";
  if (error.code === "23P01") return "Ya tiene una ausencia en esas fechas.";
  if (error.code === "42501") return "No tienes permiso para este cambio.";
  return "No se pudo guardar. Vuelve a intentarlo.";
}

function malGuardiaAntes(error: { code?: string | null; message: string }): SalidaAntes {
  if (error.code === "23505") return malAntes("Ya hay una guardia con ese nombre.");
  if (error.code === "23514") return malAntes("El nombre lleva de 1 a 20 caracteres.");
  if (error.code === "22023") return malAntes(error.message);
  return malAntes(mensajeDeBaseAntes(error));
}

/** El `if (error || !data)` de altaResidente, con data nula. */
function altaResidenteAntes(error: ErrorPrueba | null): SalidaAntes {
  return malAntes(
    error?.code === "22023"
      ? error.message.includes("guardia")
        ? "Elige una guardia activa."
        : "La fecha de fin ya pasó."
      : error
        ? mensajeDeBaseAntes(error)
        : "No se pudo guardar.",
  );
}

/** El `if (error)` de ordenarRol (sin error, el éxito con el orden anterior). */
function ordenarRolAntes(error: ErrorPrueba | null, anterior: string[]): SalidaAntes {
  if (error)
    return malRefrescandoAntes(
      error.code === "22023"
        ? "El rol cambió mientras lo editabas. Se recargó: vuelve a intentarlo."
        : mensajeDeBaseAntes(error),
    );
  return { resultado: { ok: true, valor: { anterior } }, refrescar: true };
}

function mensajeDeEnlacePersonaAntes(code: string | null | undefined): string {
  return code === "P0002"
    ? "Esa persona no está activa en el servicio."
    : code === "42501"
      ? "No tienes permiso para este cambio."
      : "No se pudo crear el enlace. Vuelve a intentarlo.";
}

/** El `if (error || !data)` de nombrarSuplente, con data nula. */
function nombrarSuplenteAntes(error: ErrorPrueba | null): SalidaAntes {
  return malAntes(
    error?.code === "42501"
      ? "Solo el jefe titular nombra suplentes."
      : error?.code === "22023"
        ? "El suplente debe ser un médico de base activo."
        : "No se pudo guardar.",
  );
}

/* ── Comparaciones ─────────────────────────────────────────────────────────── */

/** Una función nueva frente a su copia congelada, con la base contestando `error` y data nula. */
async function comparar(
  errores: (ErrorPrueba | null)[],
  nuevo: () => Promise<unknown>,
  antes: (e: ErrorPrueba | null) => SalidaAntes,
) {
  for (const e of errores) {
    respuesta.data = null;
    respuesta.error = e;
    expect(await nuevo(), caso(e)).toEqual(antes(e));
  }
}

describe("Jefatura sobre codigoDeSqlstate = traductores de antes", () => {
  it("mensajeDeBase (directo)", () => {
    for (const e of ERRORES)
      expect(mensajeDeBase(e as { code?: string; message: string }), caso(e)).toBe(
        mensajeDeBaseAntes(e),
      );
  });

  it("mensajeDeBase por RPC: altaMedicoBase", async () => {
    await comparar(
      CON_NULO,
      () => altaMedicoBase(s, { nombre: "Ana Pérez López", matricula: "123456" }),
      (e) => malAntes(e ? mensajeDeBaseAntes(e) : "No se pudo guardar."),
    );
  });

  it("registrarAusencia: 23P01 dice que se encima; lo demás, los textos de la agenda", async () => {
    await comparar(
      ERRORES.filter((e) => ["23P01", "42501", "XX000", "23505"].includes(e.code ?? "")),
      () =>
        registrarAusencia(
          s,
          { personaId: "p1", tipo: "vacaciones", desde: "2026-12-01", hasta: "2026-12-05" },
          CLAVE,
        ),
      (e) => malAntes(mensajeDeBaseAntes(e!)),
    );
  });

  it("malGuardia: crearGuardia, iniciarGuardias y renombrarGuardia", async () => {
    const conDato = (e: ErrorPrueba | null) =>
      e ? malGuardiaAntes(e) : malAntes("No se pudo guardar.");
    await comparar(CON_NULO, () => crearGuardia(s, "Delta", CLAVE), conDato);
    await comparar(
      CON_NULO,
      () => iniciarGuardias(s, 3, { visto: congelar({ guardias: [] }), clave: CLAVE }),
      conDato,
    );
    await comparar(
      ERRORES,
      () => renombrarGuardia(s, "g1", "Delta", { visto: congelar({ nombre: "D" }), clave: CLAVE }),
      (e) => malGuardiaAntes(e!),
    );
  });

  it("altaResidente (22023 con y sin «guardia»)", async () => {
    await comparar(
      CON_NULO,
      () => altaResidente(s, { nombre: "Ana Pérez López", grado: "R1", guardiaId: "g1" }),
      altaResidenteAntes,
    );
  });

  it("ordenarRol (pide refrescar)", async () => {
    await comparar(
      CON_NULO,
      () => ordenarRol(s, ["a", "b"], { visto: congelar({ orden: ["b", "a"] }), clave: CLAVE }),
      (e) => ordenarRolAntes(e, ["b", "a"]),
    );
  });

  it("mensajeDeEnlacePersona (directo, recibe el código)", () => {
    for (const code of CODIGOS)
      expect(mensajeDeEnlacePersona(code as string | undefined), String(code)).toBe(
        mensajeDeEnlacePersonaAntes(code),
      );
  });

  it("nombrarSuplente", async () => {
    await comparar(
      CON_NULO,
      () => nombrarSuplente(s, "p1", "2026-12-01", "2026-12-05"),
      nombrarSuplenteAntes,
    );
  });
});
