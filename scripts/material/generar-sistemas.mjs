#!/usr/bin/env node
// Genera la migración de datos de los sistemas de osteosíntesis sugeridos y sus juegos completos
// (supabase/migrations/1311_material_sistemas_datos.sql) a partir de:
//   docs/referencias/catalogo-nacional/sistemas-sugeridos.csv  (141 sistemas, una fila por renglón)
//   docs/referencias/catalogo-nacional/juegos-completos.csv    (12 juegos de tornillería)
//   docs/referencias/catalogo-nacional/catalogo-ortopedia.csv  (para comprobar que cada clave existe)
// Es determinista: mismos archivos, mismo SQL, byte por byte. La migración define
// app.sembrar_sistemas_material(servicio) con los datos dentro, siembra los servicios que ya
// existen y engancha a los nuevos. Una revisión futura de los CSV va en una migración NUEVA (una
// aplicada no se edita) con este guion y otra salida.
//
// Uso:
//   node scripts/material/generar-sistemas.mjs              → escribe la migración 1311
//   node scripts/material/generar-sistemas.mjs --verificar  → falla si la del repo no coincide
//   node scripts/material/generar-sistemas.mjs --salida RUTA → escribe en otra ruta
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CARPETA_CSV, leerCsv, RAIZ } from "./generar-catalogo.mjs";

export const SALIDA = join(RAIZ, "supabase/migrations/1311_material_sistemas_datos.sql");

const CLAVE = /^\d{3}\.\d{3}\.\d{4}$/;
const limpio = (s) => (s ?? "").replace(/\s+/g, " ").trim();
const nulo = (s) => (limpio(s) === "" ? null : limpio(s));
/** Como la base compara nombres (app.nombre_material_comparable): sin acentos, mayúsculas ni signos. */
export const comparable = (s) =>
  limpio(s)
    .replace(/(\d)\s*[.,]\s*(\d)/g, "$1p$2")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Como la base compara medidas (app.medida_material_comparable): «2.0 mm» = «2 mm» = «2». */
export const medidaComparable = (s) =>
  limpio(s)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, "")
    .replaceAll(",", ".")
    .replace(/(\.\d*?)0+(?!\d)/g, "$1")
    .replace(/\.(?!\d)/g, "")
    .replace(/(\d)mm$/, "$1");

function siNo(valor, donde) {
  const v = limpio(valor).toLowerCase();
  if (v === "sí" || v === "si") return true;
  if (v === "no") return false;
  throw new Error(`${donde}: se esperaba «sí» o «no», llegó «${valor}»`);
}

/** Los juegos con sus claves, en el orden del CSV. */
export function juegosDeCsv(juegosCsv, clavesValidas) {
  const juegos = new Map();
  for (const f of leerCsv(juegosCsv)) {
    const nombre = limpio(f.juego);
    const clave = limpio(f.clave);
    if (!nombre || nombre.length > 60) throw new Error(`Nombre de juego inválido: «${nombre}»`);
    if (!CLAVE.test(clave)) throw new Error(`Clave con forma inválida en ${nombre}: «${clave}»`);
    if (clavesValidas && !clavesValidas.has(clave))
      throw new Error(`Clave de ${nombre} fuera del catálogo: ${clave}`);
    const j = juegos.get(nombre) ?? [];
    if (j.includes(clave)) throw new Error(`Clave repetida en ${nombre}: ${clave}`);
    j.push(clave);
    juegos.set(nombre, j);
  }
  const vistos = new Set();
  for (const n of juegos.keys()) {
    const c = comparable(n);
    if (vistos.has(c)) throw new Error(`Nombre de juego repetido: «${n}»`);
    vistos.add(c);
  }
  return [...juegos].map(([nombre, claves]) => ({ nombre, claves }));
}

/** Los sistemas con sus renglones, en el orden del CSV. */
export function sistemasDeCsv(sistemasCsv, juegos, clavesValidas) {
  const nombresJuego = new Set(juegos.map((j) => j.nombre));
  const sistemas = new Map();
  for (const [n, f] of leerCsv(sistemasCsv).entries()) {
    const donde = `Renglón ${n + 2}`;
    const nombre = limpio(f.sistema);
    if (nombre.length < 2 || nombre.length > 40)
      throw new Error(`${donde}: nombre de sistema inválido «${nombre}»`);
    const region = limpio(f.region);
    if (region.length < 2 || region.length > 40) throw new Error(`${donde}: región inválida`);
    const para = nulo(f.para);
    if (para && para.length > 120) throw new Error(`${donde}: «para» de más de 120 letras`);
    const seguro = limpio(f.seguro).toLowerCase();
    if (seguro !== "sí" && seguro !== "revisar")
      throw new Error(`${donde}: columna «seguro» desconocida «${f.seguro}»`);
    const tipo = limpio(f.tipo_renglon);
    const nota = nulo(f.nota);
    if (nota && nota.length > 300) throw new Error(`${donde}: nota de más de 300 letras`);
    const medida = nulo(f.medida);
    if (medida && medida.length > 20) throw new Error(`${donde}: medida de más de 20 letras`);
    let renglon;
    if (tipo === "pieza") {
      const clave = limpio(f.clave);
      if (!CLAVE.test(clave)) throw new Error(`${donde}: clave con forma inválida «${clave}»`);
      if (clavesValidas && !clavesValidas.has(clave))
        throw new Error(`${donde}: clave fuera del catálogo ${clave}`);
      if (limpio(f.juego)) throw new Error(`${donde}: una pieza no lleva juego`);
      renglon = { tipo, clave, juego: null, medida };
    } else if (tipo === "juego") {
      const juego = limpio(f.juego);
      if (!nombresJuego.has(juego)) throw new Error(`${donde}: juego desconocido «${juego}»`);
      if (limpio(f.clave)) throw new Error(`${donde}: un juego no lleva clave`);
      if (medida) throw new Error(`${donde}: un juego no lleva medida`);
      renglon = { tipo, clave: null, juego, medida: null };
    } else throw new Error(`${donde}: tipo de renglón desconocido «${f.tipo_renglon}»`);
    const opcional = siNo(f.opcional, donde);
    let s = sistemas.get(nombre);
    if (!s) {
      s = { nombre, region, para, porRevisar: false, renglones: [] };
      sistemas.set(nombre, s);
    } else if (s.region !== region || s.para !== para) {
      throw new Error(`${donde}: «${nombre}» con otra región o «para»`);
    }
    // La misma clave cabe varias veces, cada una con su medida.
    if (
      s.renglones.some(
        (r) =>
          r.clave === renglon.clave &&
          r.juego === renglon.juego &&
          medidaComparable(r.medida) === medidaComparable(renglon.medida),
      )
    )
      throw new Error(`${donde}: renglón repetido en «${nombre}»`);
    if (seguro === "revisar") s.porRevisar = true;
    s.renglones.push({ ...renglon, opcional, nota });
  }
  const vistos = new Set();
  for (const s of sistemas.values()) {
    if (s.renglones.every((r) => r.opcional))
      throw new Error(`«${s.nombre}» no tiene ningún renglón que venga puesto`);
    const c = comparable(s.nombre);
    if (vistos.has(c)) throw new Error(`Nombre de sistema repetido: «${s.nombre}»`);
    vistos.add(c);
  }
  return [...sistemas.values()];
}

const lit = (v) =>
  v === null ? "null" : typeof v === "boolean" ? String(v) : `'${String(v).replace(/'/g, "''")}'`;

/** El texto completo de la migración 1311. */
export function generarMigracion(sistemasCsv, juegosCsv, catalogoCsv) {
  const clavesValidas = catalogoCsv
    ? new Set(leerCsv(catalogoCsv).map((f) => limpio(f.clave)))
    : null;
  const juegos = juegosDeCsv(juegosCsv, clavesValidas);
  const sistemas = sistemasDeCsv(sistemasCsv, juegos, clavesValidas);
  const renglones = sistemas.flatMap((s) => s.renglones);
  const usados = new Set(renglones.filter((r) => r.juego).map((r) => r.juego));
  const sinUso = juegos.filter((j) => !usados.has(j.nombre)).map((j) => j.nombre);

  const filasJuego = juegos.flatMap((j) =>
    j.claves.map((c, i) => `      (${lit(j.nombre)}, ${lit(c)}, ${i})`),
  );
  const filasSistema = sistemas.map(
    (s) => `      (${lit(s.nombre)}, ${lit(s.region)}, ${lit(s.para)}, ${lit(s.porRevisar)})`,
  );
  const filasRenglon = sistemas.flatMap((s) =>
    s.renglones.map(
      (r, i) =>
        `      (${[lit(s.nombre), lit(r.tipo), lit(r.clave), lit(r.juego), lit(r.medida), lit(r.opcional), i, lit(r.nota)].join(", ")})`,
    ),
  );

  return [
    "-- 1311 · Material de osteosíntesis: sistemas sugeridos y juegos completos de fábrica.",
    "-- Origen: docs/especificacion/material-de-osteosintesis.md §6 («Los sistemas sugeridos quedan",
    "-- activos desde el primer día… y se pueden pedir aunque no haya contrato cargado»); plan técnico",
    "-- docs/propuestas/material-plan-tecnico.md §5. ARCHIVO GENERADO por",
    "-- scripts/material/generar-sistemas.mjs a partir de docs/referencias/catalogo-nacional/",
    "-- (sistemas-sugeridos.csv y juegos-completos.csv): no se edita a mano; su prueba (vitest) falla si",
    "-- no coincide con lo que genera el guion.",
    "--",
    `--  · ${sistemas.length} sistemas (${renglones.length} renglones) y ${juegos.length} juegos completos, sembrados ACTIVOS en cada`,
    "--    servicio. Sin cantidades ni proveedor.",
    "--  · por_revisar: algún renglón del sistema vale «revisar» en la columna «seguro» (su nota dice",
    "--    por qué). opcional: columna «opcional» (los desechables de artroscopia y las otras dos",
    "--    placas del DHS); lo demás viene puesto. medida: solo si la medida define la pieza.",
    sinUso.length
      ? `--  · Juegos sin sistema que los use: ${sinUso.join(", ")}.`
      : "--  · Todos los juegos los usa algún sistema.",
    "--",
    "-- app.sembrar_sistemas_material(p_servicio uuid) → integer (sistemas nuevos). INTERNA: sin grants;",
    "-- la llaman esta migración y el disparador de servicios nuevos, con el servicio de la fila que",
    "-- procesan (nunca del cliente). Idempotente y sin pisar a la jefatura: la llave es de_fabrica",
    "-- (el nombre de fábrica), así que un juego o sistema ya sembrado —aunque la jefatura lo haya",
    "-- renombrado, editado o desactivado— no se toca, y sus claves o renglones solo se siembran al",
    "-- crearlo. Si la jefatura ya usa ese nombre en algo propio, el de fábrica no se crea.",
    "--",
    "-- Varias unidades: siembra servicio por servicio con la unidad de ese servicio; los servicios que",
    "-- ya existen, uno por uno; los nuevos, por el disparador sembrar_sistemas_material.",
    "create or replace function app.sembrar_sistemas_material(p_servicio uuid) returns integer",
    "language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$",
    "declare",
    "  v_unidad uuid;",
    "  v_nuevos integer;",
    "begin",
    "  select s.unidad_id into v_unidad from public.servicios s where s.id = p_servicio;",
    "  if v_unidad is null then",
    "    raise exception 'Servicio desconocido' using errcode = '22023';",
    "  end if;",
    "",
    "  -- Juegos completos: (juego, clave, orden).",
    "  with datos (juego, clave, orden) as (values",
    filasJuego.join(",\n"),
    "  ), nuevos as (",
    "    insert into public.juegos_material (unidad_id, servicio_id, nombre, de_fabrica)",
    "    select v_unidad, p_servicio, j.juego, j.juego",
    "      from (select juego, min(orden) as o from datos group by juego) j order by j.o",
    "    on conflict do nothing",
    "    returning id, de_fabrica",
    "  )",
    "  insert into public.juego_claves (unidad_id, servicio_id, juego_id, clave, orden)",
    "  select v_unidad, p_servicio, n.id, d.clave, d.orden",
    "    from datos d join nuevos n on n.de_fabrica = d.juego;",
    "",
    "  -- Sistemas: (sistema, región, para, por revisar) y sus renglones",
    "  -- (sistema, tipo, clave, juego, medida, opcional, orden, nota).",
    "  with sistemas (sistema, region, para, por_revisar) as (values",
    filasSistema.join(",\n"),
    "  ), renglones (sistema, tipo, clave, juego, medida, opcional, orden, nota) as (values",
    filasRenglon.join(",\n"),
    "  ), nuevos as (",
    "    insert into public.sistemas_material (unidad_id, servicio_id, nombre, region, para, origen,",
    "                                          de_fabrica, por_revisar)",
    "    select v_unidad, p_servicio, s.sistema, s.region, s.para, 'sugerido', s.sistema, s.por_revisar",
    "      from sistemas s",
    "    on conflict do nothing",
    "    returning id, de_fabrica",
    "  ), puestos as (",
    "    insert into public.sistema_renglones (unidad_id, servicio_id, sistema_id, tipo, clave,",
    "                                          juego_id, medida, opcional, orden, nota)",
    "    select v_unidad, p_servicio, n.id, r.tipo, r.clave, j.id, r.medida, r.opcional,",
    "           r.orden, r.nota",
    "      from renglones r",
    "      join nuevos n on n.de_fabrica = r.sistema",
    "      left join public.juegos_material j",
    "        on j.servicio_id = p_servicio and j.de_fabrica = r.juego",
    "     where r.tipo = 'pieza' or j.id is not null",
    "    returning 1",
    "  )",
    "  select count(*)::integer into v_nuevos from nuevos;",
    "  return v_nuevos;",
    "end $$;",
    "",
    "revoke all on function app.sembrar_sistemas_material(uuid) from public, anon, authenticated, service_role;",
    "",
    "-- Los servicios que ya existen, uno por uno.",
    "do $$",
    "declare",
    "  s uuid;",
    "begin",
    "  for s in select id from public.servicios order by creado_en, id loop",
    "    perform app.sembrar_sistemas_material(s);",
    "  end loop;",
    "end $$;",
    "",
    "-- Servicio nuevo: recibe sus sistemas y juegos de fábrica al crearse.",
    "create or replace function app.sistemas_de_servicio_nuevo() returns trigger",
    "language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$",
    "begin",
    "  -- Solo para las pruebas locales: scripts/bd-local.sh pide saltar la siembra (unas 800 filas",
    "  -- auditadas por servicio) para no alargar cada prueba que crea servicios. Exige superusuario",
    "  -- de sesión, que en producción ninguna conexión de la app tiene: ahí siempre se siembra.",
    "  if current_setting('app.sin_siembra_material', true) = 'on'",
    "     and (select r.rolsuper from pg_catalog.pg_roles r where r.rolname = session_user) then",
    "    return null;",
    "  end if;",
    "  perform app.sembrar_sistemas_material(new.id);",
    "  return null;",
    "end $$;",
    "revoke all on function app.sistemas_de_servicio_nuevo() from public, anon, authenticated, service_role;",
    "create trigger sembrar_sistemas_material",
    "  after insert on public.servicios",
    "  for each row execute function app.sistemas_de_servicio_nuevo();",
    "",
  ].join("\n");
}

export function generarDesdeRepo() {
  const leer = (n) => readFileSync(join(CARPETA_CSV, n), "utf8");
  return generarMigracion(
    leer("sistemas-sugeridos.csv"),
    leer("juegos-completos.csv"),
    leer("catalogo-ortopedia.csv"),
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const texto = generarDesdeRepo();
  if (args.includes("--verificar")) {
    if (readFileSync(SALIDA, "utf8") !== texto) {
      console.error(
        "La migración 1311 no coincide con los CSV: node scripts/material/generar-sistemas.mjs",
      );
      process.exit(1);
    }
    console.log("La migración 1311 coincide con los CSV.");
  } else {
    const i = args.indexOf("--salida");
    const destino = i >= 0 ? args[i + 1] : SALIDA;
    writeFileSync(destino, texto);
    console.log(`Escrito ${destino}`);
  }
}
