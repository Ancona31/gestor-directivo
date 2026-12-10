// Funciones de app concedidas y llamadas (f1-endurecer-piso, hallazgo 2): ata la lista blanca de
// ejecución de supabase/tests/999_guardas_globales.sql (guarda 12, la que manda en la base) con
// lo que la app llama de verdad.
//  1. Toda llamada de src/ a una función de app la puede ejecutar quien llama: authenticated
//     (cliente de la sesión) o service_role (src/lib/servidor/privilegiado/). Revocar un grant
//     que la app usa rompe aquí, no en producción.
//  2. Toda acción `app.fn_*` concedida a authenticated tiene quien la llame en src/, o una razón
//     escrita abajo. Una función reemplazada que sigue concedida (como app.fn_egresar, que
//     egresaba sin las reglas del embudo) es superficie de ataque sin dueño.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const RAIZ = fileURLToPath(new URL("../..", import.meta.url));

/** Acciones concedidas a authenticated que src/ todavía no llama, con su razón. */
const SIN_LLAMADA_EN_SRC = {
  fn_tomar_turno: "kiosko de turnos de atención (0031): el bloque aún no tiene pantalla",
  fn_reconstruir_fotos_ocupacion:
    "reconstrucción de la foto diaria por el jefe (0244; solo jefe, servicio de la sesión, días " +
    "terminados): sin pantalla hasta el bloque de Indicadores; la tarea programada ya cubre 31 días",
  fn_alta_colegiada_en_bloque:
    "contrato con Quirófano (0800, plan de Acceso §8): firma publicada para que Quirófano la " +
    "llame; hasta 0810 rechaza con 42501",
  fn_recordar_este_equipo:
    "«Entrar solo esta vez» → recordar este equipo tras cerrar otro (0803); la pantalla llega en " +
    "la tanda 2b de Acceso (/entrada)",
  fn_olvide_con_passkey:
    "«Olvidé mi PIN» con huella en el propio teléfono (0804); la pantalla llega en la tanda 2b de " +
    "Acceso (FlujoCrearPin)",
  fn_nuevo_codigo_alta:
    "nuevo código de alta desde el «⋯» de Jefatura › Accesos (0805); la pantalla llega en la " +
    "tanda 2b de Acceso",
  fn_dar_codigo_pin:
    "código de 10 minutos para el PIN olvidado, con la huella del jefe (0805); la pantalla llega " +
    "en la tanda 2b de Acceso",
  fn_anular_codigo:
    "anular los códigos vigentes de una persona (0805); la pantalla llega en la tanda 2b de Acceso",
  fn_agregar_personas:
    "«Agregar personas» con hoja de códigos (0805); la pantalla llega en la tanda 2b de Acceso",
  // 0810 · Acceso: colegiada y moderador. Las llamará la pantalla /colegiada (moderador) y
  // Quirófano; la base y su prueba (810) ya están.
  fn_cambiar_datos_colegiada:
    "contrato con Quirófano (0810): cambia grupo y servicio de origen sin código nuevo",
  fn_baja_colegiada:
    "baja de una persona de la colegiada por el moderador (0810); pantalla /colegiada",
  fn_estrenar_colegiada:
    "el jefe titular hace de su servicio el anfitrión de la colegiada (0810); pantalla /colegiada",
  fn_nombrar_moderador: "nombrar moderador de la colegiada (0810); pantalla /colegiada",
  fn_quitar_moderador: "quitar moderador de la colegiada (0810); pantalla /colegiada",
  fn_alta_moderador: "alta de un moderador sin cuenta en la app (0810); pantalla /colegiada",
  fn_puede_instalar_cuenta:
    "instalación de la cuenta de un moderador (0810); la llamará src/lib/servidor/jefatura.ts",
  fn_marcar_aviso_colegiada: "avisos propios de la colegiada (0810); pantalla /colegiada",
};

function listaBlanca() {
  const sql = readFileSync(join(RAIZ, "supabase/tests/999_guardas_globales.sql"), "utf8");
  const inicio = sql.indexOf("-- 12. Lista blanca");
  const fin = sql.indexOf("-- 13. Coherencia");
  const bloque = sql.slice(inicio, fin);
  const roles = new Map();
  for (const m of bloque.matchAll(/\('app\.([a-z0-9_]+)\(.*?\)', '\{([a-z_,]*)\}'\)/g)) {
    const previos = roles.get(m[1]) ?? new Set();
    for (const r of m[2].split(",").filter(Boolean)) previos.add(r);
    roles.set(m[1], previos);
  }
  return roles;
}

function archivos(dir) {
  return readdirSync(dir).flatMap((n) => {
    const ruta = join(dir, n);
    if (statSync(ruta).isDirectory()) return archivos(ruta);
    return /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) ? [ruta] : [];
  });
}

function llamadasDeSrc() {
  const llamadas = [];
  for (const ruta of archivos(join(RAIZ, "src"))) {
    const rel = relative(RAIZ, ruta);
    if (rel === "src/tipos/bd.ts") continue;
    const texto = readFileSync(ruta, "utf8");
    const rol = rel.startsWith("src/lib/servidor/privilegiado/") ? "service_role" : "authenticated";
    for (const m of texto.matchAll(
      /(?:\.rpc|\brpc|\bllamar)\(\s*(?:[a-zA-Z_]+\s*,\s*)?["']([a-z0-9_]+)["']/g,
    ))
      llamadas.push({ funcion: m[1], rol, archivo: rel });
  }
  return llamadas;
}

describe("funciones de app concedidas", () => {
  const roles = listaBlanca();
  const llamadas = llamadasDeSrc();

  it("lee la lista blanca y las llamadas", () => {
    expect(roles.size).toBeGreaterThan(200);
    expect(llamadas.length).toBeGreaterThan(100);
  });

  it("quien llama desde src/ puede ejecutar la función", () => {
    const sinPermiso = llamadas
      .filter((l) => !roles.get(l.funcion)?.has(l.rol))
      .map((l) => `${l.archivo}: app.${l.funcion} sin EXECUTE para ${l.rol}`);
    expect(sinPermiso).toEqual([]);
  });

  it("toda acción concedida a authenticated tiene quien la llame (o una razón)", () => {
    const nombradas = new Set(
      archivos(join(RAIZ, "src"))
        .filter((r) => !r.endsWith("tipos/bd.ts"))
        .flatMap((r) =>
          [...readFileSync(r, "utf8").matchAll(/["'`](fn_[a-z0-9_]+)["'`]/g)].map((m) => m[1]),
        ),
    );
    const huerfanas = [...roles]
      .filter(([f, r]) => f.startsWith("fn_") && r.has("authenticated"))
      .map(([f]) => f)
      .filter((f) => !nombradas.has(f) && !(f in SIN_LLAMADA_EN_SRC));
    expect(huerfanas).toEqual([]);
  });

  it("las excepciones siguen concedidas y sin llamada (si no, se quitan de aquí)", () => {
    for (const f of Object.keys(SIN_LLAMADA_EN_SRC))
      expect(roles.get(f)?.has("authenticated")).toBe(true);
  });
});
