import { randomUUID } from "node:crypto";
import { expect, test, type Page, type Request } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { esAccion } from "./apoyo/red";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePiso,
  darPin,
  dispositivoDe,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Un guardado solo queda a nombre de quien lo hizo (1532): en la computadora del piso, lo que llega
 * cuando ya está otra persona no se guarda. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);
test.use({ viewport: { width: 1280, height: 900 } });

/** Un paciente con un pendiente que se palomea. */
async function sembrar(j: Jefatura) {
  const c = await dispositivoDe(j.servicioId, j.residente);
  const { data, error } = await c.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: "Zenaida Muestrauno Ficticia",
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1F1980OR",
    p_diagnostico_cie10: "S82.6",
    p_diagnostico_texto: "Fractura de tobillo, Weber B",
    p_lado: "izquierdo",
    p_cama: "977",
    p_requiere_protocolo: false,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
    p_tratamiento_requerido: "Reducción abierta y fijación con placa",
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  const { estancia_id } = data as { estancia_id: string };
  const otros = ["Curación de la mañana", "Curación de la tarde"];
  for (const p_descripcion of otros) {
    const r = await c.schema("app").rpc("fn_crear_pendiente", {
      p_estancia: estancia_id,
      p_tipo: "otro",
      p_descripcion,
      p_clave: randomUUID(),
    } as never);
    if (r.error) throw new Error(`pendiente: ${r.error.message}`);
  }
  return otros.map((d) =>
    psql(
      `select id from public.pendientes where estancia_id = '${estancia_id}' and descripcion = '${d}'`,
    ),
  );
}

async function entrar(page: Page, nombre: string) {
  await expect(page.getByRole("heading", { name: "¿Quién eres?" })).toBeVisible();
  const campo = page.getByLabel("Escribe tu nombre");
  await esperarHidratacion(campo);
  await campo.fill(nombre);
  await page.getByRole("button", { name: new RegExp(nombre) }).click();
  await page.getByLabel("Tu PIN").fill(PIN_DE_PRUEBA);
  await expect(page).toHaveURL(/\/hoy$/, { timeout: 20_000 });
}

const circulo = (page: Page, id: string) =>
  page.locator(`[data-vigente="${id}"] [data-circulo]:visible`).first();
const hechoPor = (id: string) =>
  psql(`select estado || ' ' || coalesce((select p.nombre_completo from public.personal p where p.id = x.cerrado_por), '-')
          from public.pendientes x where id = '${id}'`);

test("computadora del piso: lo que llega cuando ya está otra persona no se guarda", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const [ana, beto] = [j.residente, j.medicos[0]];
  for (const n of [ana, beto]) darPin(await idDe(j.servicioId, n), PIN_DE_PRUEBA);
  const [uno, dos] = await sembrar(j);
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePiso(j.servicioId)}`);
  await entrar(page, ana);
  await page.goto("/pendientes");
  await esperarHidratacion(circulo(page, uno));

  // Lo que toca Ana se queda en camino.
  let detenido: Request | null = null;
  await page.route("**/*", async (ruta) => {
    const r = ruta.request();
    if (!esAccion(r) || !r.postData()?.includes(uno)) return ruta.fallback();
    detenido = r;
  });
  await circulo(page, uno).click();
  await expect.poll(() => detenido !== null, { timeout: 20_000 }).toBe(true);
  const de = detenido as unknown as Request;
  const cabeceras = await de.allHeaders();
  expect(cabeceras["x-persona-de-la-pestana"]).toMatch(/^[\w-]{22}$/);
  const antes = hechoPor(uno);

  // Entra Beto en el mismo equipo.
  await page.goto("/mas");
  const elTerminar = page.waitForRequest(esAccion);
  await page.getByRole("button", { name: "Terminar" }).first().click();
  const terminar = await elTerminar;
  const suyas = await terminar.allHeaders();
  await expect(page).toHaveURL(/\/desbloquear/);
  await entrar(page, beto);

  // Y entonces llega lo de Ana, con la sesión del equipo.
  const llega = (persona: string | undefined, r = de, las = cabeceras) => {
    const h = Object.fromEntries(
      Object.entries(las).filter(
        ([k]) => !k.startsWith(":") && k !== "cookie" && k !== "content-length",
      ),
    );
    if (persona) h["x-persona-de-la-pestana"] = persona;
    else delete h["x-persona-de-la-pestana"];
    return ctx.request.post(r.url(), { headers: h, data: r.postDataBuffer()! });
  };
  for (const persona of [cabeceras["x-persona-de-la-pestana"], undefined]) {
    expect(await (await llega(persona)).text()).toContain("Tu sesión terminó");
    expect(hechoPor(uno)).toBe(antes);
  }

  // Su «Terminar», repetido ahora, no cierra lo de Beto (1560).
  const terminados = () =>
    psql(
      `select count(*) from public.eventos_acceso where servicio_id = '${j.servicioId}' and tipo = 'terminar_piso'`,
    );
  expect(terminados()).toBe("1");
  expect((await llega(suyas["x-persona-de-la-pestana"], terminar, suyas)).ok()).toBe(true);
  expect(terminados()).toBe("1");

  // Lo de Beto, desde su pantalla, queda a su nombre.
  await page.goto("/pendientes");
  await esperarHidratacion(circulo(page, dos));
  await circulo(page, dos).click();
  await expect.poll(() => hechoPor(dos), { timeout: 20_000 }).toContain(beto);
  await ctx.close();
});
