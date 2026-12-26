import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  clasificar,
  contarDirectas,
  crecio,
  inventaLoVisto,
  revisarFuentes,
  revisarFunciones,
} from "../verificar-guardados.mjs";

const RAIZ_REPO = fileURLToPath(new URL("../..", import.meta.url));
const VACIA = { funciones: {}, directas: {} };
const raices = [];
afterEach(() => {
  while (raices.length) rmSync(raices.pop(), { recursive: true, force: true });
});

function repo(archivos) {
  const raiz = mkdtempSync(join(tmpdir(), "guardados-"));
  raices.push(raiz);
  for (const [ruta, contenido] of Object.entries(archivos)) {
    mkdirSync(dirname(join(raiz, ruta)), { recursive: true });
    writeFileSync(join(raiz, ruta), contenido);
  }
  return raiz;
}

const fn = (nombre, cuerpo, mas = {}) => ({
  nombre,
  cuerpo,
  concedida: true,
  comentario: null,
  ...mas,
});

describe("en src/", () => {
  it("cuenta escrituras directas, no lecturas, hashes ni comentarios", () => {
    expect(contarDirectas('c.from("personal").update({ activo })')).toBe(1);
    expect(contarDirectas('c\n  .from("x")\n  .insert({ a: 1 })')).toBe(1);
    expect(contarDirectas('c.from("personal").select("id")')).toBe(0);
    expect(contarDirectas('createHash("sha256").update(texto)')).toBe(0);
    expect(contarDirectas('// c.from("personal").update({})')).toBe(0);
  });

  it("una escritura directa nueva o un «as Visto» es hallazgo", () => {
    const raiz = repo({
      "src/lib/datos/x.ts": 'c.from("camas").update({ a: 1 });',
      "src/app/y.tsx": "guardar(datos as Visto<Cama>);",
      "src/lib/dominio/guardado.ts": "return x as Visto<T>;",
    });
    const { hallazgos } = revisarFuentes(raiz, VACIA);
    expect(hallazgos).toHaveLength(2);
    expect(inventaLoVisto("x as unknown as Visto<T>")).toBe(true);
    expect(
      revisarFuentes(raiz, { ...VACIA, directas: { "src/lib/datos/x.ts": 1 } }).hallazgos,
    ).toHaveLength(1);
  });

  it("el repositorio pasa", () => {
    expect(revisarFuentes(RAIZ_REPO).hallazgos).toEqual([]);
  });
});

describe("en la base", () => {
  const guarda = "begin update public.estancias set cama = p_cama; end";

  it("la función de ejemplo sin la regla es hallazgo; con la regla o con su razón, no", () => {
    expect(revisarFunciones([fn("fn_nueva", guarda)], VACIA).hallazgos).toHaveLength(1);
    expect(
      revisarFunciones(
        [fn("fn_nueva", `begin perform app.revisar_guardado('piso', 'x'); ${guarda}`)],
        VACIA,
      ).hallazgos,
    ).toEqual([]);
    expect(
      revisarFunciones(
        [fn("fn_nueva", guarda, { comentario: "guardado: solo agrega un renglón" })],
        VACIA,
      ).hallazgos,
    ).toEqual([]);
  });

  it("no vale nombrar la regla en un comentario ni una razón vacía", () => {
    const { hallazgos } = revisarFunciones(
      [
        fn("fn_a", `-- app.revisar_guardado('piso')\n${guarda}`),
        fn("fn_b", guarda, { comentario: "guardado: no" }),
      ],
      VACIA,
    );
    expect(hallazgos).toHaveLength(2);
  });

  it("cuenta lo que escribe por otra función, también en ciclo; no lo que solo lee o no se concede", () => {
    const { faltan } = clasificar([
      fn("fn_por_otra", "begin perform app.interna(); end"),
      fn("interna", `begin perform app.vuelta(); ${guarda}`, { concedida: false }),
      fn("vuelta", "begin perform app.interna(); end", { concedida: false }),
      fn("fn_lee", "select 1 from public.estancias for update"),
      fn("fn_bitacora", "insert into auditoria.lecturas values (1)"),
      fn("fn_interna", guarda, { concedida: false }),
    ]);
    expect([...faltan]).toEqual(["fn_por_otra"]);
  });

  it("la que ya cumple debe salir de la lista", () => {
    const { hallazgos } = revisarFunciones(
      [fn("fn_a", "begin perform app.lista_protegida('piso'); update public.x set a = 1; end")],
      { funciones: { piso: ["fn_a"] }, directas: {} },
    );
    expect(hallazgos).toHaveLength(1);
    expect(hallazgos[0]).toContain("quítala");
  });
});

it("la lista solo puede bajar", () => {
  const antes = { funciones: { piso: ["fn_a", "fn_b"] }, directas: { "x.ts": 2 } };
  expect(crecio(antes, { funciones: { acceso: ["fn_a"] }, directas: { "x.ts": 1 } })).toEqual([]);
  expect(
    crecio(antes, { funciones: { piso: ["fn_a", "fn_c"] }, directas: { "x.ts": 3, "y.ts": 1 } }),
  ).toEqual(["fn_c", "x.ts", "y.ts"]);
});
