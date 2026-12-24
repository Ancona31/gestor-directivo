import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { entrarComoResidente, FOTO_ESTUDIO, sembrarCensoIngreso } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { estudioFicticio, pacienteEn, resultadoFicticio } from "./apoyo/salidas";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";
import { abrirBloque, tarjetaPaciente } from "./apoyo/tarjeta";

/**
 * Miniaturas de las fotos adjuntas (1304; decisión del 23-dic-2026), con imágenes ficticias:
 *  - la lista «Estudios y documentos» enseña miniaturas; verlas se registra como «miniatura» y abrir la
 *    completa, como «ver»; reabrirla se registra pero no la baja otra vez;
 *  - una foto de antes se ve como siempre la primera vez, y entonces se le hace la suya;
 *  - en la placa, la chica nunca pasa por la buena: letrero, sin ampliar ni comparar, y si la completa
 *    falla se dice.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const BAJADAS = "**/storage/v1/object/sign/**";
const lecturas = (archivo: string, accion: "ver" | "miniatura") =>
  Number(
    psql(`select count(*) from auditoria.lecturas
           where objeto_id = '${archivo}' and accion::text = '${accion}'`),
  );
const conMiniatura = (archivo: string) =>
  psql(`select count(*) from public.miniaturas_de_adjuntos
         where archivo_id = '${archivo}' and contenido is not null`);

/** Un paciente con la foto de su lesión, su resultado y un estudio suelto (subidos «antes» de 1304). */
async function escena(page: Page, nombre: string) {
  const s = await sembrarCensoIngreso();
  const foto = readFileSync(FOTO_ESTUDIO);
  const { estanciaId } = await pacienteEn(s, {
    nombre: `${nombre} ${s.sufijo}`,
    cama: "221",
    pendientes: ["rx_lesion"],
  });
  const pendienteId = psql(`select id from public.pendientes
    where estancia_id = '${estanciaId}' and tipo = 'rx_lesion' order by creado_en desc limit 1`);
  await estudioFicticio(s, estanciaId, foto, "Lesión", { pendienteId, vista: "ap" });
  await resultadoFicticio(s, estanciaId, foto, ["ap"]);
  const suelto = await estudioFicticio(s, estanciaId, foto, "Estudio suelto");
  await entrarComoResidente(page, s);
  return { estanciaId, suelto, ficha: tarjetaPaciente(page, `${nombre} ${s.sufijo}`) };
}

test("lista: ver la miniatura no es «ver»; abrir la completa sí, y reabrirla no la baja de nuevo", async ({
  page,
}) => {
  const { estanciaId, suelto, ficha } = await escena(page, "Paciente Prueba Miniatura");
  // La primera vez, de antes: con su ícono, y al servirla se le hace su miniatura.
  await page.goto(`/censo?paciente=${estanciaId}`);
  const estudios = await abrirBloque(ficha, "estudios");
  await expect(estudios.getByRole("button", { name: /Estudio suelto/ })).toBeVisible();
  await expect(() => expect(conMiniatura(suelto)).toBe("1")).toPass({ timeout: 20_000 });
  expect(lecturas(suelto, "miniatura")).toBe(0);

  // Desde entonces, la miniatura llega con la lista.
  await page.reload();
  await abrirBloque(ficha, "estudios");
  const fila = estudios.getByRole("button", { name: /Estudio suelto/ });
  await esperarHidratacion(fila);
  await fila.scrollIntoViewIfNeeded();
  await expect(fila.locator('[data-miniatura-lista="lista"] img')).toBeVisible();
  expect(lecturas(suelto, "miniatura")).toBe(1);
  expect(lecturas(suelto, "ver")).toBe(0);

  let bajadas = 0;
  page.on("request", (r) => {
    if (r.method() === "GET" && r.url().includes("/storage/v1/object/sign/")) bajadas++;
  });
  const visor = page.getByRole("dialog", { name: /Estudio suelto/ });
  for (const vez of [1, 2]) {
    await fila.click();
    await expect(visor.getByRole("img", { name: /Estudio suelto/ })).toBeVisible();
    expect(lecturas(suelto, "ver")).toBe(vez);
    await page.keyboard.press("Escape");
    await expect(visor).toBeHidden();
  }
  expect(bajadas).toBe(1);
  expect(lecturas(suelto, "miniatura")).toBe(1);
});

test("placa: la chica con su letrero, sin ampliar ni comparar hasta la grande; si falla, se dice", async ({
  page,
}) => {
  const { estanciaId, ficha } = await escena(page, "Paciente Prueba Placa");
  await page.goto(`/censo?paciente=${estanciaId}`);
  await expect(ficha.locator('[data-placa-estado="lista"]')).toHaveCount(2, { timeout: 20_000 });
  const hechas = () =>
    psql(`select count(*) from public.miniaturas_de_adjuntos m join public.adjuntos j using (archivo_id)
           where j.estancia_id = '${estanciaId}' and m.contenido is not null`);
  await expect(() => expect(hechas()).toBe("3")).toPass({ timeout: 20_000 });

  let soltar: () => void = () => undefined;
  const retenida = new Promise<void>((r) => (soltar = r));
  await page.route(BAJADAS, async (r) => {
    await retenida;
    await r.fallback();
  });
  await page.reload();
  const placa = ficha.locator('[data-placa="lesion"]');
  const comparar = ficha.locator("[data-abrir-comparativa]");
  await expect(placa.locator("[data-placa-miniatura]")).toBeVisible();
  await expect(placa).toContainText("Cargando la imagen completa…");
  await expect(placa).toBeDisabled();
  await expect(comparar).toBeDisabled();
  soltar();
  await expect(placa).toHaveAttribute("data-placa-estado", "lista");
  await expect(placa.locator("[data-placa-miniatura]")).toHaveCount(0);
  await expect(ficha.locator("[data-cargando-completa]")).toHaveCount(0);
  await expect(comparar).toBeEnabled();

  await page.unroute(BAJADAS);
  await page.route(BAJADAS, (r) => r.abort());
  await page.reload();
  await expect(placa).toContainText("No se pudo cargar la imagen completa");
  await expect(placa.locator("img")).toHaveCount(0);
  await page.unroute(BAJADAS);
  await placa.click();
  await expect(placa).toHaveAttribute("data-placa-estado", "lista");
});
