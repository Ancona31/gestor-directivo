import { expect, test, type Page } from "@playwright/test";
import {
  clienteAnonimo,
  clienteDePruebas,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

// El suplente de fuera en Piso (1563): se ofrece como tratante solo en sus fechas; al terminar, sus
// pacientes siguen a su nombre y «Carga por médico» los cuenta con una nota. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 90_000 });

const SUPLENTE = "Dr. Prueba De Fuera";
const PACIENTE = "Paciente Prueba Suplente";

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

for (const ancho of [390, 1280]) {
  test(`suplente de fuera: en sus fechas se elige y al terminar solo se cuenta · ${ancho}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: ancho, height: ancho === 390 ? 844 : 900 });
    const j = await sembrarJefatura();
    const dispositivo = await dispositivoDe(j.servicioId, j.residente);
    const ingreso = await dispositivo.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: crypto.randomUUID(),
      p_nombre_completo: PACIENTE,
      p_via_ingreso: "urgencias",
      p_nss: String(1_000_000_000 + Math.floor(Math.random() * 8_999_999_999)),
      p_agregado: "1M1980OR",
      p_diagnostico_cie10: "T14.2",
      p_diagnostico_texto: "Fractura de prueba",
      p_cama: "SF-1",
    });
    expect(ingreso.error).toBeNull();
    const estancia = (ingreso.data as { estancia_id: string }).estancia_id;

    // Hoy es el último día de la ausencia que suple.
    const hoy = psql(`select app.hoy_del_servicio('${j.servicioId}')`).trim();
    const dia = (n: number) =>
      new Date(Date.parse(`${hoy}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
    const titular = psql(
      `select id from public.personal where servicio_id = '${j.servicioId}' and nombre_completo = '${j.medicos[0]}'`,
    ).trim();
    const jefe = clienteAnonimo();
    expect(
      (await jefe.auth.signInWithPassword({ email: j.correo, password: j.contrasena })).error,
    ).toBeNull();
    const ausencia = await jefe.schema("app").rpc("fn_guardar_ausencia", {
      p_id: null as unknown as string,
      p_persona: titular,
      p_datos: {
        tipo: "vacaciones",
        desde: dia(-3),
        hasta: hoy,
        suplente: null,
        fuera: { nombre: SUPLENTE, matricula: "99001563" },
      },
    });
    expect(ausencia.error).toBeNull();
    const { id: ausenciaId, suplente } = ausencia.data as { id: string; suplente: string };

    await page.goto("/entrar");
    await page.getByLabel("Correo").fill(j.correo);
    await page.getByLabel("Contraseña").fill(j.contrasena);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/jefatura$/);

    let lista = await abrirReasignar(page, estancia);
    await lista.getByRole("button", { name: new RegExp(SUPLENTE) }).click();
    await expect
      .poll(async () => {
        const { data } = await clienteDePruebas()
          .from("estancias")
          .select("medico_tratante_id")
          .eq("id", estancia)
          .single();
        return data?.medico_tratante_id;
      })
      .toBe(suplente);
    const carga = page.getByRole("region", { name: "Carga por médico" });
    const suya = carga.getByRole("listitem").filter({ hasText: SUPLENTE });
    await page.goto("/jefatura/servicio");
    await expect(suya).toContainText("1 paciente");
    await expect(suya).not.toContainText("Ya no está");

    // La ausencia terminó ayer: el mismo renglón, con su nota, y ya no se ofrece.
    psql(`update public.ausentismos set hasta = '${dia(-1)}' where id = '${ausenciaId}'`);
    await page.reload();
    await expect(suya).toContainText("Ya no está en el servicio");
    await expect(suya).toContainText("1 paciente");
    if (process.env.CAPTURAS_SUPLENTE) {
      await suya.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${process.env.CAPTURAS_SUPLENTE}/carga-${ancho}.png` });
    }

    lista = await abrirReasignar(page, estancia);
    await expect(lista.getByRole("button", { name: new RegExp(j.medicos[1]) })).toBeVisible();
    await expect(lista.getByText(SUPLENTE)).toHaveCount(0);
    // Su paciente sigue diciendo su nombre hasta que el jefe lo reasigna.
    await page.keyboard.press("Escape");
    await expect(lista).toBeHidden();
    await expect(
      page.getByRole("dialog", { name: PACIENTE, exact: true }).getByText(SUPLENTE).first(),
    ).toBeVisible();
    lista = await abrirReasignar(page, estancia);
    await lista.getByRole("button", { name: new RegExp(j.medicos[1]) }).click();
    await expect(lista).toBeHidden();
    await page.goto("/jefatura/servicio");
    await expect(carga.getByText(j.medicos[1])).toBeVisible();
    await expect(suya).toHaveCount(0);
  });
}

async function abrirReasignar(page: Page, estancia: string) {
  await page.goto(`/censo?paciente=${estancia}`);
  const ficha = page.getByRole("dialog", { name: PACIENTE, exact: true });
  await expect(ficha).toBeVisible();
  const todo = ficha.getByRole("button", { name: "Abrir todo" });
  if ((await todo.count()) && (await todo.getAttribute("aria-expanded")) !== "true")
    await todo.click();
  await ficha.getByRole("button", { name: /^Reasignar médico tratante/ }).click();
  const lista = page.getByRole("dialog", { name: "Reasignar médico tratante" });
  await expect(lista).toBeVisible();
  return lista;
}
