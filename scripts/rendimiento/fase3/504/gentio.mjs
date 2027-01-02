// Muchas personas a la vez contra el Supabase local: repite lo grabado con grabar.mjs.
//   taskset -c 2,3 node scripts/rendimiento/carga/gentio.mjs <personas> [pantalla] [guardado] [segundos] [reparto]
//   pantalla: cada cuántos segundos abre una pantalla cada persona (60)
//   guardado: cada cuántos segundos guarda algo cada persona (300; 0 = nadie guarda)
//   segundos: cuánto se mide, tras 12 s de calentamiento (45)
//   reparto:  ms en que se reparten las relecturas tras un guardado (0)
// Con POR_CAMBIOS=1 (fase 3): oye de verdad los canales de cambios con una sola conexión, reparte el aviso a
// todas las pantallas y cada una relee solo si su cursor no trae ese guardado y le importa; pregunta cada 60 s.
// Cada guardado hace que todas las demás pantallas relean, como los avisos en vivo. No incluye el
// servidor de Next ni el navegador: mide la base y PostgREST. Resultados en .salida/gentio.jsonl.
import { createHmac, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import http from "node:http";
import * as B from "../comun.mjs";

const [personas, cada = 60, guarda = 300, segundos = 45, reparto = 0] = process.argv
  .slice(2)
  .map(Number);
if (!(personas >= 1 && personas <= 100)) {
  console.error("Uso: gentio.mjs <1 a 100 personas> [pantalla] [guardado] [segundos] [reparto]");
  process.exit(1);
}

B.psql(`update privado.actividad_sesiones
           set actividad_en = now(), desbloqueada_en = now(), bloqueada_en = null
         where sesion_id in (select usuario from medicion.sesiones)`);
const cifrar = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
// VECINOS=20: esa parte de la gente es de los otros servicios del hospital (sembrar-vecinos.mjs).
const principal = B.servicio();
const vecinos = Number(process.env.VECINOS ?? 0);
B.psql("alter table medicion.sesiones add column if not exists servicio uuid");
B.psql(`update medicion.sesiones set servicio = '${principal}' where servicio is null`);
const ELEGIDOS = `(select * from (select *, row_number() over (partition by servicio = '${principal}' order by n % 20, n) as k from medicion.sesiones) q
   where k <= case when servicio = '${principal}' then ${personas - vecinos} else ${vecinos} end)`;
const deServicio = B.psql(`select servicio from ${ELEGIDOS} x order by n`).split("\n");
const fichas = B.psql(`select usuario, sesion from ${ELEGIDOS} x order by n`)
  .split("\n")
  .map((l) => {
    const [sub, session_id] = l.split("|");
    const datos = {
      sub,
      session_id,
      role: "authenticated",
      aud: "authenticated",
      is_anonymous: true,
    };
    const cuerpo = `${cifrar({ alg: "HS256", typ: "JWT" })}.${cifrar({ ...datos, exp: Math.floor(Date.now() / 1000) + 3600 })}`;
    const firma = createHmac("sha256", process.env.SUPABASE_JWT_SECRET).update(cuerpo);
    return `${cuerpo}.${firma.digest("base64url")}`;
  });
if (fichas.length < personas) throw new Error("Faltan sesiones: corre carga/gente.sql");
const dichas = B.psql(`select left(translate(encode(sha256(convert_to('pestana:'||s.personal_declarado_id::text,'UTF8')),'base64'),'+/','-_'),22) from ${ELEGIDOS} m join sesiones_dispositivo s on s.id=m.usuario order by m.n`).split("\n");
const internados = B.psql(
  `select servicio_id, id from estancias where egreso_en is null and cama is not null
      and servicio_id in (select servicio from medicion.sesiones) order by id`,
)
  .split("\n")
  .map((l) => l.split("|"));
const estanciasDe = (s) => internados.filter(([x]) => x === s).map(([, id]) => id);
// Con cirugía abierta: cambiarlos de cama le toca a Quirófano de todo el hospital.
const conCirugia = B.psql(
  `select distinct e.id from estancias e join cirugias c on c.estancia_id = e.id
    where e.egreso_en is null and e.cama is not null and e.servicio_id = '${principal}' and c.estado <> 'cancelada' and c.cerrada_en is null order by 1`,
)
  .split("\n")
  .filter(Boolean);
const enQuirofano = new Set(conCirugia);
/** Los que ya estaban: si entra o sale alguien más, se relee la página. */
const conocidos = new Set(internados.map(([, id]) => id));

// Cada consulta grabada espera a su «madre» (la última que ya había terminado cuando salió), así
// una base lenta retrasa toda la cadena. `ver` = las que hacen falta para que se vean los datos.
const nombre = (c) => c.ruta.split("?")[0].split("/").pop();
const ANCLAS = ["censo_del_dia", "ms_semana", "pase_de_visita", "pendientes_del_servicio"];
const guiones = {};
// Al comparar dos grabaciones, «se ven los datos» debe querer decir lo mismo: VER_DE = la otra grabación.
const enVer = (lista, ultima = false) => {
  // Si alguien entró o salió y la pantalla leyó dos veces, se ve con la última.
  const ancla = (ultima ? lista.findLast((c) => ANCLAS.includes(nombre(c))) : lista.find((c) => ANCLAS.includes(nombre(c)))) ?? lista.at(-1);
  return (c) => c.inicio >= ancla.inicio - 120 && c.inicio <= ancla.inicio + 100;
};
const otra = process.env.VER_DE ? JSON.parse(readFileSync(process.env.VER_DE, "utf8")) : null;
const grabacion = JSON.parse(readFileSync(`${B.SALIDA}grabacion.json`, "utf8"));
for (const [pantalla, lista] of Object.entries(grabacion)) {
  if (!lista.length) continue;
  const seVe = enVer(lista, /_(in|e)greso$/.test(pantalla));
  const nombres = otra?.[pantalla]
    ? new Set(otra[pantalla].filter(enVer(otra[pantalla])).map(nombre))
    : null;
  guiones[pantalla] = lista.map((c) => {
    let madre = -1;
    lista.forEach((o, j) => {
      if (o.fin <= c.inicio && (madre < 0 || o.fin > lista[madre].fin)) madre = j;
    });
    const pausa = madre < 0 ? c.inicio - lista[0].inicio : c.inicio - lista[madre].fin;
    const ver = seVe(c) && (!nombres || nombres.has(nombre(c)));
    return { ...c, madre, pausa, ver };
  });
}
if (process.env.SIM && process.env.SIM !== "A") {
  const g = guiones.releer_quirofano;
  const fuera = new Set(["cola_piso", "cola_suspendidas"].map((n) => g.findIndex((c) => nombre(c) === n)));
  const a = new Map();
  guiones.releer_sin_repetir = g.filter((c, j) => !fuera.has(j) && a.set(j, a.size));
  guiones.releer_sin_repetir = guiones.releer_sin_repetir.map((c) => ({ ...c, madre: a.get(c.madre) ?? (fuera.has(c.madre) ? a.get(g[c.madre].madre) ?? -1 : -1) }));
}
// VISTAS=a,b,a: qué abre la gente, con repeticiones.
const VISTAS = (process.env.VISTAS?.split(",") ?? ["hoy", "censo", "pase", "censo", "quirofano", "ficha", "pendientes"]).filter(
  (v) => guiones[`entrar_${v}`],
);
const releer = (v) => guiones[`releer_${v === "ficha" ? "censo" : v}`];

const agente = new http.Agent({ keepAlive: true, maxSockets: 1000 });
const errores = {};
let midiendo = false;
let vivo = true;
let consultas = 0;
const fallo = (clave) => {
  if (midiendo) errores[clave] = (errores[clave] ?? 0) + 1;
};

/** Una consulta, con 15 ms de red. */
const pedir = async (quien, c) => {
  await B.dormir(15);
  if (midiendo) consultas++;
  return new Promise((listo) => {
    const headers = {
      authorization: `Bearer ${fichas[quien]}`,
      apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      accept: c.acepta ?? "*/*",
    };
    if (c.esquemaEscribe) headers["content-profile"] = c.esquemaEscribe;
    if (c.esquemaLee) headers["accept-profile"] = c.esquemaLee;
    if (c.prefiere) headers.prefer = c.prefiere;
    if (c.persona) headers["x-persona-de-la-pestana"] = dichas[quien];
    if (c.cuerpo) {
      headers["content-type"] = "application/json";
      headers["content-length"] = Buffer.byteLength(c.cuerpo);
    }
    const destino = { host: "127.0.0.1", port: 54321, path: c.ruta, method: c.metodo };
    const p = http.request({ ...destino, agent: agente, headers }, (r) => {
      let texto = "";
      r.on("data", (d) => (texto += d));
      r.on("end", () => {
        if (r.statusCode >= 400) fallo(`${nombre(c)} ${r.statusCode} ${texto.slice(0, 70)}`);
        listo(texto);
      });
    });
    p.on("error", (e) => {
      fallo(e.code);
      listo("");
    });
    p.end(c.cuerpo ?? undefined);
  });
};
const llamar = (quien, funcion, datos = {}) =>
  pedir(quien, {
    metodo: "POST",
    ruta: `/rest/v1/rpc/${funcion}`,
    esquemaEscribe: "app",
    cuerpo: JSON.stringify(datos),
    persona: process.env.CON_PERSONA === "1" && funcion.startsWith("fn_") && funcion !== "fn_estado_sesion",
  });

/** Repite una pantalla. Devuelve cuándo se vieron los datos y la promesa de que terminó todo. */
async function pantalla(quien, guion) {
  const inicio = performance.now();
  const hechas = [];
  let cursor = null;
  guion.forEach((c, i) => {
    hechas[i] = (async () => {
      if (c.madre >= 0) await hechas[c.madre];
      await B.dormir(Math.max(0, c.pausa));
      const texto = await pedir(quien, c);
      // El primero de la pantalla: con el que se pintó. Cuenta al terminar de leerla.
      if (/^huella_de_/.test(nombre(c))) cursor ??= texto.replaceAll('"', "");
    })();
  });
  await Promise.all(hechas.filter((_, i) => guion[i].ver));
  const ms = performance.now() - inicio;
  const todo = Promise.all(hechas).then(() => {
    if (!POR_CAMBIOS || !cursor) return;
    cursores[quien] = cursor;
    for (const tx of faltan[quien].keys()) if (incluye(cursor, tx)) faltan[quien].delete(tx);
  });
  return { ms, todo };
}

const porVista = {};
const verPorVista = {};
const medidas = { abrir: [], ver: [], guardar: [] };
// El mismo azar en todas las corridas que se comparan (SEMILLA): cada persona y los guardados, con el suyo.
const dado = (n) => {
  let a = (Number(process.env.SEMILLA ?? 1) * 7919 + n * 104729) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
};
const dados = Array.from({ length: personas }, (_, i) => dado(i + 1));
const alGuardar = dado(0);
const azar = (l, d = alGuardar) => l[Math.floor(d() * l.length)];
const espera = (media, d) => -Math.log(1 - d() * 0.98) * media * 1000;
const POR_CAMBIOS = process.env.POR_CAMBIOS === "1";
// CAMAS=1: uno de cada cinco guardados cambia de cama a un paciente con cirugía abierta.
const CAMAS = process.env.CAMAS === "1";
const cursores = Array(personas).fill(null);
const faltan = Array.from({ length: personas }, () => new Map());
const MAXIMO_RENGLONES = 8; // el de renglones.ts
const medio = { renglones: 0, paginas: 0 };
const incluye = (cursor, tx) => {
  const m = /^[0-9a-f]{16}\.(\d+):(\d+):([\d,]*)$/.exec(cursor ?? "");
  return !!m && BigInt(tx) < BigInt(m[2]) && !m[3].split(",").includes(tx);
};
let saltadas = 0;
// Las grabaciones llevan el id de un paciente del servicio principal: los vecinos no abren esas.
const DE_VECINOS = VISTAS.filter((v) => ["hoy", "censo", "pase", "quirofano", "pendientes"].includes(v));
const vista = Array.from({ length: personas }, (_, i) => azar(deServicio[i] === principal ? VISTAS : DE_VECINOS, dados[i]));

async function persona(i) {
  await B.dormir(dados[i]() * cada * 1000);
  while (vivo) {
    vista[i] = azar(deServicio[i] === principal ? VISTAS : DE_VECINOS, dados[i]);
    const cuenta = midiendo;
    const { ms, todo } = await pantalla(i, guiones[`entrar_${vista[i]}`]);
    if (cuenta && vivo) {
      medidas.abrir.push(ms);
      (porVista[vista[i]] ??= []).push(ms);
    }
    await todo;
    await B.dormir(espera(cada, dados[i]));
  }
}

/** Lo que cada pestaña pregunta sola cada 25 s. */
async function sondeo(i) {
  await B.dormir(Math.random() * 25000);
  while (vivo) {
    await llamar(i, "fn_estado_sesion");
    await llamar(i, "prioritarios_version");
    await B.dormir(25000);
  }
}

// 0 = quieta, 1 = releyendo, 2 = releyendo y llegó otro aviso (relee otra vez al terminar).
const releyendo = Array(personas).fill(0);
/**
 * SIM=B|C (pedido 175, simulación): Mi servicio sin la segunda cola_piso ni la segunda cola_suspendidas; en C, además,
 * una relectura corta de quienes cambiaron. Las funciones sim_* solo existen en la base local.
 */
const SIM = process.env.SIM ?? "A";
const cortas = { si: 0, no: 0 };
const porque = {};
/** Qué guardó cada quien, para separar «ver lo ajeno» por tipo de guardado (pedido 176), y qué clases lo anuncian. */
const queGuardo = new Map();
const tipoPendiente = [];
const verPorTipo = {};
const clasesPorTipo = {};
function cortaDeQuirofano(ids) {
  const g = guiones.releer_quirofano;
  const de = (n) => g.find((c) => nombre(c) === n);
  const dia = JSON.parse(de("ms_semana").cuerpo).p_lunes;
  const base = de("huella_de_quirofano");
  const rpc = (f, datos, madre, ver) => ({ ...base, ruta: `/rest/v1/rpc/${f}`, cuerpo: JSON.stringify(datos), madre, pausa: 2, ver });
  const filtrada = (c) => ({ ...c, ruta: c.ruta.replace(/([?&]id=in\.)[^&]*/, `$1(${ids.join(",")})`), madre: 3, pausa: 2, ver: false });
  const [alergiasE, alergiasC] = ["estancias", "cirugias"].map((n) => g.filter((c) => nombre(c) === n).at(-1));
  const l = [
    { ...de("fn_estado_sesion"), madre: -1, pausa: 0, ver: false },
    { ...de("sesion_con_zona"), madre: 0, pausa: 2, ver: false },
    { ...base, madre: 1, pausa: 2, ver: false },
    rpc("sim_ms_renglones", { p_solo: ids, p_dias: [dia] }, 2, true),
    ...["sin_cierre_registrado", "cirugias_sin_codigo", "urgencias_de_la_guardia"].map((f) => rpc(f, {}, 2, true)),
    filtrada(alergiasE),
    filtrada(alergiasC),
    { ...de("estados_material"), cuerpo: JSON.stringify({ p_cirugias: ids }), madre: 3, pausa: 2, ver: false },
  ];
  return l;
}
/** Pedido 176. LIGERO: A. IO_RENGLON: B. CALMA: C. SIN_IO: el techo, sin ingresos ni egresos. Del prototipo de Piso. */
const IO_RENGLON = process.env.IO_RENGLON === "1", SIN_IO = process.env.SIN_IO === "1", CALMA = Number(process.env.CALMA ?? 400), LIGERO = process.env.LIGERO === "1";
const veces = { paciente: 0, pacienteIO: 0, entera: 0, enteraIO: 0, doble: 0 };
function aligerar(g) {
  const quedan = g.map((c, j) => [c, j]).filter(([c, j]) => g.findIndex((o) => o.ruta === c.ruta && o.cuerpo === c.cuerpo) === j);
  const nuevo = new Map(quedan.map(([, j], k) => [j, k]));
  return quedan.map(([c]) => ({ ...c, madre: c.madre < 0 ? -1 : nuevo.get(c.madre) ?? nuevo.get(g[c.madre].madre) ?? 0 }));
}
/** El censo lee solo los renglones si la grabación así lo hizo, se sabe de quiénes son y son pocos. */
function comoRelee(i) {
  const g = releer(vista[i]);
  if (vista[i] === "quirofano" && SIM !== "A") {
    const de = [...faltan[i].values()];
    const ids = [...new Set(de.flatMap((x) => x ?? []))];
    if (SIM === "C" && de.length && de.every((x) => x) && ids.length <= MAXIMO_RENGLONES) {
      cortas.si++;
      return cortaDeQuirofano(ids);
    }
    cortas.no++;
    const por = !de.length ? "sin lista" : de.some((x) => !x) ? "algo sin dueño" : "son muchos";
    porque[por] = (porque[por] ?? 0) + 1;
    return guiones.releer_sin_repetir;
  }
  if (vista[i] === "quirofano") return g;
  const de = [...faltan[i].values()];
  const ids = [...new Set(de.flatMap((x) => x ?? []))];
  const io = /^(in|e)greso$/.test(tipoPendiente[i] ?? "") ? tipoPendiente[i] : null;
  const v = vista[i] === "ficha" ? "censo" : vista[i];
  if (!de.length || ids.length > MAXIMO_RENGLONES || (!IO_RENGLON && (io || de.some((x) => !x) || ids.some((x) => !conocidos.has(x))))) {
    medio.paginas++;
    veces[io ? "enteraIO" : "entera"]++;
    // Lo grabado tras un ingreso o un egreso, con su doble lectura si la hubo.
    const suya = io && de.length ? guiones[`releer_${v}_${io}`] : null;
    if (suya && suya.filter((c) => ANCLAS.includes(nombre(c))).length > 1) veces.doble++;
    return suya ?? guiones[`entrar_${v}`];
  }
  medio.renglones++;
  veces[io ? "pacienteIO" : "paciente"]++;
  const conIds = (c) => ({ ...c, cuerpo: JSON.stringify({ ...JSON.parse(c.cuerpo), p_estancias: ids }) });
  return (LIGERO ? aligerar(g) : g).map((c) =>
    LIGERO && nombre(c) === "novedades_del_pase"
      ? { ...c, metodo: "POST", ruta: "/rest/v1/rpc/z_novedades", esquemaEscribe: "app", cuerpo: JSON.stringify({ p_estancias: ids }) }
      : c.cuerpo?.includes("p_estancias")
        ? conIds(LIGERO ? { ...c, ruta: c.ruta.replace("censo_del_dia", "z_ligero") } : c)
        : c,
  );
}
// Como crearRafaga: CALMA ms sin avisos nuevos, pero nunca más de 1500 desde el primero.
const ultimo = Array(personas).fill(0);
async function relectura(i, propia, aviso) {
  // Los embudos no se releen solos.
  if (!releer(vista[i])) return;
  ultimo[i] = performance.now();
  if (releyendo[i]) {
    releyendo[i] = 2;
    return;
  }
  releyendo[i] = 1;
  await B.dormir(propia ? 0 : Math.random() * reparto);
  for (const primero = ultimo[i]; ; ) {
    const falta = Math.min(ultimo[i] + CALMA, primero + 1500) - performance.now();
    if (falta <= 0) break;
    await B.dormir(falta);
  }
  // Mientras esperaba pudo pasar a una pantalla que no se relee sola.
  const guion = releer(vista[i]) ? comoRelee(i) : null;
  if (!guion) {
    releyendo[i] = 0;
    return;
  }
  const cuenta = midiendo;
  const tipo = tipoPendiente[i];
  tipoPendiente[i] = undefined;
  const { todo } = await pantalla(i, guion);
  if (cuenta && vivo) {
    if (!propia && tipo) (verPorTipo[`${vista[i] === "quirofano" ? "Mi servicio, " : ""}${tipo}`] ??= []).push(performance.now() - aviso);
    medidas.ver.push(performance.now() - aviso);
    (verPorVista[vista[i]] ??= []).push(performance.now() - aviso);
  }
  await todo;
  const otraVez = POR_CAMBIOS ? faltan[i].size > 0 : releyendo[i] === 2;
  releyendo[i] = 0;
  if (otraVez && vivo) relectura(i, propia, performance.now());
}

/** ¿Le importa a lo que esa persona tiene abierto? Las clases de CLASES_DE, por pantalla. */
const PENDIENTES = ["paciente", "pendiente", "tarea", "estudio", "guardia", "ajuste"];
// SIN_TAREA=1: una app de antes de la 1559, que anotaba todo como «pendiente».
const SIN_TAREA = process.env.SIN_TAREA === "1";
const CLASES = Object.fromEntries(
  Object.entries({
    hoy: [...PENDIENTES, "pase", "persona"],
    censo: [...PENDIENTES, "persona"],
    pase: [...PENDIENTES, "pase", "material"],
    pendientes: PENDIENTES,
    // «operado» no: Mi servicio sabe de los suyos por «paciente».
    quirofano: [...PENDIENTES.filter((c) => c !== "tarea"), "cirugia", "sala", "junta", "material", "atencion"],
  }).map(([v, l]) => [v, new Set(l)]),
);
const clasesDe = (v) => CLASES[v] ?? CLASES.censo;
/** El filtro de Quirófano, apagado o encendido: un paciente que no sale en la pantalla no la relee. */
const deQuirofano = (estancia) => !estancia || enQuirofano.has(estancia);

// MEZCLA=1: los guardados de una guardia, no solo pendientes. Cada 20: 5 pendientes nuevos, 6 resueltos, 3 vistos del pase,
// y uno de cada uno de los demás.
const MEZCLA = process.env.MEZCLA === "1";
const TURNOS0 = ["otro", "curacion", "visto", "resolver", "interconsulta", "resolver", "grave", "otro", "visto", "ingreso",
  "resolver", "curacion", "resolver", "cama", "visto", "otro", "resolver", "cirugia", "resolver", "egreso"];
const TURNOS = TURNOS0.map((t) => (SIN_IO && /^(in|e)greso$/.test(t) ? "otro" : t));
const hechos = {};
const porEgresar = [];
const cirugias = B.psql(
  `select c.id, c.estancia_id from cirugias c join estancias e on e.id = c.estancia_id
    where c.servicio_id = '${principal}' and c.cerrada_en is null and c.estado <> 'cancelada' and e.egreso_en is null and e.cama is not null order by 1`,
).split("\n").map((l) => l.split("|"));
const leerId = (r) => {
  try {
    const j = JSON.parse(r);
    return j?.id ?? (typeof j === "string" ? j : null);
  } catch {
    return null; // Falló: ya quedó contado en errores.
  }
};
const abiertos = new Map();
let turno = 0;
const camas = new Map();
async function guardado(fijo) {
  const quien = fijo ?? Math.floor(alGuardar() * personas);
  const suyo = deServicio[quien];
  const este = turno++;
  const cola = abiertos.get(suyo) ?? [];
  abiertos.set(suyo, cola);
  const cuenta = midiendo;
  const inicio = performance.now();
  let deCirugia = false;
  let estancia;
  if (MEZCLA) {
    const de = estanciasDe(suyo);
    const crear = async (p_tipo, enCola, datos = { escrito: true }) => {
      estancia = azar(de);
      const r = await llamar(quien, "fn_crear_pendiente", { p_estancia: estancia, p_tipo, p_descripcion: `Carga ${randomUUID()}`, p_datos: datos, p_clave: randomUUID() });
      const id = leerId(r);
      if (id && enCola) cola.push([id, estancia]);
    };
    const que = TURNOS[este % TURNOS.length];
    hechos[que] = (hechos[que] ?? 0) + 1;
    if (que !== "cirugia") queGuardo.set(yos[quien], que);
    if (que === "resolver" && cola.length) {
      const [p_pendiente, suya] = cola.shift();
      estancia = suya;
      await llamar(quien, "fn_decidir_pendiente", { p_pendiente, p_decision: "hecho", p_nota: "listo" });
    } else if (que === "visto") {
      estancia = azar(de);
      await llamar(quien, "fn_pase_visto", { p_estancia: estancia, p_clave_idempotencia: randomUUID() });
    } else if (que === "grave") {
      estancia = de[este % de.length];
      await llamar(quien, "fn_marcar_grave", { p_estancia: estancia, p_grave: Math.floor(este / TURNOS.length) % 2 === 0, p_motivo: "Prueba" });
    } else if (que === "cama") {
      estancia = suyo === principal ? azar(conCirugia) : azar(de);
      deCirugia = suyo === principal;
      await llamar(quien, "fn_cambiar_cama", { p_estancia: estancia, p_cama: `Z${Date.now() % 1000000}`, p_clave: randomUUID() });
    } else if (que === "cirugia") {
      // Un cambio en una cirugía le toca a Quirófano de todo el hospital. Directo en la base: la de prueba no tiene fecha.
      const [cirugia, suya] = azar(cirugias);
      estancia = suya;
      deCirugia = true;
      await new Promise((listo) =>
        execFile("psql", ["-qAt", "-c", `update public.cirugias set estado = estado where id = '${cirugia}'`], (e) => {
          if (e) fallo(`cirugia ${e.message.slice(0, 70)}`);
          listo();
        }),
      );
    } else if (que === "ingreso") {
      const r = await llamar(quien, "fn_ingresar_paciente", {
        p_clave_idempotencia: randomUUID(), p_nombre_completo: "Paciente Carga Ficticio", p_via_ingreso: "urgencias",
        p_nss: `99${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`, p_agregado: "1M1980OR", p_diagnostico_cie10: "S82.6",
        p_diagnostico_texto: "Fractura de tobillo, Weber B", p_lado: "izquierdo", p_cama: `C${Date.now() % 1000000}`,
        p_requiere_protocolo: false, p_comorbilidades: [], p_sin_alergias_conocidas: true, p_anticoagulante: false,
      });
      estancia = JSON.parse(r || "{}")?.estancia_id ?? null;
      if (estancia) porEgresar.push([estancia, quien]);
    } else if (que === "egreso" && porEgresar.length) {
      const [suya, q] = porEgresar.shift();
      queGuardo.set(yos[q], que);
      estancia = suya;
      await llamar(q, "fn_egresar_censo", { p_estancia: suya, p_tipo: "alta", p_medio: "propios_medios", p_clave: randomUUID() });
    } else if (que === "interconsulta") await crear("interconsulta", false, { ambito: "dentro", servicio: "Cardiología" });
    else if (que === "curacion") await crear("curacion", true);
    else await crear("otro", true);
  } else if (CAMAS && este % 5 === 4 && suyo === principal && conCirugia.length) {
    // Entre dos camas que nadie usa.
    estancia = conCirugia[este % conCirugia.length];
    deCirugia = true;
    const cama = `Z${conCirugia.indexOf(estancia)}${camas.get(estancia) === "A" ? "B" : "A"}`;
    camas.set(estancia, cama.at(-1));
    await llamar(quien, "fn_cambiar_cama", { p_estancia: estancia, p_cama: cama, p_clave: randomUUID() });
  } else if (este % 2 && cola.length) {
    const [p_pendiente, de] = cola.shift();
    estancia = de;
    await llamar(quien, "fn_decidir_pendiente", {
      p_pendiente,
      p_decision: "hecho",
      p_nota: "listo",
    });
  } else {
    estancia = azar(estanciasDe(suyo));
    const r = await llamar(quien, "fn_crear_pendiente", {
      p_estancia: estancia,
      p_tipo: "otro",
      p_descripcion: `Carga ${randomUUID()}`,
      p_datos: { escrito: true },
      p_clave: randomUUID(),
    });
    try {
      const j = JSON.parse(r);
      if (j?.id ?? typeof j === "string") cola.push([j.id ?? j, estancia]);
    } catch {
      // Falló: ya quedó contado en errores.
    }
  }
  const aviso = performance.now();
  if (cuenta) medidas.guardar.push(aviso - inicio);
  if (POR_CAMBIOS) {
    // Quien guarda: su propia acción vuelve a pintar. A los demás les llega por el canal.
    propios.set(yos[quien], aviso);
    relectura(quien, true, aviso);
    return;
  }
  for (let i = 0; i < personas; i++) {
    // Como siempre: el tema del servicio, y el de Quirófano, que es de todo el hospital.
    const enQx = vista[i] === "quirofano";
    const leToca =
      i === quien || (deServicio[i] === suyo ? !enQx || deQuirofano(estancia) : enQx && deCirugia);
    if (leToca) relectura(i, i === quien, aviso);
  }
}
const propios = new Map();
const yos = B.psql(
  `select s.personal_declarado_id from ${ELEGIDOS} m join sesiones_dispositivo s on s.id=m.usuario order by m.n`,
).split("\n");
let avisos = 0;
function llego(servicio, { tx, por, completa, cambios }) {
  if (midiendo) avisos++;
  if (SIN_TAREA) cambios = cambios.map((c) => (c.clase === "tarea" ? { ...c, clase: "pendiente" } : c));
  const tipo = queGuardo.get(por) ?? "cirugia";
  const q = clasesPorTipo[tipo] ??= new Set();
  for (const c of cambios) q.add(`${c.clase}${c.sujeto ? "" : " (sin id)"}`);
  if (completa !== false) q.add("completa");
  // El aviso puede ganarle a la respuesta del guardado: entonces cuenta desde que llega.
  const dicho = propios.get(por) ?? 0;
  const desde = performance.now() - dicho < 2000 ? dicho : performance.now();
  for (let i = 0; i < personas; i++) {
    if (deServicio[i] !== servicio) continue;
    const clases = clasesDe(vista[i]);
    const suyos = completa === false ? cambios.filter((c) => clases.has(c.clase) && !(IO_RENGLON && c.clase === "guardia" && !c.sujeto)) : null;
    if (suyos && !suyos.length) continue;
    if (suyos && vista[i] === "quirofano" && !suyos.some((c) => !PENDIENTES.includes(c.clase) || deQuirofano(c.sujeto)))
      continue;
    if (incluye(cursores[i], tx)) {
      saltadas++;
      continue;
    }
    // Con el censo por paciente: de quiénes. Si algo no dice de quién, la página entera.
    const ids = suyos?.every((c) => c.sujeto) ? suyos.map((c) => c.sujeto) : null;
    const antes = faltan[i].get(tx);
    faltan[i].set(tx, antes === undefined ? ids : antes && ids && [...antes, ...ids]);
    if (!tipoPendiente[i] || /^(in|e)greso$/.test(tipo)) tipoPendiente[i] = tipo;
    if (yos[i] !== por) relectura(i, false, desde);
  }
}
/** Una conexión por servicio; de cada una, lo que le llega a su gente (su servicio y su hospital). */
async function oir() {
  const { createClient } = await import("@supabase/supabase-js");
  for (const servicio of new Set(deServicio)) {
    const uno = deServicio.indexOf(servicio);
    // Recién reiniciada la base, la primera respuesta puede ser un error.
    let r = {};
    for (let k = 0; k < 15 && !r.modulos?.includes("piso"); k++) {
      if (k) await B.dormir(2000);
      try { r = JSON.parse(await llamar(uno, "cambios_de_la_sesion")); } catch { r = {}; }
    }
    if (!r.modulos?.includes("piso")) throw new Error(`El interruptor «piso» está apagado en ${servicio}`);
    const c = createClient("http://127.0.0.1:54321", process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
      accessToken: async () => fichas[uno],
    });
    await c.realtime.setAuth();
    const vistos = new Set();
    await Promise.all(
      r.canales.map(
        (canal) =>
          new Promise((listo, mal) =>
            c
              .channel(canal, { config: { private: true } })
              .on("broadcast", { event: "cambios" }, (m) => {
                const k = `${canal}/${m.payload.tx}`;
                if (vistos.has(k)) return;
                vistos.add(k);
                llego(servicio, m.payload);
              })
              .subscribe((s, e) => (s === "SUBSCRIBED" ? listo() : s === "CHANNEL_ERROR" && mal(e ?? new Error(s)))),
          ),
      ),
    );
  }
}
/** La pregunta de cada pestaña aunque el canal parezca vivo. */
async function preguntas(i) {
  await B.dormir(Math.random() * 60000);
  while (vivo) {
    if (cursores[i]) await llamar(i, "cambios_desde", { p_cursor: cursores[i] });
    await B.dormir(60000 * (0.8 + 0.4 * Math.random()));
  }
}
async function guardados() {
  while (vivo && guarda > 0) {
    // RACHA=6: la misma persona guarda seis cosas seguidas, una cada 350 ms; el total por minuto es el mismo.
    const racha = Number(process.env.RACHA ?? 1);
    await B.dormir((guarda / personas) * 1000 * racha);
    const quien = racha > 1 ? Math.floor(alGuardar() * personas) : undefined;
    for (let k = 0; k < racha && vivo; k++) {
      guardado(quien);
      if (racha > 1) await B.dormir(350);
    }
  }
}

if (POR_CAMBIOS) await oir();
for (let i = 0; i < personas; i++) {
  if (POR_CAMBIOS) preguntas(i);
  persona(i);
  sondeo(i);
}
guardados();
await B.dormir(12000);
midiendo = true;
await B.dormir(segundos * 1000);
midiendo = false;
vivo = false;

const segundosDe = (l) => {
  const o = [...l].sort((a, b) => a - b);
  const en = (p) => (o[Math.min(o.length - 1, Math.floor(o.length * p))] / 1000).toFixed(2);
  return o.length ? `${en(0.5)} s (95 %: ${en(0.95)}; ${o.length} tomas)` : "ninguna terminó";
};
const malas = Object.values(errores).reduce((a, b) => a + b, 0);
console.log(`${personas} personas · pantalla cada ${cada} s · guardado cada ${guarda} s`);
console.log(`  abrir ${segundosDe(medidas.abrir)}`);
if (POR_CAMBIOS) console.log(`  avisos ${avisos} · pantallas que no releyeron porque ya lo traían ${saltadas}`);
console.log(`  por pantalla: ${Object.entries(porVista).sort().map(([v, l]) => `${v} ${segundosDe(l).split(" (")[0]} (${l.length})`).join(" · ")}`);
if (POR_CAMBIOS) console.log(`  releyó por renglones ${medio.renglones} veces, entero ${medio.paginas}`);
console.log(`  Mi servicio, ver: ${segundosDe(verPorVista.quirofano ?? [])}`);
console.log(`  ver, por guardado: ${Object.entries(verPorTipo).sort().map(([v, l]) => `${v} ${segundosDe(l)}`).join(" · ")}`);
console.log(`  clases: ${Object.entries(clasesPorTipo).map(([k, s]) => `${k}: ${[...s].join(", ")}`).join(" · ")}`);
console.log(`  PISO: ${segundosDe(Object.entries(verPorVista).filter(([v]) => v !== "quirofano").flatMap(([, l]) => l))}`);
console.log(`  lecturas: ${JSON.stringify(veces)}`);
console.log(`  Mi servicio, completas por: ${JSON.stringify(porque)}`);
if (SIM !== "A") console.log(`  Mi servicio: cortas ${cortas.si} · completas ${cortas.no}`);
if (MEZCLA) console.log(`  guardados: ${Object.entries(hechos).map(([k, n]) => `${k} ${n}`).join(" · ")}`);
if (guarda > 0) {
  console.log(`  ver lo de otra persona ${segundosDe(medidas.ver)}`);
  console.log(`  ver, por pantalla: ${Object.entries(verPorVista).sort().map(([v, l]) => `${v} ${segundosDe(l).split(" (")[0]} (${l.length})`).join(" · ")}`);
  console.log(`  guardar ${segundosDe(medidas.guardar)}`);
  console.log(`  siguen releyendo al final: ${releyendo.filter(Boolean).length}`);
}
console.log(
  `  ${Math.round(consultas / segundos)} consultas por segundo · con error ${malas} de ${consultas} (${((100 * malas) / consultas).toFixed(1)} %)`,
);
for (const [k, n] of Object.entries(errores)
  .sort((a, b) => b[1] - a[1])
  .slice(0, 5))
  console.log(`    ${n} × ${k}`);
appendFileSync(
  `${B.SALIDA}gentio.jsonl`,
  `${JSON.stringify({ personas, cada, guarda, segundos, reparto, ...medidas, consultas, errores })}\n`,
);
process.exit(0);
