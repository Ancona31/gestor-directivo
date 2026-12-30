// Guarda: las migraciones se aplican en el Supabase alojado con el rol postgres, que NO es
// superusuario (en local y en CI sí lo es, y por eso ahí no falla nada).
//
// Lo que tumbó staging en 0989 (42501, «permission denied to set parameter
// "pg_trgm.word_similarity_threshold"»): crear o recrear una función con la cláusula
// `set <extensión>.<parámetro>` cuando la biblioteca de la extensión aún no está cargada en la
// sesión. El parámetro es entonces un marcador y fijarlo exige superusuario. 0880 y 0885 pasaron
// porque antes, en la misma sesión, algo ya había usado pg_trgm (un índice trigrama, una carga).
//
// Regla para las migraciones desde 0989 (las anteriores ya están aplicadas):
//  - una cláusula `set pg_trgm.…` (en `create function` o `alter function`), o recrear con
//    pg_get_functiondef una función que la trae, exige antes en el mismo archivo la carga de
//    pg_trgm: `execute format('select %I.word_similarity(...`, como en 0989. Vale también cuando la
//    función no va escrita en pg_get_functiondef sino en una lista que se recorre (así cayó 1485);
//  - cualquier otro parámetro con punto (de extensión o inventado) no se fija en funciones.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DIR = join(process.cwd(), "supabase/migrations");
const DESDE = 989;
const CARGA = /execute\s+format\(\s*'select\s+%I\.word_similarity\(/i;
const ENCABEZADO =
  /create\s+(?:or\s+replace\s+)?function\s+([a-z_][\w.]*)\s*\(([\s\S]*?)\bas\s+\$/gi;
const ALTERAR = /alter\s+function\s+([a-z_][\w.]*)\s*\([^)]*\)\s+set\s+([a-z_]+)\.[a-z_]+/gi;
const SET_CON_PUNTO = /(?:^|\s)set\s+([a-z_]+)\.[a-z_]+\s*(?:=|to)\s/gi;
const DEFINICION = /pg_get_functiondef\(/i;
// Una función citada con sus parámetros, dentro de pg_get_functiondef o en una lista: 'app.x(text)'.
const CITADA = /'([a-z_][\w.]*)\s*\([^()']*\)'/gi;

const nombre = (n) => (n.includes(".") ? n : `public.${n}`).toLowerCase();

/** Errores de las migraciones dadas ([{ nombre, sql }], en orden). */
export function revisarParametrosDeExtension(migraciones, desde = DESDE) {
  const conTrgm = new Set();
  const errores = [];
  for (const { nombre: archivo, sql } of migraciones) {
    const revisar = Number(archivo.slice(0, 4)) >= desde;
    const carga = sql.search(CARGA);
    const exigir = (pos, prefijo, que) => {
      if (!revisar) return;
      if (prefijo !== "pg_trgm") {
        errores.push(`${archivo}: ${que} fija un parámetro «${prefijo}.…»; exige superusuario.`);
      } else if (carga < 0 || carga > pos) {
        errores.push(
          `${archivo}: ${que} trae «set pg_trgm.…» sin cargar antes pg_trgm (ver 0989).`,
        );
      }
    };
    if (DEFINICION.test(sql)) {
      const vistas = new Set();
      for (const m of sql.matchAll(CITADA)) {
        if (!conTrgm.has(nombre(m[1])) || vistas.has(nombre(m[1]))) continue;
        vistas.add(nombre(m[1]));
        exigir(m.index, "pg_trgm", `recrear ${m[1]}`);
      }
    }
    for (const m of sql.matchAll(ENCABEZADO)) {
      const prefijos = [...m[2].matchAll(SET_CON_PUNTO)].map((s) => s[1].toLowerCase());
      if (prefijos.includes("pg_trgm")) conTrgm.add(nombre(m[1]));
      else conTrgm.delete(nombre(m[1]));
      for (const p of prefijos) exigir(m.index, p, `la función ${m[1]}`);
    }
    for (const m of sql.matchAll(ALTERAR)) {
      if (m[2].toLowerCase() === "pg_trgm") conTrgm.add(nombre(m[1]));
      exigir(m.index, m[2].toLowerCase(), `alter function ${m[1]}`);
    }
  }
  return errores;
}

const reales = () =>
  readdirSync(DIR)
    .filter((n) => /^\d{4}_.*\.sql$/.test(n))
    .sort()
    .map((n) => ({ nombre: n, sql: readFileSync(join(DIR, n), "utf8") }));

const BUSCADOR = `create or replace function app.buscar(texto text) returns setof text
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
set pg_trgm.word_similarity_threshold = 0.5
as $$ begin return; end $$;`;
const CARGAR = `execute format('select %I.word_similarity(%L, %L)', 'public', 'a', 'a');`;
const PARCHE = `do $$ declare d text; begin
  d := pg_get_functiondef('app.buscar(text)'::regprocedure); execute d; end $$;`;

describe("migraciones aplicables sin superusuario (Supabase alojado)", () => {
  it("las migraciones del repositorio cumplen", () => {
    expect(revisarParametrosDeExtension(reales())).toEqual([]);
  });

  it("detecta el parche con pg_get_functiondef de 0989 sin cargar pg_trgm", () => {
    const errores = revisarParametrosDeExtension([
      { nombre: "0880_a.sql", sql: BUSCADOR },
      { nombre: "0990_b.sql", sql: PARCHE },
    ]);
    expect(errores).toHaveLength(1);
    expect(errores[0]).toMatch(/0990_b\.sql: recrear app\.buscar/);
  });

  it("acepta el parche si antes carga pg_trgm, y no la carga después", () => {
    const antes = PARCHE.replace("begin", `begin ${CARGAR}`);
    const despues = PARCHE.replace("end $$", `${CARGAR} end $$`);
    const con = (sql) =>
      revisarParametrosDeExtension([
        { nombre: "0880_a.sql", sql: BUSCADOR },
        { nombre: "0990_b.sql", sql },
      ]);
    expect(con(antes)).toEqual([]);
    expect(con(despues)).toHaveLength(1);
  });

  it("detecta el parche de una lista de funciones, como el de 1485", () => {
    const lista = `do $$ declare c record; begin
  for c in select * from (values ('app.otra(text)', 'a', 'b'), ('app.buscar(text)', 'a', 'b')) x (f, a, b) loop
    execute replace(pg_get_functiondef(c.f::regprocedure), c.a, c.b);
  end loop; end $$;`;
    const con = (sql) =>
      revisarParametrosDeExtension([
        { nombre: "0880_a.sql", sql: BUSCADOR },
        { nombre: "0990_b.sql", sql },
      ]);
    expect(con(lista)).toHaveLength(1);
    expect(con(lista)[0]).toMatch(/0990_b\.sql: recrear app\.buscar/);
    expect(con(lista.replace("begin", `begin ${CARGAR}`))).toEqual([]);
  });

  it("detecta create y alter function con set pg_trgm.… u otro parámetro con punto", () => {
    expect(revisarParametrosDeExtension([{ nombre: "0990_a.sql", sql: BUSCADOR }])).toHaveLength(1);
    expect(
      revisarParametrosDeExtension([{ nombre: "0990_a.sql", sql: `${CARGAR}\n${BUSCADOR}` }]),
    ).toEqual([]);
    const otro = BUSCADOR.replace("pg_trgm.word_similarity_threshold", "plpgsql.extra_warnings");
    expect(
      revisarParametrosDeExtension([{ nombre: "0990_a.sql", sql: `${CARGAR}\n${otro}` }])[0],
    ).toMatch(/plpgsql\.…/);
    const alterar = `alter function app.x(text) set pg_trgm.similarity_threshold = 0.4;`;
    expect(revisarParametrosDeExtension([{ nombre: "0990_a.sql", sql: alterar }])).toHaveLength(1);
  });

  it("deja en paz las migraciones ya aplicadas (antes de 0989)", () => {
    expect(
      revisarParametrosDeExtension([
        { nombre: "0880_a.sql", sql: BUSCADOR },
        { nombre: "0885_b.sql", sql: PARCHE },
      ]),
    ).toEqual([]);
  });

  it("una función recreada sin la cláusula ya no la exige", () => {
    const sin = BUSCADOR.replace(/set pg_trgm[^\n]*\n/, "");
    expect(
      revisarParametrosDeExtension([
        { nombre: "0880_a.sql", sql: BUSCADOR },
        { nombre: "0881_b.sql", sql: sin },
        { nombre: "0990_c.sql", sql: PARCHE },
      ]),
    ).toEqual([]);
  });
});
