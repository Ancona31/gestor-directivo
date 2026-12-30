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
// El tablero colegiado por horas (0985–0988) se retiró con la mesa de la colegiada (1150–1180,
// docs/especificacion/quirofano-colegiada-mesa.md): sus escrituras quedan en la base, sin pantalla,
// hasta retirarlas en una migración (las pruebas SQL de 985 y 990 aún las usan).
const MESA_RETIRO =
  "tablero colegiado por horas retirado con la mesa de la colegiada (1150–1180); la función queda " +
  "concedida y probada (supabase/tests/985_*, 990_*) hasta retirarla en una migración";

const SIN_LLAMADA_EN_SRC = {
  fn_tomar_turno: "kiosko de turnos de atención (0031): el bloque aún no tiene pantalla",
  fn_reconstruir_fotos_ocupacion:
    "reconstrucción de la foto diaria por el jefe (0244; solo jefe, servicio de la sesión, días " +
    "terminados): sin pantalla hasta el bloque de Indicadores; la tarea programada ya cubre 31 días",
  fn_puede_instalar_suplente:
    "la app pregunta ya con app.fn_puede_instalar_cuenta (0810), que la incluye y la llama por " +
    "dentro; queda concedida mientras se decide retirarla",
  fn_contestar_material:
    "«¿Requiere material?» se guarda con app.fn_requiere_material, fn_responder_cirugia y " +
    "fn_iniciar_protocolo (1474), que la llaman por dentro; sigue concedida para la versión anterior",
  fn_programar_sin_protocolo:
    "«Programar sin protocolo quirúrgico» se guarda con app.fn_programar_directo (1509); sigue " +
    "concedida para la versión anterior",
  fn_restablecer_pin:
    "«Restablecer PIN» ya no existe (especificación de Acceso §7): Jefatura › Accesos lo retiró de " +
    "la interfaz; la función sigue concedida hasta que la transición retire las de 0802",
  fn_asignar_guardia:
    "la app cambia la guardia con app.fn_cambiar_guardia (1436), que vale desde las 07:00 siguientes; " +
    "queda concedida mientras se publica la versión nueva, para la anterior, y se retira en otra migración",
  fn_agregar_personas:
    "nadie se agrega a mano: se registra con el enlace (pedido 120); queda concedida mientras se publica " +
    "la versión nueva, para la anterior, y se retira en otra migración",
  fn_anuncio_del_dia:
    "la lista de turnos (1468) sustituye en la tele al anuncio que se escribía solo; queda concedida " +
    "mientras se publica la versión nueva, para la anterior, y se retira en otra migración",
  fn_mesa_devolver_tramos:
    "«Deshacer» los servicios de una sala ya va en un solo paso (1427): la llama por dentro " +
    "fn_mesa_guardar_permitidos; sigue concedida para las pantallas abiertas desde antes",
  fn_deshacer_egreso:
    "la app llama a fn_regresar_al_censo (1475), que además dice qué pasó con la cirugía; esta la llama por " +
    "dentro y sigue concedida para la versión de la app que aún corre mientras se publica",
  fn_retirar_por_error:
    "la app llama a fn_retirar_del_censo (1497), que además dice qué cirugía se canceló; esta la llama por " +
    "dentro y sigue concedida para la versión de la app que aún corre mientras se publica",
  fn_programar_sin_protocolo:
    "la app programa sin protocolo con app.fn_programar_directo (1509), para los mismos roles; la usan pruebas " +
    "SQL (641 y otras) y la versión anterior mientras se publica; se retira en otra migración",
  fn_guardar_compromiso: MESA_RETIRO,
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
