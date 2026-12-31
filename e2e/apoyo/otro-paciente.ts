import { randomUUID } from "node:crypto";
import { expect, type Browser, type Page } from "@playwright/test";
import { nssFicticio } from "./censo";
import {
  clienteAnonimo,
  crearEnlacePersona,
  dispositivoDe,
  ipDePrueba,
  psql,
  sembrarJefatura,
} from "./supabase";

/** Pedido 115: varios pacientes con lo mismo pendiente y otra persona que los egresa. Datos ficticios. */
export const COMPUTADORA = { width: 1280, height: 860 };
export const TELEFONO = { width: 390, height: 844 };
export const IPAD = { width: 820, height: 1180 };

/** Pacientes en 301, 302, 303…, cada uno con un solo pendiente abierto del mismo tipo. */
export async function escenario(
  tipo: string | string[],
  texto?: string,
  letras = "ABC",
  pedido = false,
  /** Desde hace días en urgencias, esperando cama. */
  sinCama = false,
  /** Letras al final del nombre, siempre las mismas: el largo decide en cuántas líneas cabe y dónde queda cada botón. */
  largo = 12,
) {
  // Solo letras: que nunca parezca una cama.
  const s = randomUUID()
    .replace(/-/g, "")
    .replace(/\d/g, (n) => "abcdef"[Number(n) % 6])
    .slice(0, largo);
  const otro = `Residente Dos ${s}`;
  const j = await sembrarJefatura({
    otrosResidentes: [{ nombre: otro, grado: "R1", guardia: "A" }],
  });
  const d = await dispositivoDe(j.servicioId, j.residente);
  const otra = await dispositivoDe(j.servicioId, otro);
  const pedir = async (de: typeof d, fn: string, args: object) => {
    const r = await de.schema("app").rpc(fn as never, args as never);
    if (r.error) throw new Error(`${fn}: ${r.error.message}`);
    return r.data as unknown;
  };
  const pacientes: { id: string; nombre: string; pendiente: string }[] = [];
  for (const [n, letra] of [...letras].entries()) {
    const nombre = `Paciente Prueba ${letra} ${s}`;
    const r = await pedir(d, "fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: nombre,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "1M1968OR",
      p_diagnostico_cie10: "S52.5",
      p_diagnostico_texto: "Fractura de prueba",
      p_lado: "izquierdo",
      p_cama: sinCama ? null : `30${n + 1}`,
      ...(sinCama ? { p_ingreso_en: new Date(Date.now() - 60 * 3_600_000).toISOString() } : {}),
      p_requiere_protocolo: false,
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
    });
    const id = (r as { estancia_id: string }).estancia_id;
    psql(`update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica'
           where estancia_id = '${id}' and estado = 'abierto'`);
    const p = await pedir(d, "fn_crear_pendiente", {
      p_estancia: id,
      p_tipo: typeof tipo === "string" ? tipo : tipo[n],
      ...(texto ? { p_descripcion: texto } : {}),
    });
    if (pedido) await pedir(d, "fn_pendiente_solicitar", { p_pendiente: (p as { id: string }).id });
    pacientes.push({ id, nombre, pendiente: (p as { id: string }).id });
  }
  const egresar = (n: number) =>
    pedir(otra, "fn_egresar_censo", {
      p_estancia: pacientes[n].id,
      p_tipo: "alta",
      p_medio: "propios_medios",
      p_pendientes: "no_aplican",
    });
  /** Otra persona le agrega un pendiente. */
  const agregar = (n: number, t: string, descripcion?: string) =>
    pedir(otra, "fn_crear_pendiente", {
      p_estancia: pacientes[n].id,
      p_tipo: t,
      ...(descripcion ? { p_descripcion: descripcion } : {}),
    });
  /** Otra persona lo pasa a manejo conjunto: su renglón gana una línea. */
  const conjunto = (n: number) =>
    pedir(otra, "fn_manejo_conjunto", {
      p_estancia: pacientes[n].id,
      p_servicio: "Medicina Interna",
      p_motivo: "Control de presión",
      p_origen: "pasa",
      p_clave: randomUUID(),
    });
  /** Otra persona lo marca grave. */
  const agravar = (n: number) =>
    pedir(otra, "fn_marcar_grave", {
      p_estancia: pacientes[n].id,
      p_grave: true,
      p_motivo: "Sangrado activo",
    });
  /** Otra persona hace la actualización de hoy: el modo ya no la propone antes que el pendiente. */
  const actualizar = (n: number) =>
    pedir(otra, "fn_actualizacion_diaria", {
      p_estancia: pacientes[n].id,
      p_valor: "sigue_igual",
    });
  /** El jefe asigna su pendiente al otro residente: el renglón dice quién lo pidió y para quién. */
  const asignar = async (n: number, para = otro) => {
    const jefe = clienteAnonimo();
    const { error } = await jefe.auth.signInWithPassword({
      email: j.correo,
      password: j.contrasena,
    });
    if (error) throw new Error(error.message);
    await pedir(jefe as unknown as typeof d, "fn_asignar_pendiente", {
      p_pendiente: pacientes[n].pendiente,
      p_para: psql(
        `select id from public.personal where servicio_id = '${j.servicioId}' and nombre_completo = '${para}'`,
      ),
    });
  };
  const resolver = (n: number) =>
    pedir(otra, "fn_resolver_pendiente", { p_pendiente: pacientes[n].pendiente });
  /** Quien mira ya los llevaba en una tanda. */
  const tomarTodos = () =>
    pedir(d, "fn_modo_tomar", {
      p_pendientes: pacientes.map((p) => p.pendiente),
      p_tanda: randomUUID(),
    });
  /** El otro aparato de quien mira, con el enlace con que entró a la pantalla: `d` se cierra al entrar. */
  const otroAparato = async () =>
    dispositivoDe(j.servicioId, j.residente, await enlaces.get(resultado));
  /** Quien mira, desde su otro aparato, lo deja para más tarde. */
  const masTarde = async (n: number) =>
    pedir(await otroAparato(), "fn_modo_aplazar", {
      p_pendientes: [pacientes[n].pendiente],
      p_clase: "mas_tarde",
      p_clave: randomUUID(),
    });
  /** Quien mira, desde su otro aparato, dice que su prioritario no se pudo. */
  const noSePudo = async (n: number) =>
    pedir(await otroAparato(), "fn_prioridad_no_se_pudo", {
      p_prioridad: psql(
        `select id from public.pendiente_prioridades
          where pendiente_id = '${pacientes[n].pendiente}' and retirada_en is null`,
      ),
      p_motivo: "paciente_no_disponible",
    });
  /** Ya actualizados hoy: el modo solo propone sus pendientes. */
  const actualizados = async () => {
    for (const p of pacientes)
      await pedir(d, "fn_actualizacion_diaria", { p_estancia: p.id, p_valor: "sigue_igual" });
  };
  const estado = (n: number) =>
    psql(`select estado from public.pendientes where id = '${pacientes[n].pendiente}'`);
  /** Su estado, cuántas veces se dejó para más tarde y cuántas lo tomó alguien. */
  const huella = (n: number) =>
    psql(`select estado || '|' || (select count(*) from public.pendiente_aplazamientos where pendiente_id = p.id)
                 || '|' || (select count(*) from public.pendiente_tomas where pendiente_id = p.id)
            from public.pendientes p where id = '${pacientes[n].pendiente}'`);
  /** Los abiertos del paciente, sin el sembrado. */
  const agregados = (n: number) =>
    psql(`select coalesce(string_agg(descripcion, ','), '') from public.pendientes
           where estancia_id = '${pacientes[n].id}' and estado = 'abierto' and id <> '${pacientes[n].pendiente}'`);
  const resultado = {
    j,
    pacientes,
    egresar,
    agregar,
    conjunto,
    agravar,
    actualizar,
    asignar,
    resolver,
    tomarTodos,
    masTarde,
    noSePudo,
    actualizados,
    estado,
    huella,
    agregados,
  };
  return resultado;
}
export type Escenario = Awaited<ReturnType<typeof escenario>>;

export async function contexto(browser: Browser, viewport: { width: number; height: number }) {
  const ctx = await browser.newContext({
    viewport,
    hasTouch: viewport.width < COMPUTADORA.width,
    isMobile: viewport === TELEFONO,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  return page;
}
/** Uno nuevo cerraría la sesión del aparato que ya entró con el anterior. */
const enlaces = new WeakMap<object, Promise<string>>();
export async function comoResidente(browser: Browser, e: Escenario, viewport = COMPUTADORA) {
  const page = await contexto(browser, viewport);
  const enlace = enlaces.get(e) ?? crearEnlacePersona(e.j.servicioId, e.j.residente);
  enlaces.set(e, enlace);
  await page.goto(`/e/${await enlace}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  return page;
}
export async function sinAviso(page: Page) {
  const enterado = page.getByRole("button", { name: "Enterado" });
  if (await enterado.isVisible().catch(() => false)) await enterado.click();
}
/** Con la máquina cargada, el aviso del jefe llega después de ver la pantalla y tapa el primer toque. */
export async function sinAvisoTardio(page: Page) {
  const enterado = page.getByRole("button", { name: "Enterado" });
  await enterado.waitFor({ timeout: 4_000 }).catch(() => {});
  await sinAviso(page);
  await expect(enterado).toBeHidden();
  await page.addLocatorHandler(enterado, (b) => b.click());
}
