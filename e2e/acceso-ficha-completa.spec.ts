import { expect, test, type Page } from "@playwright/test";
import { crearCodigo } from "./apoyo/entrada";
import {
  darPin,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Ficha completa (1437; maqueta del pedido 120): nadie se agrega a mano, quien aún no entra conserva su
// lugar y entra con su código, y Jefatura cambia el perfil entero, con «Restablecer PIN» y el periodo
// de la rotación. Datos ficticios. CAPTURAS_ACCESO=<carpeta> guarda las pantallas.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);

const CAPTURAS = process.env.CAPTURAS_ACCESO;
const foto = async (page: Page, nombre: string) => {
  if (!CAPTURAS) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.png` });
};
const enDias = (j: Jefatura, n: number) =>
  psql(`select app.hoy_del_servicio('${j.servicioId}') + ${n}`);

async function entrarJefe(page: Page, j: Jefatura) {
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

for (const [equipo, viewport] of [
  ["computadora", { width: 1280, height: 900 }],
  ["telefono", { width: 390, height: 844 }],
] as const) {
  test.describe(equipo, () => {
    const telefono = equipo === "telefono";
    test.use({ viewport, isMobile: telefono, hasTouch: telefono });

    /** La ficha de esa persona, sola en el teléfono y al lado de la lista en la computadora. */
    async function abrirFicha(page: Page, id: string) {
      const lista = "/configuracion/personas/residentes";
      await page.goto(telefono ? `${lista}/${id}` : `${lista}?persona=${id}`);
      const ficha = page.locator(`[data-ficha-persona="${id}"]:visible`);
      await expect(ficha).toBeVisible();
      return ficha;
    }

    test("quien aún no entra conserva su lugar: se ve en la lista y su ficha le manda otro código", async ({
      page,
    }) => {
      const nombre = "Dra. Olga Prueba Pendiente";
      const j = await sembrarJefatura({
        otrosResidentes: [{ nombre, grado: "R1", guardia: "B" }],
      });
      darPin(await idDe(j.servicioId, j.residente), PIN_DE_PRUEBA);
      const id = await idDe(j.servicioId, nombre);
      crearCodigo(id, "alta");
      psql(`update privado.codigos_acceso set creado_en = now() - interval '9 days',
                   vence_en = now() - interval '2 days' where personal_id = '${id}'`);
      await entrarJefe(page, j);
      await page.goto("/configuracion/personas/residentes");
      await expect(page.getByRole("button", { name: /^Agregar/ })).toHaveCount(0);
      await expect(page.getByText(/^¿Falta un residente\? Que se registre/)).toBeVisible();
      const renglon = page.locator(`[data-persona="${id}"]`);
      await expect(renglon.locator("[data-aun-no-entra]")).toContainText(
        /^Aún no entra · su código venció/,
      );
      await foto(page, `${equipo}-1-lista`);
      await page.locator("[data-ver-faltan]").click();
      await expect(page.locator('[data-grupo="g-faltan"] [data-persona]')).toHaveCount(1);
      await foto(page, `${equipo}-2-faltan`);

      const ficha = await abrirFicha(page, id);
      const aviso = ficha.locator("[data-aun-no-entra]");
      await expect(aviso).toContainText("Conserva su lugar y su guardia");
      await foto(page, `${equipo}-3-ficha-aun-no-entra`);
      await aviso.getByRole("button", { name: "Mandar otro código" }).click();
      await expect(
        page.getByRole("dialog").getByRole("heading", { name: /^¿Mandar otro código a / }),
      ).toBeVisible();
    });

    test("el periodo de la rotación se cambia y se deshace; «Restablecer PIN» pide confirmar", async ({
      page,
    }) => {
      const j = await sembrarJefatura();
      const id = await idDe(j.servicioId, j.residente);
      darPin(id, PIN_DE_PRUEBA);
      const enBase = () =>
        psql(`select concat_ws(' ', rotante, inicio_rotacion, fin_rotacion) from public.residentes
               where personal_id = '${id}'`);
      await entrarJefe(page, j);
      const ficha = await abrirFicha(page, id);
      await expect(ficha.getByText(/^Ya lo creó/)).toBeVisible();
      await foto(page, `${equipo}-4-ficha`);

      await ficha.getByRole("button", { name: /^Rotación/ }).click();
      const hoja = page.locator("[data-editar-rotacion]");
      await expect(hoja).toContainText("No tiene fecha de salida.");
      await hoja
        .locator("label")
        .filter({ hasText: /^Rotante$/ })
        .click();
      // Sin su último día, o antes del primero, no se guarda.
      const guardar = hoja.getByRole("button", { name: "Guardar" });
      await expect(guardar).toBeDisabled();
      await hoja.getByLabel("Rota del").fill(enDias(j, 10));
      await hoja.getByLabel("Último día de su rotación").fill(enDias(j, 5));
      await expect(guardar).toBeDisabled();
      await hoja.getByLabel("Último día de su rotación").fill(enDias(j, 40));
      // Ya está en una guardia: su rotación no puede empezar después de hoy, y se dice ahí mismo.
      await guardar.click();
      await expect(hoja.getByRole("alert")).toContainText("Ya está en una guardia");
      expect(enBase()).toBe("f");
      await hoja.getByLabel("Rota del").fill(enDias(j, 0));
      await foto(page, `${equipo}-5-rotacion`);
      await guardar.click();
      await expect.poll(enBase).toBe(`t ${enDias(j, 0)} ${enDias(j, 40)}`);
      await expect(hoja).toHaveCount(0);
      await expect(page.getByText(`${j.residente} rota del `)).toBeVisible();
      await foto(page, `${equipo}-6-rotacion-guardada`);
      await ficha.getByRole("button", { name: "Deshacer" }).click();
      await expect.poll(enBase).toBe("f");

      // Quien solo tiene su último día sigue así: cambiarlo no le inventa un primer día.
      psql(`update public.residentes set rotante = true, fin_rotacion = '${enDias(j, 20)}'
             where personal_id = '${id}'`);
      await page.reload();
      await ficha.getByRole("button", { name: /^Rotación/ }).click();
      await expect(hoja.getByLabel("Rota del")).toHaveValue("");
      await hoja.getByLabel("Último día de su rotación").fill(enDias(j, 25));
      await guardar.click();
      await expect.poll(enBase).toBe(`t ${enDias(j, 25)}`);
      await expect(hoja).toHaveCount(0);
      await expect(page.getByText(`${j.residente} rota hasta el `)).toBeVisible();

      // El jefe nunca ve ni escribe el PIN: solo manda un código para que la persona cree otro.
      await ficha.getByRole("button", { name: /^Restablecer PIN/ }).click();
      const pin = page.getByRole("dialog").filter({ hasText: j.residente });
      await expect(pin.getByRole("button", { name: "Cancelar" })).toBeVisible();
      await expect(pin.getByLabel(/PIN/)).toHaveCount(0);
      await foto(page, `${equipo}-7-restablecer`);
      await pin.getByRole("button", { name: "Cancelar" }).click();
      expect(psql(`select count(*) from privado.codigos_acceso where personal_id = '${id}'`)).toBe(
        "0",
      );
    });
  });
}
