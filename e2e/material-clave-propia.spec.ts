import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  entrarComoResidente,
  nssFicticio,
  sembrarCensoIngreso,
  type ServicioCenso,
} from "./apoyo/censo";
import { guardarMaterial, panelDeMaterial, terminarSinImprimir } from "./apoyo/material-piso";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";
import { tarjetaPaciente } from "./apoyo/tarjeta";

// Clave personalizada (Ángel, 29-dic-2026): la jefatura agrega al catálogo una pieza que no está en el nacional y los demás
// ya la piden. Contra el Supabase local, con piezas y personas inventadas.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);
test.use({ viewport: { width: 1280, height: 900 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const NACIONAL = "060.899.1808";
const PIEZA = "Arpón de rodilla 5.5 con doble hilo";

async function entrar(page: Page) {
  const j = await sembrarJefatura();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
  await page.goto("/configuracion/material/claves");
  await esperarHidratacion(page.getByRole("button", { name: "Agregar clave personalizada" }));
  return j;
}
const hoja = (page: Page) => page.getByRole("dialog", { name: "Clave personalizada" });
const ficha = (page: Page) => page.getByRole("region", { name: "Ficha de la clave" });
const propias = (servicio: string) =>
  psql(`select coalesce(string_agg(clave || '|' || descripcion, ',' order by creado_en), '-')
          from public.claves_material_propias where servicio_id = '${servicio}' and retirada_en is null`);

async function llenar(page: Page, clave: string, descripcion: string) {
  await hoja(page).getByLabel("Clave", { exact: true }).fill(clave);
  await hoja(page).getByLabel("Descripción del componente").fill(descripcion);
}

test("la jefatura la agrega, la deja de ofrecer y la vuelve a ofrecer", async ({ page }) => {
  const j = await entrar(page);
  // Desde «Sin resultados» ya viene puesto lo que se buscó.
  await page.getByRole("searchbox", { name: "Buscar una clave como la dices" }).fill(PIEZA);
  await expect(page.getByText("Sin resultados")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Agregar clave personalizada" }).last().click();
  await expect(hoja(page).getByLabel("Descripción del componente")).toHaveValue(PIEZA);
  const agregar = hoja(page).getByRole("button", { name: "Agregar al catálogo" });
  await expect(agregar).toBeDisabled();
  await hoja(page).getByLabel("Clave", { exact: true }).fill("ort-001");
  await expect(agregar).toBeEnabled({ timeout: 15_000 });
  await agregar.click();

  await expect(hoja(page)).toHaveCount(0, { timeout: 15_000 });
  await expect(ficha(page).getByText("Agregada: ORT-001. Ya la pueden pedir.")).toBeVisible();
  await expect(ficha(page).getByRole("heading", { name: PIEZA })).toBeVisible();
  await expect(ficha(page).getByText("Propia del servicio")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Propias del servicio" })).toBeVisible();
  expect(propias(j.servicioId)).toBe(`ORT-001|${PIEZA}`);

  await ficha(page).getByRole("button", { name: "Ya no ofrecerla" }).click();
  await expect(ficha(page).getByText("Ya no se ofrece al pedir.", { exact: true })).toBeVisible();
  await expect(ficha(page).getByRole("button", { name: "Volver a ofrecerla" })).toBeVisible();
  await expect(ficha(page).getByText("Ya la pueden pedir")).toHaveCount(0);
  const oculta = () =>
    psql(`select oculta from public.claves_material
           where servicio_id = '${j.servicioId}' and clave = 'ORT-001'`);
  expect(oculta()).toBe("t");
  await ficha(page).getByRole("button", { name: "Volver a ofrecerla" }).click();
  await expect(ficha(page).getByText("Se vuelve a ofrecer.")).toBeVisible();
  expect(oculta()).toBe("f");

  // Al volver por la dirección, sigue ahí con quién la agregó.
  await page.reload();
  await expect(ficha(page).getByText("La agregó")).toBeVisible({ timeout: 15_000 });
});

test("recién agregada se deshace", async ({ page }) => {
  const j = await entrar(page);
  await page.getByRole("button", { name: "Agregar clave personalizada" }).click();
  await llenar(page, "ORT-002", PIEZA);
  await hoja(page).getByRole("button", { name: "Agregar al catálogo" }).click();
  await ficha(page).getByRole("button", { name: "Deshacer" }).click({ timeout: 15_000 });
  await expect.poll(() => propias(j.servicioId)).toBe("-");
  await expect(page.getByText("Todavía no hay ninguna.")).toBeVisible();
  await expect(ficha(page).getByRole("heading", { name: PIEZA })).toHaveCount(0);
});

test("la misma clave y la misma pieza no se agregan; una parecida se enseña antes", async ({
  page,
}) => {
  const j = await entrar(page);
  const nombre = psql(
    `select nombre_corto from public.claves_material_nacional where clave = '${NACIONAL}'`,
  );
  await page.getByRole("button", { name: "Agregar clave personalizada" }).click();
  await llenar(page, NACIONAL.replaceAll(".", ""), PIEZA);
  await expect(hoja(page).getByText("Esa clave ya existe")).toBeVisible({ timeout: 15_000 });
  await expect(hoja(page).getByRole("button", { name: "Agregar al catálogo" })).toBeDisabled();

  await llenar(page, "ORT-003", nombre);
  await expect(hoja(page).getByText("Esa pieza ya tiene clave")).toBeVisible({ timeout: 15_000 });
  await expect(hoja(page).getByRole("button", { name: "Agregar al catálogo" })).toBeDisabled();

  await llenar(page, "ORT-003", `${nombre} canulado`);
  await expect(hoja(page).getByText(/^Se parece a est/)).toBeVisible({ timeout: 15_000 });
  await expect(hoja(page).getByRole("button", { name: "Es otra pieza: agregarla" })).toBeEnabled();
  await hoja(page)
    .getByRole("button", { name: `Es esta: ${nombre}, ${NACIONAL}` })
    .click();
  await expect(ficha(page).getByText("No se agregó nada: es la que ya existe.")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`clave=${NACIONAL}`));
  expect(propias(j.servicioId)).toBe("-");
});

async function pacienteConMaterial(s: ServicioCenso, nombre: string) {
  const d = (await dispositivoDe(s.servicioId, s.residente)).schema("app");
  const r = await d.rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1980OR",
    p_diagnostico_cie10: "S72.1",
    p_diagnostico_texto: "Fractura transtrocantérica de fémur",
    p_lado: "derecho",
    p_requiere_protocolo: true,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  expect(r.error).toBeNull();
  const id = (r.data as { estancia_id: string }).estancia_id;
  const m = await d.rpc("fn_contestar_material", { p_estancia: id, p_requiere: true });
  expect(m.error).toBeNull();
  return id;
}

test("quien pide la encuentra marcada y la pide a medida", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  psql(`insert into public.claves_material_propias (unidad_id, servicio_id, clave, descripcion, creado_por)
        select unidad_id, servicio_id, 'ORT-001', '${PIEZA}', id
          from public.personal where servicio_id = '${s.servicioId}' limit 1`);
  const nombre = "Paciente Prueba Propia";
  const estancia = await pacienteConMaterial(s, nombre);
  await entrarComoResidente(page, s);
  await page.goto(`/censo?paciente=${estancia}`);
  const renglon = tarjetaPaciente(page, nombre).getByRole("button", {
    name: /^Elegir: Elegir material de osteosíntesis/,
  });
  await esperarHidratacion(renglon);
  await renglon.click();
  const panel = panelDeMaterial(page);
  await panel.getByRole("button", { name: /^Material a medida/ }).click({ timeout: 20_000 });
  const buscar = panel.getByLabel("Buscar pieza en el catálogo");
  await buscar.fill("zzzz sin nada");
  await expect(panel.getByText("la jefatura la puede agregar al catálogo")).toBeVisible();
  await buscar.fill("arpon rodilla");
  const pieza = panel.locator('[data-clave="ORT-001"]');
  await expect(pieza).toContainText("Propia del servicio");
  await pieza.click();
  await guardarMaterial(page);
  await terminarSinImprimir(page);
  expect(
    psql(`select string_agg(r.clave, ',') from public.solicitud_material_renglones r
           where r.servicio_id = '${s.servicioId}'`),
  ).toBe("ORT-001");
});
