import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  clienteAnonimo,
  clienteDePruebas,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  nombrarSuplenteHoy,
  psql,
  sembrarJefatura,
} from "./apoyo/supabase";

// «Deshacer» la guardia de un residente con dos personas y los guardados protegidos (1323), contra
// el Supabase local y con datos ficticios. Beto (el jefe) usa la ficha de Configuración › Personas y
// acceso › Residentes; Ana (la suplente) guarda con su propia cuenta por la API. La regla:
// «Deshacer» devuelve la guardia que había al guardar, y solo se ofrece a quien cambió algo.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/** Un servicio protegido con las guardias A, B y C; el residente está en la A. */
async function preparar() {
  const sufijo = randomBytes(3).toString("hex");
  const j = await sembrarJefatura({
    otrosResidentes: ["B", "C"].map((guardia) => ({
      nombre: `Residente Guardia ${guardia} ${sufijo}`,
      grado: "R3",
      guardia,
    })),
  });
  psql(`select app.proteger_guardados('${j.servicioId}', 'acceso', true)`);
  const residenteId = await idDe(j.servicioId, j.residente);

  // Ana: médica de base, suplente vigente de la jefatura, con su cuenta y su sesión.
  const anaId = await idDe(j.servicioId, j.medicos[1]);
  const cuenta = {
    email: `ana-${sufijo}@ejemplo.test`,
    password: `Prueba-${randomBytes(6).toString("hex")}`,
  };
  const { data, error } = await clienteDePruebas().auth.admin.createUser({
    ...cuenta,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`cuenta de Ana: ${error?.message}`);
  psql(`update public.personal set nombre_completo = 'Ana Luna Ficticia', auth_user_id = '${data.user.id}'
         where id = '${anaId}'`);
  nombrarSuplenteHoy(anaId);
  const ana = clienteAnonimo();
  expect((await ana.auth.signInWithPassword(cuenta)).error).toBeNull();

  /** La guardia que rige para el residente, según la base. */
  const enLaBase = () =>
    psql(`select g.nombre from public.guardia_asignaciones a join public.guardias g on g.id = a.guardia_id
           where a.residente_id = '${residenteId}' and a.anulado_en is null
             and a.desde <= app.dia_de_guardia(now())
             and (a.hasta is null or a.hasta >= app.dia_de_guardia(now()))`);
  const anaPone = async (nombre: "A" | "B" | "C") => {
    const guardia = psql(
      `select id from public.guardias where servicio_id = '${j.servicioId}' and nombre = '${nombre}'`,
    );
    const r = await ana
      .schema("app")
      .rpc("fn_asignar_guardia", { p_residente: residenteId, p_guardia: guardia });
    expect(r.error).toBeNull();
    await expect.poll(enLaBase).toBe(nombre);
  };
  return { j, residenteId, enLaBase, anaPone, ana };
}

type Escenario = Awaited<ReturnType<typeof preparar>>;

/** Beto entra y abre la pregunta «Guardia» de la ficha: lo que ve ahí, la A, es «lo que vio». */
async function abrirGuardia(page: Page, { j, residenteId }: Escenario, telefono: boolean) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
  const lista = "/configuracion/personas/residentes";
  await page.goto(telefono ? `${lista}/${residenteId}` : `${lista}?persona=${residenteId}`);
  const ficha = page.locator(`[data-ficha-persona="${residenteId}"]:visible`);
  const datos = ficha.locator('[data-seccion="datos"]');
  await datos.locator("summary").click();
  await expect(datos.getByText("Guardia A", { exact: true })).toBeVisible();
  await datos.getByRole("button", { name: /^Guardia/ }).click();
  const pregunta = page.getByRole("dialog", { name: "Guardia", exact: true });
  await expect(pregunta.getByRole("radio", { name: "Guardia A" })).toBeChecked();
  return { ficha, datos, pregunta };
}

for (const [equipo, viewport] of [
  ["computadora", { width: 1280, height: 900 }],
  ["teléfono", { width: 390, height: 844 }],
] as const) {
  const telefono = equipo === "teléfono";
  test.describe(equipo, () => {
    test.use({ viewport, isMobile: telefono, hasTouch: telefono });

    test("tras elegir entre lo de Ana y lo propio, «Deshacer» devuelve lo que puso Ana", async ({
      page,
    }) => {
      const e = await preparar();
      const { ficha, datos, pregunta } = await abrirGuardia(page, e, telefono);
      await e.anaPone("B");

      await pregunta.getByText("Guardia C", { exact: true }).click();
      const tarjeta = page.getByRole("dialog", { name: "La guardia ya cambió" });
      await expect(tarjeta).toBeVisible();
      const ahora = tarjeta.locator("[data-choque-renglon=ahora]");
      await expect(ahora).toContainText("Guardia B");
      await expect(ahora).toContainText("Luna"); // Ana, por su apellido
      const tuyo = tarjeta.locator("[data-choque-renglon=tuyo]");
      await expect(tuyo).toContainText("Guardia C");
      await expect(tuyo).toContainText("Al abrir decía «Guardia A»");
      await expect(tarjeta.getByRole("button", { name: "Dejar guardia B" })).toBeVisible();
      // Mientras no elija, queda lo de Ana.
      expect(e.enLaBase()).toBe("B");

      await tarjeta.getByRole("button", { name: "Poner guardia C" }).click();
      await expect(tarjeta).toBeHidden();
      await expect(pregunta).toBeHidden();
      await expect(
        ficha.getByText(`${e.j.residente} pasa a la guardia C desde hoy.`),
      ).toBeVisible();
      await expect.poll(e.enLaBase).toBe("C");

      await ficha.getByRole("button", { name: "Deshacer" }).click();
      await expect(ficha.getByText("Se deshizo el cambio.")).toBeVisible();
      await expect.poll(e.enLaBase).toBe("B");
      await expect(datos.getByText("Guardia B", { exact: true })).toBeVisible();
    });

    test("si Ana ya había puesto la misma guardia, queda y no se ofrece «Deshacer»", async ({
      page,
    }) => {
      const e = await preparar();
      const { ficha, datos, pregunta } = await abrirGuardia(page, e, telefono);
      await e.anaPone("C");

      await pregunta.getByText("Guardia C", { exact: true }).click();
      // El aviso ya salió: a partir de aquí se sabe si trae «Deshacer».
      await expect(
        ficha.getByText(`${e.j.residente} pasa a la guardia C desde hoy.`),
      ).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(ficha.getByRole("button", { name: "Deshacer" })).toHaveCount(0);
      await expect(datos.getByText("Guardia C", { exact: true })).toBeVisible();
      await expect.poll(e.enLaBase).toBe("C");
    });

    test("«Deshacer» una guardia desactivada la regresa a su lugar; «Reactivar», al final", async ({
      page,
    }) => {
      const { j, ana } = await preparar();
      const orden = () =>
        psql(`select string_agg(g.nombre, '' order by o.i)
                from unnest(app.orden_vigente('${j.servicioId}')) with ordinality o(id, i)
                join public.guardias g on g.id = o.id`);
      // La rotación es un ciclo: la lista puede empezar en cualquiera.
      const quedo = (como: RegExp) => expect.poll(orden).toMatch(como);
      await quedo(/^(ABC|BCA|CAB)$/);
      await page.goto("/entrar");
      await page.getByLabel("Correo").fill(j.correo);
      await page.getByLabel("Contraseña").fill(j.contrasena);
      await page.getByRole("button", { name: "Entrar" }).click();
      await expect(page).toHaveURL(/\/jefatura$/);
      await page.goto("/jefatura/guardias");
      const elegir = async (opcion: string) => {
        await page.getByRole("button", { name: "Opciones de la guardia B" }).click();
        await page.getByRole("menuitem", { name: opcion }).click();
      };

      await elegir("Desactivar");
      await expect(page.getByText("La guardia B sale de la rotación desde mañana.")).toBeVisible();
      await quedo(/^(AC|CA)$/);
      await page.getByRole("button", { name: "Deshacer" }).click();
      await expect(page.getByText("Se deshizo el cambio.")).toBeVisible();
      await quedo(/^(ABC|BCA|CAB)$/);

      // Ana desactiva otra mientras tanto; cada quien deshace la suya y nada se voltea.
      const anaCambia = async (nombre: string, activa: boolean) => {
        const guardia = psql(
          `select id from public.guardias where servicio_id = '${j.servicioId}' and nombre = '${nombre}'`,
        );
        const r = await ana.schema("app").rpc("fn_guardia_activa", {
          p_guardia: guardia,
          p_activa: activa,
          p_visto: { activa: !activa },
          p_a_su_lugar: activa,
        });
        expect(r.error).toBeNull();
      };
      await elegir("Desactivar");
      await quedo(/^(AC|CA)$/);
      await anaCambia("C", false);
      await page.getByRole("button", { name: "Deshacer" }).click();
      await quedo(/^(AB|BA)$/);
      await anaCambia("C", true);
      await quedo(/^(ABC|BCA|CAB)$/);

      await elegir("Desactivar");
      await quedo(/^(AC|CA)$/);
      await expect(page.getByText("La guardia B sale de la rotación desde mañana.")).toBeVisible();
      await elegir("Reactivar");
      await expect(page.getByText("La guardia B vuelve a la rotación desde mañana.")).toBeVisible();
      await expect.poll(orden).toMatch(/^(ACB|CBA|BAC)$/);
    });
  });
}
