import { expect, test } from "@playwright/test";
import { entrarComoResidente, prepararRecienIngresado, sembrarCensoIngreso } from "./apoyo/censo";
import { relojALas } from "./apoyo/entrega";
import { abrirSeccion } from "./apoyo/secciones";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, motivoSinSupabase } from "./apoyo/supabase";

/**
 * Hoy en el piso, opción B (e1): la tarjeta «Ahora» con un solo botón, los tipos de pendiente en
 * cero ocultos, «Listos para programar» vacío en un renglón y el buscador que lleva a la ficha.
 * Servicio propio (dos unidades no se cruzan: la RLS ya lo prueba en SQL).
 */
test.skip(!haySupabase, motivoSinSupabase);

test("tarjeta «Ahora», tipos en cero ocultos, listos vacío y buscador", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  await prepararRecienIngresado(s);
  const nombre = `Paciente Prueba Protocolo ${s.sufijo}`;
  // Fuera de la ventana de entrega (reloj del aparato fijo): la escalera no depende de la hora real.
  await relojALas(page, s.servicioId, "04:00");
  await entrarComoResidente(page, s);
  await page.goto("/hoy");

  // Una sola tarjeta que manda, con su único botón relleno: para el residente es la puerta al
  // modo pendientes (q1), con lo que el modo propone (el protocolo del recién ingresado).
  const ahora = page.locator("[data-ahora]");
  await expect(ahora).toHaveAttribute("data-ahora", "sugerencia");
  await expect(ahora).toContainText("programar");
  await expect(ahora.getByRole("link")).toHaveCount(1);
  await expect(ahora.getByRole("button")).toHaveCount(0);
  await expect(page.locator("#contenido .bg-acento-solido:visible")).toHaveCount(1);
  // El marcador «Prioritarios del jefe · Próximamente» de la maqueta no lo ve el personal.
  await expect(page.getByText("Próximamente")).toHaveCount(0);

  // Pendientes por tipo: ningún tipo en cero («Listos» es una pestaña de Quirófano: se elige).
  await abrirSeccion(page, "pendientes", "listos");
  const tipos = page.getByRole("region", { name: "Pendientes del piso" }).getByRole("button");
  expect(await tipos.count()).toBeGreaterThan(0);
  for (const nombreTipo of await tipos.evaluateAll((b) =>
    b.map((x) => x.getAttribute("aria-label")),
  ))
    expect(nombreTipo).not.toMatch(/: 0$/);

  // Nadie listo: la sección se queda en un renglón.
  await expect(
    page.locator('[data-seccion="listos"]').getByText("Nadie espera fecha"),
  ).toBeVisible();

  // Buscador: por nombre, sin acentos; un toque abre la ficha.
  const buscar = page.getByPlaceholder(/Buscar paciente/);
  await esperarHidratacion(buscar);
  await buscar.fill(`protocolo ${s.sufijo}`);
  const resultados = page.locator("[data-resultados-busqueda]");
  await expect(resultados.getByRole("button")).toHaveCount(1);
  await resultados.getByRole("button", { name: new RegExp(nombre) }).click();
  await expect(page.getByRole("dialog", { name: nombre, exact: true })).toBeVisible();

  // «Entrar a modo pendientes» lleva al modo, que propone lo mismo que la tarjeta.
  await page.goto("/hoy");
  // Con el reloj del aparato ya puesto (hidratada): la tarjeta es la sugerencia, no la entrega.
  const entrar = ahora.getByRole("link", { name: "Entrar a modo pendientes" });
  await esperarHidratacion(entrar);
  await expect(ahora).toHaveAttribute("data-ahora", "sugerencia");
  const titulo = (await ahora.locator("span.text-encabezado").textContent())?.trim() ?? "";
  await entrar.click();
  await expect(page).toHaveURL(/\/pendientes\?vista=modo$/);
  await expect(page.locator("[data-propuesta]:visible").first()).toContainText(titulo);
});

test("a 320 px ningún texto del tablero se recorta: el título que no cabe baja de renglón", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const s = await sembrarCensoIngreso();
  await prepararRecienIngresado(s);
  await entrarComoResidente(page, s);
  await page.goto("/hoy");
  await expect(page.locator("[data-mosaico]").first()).toBeVisible();
  // Los botones de arriba caben completos.
  for (const b of ["[data-acceso-pase]", "[data-acceso-entrega]"]) {
    const caja = await page.locator(b).first().boundingBox();
    expect(caja!.x + caja!.width).toBeLessThanOrEqual(320);
  }
  const recortados = await page
    .locator("[data-mosaico], [data-renglon-antiguos], [data-cirugias-guardia]")
    .evaluateAll((cajas) =>
      cajas
        .flatMap((c) => [c, ...c.querySelectorAll("*")])
        .filter((x) => x.clientWidth > 0 && x.scrollWidth > x.clientWidth + 1)
        .map((x) => x.textContent),
    );
  expect(recortados).toEqual([]);
});
