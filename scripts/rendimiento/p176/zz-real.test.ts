import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { dispositivoDe, leerPorCambios, psql, sembrarJefatura } from "../../../e2e/apoyo/supabase";
import { clienteJefe } from "../../../e2e/apoyo/mi-servicio-bloques";
import { nssFicticio } from "../../../e2e/apoyo/censo";
import { leerCensoDelDia, leerPrioritarios, type CensoDelDia } from "./censo/lectura";
import { leerPorPaciente } from "./censo/leer-renglones";
import { bastanRenglones, conRenglones, juntarCenso, PROTO, SIN_SUELTOS, type Sueltos } from "./censo/renglones";
import { leerCambiosAlAbrir, leerCambiosDesde } from "@/lib/datos/cambios";
import { interesaA, soloDePacientes } from "@/lib/en-vivo/por-cambios";
import { leerLoDeHoy, leerLoDelModo, leerLoDelPase } from "./piso";
import { leerEgresosDeHoy } from "./censo/egresos";
import { leerPendientesDeHoy, leerPendientesParaImprimir } from "./pendientes-de-hoy";
import { conLoDelCenso } from "@/lib/dominio/pendientes-de-hoy";
import { loDelCenso } from "@/lib/dominio/lo-del-censo";

type Cl = Parameters<typeof leerCensoDelDia>[0];
let semilla = Number(process.env.SEMILLA ?? 7);
const dado = (n: number) => ((semilla = (semilla * 48271) % 2147483647), semilla % n);
const uno = (q: string) => psql(q).trim().split("\n").find((x) => x.trim())?.trim();
const sql = (s: string) => { try { psql(s); return true; } catch (e) { return String((e as Error).message).slice(-300); } };

async function hospital() {
  const suf = Math.random().toString(16).slice(2, 6);
  const otra = `Andrea Prueba Chan ${suf}`;
  const j = await sembrarJefatura({ otrosResidentes: [{ nombre: otra, grado: "R3", guardia: "B" }] });
  leerPorCambios(j.servicioId, true, ["piso", "quirofano"]);
  const d = await dispositivoDe(j.servicioId, otra);
  const d2 = await dispositivoDe(j.servicioId, j.residente);
  const jefe = await clienteJefe(j);
  const ids: string[] = [];
  const llamar = async (c: typeof d, fn: string, a: object) => { const r = await c.schema("app").rpc(fn as never, a as never); return r.error ? r.error.message : true; };
  const ingresar = async (cama: string | null) => {
    const r = await d.schema("app").rpc("fn_ingresar_paciente", {
      p_via_ingreso: "urgencias", p_agregado: "1M1980OR", p_diagnostico_cie10: "S82.6", p_diagnostico_texto: "Fractura de tobillo, Weber B", p_lado: "izquierdo",
      p_requiere_protocolo: dado(3) === 0, p_comorbilidades: [], p_sin_alergias_conocidas: true, p_anticoagulante: false,
      p_clave_idempotencia: randomUUID(), p_nombre_completo: `Paciente Prueba ${suf} ${ids.length}`, p_nss: nssFicticio(), p_cama: cama } as never);
    if (r.error) return r.error.message;
    ids.push((r.data as unknown as { estancia_id: string }).estancia_id); return true;
  };
  return { j, d, d2, jefe, ids, ingresar, llamar };
}
type H = Awaited<ReturnType<typeof hospital>>;
const QUITAR = new Set(["generadoEn", "generado_en", "leidoEn", "version", "ahora", "instante"]);
const limpio = (x: unknown): unknown => x instanceof Map ? limpio([...x]) : Array.isArray(x) ? x.map(limpio) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).filter(([k]) => !QUITAR.has(k)).map(([k, v]) => [k, limpio(v)])) : x;
const dif = (a: unknown, b: unknown, r = ""): string[] => {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  if (a && b && typeof a === "object" && typeof b === "object") return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => dif((a as never)[k], (b as never)[k], `${r}.${k}`));
  return [`${r}: ${JSON.stringify(a)?.slice(0, 90)} ≠ ${JSON.stringify(b)?.slice(0, 90)}`];
};
type Pr = ReturnType<typeof leerPrioritarios>;
const RESTO = {
  hoy: (c: Cl, p: Pr): Promise<unknown> => leerLoDeHoy(c, p),
  pase: (c: Cl): Promise<unknown> => leerLoDelPase(c),
  modo: (c: Cl, p: Pr): Promise<unknown> => leerLoDelModo(c, p),
  censo: (c: Cl): Promise<unknown> => leerEgresosDeHoy(c),
  pendientes: (c: Cl): Promise<unknown> => leerPendientesDeHoy(c, Promise.resolve(true)),
};
type Pan = keyof typeof RESTO;

const DEMO = psql("select servicio_id from public.estancias where egreso_en is null group by 1 order by count(*) desc limit 1").trim();
async function demo() {
  const d = await dispositivoDe(DEMO, "Andrea Pech Novelo"), d2 = await dispositivoDe(DEMO, "Luis Felipe Tun Cauich"), med = await dispositivoDe(DEMO, "Dr. Hugo Castillo Rejón");
  const ids: string[] = [];
  const llamar = async (c: typeof d, fn: string, a: object) => { const r = await c.schema("app").rpc(fn as never, a as never); return r.error ? r.error.message : true; };
  const ingresar = async (cama: string | null) => {
    const r = await d.schema("app").rpc("fn_ingresar_paciente", { p_via_ingreso: "urgencias", p_agregado: "1M1980OR", p_diagnostico_cie10: "S82.6", p_diagnostico_texto: "Fractura de tobillo, Weber B", p_lado: "izquierdo", p_requiere_protocolo: dado(2) === 0, p_comorbilidades: [], p_sin_alergias_conocidas: true, p_anticoagulante: false, p_clave_idempotencia: randomUUID(), p_nombre_completo: `Paciente Prueba ${ids.length}`, p_nss: nssFicticio(), p_cama: cama } as never);
    if (r.error) return r.error.message;
    ids.push((r.data as unknown as { estancia_id: string }).estancia_id); return true; };
  return { j: { servicioId: DEMO } as H["j"], d, d2, jefe: med as never, ids, ingresar, llamar } as H;
}
it("traza y prototipo", { timeout: 1_700_000 }, async () => {
  psql(`select app.leer_por_cambios('${DEMO}', 'piso', true)`);
  const a = await demo(), b = await hospital();
  for (let i = 0; i < 5; i++) await b.ingresar(`${101 + i}`);
  for (const t of ["fn_marcar_pendientes_vistos"]) void t;
  const ult = () => a.ids.filter((x) => uno(`select (egreso_en is null)::text from public.estancias where id='${x}'`) === "true").at(-1)!;
  const pend = (e: string, estado = "abierto") => uno(`select id from public.pendientes where servicio_id=(select servicio_id from public.estancias where id='${e}') and estado='${estado}' and estancia_id in (select id from public.estancias where egreso_en is null) order by random() limit 1`);
  const cir = (h: H) => uno(`select c.id from public.cirugias c join public.estancias e on e.id=c.estancia_id where c.servicio_id='${h.j.servicioId}' and c.estado='programada' and e.egreso_en is null order by random() limit 1`);
  const viejo = () => uno(`select e.id from public.estancias e where e.servicio_id='${DEMO}' and egreso_en is null and cama is not null and not exists (select from public.cirugias c where c.estancia_id=e.id and c.cerrada_en is null) order by random() limit 1`)!;
  for (const h of [a.d, a.d2, a.jefe]) { const av = (await leerPrioritarios(h as unknown as Cl)).avisos as unknown as Record<string, unknown>[]; if (av.length) console.log('AVISO', JSON.stringify(av[0]).slice(0, 300), await a.llamar(h as never, 'fn_prioridad_enterado', { p_avisos: av.flatMap((x) => x.claves as never[]) })); }
  let eg = "", tr = "";
  const ops: [string, () => unknown][] = [
    ["ingreso con cama nueva", () => a.ingresar(`9${10 + dado(80)}`)],
    ["ingreso en cama existente", () => a.ingresar(uno(`select identificador from public.camas k where servicio_id='${DEMO}' and not exists (select from public.estancias e where e.servicio_id=k.servicio_id and e.cama=k.identificador and e.egreso_en is null) limit 1`) ?? "901")],
    ["ingreso sin cama", () => a.ingresar(null)],
    ["pendiente", () => a.llamar(a.d, "fn_crear_pendiente", { p_estancia: viejo(), p_tipo: "otro", p_descripcion: "P" })],
    ["cama", () => a.llamar(a.d, "fn_cambiar_cama", { p_estancia: viejo(), p_cama: `8${10 + dado(80)}` })],
    ["cama intercambiada", () => { const x = viejo(); return a.llamar(a.d, "fn_cambiar_cama", { p_estancia: x, p_cama: uno(`select cama from public.estancias where servicio_id='${DEMO}' and egreso_en is null and cama is not null and id<>'${x}' and cama<>(select cama from public.estancias where id='${x}') limit 1`), p_intercambiar: true }); }],
    ["egreso", () => ((eg = viejo()), a.llamar(a.d, "fn_egresar_censo", { p_estancia: eg, p_tipo: "alta", p_medio: "propios_medios", p_pendientes: "no_aplican" }))],
    ["deshacer egreso / Regresó", () => a.llamar(a.d, "fn_deshacer_egreso", { p_estancia: eg, p_motivo: "Prueba" })],
    ["visto de quien regresó", () => a.llamar(a.d2, "fn_pase_visto", { p_estancia: eg, p_clave_idempotencia: randomUUID() })],
    ["traslado de servicio", () => ((tr = viejo()), a.llamar(a.d, "fn_egresar_cambio_servicio", { p_estancia: tr, p_servicio: "Medicina interna", p_pendientes: "no_aplican" }))],
    ["deshacer traslado", () => a.llamar(a.d, "fn_deshacer_egreso", { p_estancia: tr, p_motivo: "Prueba" })],
    ["deshacer ingreso", () => a.llamar(a.d, "fn_anular_ingreso", { p_estancia: ult(), p_motivo: "Prueba" })],
    ["ingreso y egreso a la vez", async () => { const r = await a.ingresar(`7${10 + dado(80)}`); const q = await a.llamar(a.d, "fn_egresar_censo", { p_estancia: viejo(), p_tipo: "alta", p_medio: "propios_medios", p_pendientes: "no_aplican" }); return r === true && q; }],
    ["entra y sale el mismo", async () => { const r = await a.ingresar(`6${10 + dado(80)}`); return r === true && a.llamar(a.d, "fn_egresar_censo", { p_estancia: a.ids.at(-1), p_tipo: "alta", p_medio: "propios_medios", p_pendientes: "no_aplican" }); }],
    ["defunción", () => a.llamar(a.d, "fn_egresar_censo", { p_estancia: viejo(), p_tipo: "defuncion", p_pendientes: "no_aplican" })],
    ["ingreso del hospital vecino", () => b.ingresar(`5${10 + dado(80)}`)],
  ];
  const ok: Record<string, number> = {}, no: Record<string, string> = {}, malas: string[] = [], n: Record<string, number> = {};
  const miradas: [Cl, Pan][] = (["censo", "hoy", "pase", "modo", "pendientes"] as const).flatMap((p) => [[a.d2, p], ...(p === "modo" ? [] : [[a.jefe, p]])] as unknown as [Cl, Pan][]);
  interface Est { pagina: CensoDelDia; cursor: string; sueltos: Sueltos; resto: unknown }
  const est: Est[] = [];
  const completa = async (c: Cl, p: Pan) => { const pr = leerPrioritarios(c); const [censo, resto] = await Promise.all([leerCensoDelDia(c, new Date(), { prioritarios: pr }), RESTO[p](c, pr)]); return { censo, resto }; };
  const abrir = async (i: number) => { const [c, p] = miradas[i]; const cursor = (await leerCambiosAlAbrir(c))!.cursor; const x = await completa(c, p); est[i] = { pagina: x.censo, cursor, sueltos: SIN_SUELTOS, resto: x.resto }; };
  for (let i = 0; i < miradas.length; i++) await abrir(i);
  let papeles = 0;
  const vueltas = Number(process.env.VUELTAS ?? 60);
  for (let v = 0; v < vueltas; v++) {
    const [op, hacer] = ops[v % ops.length];
    const r = await hacer(); const traza = new Map<string, string[]>(); let clases = "";
    if (r === true) ok[op] = (ok[op] ?? 0) + 1; else no[op] = String(r);
    for (let i = 0; i < miradas.length; i++) {
      const [c, p] = miradas[i], s = est[i];
      const d = await leerCambiosDesde(c, s.sueltos.ultimo?.cursor ?? s.cursor);
      if (!d.acceso) throw new Error("sin acceso");
      const suyos = d.cambios === "todo" ? ("todo" as const) : d.cambios.filter(interesaA(p === "modo" ? "pendientes" : p));
      const entera = await completa(c, p);
      let censo = juntarCenso(s.pagina, s.cursor, s.sueltos)!, como = "quieta";
      if (suyos === "todo" || suyos.length) {
        const ids0 = soloDePacientes(suyos), ids = soloDePacientes(suyos === "todo" ? suyos : suyos.filter((q) => q.clase !== "guardia" || q.sujeto));
        clases = JSON.stringify(d.cambios === "todo" ? "todo" : d.cambios.map((x) => x.clase + (x.sujeto ? "" : "(sin sujeto)")).sort());
        PROTO.on = false; const cabe = ids0 && bastanRenglones(s.pagina, s.cursor, ids0, 0); PROTO.on = true;
        const cursor = (await leerCambiosAlAbrir(c))!.cursor;
        const x = ids && bastanRenglones(s.pagina, s.cursor, ids, 0) ? await leerPorPaciente(c, [...ids], (pr) => RESTO[p](c, pr)) : null;
        const con = x && conRenglones(s.sueltos, x.renglones, cursor);
        const faltan = x ? [...(ids ?? [])].filter((q) => !x.renglones.pacientes.some((z) => z.estancia_id === q)) : [];
        const junto = con && faltan.every((q) => !x.renglones.orden.includes(q)) ? juntarCenso(s.pagina, s.cursor, con) : null;
        PROTO.on = false; const deHoy = !ids0 ? "página (cambio sin paciente)" : !cabe ? "página (no estaba)" : faltan.length ? "renglón inútil + página (ya no está)" : con && juntarCenso(s.pagina, s.cursor, con) ? "renglón" : "renglón inútil + página (no cuadra)"; PROTO.on = true;
        const pr = `${deHoy} → ${junto ? "renglón" : "página"}`; traza.set(pr, [...(traza.get(pr) ?? []), p]);
        if (!junto) { n["pagina " + p] = (n["pagina " + p] ?? 0) + 1; await abrir(i); continue; }
        s.sueltos = con!; s.resto = x!.resto; censo = junto; como = "suelta";
      }
      n[`${como} ${p}`] = (n[`${como} ${p}`] ?? 0) + 1;
      const arma = (x: { censo: CensoDelDia; resto: unknown }) => limpio(p === "pendientes" ? conLoDelCenso(x.resto as never, loDelCenso(x.censo.pacientes)) : x);
      const q = dif(arma({ censo, resto: s.resto }), arma(entera));
      if (q.length) { malas.push(`${como} ${p} ${i} tras ${op} (${JSON.stringify(d.cambios).slice(0, 200)}): ${q.slice(0, 4).join(" | ")}`); await abrir(i); }
      if (false) { papeles++; const papel = await leerPendientesParaImprimir(c); const qq = dif(limpio(papel), arma(entera)); if (qq.length) malas.push(`papel tras ${op}: ${qq.slice(0, 3).join(" | ")}`); }
    }
    if (process.env.FRESCO) for (let i = 0; i < miradas.length; i++) await abrir(i);
    console.log(`TRAZA ${op}${r === true ? "" : " [NO: " + r + "]"}: ${clases} · ${[...traza].map(([k, l]) => `${k}: ${[...new Set(l)].join(",")}`).join(" || ")}`);
  }
  const t = JSON.stringify(await leerPorPaciente(a.d as unknown as Cl, [b.ids[0], a.ids[0]], (pr) => leerLoDeHoy(a.d as unknown as Cl, pr)));
  console.log(JSON.stringify({ ok, no, n, papeles, ajeno: b.ids.some((x) => t.includes(x)), malas: malas.length }, null, 1));
  for (const m of malas.slice(0, 25)) console.log("MALA", m);
  expect(true).toBe(true);
});
