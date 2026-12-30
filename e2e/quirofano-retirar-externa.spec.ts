import { randomUUID } from "node:crypto";
import { devices, expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { abrirPorProgramar, filaDeCola } from "./apoyo/mi-servicio";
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
 * QX · Retirar una solicitud de consulta externa (decisión del jefe, 11 dic; 0891). El médico de
 * base retira la suya mientras no tenga fecha, con motivo obligatorio, desde «Mis solicitudes»;
 * queda «Retirada» y sale de la cola; el tablero del jefe, abierto, se entera solo. El jefe retira
 * de la cola desde el detalle del paciente. Datos ficticios; no depende del día ni de la hora.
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
const nssFicticio = () => `99${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const menosDias = (f: string, n: number) => {
  const d = new Date(`${f}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

const clientes = new Map<string, Awaited<ReturnType<typeof dispositivoDe>>>();

/** El médico manda una solicitud con su sesión (la pantalla la prueba Q2B). Devuelve la cirugía. */
async function solicitar(j: Jefatura, medico: string, paciente: string): Promise<string> {
  const servicioId = uuid(j.servicioId);
  const unidadId = uuid(psql(`select unidad_id from public.servicios where id = '${servicioId}'`));
  const hoy = psql(`select app.hoy_de_la_unidad('${unidadId}')`);
  // Un solo dispositivo por médico y prueba: cada enlace nuevo revoca el anterior.
  const llave = `${j.servicioId}:${medico}`;
  const cliente = clientes.get(llave) ?? (await dispositivoDe(j.servicioId, medico));
  clientes.set(llave, cliente);
  const { data, error } = await cliente.schema("app").rpc("fn_solicitar_externa", {
    p_paciente: {
      nss: nssFicticio(),
      agregado: "1M1985OR",
      nombre: paciente,
      edad: 41,
      telefono: "9990000001",
    },
    p_cirugia: {
      diagnostico_cie10: "S52.3",
      diagnostico_texto: "Fractura de radio derecho",
      procedimiento_cie9: "79.32",
      procedimiento_texto: "RAFI de radio",
      lado: "derecho",
      prioritaria: false,
      ruta: "ambulatoria",
    },
    p_protocolo: {
      laboratorios: { ok: true, fecha: menosDias(hoy, 20) },
      vpo: { ok: true, fecha: menosDias(hoy, 30) },
      vpa: { ok: true, fecha: menosDias(hoy, 10) },
    },
    p_incapacidad: { tiene: true, tipo: "enfermedad_general", inicio: menosDias(hoy, 15) },
    p_material: { requiere: false },
    p_clave: randomUUID(),
  });
  expect(error).toBeNull();
  return uuid(
    psql(`select cirugia_id from public.solicitudes_externa where id = '${uuid(String(data))}'`),
  );
}

async function entrarComo(page: Page, j: Jefatura, nombre: string) {
  await quitarSesion(page);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/hoy$/);
}

async function entrarJefe(page: Page, j: Jefatura) {
  await quitarSesion(page);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
}

const retiro = (cirugiaId: string) =>
  psql(`select coalesce(se.retiro_motivo, '') || '|' || c.estado
          from public.solicitudes_externa se join public.cirugias c on c.id = se.cirugia_id
         where se.cirugia_id = '${uuid(cirugiaId)}'`);

for (const tamano of [
  { nombre: "escritorio 1280", viewport: { width: 1280, height: 900 }, telefono: false },
  { nombre: "teléfono 390", viewport: { width: 390, height: 844 }, telefono: true },
] as const) {
  test.describe(tamano.nombre, () => {
    const { userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 15"];
    test.use(
      tamano.telefono
        ? { userAgent, deviceScaleFactor, isMobile, hasTouch, viewport: tamano.viewport }
        : { viewport: tamano.viewport },
    );

    test("el médico retira la suya sin fecha, con motivo; queda «Retirada»", async ({ page }) => {
      const j = await sembrarJefatura();
      const medico = j.medicos[0];
      const paciente = `Paciente Retiro ${randomUUID().slice(0, 6)}`;
      const cirugiaId = await solicitar(j, medico, paciente);
      await entrarComo(page, j, medico);
      await page.goto("/quirofano/mis-solicitudes");
      const fila = page.locator("[data-mis-solicitudes] [data-solicitud]:visible", {
        hasText: paciente,
      });
      await expect(fila).toHaveAttribute("data-estado", "en_cola");
      await fila.click({ position: { x: 24, y: 18 } });
      const detalle = page.locator("[data-detalle-solicitud]");
      await expect(detalle).toBeVisible();
      await detalle.locator("[data-retirar-solicitud]").click();
      const confirmar = detalle.locator("[data-confirmar-retiro]");
      // Sin motivo no se puede.
      await expect(confirmar).toBeDisabled();
      await detalle
        .getByRole("group", { name: "Motivo" })
        .getByRole("button", { name: "Se resolvió sin cirugía" })
        .click();
      await expect(confirmar).toBeEnabled();
      if (tamano.telefono) expect(await colisiones(page)).toEqual([]);
      await confirmar.click();
      await expect(detalle).toBeHidden();
      await expect(fila).toHaveAttribute("data-estado", "retirada");
      await expect(fila).toContainText("Retirada");
      // El motivo: en el renglón del teléfono; en la tabla, en el detalle.
      if (tamano.telefono) await expect(fila).toContainText("Se resolvió sin cirugía");
      expect(retiro(cirugiaId)).toBe("Se resolvió sin cirugía|cancelada");
      // Una retirada ya no ofrece retirarse.
      await fila.click({ position: { x: 24, y: 18 } });
      await expect(page.locator("[data-detalle-solicitud]")).toContainText(
        "Se resolvió sin cirugía",
      );
      await expect(page.locator("[data-retirar-solicitud]")).toHaveCount(0);
      if (tamano.telefono) expect(await colisiones(page)).toEqual([]);
      // Que el paciente pueda volver a solicitarse lo prueba la base (891, paso 4).
    });

    test("con fecha ya no la retira el médico", async ({ page }) => {
      const j = await sembrarJefatura();
      const medico = j.medicos[0];
      const paciente = `Paciente Fecha ${randomUUID().slice(0, 6)}`;
      const cirugiaId = await solicitar(j, medico, paciente);
      // Como si ya tuviera fecha: la base lo decide igual (prueba SQL 891); aquí, la pantalla.
      psql(`update public.cirugias set estado = 'suspendida' where id = '${cirugiaId}'`);
      await entrarComo(page, j, medico);
      await page.goto("/quirofano/mis-solicitudes");
      await page
        .locator("[data-mis-solicitudes] [data-solicitud]:visible", { hasText: paciente })
        .click({ position: { x: 24, y: 18 } });
      await expect(page.locator("[data-detalle-solicitud]")).toBeVisible();
      await expect(page.locator("[data-retirar-solicitud]")).toHaveCount(0);
    });
  });
}

test.describe("Tablero del jefe (1280)", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("el retiro del médico llega solo al tablero abierto; el jefe retira otra al tomarla", async ({
    page,
    browser,
  }) => {
    const j = await sembrarJefatura();
    // El quirófano de la unidad estrenado, con este servicio de anfitrión (como Q2A e I3).
    const servicioId = uuid(j.servicioId);
    const unidadId = uuid(
      psql(`select unidad_id from public.servicios where id = '${servicioId}'`),
    );
    psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('${unidadId}', '${servicioId}');
          select app.quirofano_sembrar('${unidadId}', '${servicioId}');`);
    const medico = j.medicos[0];
    const a = `Paciente Uno ${randomUUID().slice(0, 6)}`;
    const b = `Paciente Dos ${randomUUID().slice(0, 6)}`;
    const ca = await solicitar(j, medico, a);
    const cb = await solicitar(j, medico, b);

    await entrarJefe(page, j);
    await page.goto("/quirofano");
    await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();
    await abrirPorProgramar(page, "externa");
    await expect(filaDeCola(page, ca)).toContainText(a);
    await expect(filaDeCola(page, cb)).toContainText(b);

    // El médico retira la suya desde su sesión: el tablero abierto se entera sin recargar.
    const contexto = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const suya = await contexto.newPage();
    await suya.goto(`/e/${await crearEnlacePersona(j.servicioId, medico)}`);
    await expect(suya).toHaveURL(/\/hoy$/);
    await suya.goto("/quirofano/mis-solicitudes");
    await suya
      .locator("[data-mis-solicitudes] [data-solicitud]:visible", { hasText: a })
      .click({ position: { x: 24, y: 18 } });
    await suya.locator("[data-retirar-solicitud]").click();
    await suya
      .getByRole("group", { name: "Motivo" })
      .getByRole("button", { name: "El paciente ya no quiere operarse" })
      .click();
    await suya.locator("[data-confirmar-retiro]").click();
    await expect(
      suya.locator("[data-mis-solicitudes] [data-solicitud]:visible", { hasText: a }),
    ).toHaveAttribute("data-estado", "retirada");
    await contexto.close();
    await expect(filaDeCola(page, ca)).toHaveCount(0, { timeout: 30_000 });

    // El jefe retira la otra al tomarla de la cola, con un motivo propio.
    await filaDeCola(page, cb).click();
    const boton = page.locator(`[data-ms-retirar="${cb}"]`);
    await expect(boton).toBeVisible();
    await boton.click();
    const panel = page.locator("[data-retirar]");
    await panel.getByRole("button", { name: "Otro" }).click();
    await panel.locator("[data-motivo-otro]").fill("Lo valorará otro servicio");
    await panel.locator("[data-confirmar-retiro]").click();
    // Al tomarla se guarda la cola y su renglón ya no se ve: se espera el retiro mismo y, con la cola
    // abierta otra vez (vuelve sola), que ya no esté.
    await expect.poll(() => retiro(cb)).toBe("Lo valorará otro servicio|cancelada");
    await expect(page.locator("[data-ms-cajon]")).toHaveAttribute("data-abierto");
    await expect(filaDeCola(page, cb)).toHaveCount(0);
    expect(
      psql(`select p.tipo from public.solicitudes_externa se
              join public.personal p on p.id = se.retirada_por
             where se.cirugia_id = '${cb}'`),
    ).toBe("jefe");
  });
});
