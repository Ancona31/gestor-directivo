// node resto.mjs <jefe|residente> <latencia> [sesiones=3] : primera vez y volver, en las pantallas que pantallas.mjs no mide
import { appendFileSync } from "node:fs";
import * as B from "./comun.mjs";
const [, , pedido = "jefe", ms = "15", ses = "3"] = process.argv;
const P = B.RAIZ;
const est = B.psql(`select id from estancias where egreso_en is null and cama is not null and servicio_id='${B.servicio()}' order by id limit 1`);
const comunes = ["/mas", "/censo/ingresar", `/censo/${est}/completar`, `/censo/${est}/protocolo`, `/censo/${est}/programar`, `/censo/${est}/egreso`, "/hoy/entrega", "/hoy/entregas", "/quirofano/solicitar", "/quirofano/urgencia", "/quirofano/anteriores"];
const delJefe = ["/jefatura", "/administrativo", "/administrativo/atencion", "/quirofano/solicitudes", "/quirofano/colegiada/anteriores", "/quirofano/colegiada/oficial", "/jefatura/censos", "/jefatura/accesos", "/jefatura/plantilla", "/jefatura/turnos", "/jefatura/rol", "/jefatura/servicio",
 "/configuracion", "/configuracion/avisos", "/configuracion/cuenta", "/configuracion/hospital", "/configuracion/hospital/horario", "/configuracion/hospital/identidad", "/configuracion/material", "/configuracion/material/claves", "/configuracion/material/proveedores", "/configuracion/material/sistemas",
 "/configuracion/personas", "/configuracion/personas/medicos", "/configuracion/personas/residentes", "/configuracion/personas/residentes/guardias", "/configuracion/personas/proveedores", "/configuracion/personas/equipos", "/configuracion/personas/colegiada",
 "/configuracion/piso", "/configuracion/piso/alertas", "/configuracion/piso/archivo", "/configuracion/piso/camas", "/configuracion/piso/guardias", "/configuracion/piso/guardias/rol", "/configuracion/piso/historial", "/configuracion/piso/impresos", "/configuracion/piso/laboratorios",
 "/configuracion/quirofano", "/configuracion/quirofano/colegiada", "/configuracion/quirofano/festivos", "/configuracion/quirofano/salas", "/configuracion/quirofano/servicios", "/configuracion/quirofano/vigencias"];
const listo = (antes) => {
  const seVe = (e) => e.getClientRects().length > 0 && e.checkVisibility();
  if (location.pathname === antes) return false;
  if ([...document.querySelectorAll("[aria-busy=true]")].some(seVe)) return false;
  return [...document.querySelectorAll("#contenido, main")].some((m) => seVe(m) && m.innerText.length > 60);
};
await B.correr(async (nav) => {
  const quien = pedido === "residente" ? B.personas("residente")[0] : pedido;
  const rutas = pedido === "jefe" ? [...comunes, ...delJefe] : [...comunes, "/quirofano/mis-solicitudes", "/quirofano", "/mi-acceso"];
  const d = Object.fromEntries(rutas.map((r) => [r, { primera: [], volver: [], viajes: 0, cadena: 0, kb: 0, a: "", error: false }]));
  for (let s = 0; s < +ses; s++) {
    B.latencia(0);
    const { page, ctx, ip } = await B.sesion(nav, quien);
    await page.goto("/hoy"); await B.dormir(3000); await B.cerrarAvisos(page); B.latencia(ms);
    for (const ruta of rutas) for (const cual of ["primera", "volver"]) {
      const antes = new URL(page.url()).pathname;
      const r = await B.desdeElToque(page, () => page.evaluate((x) => { window.__toque = Date.now(); window.next.router.push(x); }, ruta), listo, antes, 12000);
      await B.dormir(900 + ms * 12);
      const o = d[ruta]; o[cual].push(r.ms); o.a = new URL(page.url()).pathname;
      if (cual === "primera") { const v = B.viajes(r.inicio, r.inicio + (r.ms || 12000), ip); o.viajes = v.total; o.cadena = v.cadena; o.kb = v.kb; }
      o.error ||= await page.evaluate(() => /No se pudieron leer|No se pudo cargar|Algo falló/.test(document.body.innerText));
      await page.evaluate(() => window.next.router.push("/tema")); await page.waitForURL("**/tema", { timeout: 8000 }).catch(() => {}); await B.dormir(500);
      if (cual === "volver" && new URL(page.url()).pathname !== "/tema") { await page.goto("/tema"); await B.dormir(800); }
    }
    await ctx.close();
  }
  for (const [r, o] of Object.entries(d)) { const l = { pedido, ms: +ms, ruta: r.replace(est, "X"), ...o, a: o.a.replace(est, "X") }; console.log(`${l.ruta} -> ${l.a === l.ruta ? "=" : l.a} · primera ${B.mediana(o.primera)} [${o.primera}] · volver ${B.mediana(o.volver)} [${o.volver}] · viajes ${o.viajes} cadena ${o.cadena} kb ${o.kb}${o.error ? " · ERROR" : ""}`); appendFileSync(`${B.SALIDA}resto.jsonl`, JSON.stringify(l) + "\n"); }
});
