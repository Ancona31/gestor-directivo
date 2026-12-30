import { expect, test } from "@playwright/test";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import { clienteDePruebas, haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import { tarjetaPaciente } from "./apoyo/tarjeta";

/**
 * El nombre y el número de afiliación en el encabezado de la ficha: a la vista y cada uno se copia
 * de un toque, por separado. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);

for (const [vista, viewport] of [
  ["computadora", { width: 1360, height: 850 }],
  ["teléfono", { width: 390, height: 844 }],
] as const)
  test.describe(vista, () => {
    test.use({ viewport });

    test(`copiar el nombre y el NSS desde el encabezado (${vista})`, async ({ page, context }) => {
      await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      const copiado = () => page.evaluate(() => navigator.clipboard.readText());

      const s = await sembrarCensoIngreso();
      const nombre = `Paciente Prueba Copiar ${s.sufijo}`;
      const { estanciaId } = await pacienteEn(s, { nombre, cama: "201" });
      const { data } = await clienteDePruebas()
        .from("estancias")
        .select("pacientes!inner(nss, agregado)")
        .eq("id", estanciaId)
        .single();
      const { nss, agregado } = (
        data as unknown as { pacientes: { nss: string; agregado: string } }
      ).pacientes;

      await entrarComoResidente(page, s);
      await page.goto(`/censo?paciente=${estanciaId}`);
      const f = tarjetaPaciente(page, nombre);
      await expect(f).toBeVisible({ timeout: 20_000 });
      await expect(f.getByRole("heading", { name: nombre, exact: true })).toBeVisible();

      const deNombre = f.locator("[data-copiar-nombre]");
      await esperarHidratacion(deNombre);
      await deNombre.click();
      await expect(page.getByText("Nombre copiado")).toBeVisible();
      expect(await copiado()).toBe(nombre);

      // A la vista sin abrir «Datos del paciente», y con lugar para el dedo.
      const deNss = f.locator("[data-copiar-nss]");
      await expect(deNss).toBeVisible();
      expect((await deNss.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await deNss.click();
      await expect(page.getByText("NSS copiado")).toBeVisible();
      // El NSS completo lleva su dígito verificador; luego, el agregado.
      expect(await copiado()).toMatch(new RegExp(`^${nss}\\d? ${agregado}$`));
      // La ficha sigue abierta, donde estaba.
      await expect(f).toBeVisible();
    });
  });
