import { randomUUID } from "node:crypto";
import { devices, expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { capturarPdfs } from "./apoyo/impresion";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { quitarSesion } from "./apoyo/sesion";

/**
 * Cirugía de urgencia (Quirófano, Q3C; quirofano-dia.md §2 y §5): desde «Mi servicio», cualquiera
 * del servicio la registra en pocos toques (no aparta sala) y se imprime su paquete: tres hojas con
 * sangre (solicitud con QR, laboratorios, banco de sangre) y dos sin sangre. Queda en la guardia en
 * la que entró y en la lista de «Urgencias de la guardia». Sin choques de texto a 1440, 1280, 820,
 * 390 y 320, en claro y oscuro. No necesita salas: la urgencia es un registro. Datos ficticios; nada
 * depende de la hora del día.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const uuid = (v: string) => {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error(`id inválido: ${v}`);
  return v;
};
const hojasDe = (pdf: Buffer) =>
  pdf.toString("latin1").match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0;

async function entrarComo(page: Page, j: Jefatura, nombre: string) {
  await quitarSesion(page);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/hoy$/);
}

async function elegirCie(
  page: Page,
  catalogo: "CIE-10" | "CIE-9",
  texto: string,
  codigo: string,
  lado = "",
) {
  const campo = page.getByRole("combobox", { name: new RegExp(`código ${catalogo}`) });
  await campo.fill(texto);
  const opcion = page.getByRole("option").filter({ hasText: codigo }).first();
  await expect(opcion).toBeVisible();
  await opcion.click();
  await expect(page.getByRole("combobox", { name: new RegExp(`código ${catalogo}`) })).toHaveCount(
    0,
  );
  // 1136: el complemento es obligatorio; lo escrito ya está puesto
  const complemento = page
    .locator(`[data-buscador-cie="${catalogo === "CIE-10" ? "cie10" : "cie9"}"]`)
    .getByLabel("Complemento");
  // (con los acentos del nombre del código).
  await expect
    .poll(async () =>
      (await complemento.inputValue()).normalize("NFD").replace(/\p{Diacritic}/gu, ""),
    )
    .toBe(texto[0]!.toUpperCase() + texto.slice(1) + lado);
}

async function eleccion(page: Page, grupo: string, opcion: string) {
  const g = page.getByRole("radiogroup", { name: grupo });
  await g
    .locator("label")
    .filter({ hasText: new RegExp(`^${opcion}$`) })
    .click();
  await expect(g.getByRole("radio", { name: opcion, exact: true })).toBeChecked();
}

/** Imprime el paquete abierto en la hoja y devuelve el PDF que sirvió el servidor. */
async function paqueteServido(page: Page, abrir: () => Promise<void>): Promise<Buffer> {
  const { servidos, soltar } = await capturarPdfs(page, "**/api/quirofano/pdf*");
  await abrir();
  await expect(page.locator("[data-vista-previa-paquete]")).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => servidos.length, { timeout: 30_000 }).toBeGreaterThan(0);
  await soltar();
  return servidos[0].pdf;
}

/** Paciente del censo del servicio (lo ingresa el médico con su sesión, como en Piso). */
async function ingresar(j: Jefatura, medico: string, nombre: string): Promise<string> {
  const cliente = await dispositivoDe(j.servicioId, medico);
  const { data, error } = await cliente.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: `99${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
    p_agregado: "1M1990OR",
    p_diagnostico_cie10: "S82.2",
    p_diagnostico_texto: "Fractura expuesta de tibia derecha",
    p_lado: "derecho",
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
    p_requiere_protocolo: true,
  });
  expect(error).toBeNull();
  return uuid((data as { estancia_id: string }).estancia_id);
}

test.describe("Urgencia en escritorio (1280)", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("el residente registra a un paciente nuevo sin NSS y su paquete sale en 3 hojas", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    const nombre = `Paciente Prueba Urgencia ${randomUUID().slice(0, 6)}`;
    await entrarComo(page, j, j.residente);
    await page.goto("/quirofano");
    const seccion = page.locator("[data-urgencias-guardia]");
    await expect(seccion).toContainText("Urgencias de la guardia");
    await seccion.locator("[data-solicitar-urgencia]").click();
    await expect(page).toHaveURL(/\/quirofano\/urgencia$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Cirugía de urgencia" }),
    ).toBeVisible();

    // Paciente nuevo: «Sin NSS por ahora» viene encendido (provisional). Si se escribe el NSS,
    // 10 dígitos; el 11.º (verificador) es opcional y se comprueba.
    await eleccion(page, "Paciente", "Nuevo");
    const sinNss = page.getByRole("switch", { name: "Sin NSS por ahora" });
    await expect(sinNss).toBeChecked();
    await sinNss.click();
    const nss = page.locator('[data-campo="nss"]');
    await nss.fill("431620");
    await expect(page.getByText("6 de 10 dígitos")).toBeVisible();
    await nss.fill("43162077581");
    await expect(
      page.getByText("El dígito verificador no coincide; revisa el número."),
    ).toBeVisible();
    await expect(nss).toHaveAttribute("aria-invalid", "true");
    await nss.fill("43162077580");
    await expect(page.getByText("Verificador correcto")).toBeVisible();
    await sinNss.click();
    await expect(nss).toHaveCount(0);
    await page.locator('[data-campo="nombre"]').fill(nombre);
    await elegirCie(page, "CIE-10", "fractura tibia", "S82");
    await elegirCie(page, "CIE-9", "fijador externo", "78.1");
    await page
      .getByRole("group", { name: "Motivo de la urgencia" })
      .getByRole("button", { name: "Fractura expuesta" })
      .click();
    // El residente no opera solo: elige al cirujano.
    await expect(page.locator("[data-faltan]")).toContainText("cirujano");
    await page.locator('[data-campo="cirujano"]').selectOption({ label: j.medicos[0] });
    await page.getByRole("button", { name: "Aumentar Paquetes globulares" }).click();
    await page.getByRole("button", { name: "Aumentar Paquetes globulares" }).click();
    await page
      .getByRole("group", { name: "Grupo y Rh" })
      .getByRole("button", { name: "O+", exact: true })
      .click();
    await expect(page.locator("[data-faltan]")).toContainText("Listo para guardar");
    await page.locator("[data-guardar-urgencia]").click();

    const hecha = page.locator("[data-urgencia-registrada]");
    await expect(hecha).toContainText("Quedó en Urgencias de la guardia");
    await expect(hecha).toContainText(/Guardia del \S+ \d+ de \S+ · entró \d{2}:\d{2}/);

    // En la base: urgencia en la guardia de su entrada, paciente provisional sin NSS, a nombre del
    // residente, con su sangre.
    const fila = psql(`select p.provisional || '|' || coalesce(p.nss, '-') || '|' || pe.tipo || '|'
                              || c.sangre_paquetes || c.sangre_tipo || '|'
                              || (u.guardia = app.guardia_de_la_unidad(u.unidad_id, u.entrada_en))
                         from public.cirugia_urgencias u
                         join public.cirugias c on c.id = u.cirugia_id
                         join public.pacientes p on p.id = c.paciente_id
                         join public.personal pe on pe.id = u.solicitada_por
                        where p.nombre_completo = '${nombre}'`);
    expect(fila).toBe("true|-|residente|2O+|true");
    // 1134: código y complemento (1136: el complemento es obligatorio).
    expect(
      psql(`select left(c.diagnostico_cie10, 3) || '|' || coalesce(c.diagnostico_texto, '∅') || '|'
                   || left(c.procedimiento_planeado_cie9, 4) || '|' || coalesce(c.procedimiento_planeado_texto, '∅')
              from public.cirugias c join public.pacientes p on p.id = c.paciente_id
             where p.nombre_completo = '${nombre}'`),
    ).toBe("S82|Fractura tibia|78.1|Fijador externo");

    const pdf = await paqueteServido(page, () => page.locator("[data-imprimir-paquete]").click());
    expect(hojasDe(pdf)).toBe(3);
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-vista-previa-paquete]")).toBeHidden();

    // De vuelta en «Mi servicio»: en la lista de la guardia, con su paquete.
    await page.locator("[data-listo]").click();
    await expect(page).toHaveURL(/\/quirofano$/);
    const lista = page.locator("[data-lista-urgencias]");
    await expect(lista).toContainText(nombre);
    // Código + nombre del catálogo (no hay complemento).
    await expect(lista).toContainText(/78\.1\d · \S/);
    await expect(page.locator("[data-urgencias-guardia] > header h2")).toContainText("· 1");
  });
});

test.describe("Urgencia en el teléfono (390)", () => {
  const { userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 15"];
  test.use({
    userAgent,
    deviceScaleFactor,
    isMobile,
    hasTouch,
    viewport: { width: 390, height: 844 },
  });

  test("el médico de base registra a un paciente del censo en pocos toques; sin sangre son 2 hojas", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    const medico = j.medicos[0];
    const nombre = `Paciente Censo Urgencia ${randomUUID().slice(0, 6)}`;
    const estancia = await ingresar(j, medico, nombre);
    await entrarComo(page, j, medico);
    await page.goto("/quirofano");
    await page.locator("[data-solicitar-urgencia]").click();
    await expect(page).toHaveURL(/\/quirofano\/urgencia$/);
    for (const esquema of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: esquema });
      expect(await colisiones(page), esquema).toEqual([]);
    }
    await page.emulateMedia({ colorScheme: "light" });

    // Del censo: un toque al paciente; su diagnóstico y el cirujano (quien registra) ya vienen.
    await page.locator("[data-buscar-censo]").fill(nombre.split(" ").pop()!);
    await page.locator(`[data-paciente-censo="${estancia}"]`).click();
    await expect(page.getByRole("combobox", { name: /código CIE-10/ })).toHaveCount(0);
    // El diagnóstico del censo dice «derecha»: la operación lo trae sola.
    await elegirCie(page, "CIE-9", "fijador externo", "78.1", " derecho");
    await page
      .getByRole("group", { name: "Motivo de la urgencia" })
      .getByRole("button", { name: "Infección" })
      .click();
    await expect(page.locator("[data-faltan]")).toContainText("Listo para guardar");
    await page.locator("[data-guardar-urgencia]").click();
    await expect(page.locator("[data-urgencia-registrada]")).toContainText(nombre);
    for (const esquema of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: esquema });
      expect(await colisiones(page), esquema).toEqual([]);
    }
    await page.emulateMedia({ colorScheme: "light" });

    expect(
      psql(`select c.estancia_id || '|' || c.cirujano_id || '|' || u.motivo
              from public.cirugia_urgencias u join public.cirugias c on c.id = u.cirugia_id
             where c.estancia_id = '${estancia}'`),
    ).toBe(
      `${estancia}|${psql(`select id from public.personal where nombre_completo = '${medico}'`)}|infeccion`,
    );
    const pdf = await paqueteServido(page, () => page.locator("[data-imprimir-paquete]").click());
    expect(hojasDe(pdf)).toBe(2);
  });
});

/** Dos urgencias por la base (una de ahora con motivo largo, otra de ayer de madrugada, sin cerrar). */
async function sembrarUrgencias(j: Jefatura) {
  const cliente = await dispositivoDe(j.servicioId, j.medicos[1]);
  const medicoId = psql(`select id from public.personal where nombre_completo = '${j.medicos[1]}'`);
  const ayer = psql(
    `select to_char(app.hoy_de_la_unidad(s.unidad_id) - 1, 'YYYY-MM-DD') from public.servicios s where s.id = '${uuid(j.servicioId)}'`,
  );
  const datos = (extra: Record<string, unknown>) => ({
    diagnostico_cie10: "S82.2",
    diagnostico_texto:
      "Fractura expuesta de diáfisis de tibia y peroné derechos con pérdida de cobertura cutánea, Gustilo IIIA",
    procedimiento_cie9: "78.17",
    procedimiento_texto:
      "Lavado quirúrgico, desbridamiento y aplicación de fijador externo de tibia",
    motivo: "fractura_expuesta",
    cirujano_id: medicoId,
    sangre_paquetes: 2,
    sangre_tipo: "O-",
    ...extra,
  });
  for (const [paciente, extra] of [
    [
      { nombre: "Paciente Prueba Con Nombre Muy Largo De Varias Palabras Para Probar" },
      {
        motivo: "otro",
        motivo_texto: "Herida por proyectil de arma de fuego con lesión de partes blandas",
      },
    ],
    [{ nombre: "Paciente Prueba Madrugada" }, { entrada_local: `${ayer}T03:40` }],
  ] as const) {
    const { error } = await cliente.schema("app").rpc("fn_solicitar_urgencia", {
      p_paciente: paciente,
      p_datos: datos(extra),
      p_clave: randomUUID(),
    });
    expect(error).toBeNull();
  }
}

/**
 * Lo que es de esta pantalla: fuera queda la ficha de quien entró en la barra lateral («Mi acceso»,
 * del marco de la app y no de Quirófano), cuyo «Residente · R2 · Guardia A» se corta con «…» en
 * escritorio desde antes de Q3C (reportado al orquestador).
 */
async function colisionesPropias(page: Page): Promise<string[]> {
  return (await colisiones(page)).filter((x) => !x.includes("Residente · R2 · Guardia A"));
}

test.describe("Sin choques de texto", () => {
  test("lista de la guardia y formulario a 1440, 1280, 820, 390 y 320, en claro y oscuro", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const j = await sembrarJefatura();
    await sembrarUrgencias(j);
    await entrarComo(page, j, j.residente);
    for (const ancho of [1440, 1280, 820, 390, 320]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await page.goto("/quirofano");
      const seccion = page.locator("[data-urgencias-guardia]");
      await expect(seccion.locator("[data-urgencia]")).toHaveCount(1);
      // La de madrugada de ayer cuenta en una guardia anterior: aparte, plegada.
      await seccion.locator("[data-urgencias-sin-cerrar]").click();
      await expect(seccion.locator("[data-urgencia]")).toHaveCount(2);
      for (const esquema of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: esquema });
        expect(await colisionesPropias(page), `lista ${ancho} ${esquema}`).toEqual([]);
      }
      await page.goto("/quirofano/urgencia");
      // En el teléfono primero sale el censo, con «No está en el censo»; en grande, los segmentos.
      if (ancho < 768) await page.locator("[data-paciente-nuevo]").click();
      else await eleccion(page, "Paciente", "Nuevo");
      await page
        .getByRole("group", { name: "Motivo de la urgencia" })
        .getByRole("button", { name: "Otro" })
        .click();
      await page.getByRole("button", { name: "Aumentar Paquetes globulares" }).click();
      for (const esquema of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: esquema });
        expect(await colisionesPropias(page), `formulario ${ancho} ${esquema}`).toEqual([]);
      }
      await page.emulateMedia({ colorScheme: "light" });
    }
  });
});
