import { randomUUID } from "node:crypto";
import { appendFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { clienteAnonimo, crearEnlacePersona, dispositivoDe, ipDePrueba, psql, sembrarJefatura } from "./apoyo/supabase";

/* Racha: muchos cambios ajenos seguidos y una persona que toca. Datos ficticios.
   Censo y Pendientes: SONDA. El toque es un clic real en ese punto; un oído en el renglón mismo dice si el freno (que
   escucha antes, en la raíz) lo dejó pasar, y ahí se detiene: nada se abre ni se guarda, así lo único que mueve la lista
   es lo ajeno. Por eso varias «personas» pueden tocar la misma pantalla a la vez.
   Modo: toque real en «No ahora» (abre su hoja y se cierra) y en «Empezar» de la lista (se suelta después). */
const SALIDA = process.env.RACHA_SALIDA!; const COPIA = process.env.COPIA!;
const SEG = Number(process.env.SEG ?? 150); const PERSONAS = Number(process.env.PERSONAS ?? 6);
const RITMOS = (process.env.RITMOS ?? "real,2,0.7").split(","); const PANT = (process.env.PANT ?? "censo,lista").split(",");
const QUIEN = (process.env.QUIEN ?? "residente").split(","); const APARATOS = (process.env.APARATOS ?? "tel,compu").split(",");
const REP = Number(process.env.REP ?? 0);
const VP = { compu: { width: 1440, height: 900 }, tel: { width: 390, height: 844 }, ipad: { width: 820, height: 1180 } } as const; type Ap = keyof typeof VP;
test.describe.configure({ mode: "parallel" });

/** «real» = entrega de guardia: 5 personas, cada una un cambio cada 17.5 s (± 25 %): uno cada 3.5 s entre todas. */
const cadaMs = (r: string) => (r === "0" ? 0 : r === "real" ? 17_500 / 5 : Number(r) * 1000);
const azar = (semilla: number) => () => { semilla |= 0; semilla = (semilla + 0x6d2b79f5) | 0; let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const foto = (p: string) => psql(`begin; alter table public.archivos disable trigger archivo_antes; alter table public.adjuntos disable trigger adjunto_antes; with q as (select k.*, e.paciente_id pac, gen_random_uuid() arch from public.pendientes k join public.estancias e on e.id = k.estancia_id where k.id = '${p}'), a as (insert into public.archivos (id, unidad_id, servicio_id, tipo, bucket, ruta, mime, bytes, sha256, subido_en) select arch, unidad_id, servicio_id, 'estudio', app.bucket_de_tipo_archivo('estudio'), servicio_id || '/estudio/2026/12/' || arch || '.' || app.extension_de_mime('image/jpeg'), 'image/jpeg', 1000, sha256(arch::text::bytea), now() from q returning id) insert into public.adjuntos (unidad_id, servicio_id, estancia_id, paciente_id, archivo_id, tipo, modalidad, pendiente_id) select q.unidad_id, q.servicio_id, q.estancia_id, q.pac, a.id, 'estudio', (enum_range(null::public.modalidad_estudio))[1], q.id from q, a; alter table public.archivos enable trigger archivo_antes; alter table public.adjuntos enable trigger adjunto_antes; commit;`);

type Pac = { id: string; letra: string; cama: number; abiertos: { id: string; texto: string }[] };
const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** Dos letras: alcanza para los que ingresan durante la medición. */
const nom = (n: number) => LETRAS[Math.floor(n / 26)] + LETRAS[n % 26];

async function escena(conModo: boolean, cuantos = 8) {
  const s = Math.random().toString(16).slice(2, 8); const otros = ["Dos", "Tres", "Cuatro", "Cinco", "Seis"].map((x) => `Residente ${x} ${s}`);
  const j = await sembrarJefatura({ otrosResidentes: otros.map((nombre) => ({ nombre, grado: "R1", guardia: "A" })) });
  const d = await dispositivoDe(j.servicioId, j.residente); const gente = []; for (const o of otros) gente.push(await dispositivoDe(j.servicioId, o));
  const jefe = clienteAnonimo(); { const { error } = await jefe.auth.signInWithPassword({ email: j.correo, password: j.contrasena }); if (error) throw new Error(error.message); }
  const pedir = async (de: { schema: typeof d.schema }, fn: string, a: object) => { const r = await de.schema("app").rpc(fn as never, a as never); if (r.error) throw new Error(`${fn}: ${r.error.message}`); return r.data as unknown; };
  const para = psql(`select id from public.personal where servicio_id = '${j.servicioId}' and nombre_completo = '${otros[0]}'`);
  const pac: Pac[] = []; let sig = 0; let np = 0;
  const agregar = async (de: typeof d, p: Pac, tipo = "otro") => { const texto = `Cosa ${++np}`; const r = (await pedir(de, "fn_crear_pendiente", { p_estancia: p.id, p_tipo: tipo, p_descripcion: texto })) as { id: string }; p.abiertos.push({ id: r.id, texto }); };
  const ingresar = async (de: typeof d, cama: number) => {
    const letra = nom(sig++);
    const r = (await pedir(de, "fn_ingresar_paciente", { p_clave_idempotencia: randomUUID(), p_nombre_completo: `Paciente Prueba ${letra} ${s}`, p_via_ingreso: "urgencias", p_nss: nssFicticio(), p_agregado: "1M1968OR", p_diagnostico_cie10: "S52.5", p_diagnostico_texto: "Fractura de prueba", p_lado: "izquierdo", p_cama: String(cama), p_requiere_protocolo: false, p_comorbilidades: [], p_sin_alergias_conocidas: true, p_anticoagulante: false })) as { estancia_id: string };
    psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica' where estancia_id = '${r.estancia_id}' and estado = 'abierto'`);
    const p: Pac = { id: r.estancia_id, letra, cama, abiertos: [] }; pac.push(p); return p;
  };
  for (let i = 0; i < cuantos; i++) { const p = await ingresar(d, 301 + i); await agregar(d, p); if (i % 2) await agregar(d, p, conModo ? "solicitar_ambulancia" : "curacion"); if (conModo) await pedir(d, "fn_actualizacion_diaria", { p_estancia: p.id, p_valor: "sigue_igual" }); }
  return { s, j, d, gente, jefe: jefe as unknown as typeof d, pedir, para, pac, agregar, ingresar };
}
type Escena = Awaited<ReturnType<typeof escena>>;

/** Los cambios ajenos, uno a la vez cada `cada` ms (± 25 %), siempre la misma secuencia para el mismo ritmo. El de la primera cama no se toca: es el que no se mueve. */
function mundo(e: Escena, ritmo: string, conModo: boolean) {
  const cada = cadaMs(ritmo); const r = azar(4242 + Math.round(cada) + REP); let vivo = true; const hechos: { t: number; que: string; fin: number }[] = []; const fallas: string[] = [];
  const uno = async () => {
    const otros = e.pac.slice(1); const p = otros[Math.floor(r() * otros.length)]; const de = e.gente[Math.floor(r() * e.gente.length)]; const x = p.abiertos[Math.floor(r() * p.abiertos.length)]; const n = r(); const t = Date.now(); let que = "agregar";
    try {
      if (n < 0.27 && x) { que = "completar"; p.abiertos = p.abiertos.filter((q) => q !== x); await e.pedir(de, "fn_resolver_pendiente", { p_pendiente: x.id }); }
      else if (n < 0.37) { que = "cama"; const libre = [...Array(12).keys()].map((i) => 302 + i).filter((c) => !e.pac.some((q) => q.cama === c)); const c = libre[Math.floor(r() * libre.length)]; await e.pedir(de, "fn_cambiar_cama", { p_estancia: p.id, p_cama: String(c) }); p.cama = c; }
      else if (n < 0.45 && e.pac.length < 11) { que = "ingreso"; const libre = [...Array(12).keys()].map((i) => 302 + i).filter((c) => !e.pac.some((q) => q.cama === c)); const q = await e.ingresar(de, libre[Math.floor(r() * libre.length)]); await e.agregar(de, q); }
      else if (n < 0.53 && e.pac.length > 6) { que = "egreso"; e.pac.splice(e.pac.indexOf(p), 1); await e.pedir(de, "fn_egresar_censo", { p_estancia: p.id, p_tipo: "alta", p_medio: "propios_medios", p_pendientes: "no_aplican" }); }
      else if (n < 0.62 && x) { que = "asignar"; await e.pedir(e.jefe, "fn_asignar_pendiente", { p_pendiente: x.id, p_para: e.para }); }
      else if (n < 0.72 && x) { que = "foto"; foto(x.id); }
      else if (n < 0.82) { que = "sigue_igual"; await e.pedir(de, "fn_actualizacion_diaria", { p_estancia: p.id, p_valor: "sigue_igual" }); }
      else await e.agregar(de, p, r() < 0.35 ? (conModo ? "solicitar_ambulancia" : "curacion") : "otro");
    } catch (z) { fallas.push(`${que}: ${(z as Error).message}`.slice(0, 160)); }
    hechos.push({ t, que, fin: Date.now() });
  };
  // Puede haber varios en vuelo: son varias personas.
  const corre = (async () => { if (!cada) return; let cuando = Date.now() + 1000; while (vivo) { const f = cuando - Date.now(); if (f > 0) await new Promise((z) => setTimeout(z, Math.min(f, 200))); if (Date.now() < cuando) continue; void uno(); cuando += cada * (0.75 + r() * 0.5); } })();
  return { hechos, fallas, parar: async () => { vivo = false; await corre; await new Promise((z) => setTimeout(z, 1500)); } };
}

/** El enlace con que entró: uno nuevo cerraría su sesión. */
const enlaceDe = new WeakMap<object, string>();
async function entrar(browser: Browser, e: Escena, quien: string, ap: Ap) {
  const ctx = await browser.newContext({ viewport: VP[ap], hasTouch: ap !== "compu", isMobile: ap === "tel", extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() }, serviceWorkers: "block" }); const page = await ctx.newPage(); page.setDefaultTimeout(20_000);
  if (quien === "jefe") { await page.goto("/entrar"); await page.getByLabel("Correo").fill(e.j.correo); await page.getByLabel("Contraseña").fill(e.j.contrasena); await page.getByRole("button", { name: "Entrar" }).click(); await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 }); }
  else { const k = await crearEnlacePersona(e.j.servicioId, e.j.residente); enlaceDe.set(e, k); await page.goto(`/e/${k}`); await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 }); }
  return page;
}
/** Otro aparato de la misma persona, con su mismo enlace. */
const conEnlace = async (k: string) => { const c = clienteAnonimo(); const { data, error } = await c.auth.signInAnonymously(); if (error) throw new Error(error.message); const id = data.user!.id; psql(`select app.canjear_enlace(token => '${k}', usuario => '${id}', navegador => 'E2E', ip => null)`); psql(`update public.notificaciones set leida_en = now() where tipo = 'dispositivo_nuevo' and recurso_id = '${id}'`); return c as unknown as Awaited<ReturnType<typeof dispositivoDe>>; };
const sinAvisos = async (page: Page) => { await page.waitForTimeout(1500); const b = page.locator("dialog[open]").getByRole("button", { name: /Enterado|Fui yo|Cerrar|Entendido/ }).first(); if (await b.isVisible().catch(() => false)) await b.click(); await page.waitForTimeout(600); };

/** Las personas de la sonda, dentro de la página. */
const sonda = (page: Page, o: { sel: string; clave: string; boton: string; seg: number; personas: number; detalle?: boolean }) => page.evaluate((o) => new Promise<unknown>((listo) => {
  type R = HTMLElement; const T0 = performance.now(); const seg = (t: number) => Math.round(t - T0); const EPOCA = Date.now();
  const de = (q: Element | null): string => { const r = q?.closest(o.sel) as R | null; if (!r) return ""; return o.clave === "texto" ? (/Prueba ([A-Z]{2})\b/.exec(r.innerText)?.[1] ?? "") : (r.getAttribute(o.clave) ?? ""); };
  /** Lo que se ve de verdad: en su punto no hay otra cosa encima ni está recortado. */
  const alcanza = (r: R) => { const [x, y] = punto(r); return de(document.elementFromPoint(x, y)) === de(r); };
  const filas = () => [...document.querySelectorAll<R>(o.sel)].filter((r) => { const c = r.getBoundingClientRect(); return c.height > 0 && c.top >= 130 && c.bottom <= innerHeight - 90 && de(r) && alcanza(r); });
  const boton = (r: R) => (o.boton ? r.querySelector<R>(o.boton) : r) ?? r;
  /** El punto donde se toca: en el renglón, a la izquierda del centro (el nombre). */
  const punto = (r: R) => { const c = boton(r).getBoundingClientRect(); return [c.x + c.width * (o.boton ? 0.5 : 0.35), c.y + c.height * 0.5] as const; };
  const sueltoEl = (id: string) => [...document.querySelectorAll<R>(o.sel)].find((r) => r.getBoundingClientRect().height > 0 && de(r) === id);
  /** Un clic en ese punto: ¿de quién era lo que había y le llegó? */
  const toca = (x: number, y: number) => { const q = document.elementFromPoint(x, y); const sobre = de(q); let llego = false; if (!q) return { sobre: "", llego, hoja: false, bt: "" }; const oye = (z: Event) => { llego = true; z.stopImmediatePropagation(); z.preventDefault(); }; q.addEventListener("click", oye, { capture: true, once: true }); q.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 1 })); q.removeEventListener("click", oye, true); const b = q.closest("button,a"); return { sobre, llego, hoja: !!document.querySelector("dialog[open]"), bt: b?.hasAttribute("data-circulo") ? "circulo" : b ? "boton" : "renglon" }; };
  const toques: unknown[] = []; const rachas: Record<string, { t: number; ok: boolean; sobre: string }[]> = { quieto: [], movido: [] }; const mueve: { t: number; n: number; ids: string[] }[] = [];
  const dormir = (ms: number) => new Promise((z) => setTimeout(z, ms)); const fin = T0 + o.seg * 1000; const al = (a: number, b: number) => a + Math.random() * (b - a);
  // Cuándo se movió cada renglón: por cuadro.
  let antes = new Map<string, number>(); const pag = (r: HTMLElement) => { let y = 0; for (let n: HTMLElement | null = r; n; n = n.offsetParent as HTMLElement | null) y += n.offsetTop; return y; }; let cont: Element | null = null; { let c = document.querySelector<HTMLElement>(o.sel)?.parentElement ?? null; while (c && !(c.scrollHeight > c.clientHeight + 5 && /auto|scroll/.test(getComputedStyle(c).overflowY))) c = c.parentElement; cont = c ?? document.scrollingElement; } const hist: { t: number; st: number; sh: number; ch: number; f: string }[] = [];
  const cuadro = () => { const f = [...document.querySelectorAll<HTMLElement>(o.sel)].filter((r) => r.offsetHeight).map((r) => `${de(r).slice(0, 4)}:${pag(r)}:${r.offsetHeight}:${Math.round(r.getBoundingClientRect().top)}`).join(" "); const u = hist.at(-1); if (!u || u.f !== f) { hist.push({ t: seg(performance.now()), st: Math.round(cont!.scrollTop), sh: cont!.scrollHeight, ch: cont!.clientHeight, f }); if (hist.length > 12) hist.shift(); } };
  const mira = () => { if (o.detalle) cuadro(); const h = new Map(filas().map((r) => [de(r), Math.round(r.getBoundingClientRect().top)])); const ids = [...h].filter(([k, y]) => antes.has(k) && Math.abs(antes.get(k)! - y) >= 8).map(([k]) => k); if (ids.length) mueve.push({ t: seg(performance.now()), n: ids.length, ids }); antes = h; if (performance.now() < fin) requestAnimationFrame(mira); }; mira();
  const persona = async (n: number) => {
    await dormir(al(0, 3000));
    while (performance.now() < fin) {
      const fs = filas(); if (!fs.length) { await dormir(300); continue; }
      const id = de(fs[Math.floor(Math.random() * fs.length)]); const empezo = performance.now(); let intento = 0; let salida = "";
      while (!salida) {
        const r = sueltoEl(id); if (!r) { salida = "se-fue"; break; }
        const visible = filas().includes(r); if (!visible) { salida = "fuera-de-vista"; break; }
        const [x, y] = punto(r); const bt0 = o.boton && r.querySelector(o.boton) ? "circulo" : ""; const reac = al(250, 400); await dormir(reac); intento++;
        const sigue = !!sueltoEl(id); const z = toca(x, y);
        const c = z.hoja ? "hoja" : z.llego ? (z.sobre === id ? "bien" : z.sobre ? "OTRO" : "hueco") : z.sobre === id ? "freno-suyo" : z.sobre ? "freno-otro" : "hueco";
        toques.push({ n, id, intento, t: seg(performance.now()), c, sigue, sobre: z.sobre, bt: z.bt, bt0, reac: Math.round(reac), ...(c === "OTRO" && o.detalle ? { hist: [...hist], x, y } : {}) });
        if (c === "bien") salida = "bien"; else if (!sigue) salida = "se-fue"; else if (c === "OTRO") salida = "otro"; else if (performance.now() - empezo > 20_000) salida = "se-rindio"; else await dormir(al(500, 800)); // ve que no hizo nada y vuelve a apuntar
      }
      toques.push({ n, id, fin: salida, intentos: intento, ms: seg(performance.now()) - seg(empezo) });
      await dormir(al(2000, 4000));
    }
  };
  /** Cada 0.3 s, donde está en ese instante: el primero (nadie lo cambia) y el último a la vista (todo lo recorre). */
  const racha = async (cual: "quieto" | "movido") => { let id = ""; while (performance.now() < fin) { const fs = filas(); const r = cual === "quieto" ? fs[0] : (fs.find((x) => de(x) === id) ?? fs[Math.max(0, fs.length - 2)]); if (r) { id = de(r); const z = toca(...punto(r)); rachas[cual].push({ t: seg(performance.now()), ok: z.llego && z.sobre === id, sobre: z.sobre === id ? "" : z.sobre || "hueco" }); } await dormir(300); } };
  void Promise.all([...Array(o.personas).keys()].map(persona).concat(racha("quieto"), racha("movido"))).then(() => listo({ EPOCA, toques, rachas, mueve }));
}), o);

const escribe = (o: object) => { appendFileSync(SALIDA, JSON.stringify({ copia: COPIA, rep: REP, seg: SEG, ...o }) + "\n"); };

for (const pant of PANT.filter((p) => p === "censo" || p === "lista")) for (const quien of QUIEN) for (const ap of APARATOS as Ap[]) for (const ritmo of RITMOS)
  test(`${pant} ${quien} ${ap} ritmo${ritmo}`, async ({ browser }) => {
    test.setTimeout(SEG * 1000 + 180_000); const e = await escena(false); const page = await entrar(browser, e, quien, ap);
    if (pant === "censo") { await page.goto("/censo"); await sinAvisos(page); await expect(page.getByText(/Paciente Prueba AA/).locator("visible=true").first()).toBeVisible(); }
    else { await page.goto("/pendientes"); await sinAvisos(page); const t = page.locator('[data-filtro="todos"]'); await esperarHidratacion(t); await t.click(); await page.getByRole("radio", { name: "Por tipo" }).check({ force: true }); }
    // El aviso «El jefe te asignó…» tapa: se cierra solo, y mientras esté abierto el toque se anota «hoja».
    await page.addLocatorHandler(page.getByRole("button", { name: "Enterado" }), (b) => b.click()); await page.waitForTimeout(3000);
    const m = mundo(e, ritmo, false); const o = pant === "censo" ? { sel: ap === "compu" ? "tr[data-clave]" : "li", clave: "texto", boton: "" } : { sel: "[data-vigente]", clave: "data-vigente", boton: "[data-circulo]" };
    const vigila = setInterval(() => void page.getByRole("button", { name: "Enterado" }).locator("visible=true").first().click({ timeout: 300 }).catch(() => {}), 2000);
    // Bajada hasta el primer renglón: en el teléfono caben más renglones que con el encabezado.
    if (process.env.BAJAR) { await page.evaluate((sel) => { const r = [...document.querySelectorAll<HTMLElement>(sel)].find((x) => x.getBoundingClientRect().height > 0 && /Prueba AA\b/.test(x.innerText))!; let c: HTMLElement | null = r.parentElement; while (c && !(c.scrollHeight > c.clientHeight + 5 && /auto|scroll/.test(getComputedStyle(c).overflowY))) c = c.parentElement; (c ?? document.scrollingElement!).scrollTop += r.getBoundingClientRect().top - 140; }, o.sel); await page.waitForTimeout(800); }
    const datos = (await sonda(page, { ...o, seg: SEG, personas: PERSONAS, detalle: !!process.env.DETALLE })) as object; clearInterval(vigila); await m.parar(); await page.screenshot({ path: `${SALIDA}-${COPIA}-${pant}-${quien}-${ap}-${ritmo}.png` });
    escribe({ pant: pant + (process.env.BAJAR ? "-abajo" : ""), quien, ap, ritmo, cambios: m.hechos, fallas: m.fallas, ...datos }); expect(m.fallas.length, m.fallas.slice(0, 3).join(" | ")).toBeLessThan(Math.max(4, m.hechos.length * 0.1)); await page.context().close();
  });

// ── Modo: una persona, toques reales. «no-ahora» en tel y compu; «empezar» de «Lo que sigue», solo compu. ──
for (const que of PANT.filter((p) => p === "no-ahora" || p === "empezar")) for (const ap of (que === "empezar" ? ["compu"] : APARATOS) as Ap[]) for (const ritmo of RITMOS)
  test(`modo ${que} ${ap} ritmo${ritmo}`, async ({ browser }) => {
    test.setTimeout(SEG * 1000 + 180_000); const e = await escena(true); const page = await entrar(browser, e, "residente", ap); await page.goto("/pendientes?vista=modo"); await sinAvisos(page);
    const caja = ap === "compu" ? "[data-modo-escritorio] [data-caja=mio]" : "[data-modo-telefono]"; await esperarHidratacion(page.locator(`${caja} [data-empezar]`).first()); await page.addLocatorHandler(page.getByRole("button", { name: "Enterado" }), (b) => b.click()); await page.waitForTimeout(3000);
    const m = mundo(e, ritmo, true); const toques: object[] = []; const T0 = Date.now(); const T = () => Date.now() - T0; const al = (a: number, b: number) => a + Math.random() * (b - a);
    const otro = await conEnlace(enlaceDe.get(e)!);
    const tomas = () => psql(`select coalesce(string_agg(t.pendiente_id::text, ',' order by t.pendiente_id), '') from public.pendiente_tomas t join public.pendientes p on p.id = t.pendiente_id join public.personal k on k.id = t.persona_id where p.servicio_id = '${e.j.servicioId}' and k.nombre_completo = '${e.j.residente}' and t.soltada_en is null and p.estado = 'abierto'`);
    // Cuándo cambió por última vez cada renglón de «Lo que sigue» (lugar) y la lista entera (lo que dice).
    await page.evaluate(() => { const w = window as any; w.__lug = new Map(); w.__mov = new Map(); w.__cam = -1e9; let dice = ""; const f = () => { const t = performance.now(); const ls = [...document.querySelectorAll<HTMLElement>("[data-modo-escritorio] [data-caja=sigue] li[data-tanda]")]; for (const l of ls) { const y = Math.round(l.getBoundingClientRect().top); const k = l.dataset.tanda; if (w.__lug.get(k) !== undefined && Math.abs(w.__lug.get(k) - y) > 1) w.__mov.set(k, t); if (w.__lug.get(k) === undefined) w.__mov.set(k, t); w.__lug.set(k, y); } const d = ls.map((l) => l.innerText).join("|"); if (d !== dice) { dice = d; w.__cam = t; } requestAnimationFrame(f); }; f(); });
    // En la página: apunta, espera la reacción y toca ahí; dice qué título había al apuntar y al tocar.
    const toca = (sel: string, clave: string, indice: number) => page.evaluate(async ([sel, clave, indice, reac, caja]) => {
      const bs = [...document.querySelectorAll<HTMLElement>(sel as string)].filter((b) => b.offsetParent && b.getBoundingClientRect().bottom < innerHeight - 60); const b = bs[Math.min(indice as number, bs.length - 1)]; const seguir = [...document.querySelectorAll<HTMLElement>(`${caja} button`)].find((x) => x.offsetParent && /^Seguir con/.test(x.innerText.trim())); if (!b) return { nada: true, suelto: !!seguir };
      const quien = (q: Element | null | undefined) => { const c = q?.closest(clave as string) as HTMLElement | null; if (!c) return ""; return c.dataset.tanda ?? c.dataset.propuesta ?? (c.querySelector("[data-propuesta]") as HTMLElement | null)?.dataset.propuesta ?? c.querySelector("h2,b")?.textContent ?? ""; };
      const era = quien(b); const g = b.getBoundingClientRect(); const [x, y] = [g.x + g.width / 2, g.y + g.height / 2]; await new Promise((z) => setTimeout(z, reac as number)); const q = document.elementFromPoint(x, y); const bt = q?.closest("button"); const cae = bt?.matches(sel as string) ? quien(bt) : ""; const txt = bt?.innerText.trim().slice(0, 24) ?? ""; let llego = false; const oye = () => (llego = true); q?.addEventListener("click", oye, { capture: true, once: true }); q?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 1 })); q?.removeEventListener("click", oye, true); const w = window as any; const t = performance.now(); return { era, cae, txt, llego, haceMovio: Math.round(t - (w.__mov.get(cae) ?? -1e9)), haceCambio: Math.round(t - w.__cam), sigue: [...document.querySelectorAll<HTMLElement>(sel as string)].some((z) => quien(z) === era) };
    }, [sel, clave, indice, al(250, 400), caja] as const);
    while (T() < SEG * 1000) {
      const idx = Math.floor(Math.random() * 5); const ini = T(); let intento = 0; let era = "";
      for (;;) {
        const r = que === "no-ahora" ? await toca(`${caja} [data-no-ahora]`, ap === "compu" ? "[data-caja=mio]" : "[data-modo-telefono]", 0) : await toca("[data-modo-escritorio] [data-caja=sigue] li[data-tanda] button", "li[data-tanda]", idx); intento++;
        if ("nada" in r) { toques.push({ t: T(), intento, c: r.suelto ? "pide-escoger" : "sin-boton" }); if (r.suelto) { await page.locator(`${caja} button`, { hasText: /^Seguir con/ }).locator("visible=true").first().click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(700); if (T() - ini < 20_000 && T() < SEG * 1000) continue; } break; }
        if (era && r.era !== era) { /* ya era otro: cuenta como nuevo objetivo */ } era ||= r.era;
        let actuo = false; let sobreQue = "";
        if (que === "no-ahora") { const h = page.locator("dialog[open]").filter({ hasText: /Más tarde/ }); actuo = await h.waitFor({ timeout: 700 }).then(() => true).catch(() => false); if (actuo) { sobreQue = (await h.innerText()).replace(/\s+/g, " ").slice(0, 120); await page.keyboard.press("Escape"); await h.waitFor({ state: "hidden", timeout: 3000 }).catch(() => {}); } }
        else { await page.waitForTimeout(1200); sobreQue = tomas(); actuo = !!sobreQue; if (actuo) { await e.pedir(otro, "fn_modo_soltar", { p_pendientes: sobreQue.split(",") }); await page.waitForTimeout(2500); } }
        const mismo = r.cae === r.era; const c = actuo ? (mismo ? "bien" : "OTRO") : !r.cae ? "hueco" : mismo ? (r.llego ? "freno-callado" : "freno-suyo") : r.llego ? "freno-callado-otro" : "freno-otro"; toques.push({ t: T(), intento, c, ...r, sobreQue });
        if (actuo || !r.sigue || T() - ini > 20_000 || T() > SEG * 1000) break; await page.waitForTimeout(al(150, 400));
      }
      toques.push({ fin: true, intentos: intento, ms: T() - ini }); await page.waitForTimeout(al(1500, 3000));
    }
    await m.parar(); await page.screenshot({ path: `${SALIDA}-${COPIA}-modo-${que}-${ap}-${ritmo}.png` }); escribe({ pant: `modo-${que}`, quien: "residente", ap, ritmo, cambios: m.hechos, fallas: m.fallas, EPOCA: T0, toques }); await page.context().close();
  });

// ── Par: ¿la sonda pasa por los mismos frenos que un toque real? Mismo lugar y mismo momento, primero sonda y luego real. ──
if (PANT.includes("par")) for (const pant of ["censo", "lista"]) for (const ap of ["tel", "compu"] as const) for (const [caso, ms] of [["movido", 150], ["movido", 1000], ["quieto", 150]] as const)
  test(`par ${pant} ${ap} ${caso} ${ms}`, async ({ browser }) => {
    test.setTimeout(150_000); const e = await escena(false); const page = await entrar(browser, e, "residente", ap);
    const abre = async () => { if (pant === "censo") { await page.goto("/censo"); await sinAvisos(page); } else { await page.goto("/pendientes"); await sinAvisos(page); const t = page.locator('[data-filtro="todos"]'); await esperarHidratacion(t); await t.click(); await page.getByRole("radio", { name: "Por tipo" }).check({ force: true }); } await page.waitForTimeout(3000); };
    const sel = pant === "lista" ? "[data-vigente]" : ap === "compu" ? "tr[data-clave]" : "li"; const res: object[] = [];
    for (const modo of ["sonda", "real"]) {
      await abre();
      // Se va el segundo de la lista: el cuarto se recorre, el primero no.
      const plan = await page.evaluate(([sel, caso, pant]) => { const w = window as any; const todas = [...document.querySelectorAll<HTMLElement>(sel)].filter((r) => r.getBoundingClientRect().height > 0 && /Prueba [A-Z]{2}\b/.test(r.innerText)); const fs = todas.filter((r) => r.parentElement === todas[0].parentElement); const id = (r: Element | null | undefined) => /Prueba ([A-Z]{2})\b/.exec((r as HTMLElement | null)?.innerText ?? "")?.[1] ?? ""; const r = fs[caso === "quieto" ? 0 : 2]; const b = (pant === "lista" && r.querySelector("[data-circulo]")) || r; const c = b.getBoundingClientRect(); const p = [c.x + c.width * (pant === "lista" ? 0.5 : 0.35), c.y + c.height / 2]; const testigo = fs[2]; const y0 = testigo.getBoundingClientRect().top; w.__m = 0; const f = () => { if (!testigo.isConnected || Math.abs(testigo.getBoundingClientRect().top - y0) > 8) w.__m = performance.now(); else requestAnimationFrame(f); }; f(); w.__id = id; w.__sel = sel; return { p, era: id(r), sale: id(fs[1]), pend: fs[1].dataset.vigente ?? "" }; }, [sel, caso, pant] as const);
      const estado = () => psql(`select coalesce(string_agg(e.id || ':' || p.id, ',' order by p.id), '') from public.pendientes p join public.estancias e on e.id = p.estancia_id where p.servicio_id = '${e.j.servicioId}' and p.estado = 'abierto' and e.egreso_en is null`).split(",");
      const sale = e.pac.find((q) => q.letra === plan.sale)!; await e.pedir(e.gente[0], "fn_egresar_censo", { p_estancia: sale.id, p_tipo: "alta", p_medio: "propios_medios", p_pendientes: "no_aplican" }); e.pac.splice(e.pac.indexOf(sale), 1); const antes = estado();
      await page.waitForFunction((ms) => (window as any).__m && performance.now() - (window as any).__m >= ms, ms, { polling: "raf", timeout: 20_000 }); const [x, y] = plan.p;
      const sobre = await page.evaluate(([x, y, sonda]) => { const w = window as any; const q = document.elementFromPoint(x as number, y as number)!; const s = w.__id(q.closest(w.__sel)); let llego = false; w.__ev = null; window.addEventListener("click", (z) => { w.__ev = { dms: Math.round(performance.now() - w.__m), detail: z.detail, sobre: w.__id((z.target as Element).closest(w.__sel)) }; setTimeout(() => (w.__ev.freno = z.defaultPrevented)); }, { capture: true, once: true }); if (sonda) { const oye = (z: Event) => { llego = true; z.stopImmediatePropagation(); }; q.addEventListener("click", oye, { capture: true, once: true }); q.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x as number, clientY: y as number, detail: 1 })); } return { s, llego }; }, [x, y, modo === "sonda"] as const);
      if (modo === "real") { if (ap === "tel") await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); }
      await page.waitForTimeout(2500); const ev = await page.evaluate(() => (window as any).__ev); let actuo = sobre.llego ? sobre.s : "";
      if (modo === "real") { if (pant === "censo") actuo = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("dialog[open] h1, dialog[open] h2, dialog[open] h3, [data-tarjeta-paciente] h2, aside h2, aside h1, [data-inspector] h2")].filter((q) => q.offsetParent).map((q) => /Prueba ([A-Z]{2})\b/.exec(q.innerText)?.[1]).find(Boolean) ?? (document.querySelector("dialog[open]") ? "abrió:" + (/Prueba ([A-Z]{2})\b[^]{0,400}NSS/.exec((document.querySelector("dialog[open]") as HTMLElement).innerText)?.[1] ?? "?") : "")); else { const d = estado(); const fue = antes.filter((q) => !d.includes(q)); actuo = fue.map((q) => e.pac.find((z) => q.startsWith(z.id))?.letra ?? "?").join("+"); } }
      res.push({ modo, era: plan.era, sobre: sobre.s, actuo, ev }); if (modo === "real") await page.screenshot({ path: `${SALIDA}-${COPIA}-par-${pant}-${ap}-${caso}-${ms}.png` });
    }
    escribe({ pant: `par-${pant}`, quien: "residente", ap, ritmo: `${caso}${ms}`, res }); console.log("PAR", pant, ap, caso, ms, JSON.stringify(res)); await page.context().close();
  });

// ── Ancla: la lista bajada; la cama del primer renglón a la vista cambia y el navegador compensa. Toque REAL donde estaba el tercero. ──
if (PANT.includes("ancla")) for (const pant of ["lista", "censo"]) for (const cambio of ["cama-primero-abajo", "cama-de-abajo-arriba", "egreso-arriba", "completar-primero"]) for (const ms of [60, 150, 350]) for (const modo of ["real", "sonda"])
  test(`ancla ${pant} ${cambio} ${ms} ${modo}`, async ({ browser }) => {
    test.skip(pant === "censo" && cambio === "completar-primero"); test.setTimeout(120_000); const e = await escena(false, 11); const page = await entrar(browser, e, "residente", "tel"); await page.goto(pant === "censo" ? "/censo" : "/pendientes"); await sinAvisos(page);
    if (pant === "lista") { const t = page.locator('[data-filtro="todos"]'); await esperarHidratacion(t); await t.click(); await page.getByRole("radio", { name: "Por tipo" }).check({ force: true }); } await page.waitForTimeout(3000);
    const sel = pant === "lista" ? "[data-vigente]" : "li";
    const plan = await page.evaluate(async (sel) => { const w = window as any; const hay = () => { const xs = [...document.querySelectorAll<HTMLElement>(sel)].filter((x) => x.getBoundingClientRect().height > 0 && /Prueba [A-Z]{2}\b/.test(x.innerText)); return xs.filter((x) => x.parentElement === xs[xs.length - 1].parentElement); }; const id = (x: Element | null | undefined) => /Prueba ([A-Z]{2})\b/.exec((x as HTMLElement | null)?.innerText ?? "")?.[1] ?? ""; w.__id = id;
      // El cuarto queda arriba de lo que se ve.
      const fs = hay(); let c: HTMLElement | null = fs[0].parentElement; while (c && !(c.scrollHeight > c.clientHeight + 5 && /auto|scroll/.test(getComputedStyle(c).overflowY))) c = c.parentElement; const cont = c ?? document.scrollingElement!; cont.scrollTop += fs[3].getBoundingClientRect().top - 150; await new Promise((z) => setTimeout(z, 1200));
      const vis = hay().filter((x) => x.getBoundingClientRect().top >= 100 && x.getBoundingClientRect().bottom < innerHeight - 100); const r = vis[2]; const b = r.querySelector("[data-circulo]") ?? r; const g = b.getBoundingClientRect(); const p = [g.x + g.width * (sel === "li" ? 0.35 : 0.5), g.y + g.height / 2]; const todas = hay().map(id); w.__m = 0; w.__s0 = cont.scrollTop; w.__c = cont; const f = () => { const q = document.elementFromPoint(p[0], p[1])?.closest(sel); if (id(q) && q !== r) w.__m = performance.now(); else requestAnimationFrame(f); }; f(); return { p, era: id(r), vis: vis.map(id), todas, fila: r.dataset.vigente ?? "" }; }, sel);
    const pac = (l: string) => e.pac.find((q) => q.letra === l)!; const abiertos = () => psql(`select coalesce(string_agg(p.id::text, ',' order by p.id), '') from public.pendientes p join public.estancias e on e.id = p.estancia_id where p.servicio_id = '${e.j.servicioId}' and p.estado = 'abierto' and e.egreso_en is null`).split(","); const de = e.gente[0];
    if (cambio === "cama-primero-abajo") await e.pedir(de, "fn_cambiar_cama", { p_estancia: pac(plan.vis[0]).id, p_cama: "330" });
    if (cambio === "cama-de-abajo-arriba") await e.pedir(de, "fn_cambiar_cama", { p_estancia: pac(plan.todas.at(-1)!).id, p_cama: "300" });
    if (cambio === "egreso-arriba") await e.pedir(de, "fn_egresar_censo", { p_estancia: pac(plan.todas[1]).id, p_tipo: "alta", p_medio: "propios_medios", p_pendientes: "no_aplican" });
    if (cambio === "completar-primero") await e.pedir(de, "fn_resolver_pendiente", { p_pendiente: pac(plan.vis[0]).abiertos[0].id });
    const vio = await page.waitForFunction((ms) => (window as any).__m && performance.now() - (window as any).__m >= ms, ms, { polling: "raf", timeout: 8_000 }).then(() => true).catch(() => false); const antes = abiertos(); const [x, y] = plan.p;
    if (!vio) { escribe({ pant: `ancla-${pant}`, quien: "residente", ap: "tel", ritmo: `${cambio}${ms}`, modo, vio }); console.log("ANCLA", pant, cambio, ms, modo, "no se movió"); await page.context().close(); return; }
    const r = await page.evaluate(([x, y, sel, sonda]) => { const w = window as any; const q = document.elementFromPoint(x as number, y as number)!; let llego = false; window.addEventListener("click", (z) => { w.__ev = { dms: Math.round(performance.now() - w.__m), sobre: w.__id((z.target as Element).closest(sel as string)) }; setTimeout(() => (w.__ev.freno = z.defaultPrevented)); }, { capture: true, once: true }); if (sonda) { const oye = (z: Event) => { llego = true; z.stopImmediatePropagation(); }; q.addEventListener("click", oye, { capture: true, once: true }); q.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x as number, clientY: y as number, detail: 1 })); } return { llego, salto: Math.round(w.__c.scrollTop - w.__s0) }; }, [x, y, sel, modo === "sonda"] as const);
    if (modo === "real") await page.touchscreen.tap(x, y); await page.waitForTimeout(2500); const ev = await page.evaluate(() => (window as any).__ev); const d = abiertos(); const fue = antes.filter((q) => !d.includes(q)).map((q) => e.pac.find((z) => z.abiertos.some((o) => o.id === q))?.letra ?? "?").join("+"); const abrio = pant === "censo" ? await page.evaluate(() => /Prueba ([A-Z]{2})\b/.exec(([...document.querySelectorAll<HTMLElement>("dialog[open]")].at(-1)?.innerText ?? ""))?.[1] ?? "") : "";
    if (modo === "real") await page.screenshot({ path: `${SALIDA}-${COPIA}-ancla-${pant}-${cambio}-${ms}.png` }); const o = { modo, vio, era: plan.era, ev, salto: r.salto, llego: r.llego, completo: fue, abrio }; escribe({ pant: `ancla-${pant}`, quien: "residente", ap: "tel", ritmo: `${cambio}${ms}`, ...o }); console.log("ANCLA", pant, cambio, ms, JSON.stringify(o)); await page.context().close();
  });

// ── Fondo: la lista bajada hasta el final; otra persona quita el ÚLTIMO renglón, la página se acorta y lo de arriba baja. Toque REAL donde estaba el de en medio. ──
if (PANT.includes("fondo")) for (const pant of ["lista", "censo"]) for (const fin of [true, false]) for (const ms of [60, 150, 350, 500])
  test(`fondo ${pant} ${fin ? "al-final" : "a-la-mitad"} ${ms}`, async ({ browser }) => {
    test.setTimeout(120_000); const e = await escena(false, 11); /* ya hay hechos, como en cualquier guardia */ for (const q of e.pac.slice(0, 2)) for (const z of q.abiertos) await e.pedir(e.gente[0], "fn_resolver_pendiente", { p_pendiente: z.id }); const page = await entrar(browser, e, "residente", "tel"); await page.goto(pant === "censo" ? "/censo" : "/pendientes"); await sinAvisos(page);
    if (pant === "lista") { const t = page.locator('[data-filtro="todos"]'); await esperarHidratacion(t); await t.click(); await page.getByRole("radio", { name: "Por tipo" }).check({ force: true }); } await page.waitForTimeout(3000);
    const sel = pant === "lista" ? "[data-vigente]" : "li"; const plan = await page.evaluate(async ([sel, fin]) => { const w = window as any; const id = (x: Element | null | undefined) => /Prueba ([A-Z]{2})\b/.exec((x as HTMLElement | null)?.innerText ?? "")?.[1] ?? ""; w.__id = id; const s = document.scrollingElement!; const hay = () => { const xs = [...document.querySelectorAll<HTMLElement>(sel as string)].filter((x) => x.getBoundingClientRect().height > 0 && id(x)); return xs.filter((x) => x.parentElement === xs.at(-1)!.parentElement); };
      s.scrollTop = 1e6; await new Promise((z) => setTimeout(z, 900)); if (!fin) { s.scrollTop -= 150; await new Promise((z) => setTimeout(z, 900)); }
      const fs = hay(); const vis = fs.filter((x) => x.getBoundingClientRect().top >= 130 && x.getBoundingClientRect().bottom < innerHeight - 100); const r = vis[Math.min(2, vis.length - 2)]; const g = (r.querySelector("[data-circulo]") ?? r).getBoundingClientRect(); const p = [g.x + g.width * (sel === "li" ? 0.35 : 0.5), g.y + g.height / 2]; w.__m = 0; w.__s0 = s.scrollTop; const f = () => { const q = document.elementFromPoint(p[0], p[1])?.closest(sel as string); if (id(q) && q !== r) w.__m = performance.now(); else requestAnimationFrame(f); }; f(); return { p, era: id(r), ultimo: id(fs.at(-1)), pend: fs.at(-1)!.dataset.vigente ?? "", st: s.scrollTop }; }, [sel, fin] as const);
    const abiertos = () => psql(`select coalesce(string_agg(p.id::text, ',' order by p.id), '') from public.pendientes p join public.estancias e on e.id = p.estancia_id where p.servicio_id = '${e.j.servicioId}' and p.estado = 'abierto' and e.egreso_en is null`).split(",");
    if (pant === "lista") await e.pedir(e.gente[0], "fn_resolver_pendiente", { p_pendiente: plan.pend }); else await e.pedir(e.gente[0], "fn_egresar_censo", { p_estancia: e.pac.find((q) => q.letra === plan.ultimo)!.id, p_tipo: "alta", p_medio: "propios_medios", p_pendientes: "no_aplican" });
    const vio = await page.waitForFunction((ms) => (window as any).__m && performance.now() - (window as any).__m >= ms, ms, { polling: "raf", timeout: 8_000 }).then(() => true).catch(() => false); const antes = abiertos(); const [x, y] = plan.p; await page.evaluate((sel) => { const w = window as any; window.addEventListener("click", (z) => { w.__ev = { dms: Math.round(performance.now() - w.__m), sobre: w.__id((z.target as Element).closest(sel)), salto: Math.round(document.scrollingElement!.scrollTop - w.__s0) }; setTimeout(() => (w.__ev.freno = z.defaultPrevented)); }, { capture: true, once: true }); }, sel);
    await page.touchscreen.tap(x, y); await page.waitForTimeout(2500); const ev = await page.evaluate(() => (window as any).__ev); const d = abiertos(); const completo = antes.filter((q) => !d.includes(q)).map((q) => e.pac.find((z) => z.abiertos.some((o) => o.id === q))?.letra ?? "?").join("+"); const abrio = pant === "censo" ? await page.evaluate(() => /Prueba ([A-Z]{2})\b/.exec([...document.querySelectorAll<HTMLElement>("dialog[open]")].at(-1)?.innerText ?? "")?.[1] ?? "") : "";
    await page.screenshot({ path: `${SALIDA}-${COPIA}-fondo-${pant}-${fin}-${ms}.png` }); const o = { vio, era: plan.era, ultimo: plan.ultimo, ev, completo, abrio }; escribe({ pant: `fondo-${pant}`, quien: "residente", ap: "tel", ritmo: `${fin}${ms}`, ...o }); console.log("FONDO", pant, fin ? "al-final" : "a-la-mitad", ms, JSON.stringify(o)); await page.context().close();
  });
