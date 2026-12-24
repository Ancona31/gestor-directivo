// Mi servicio en computadora: cambiar de semana, ir a Mes y mover una cirugía arrastrándola.
//   node scripts/rendimiento/quirofano.mjs [latencia] [tomas]
// Las cirugías movidas quedan movidas en la base local.
import * as B from "./comun.mjs";

const [, , ms = "15", tomas = "5"] = process.argv;

await B.correr(async (navegador) => {
  const { page } = await B.sesion(navegador, "jefe");
  const a = (s) => page.locator(s).filter({ visible: true }).first();
  await page.goto("/quirofano?vista=semana");
  await page.waitForSelector("[data-ms-periodo]");
  await B.dormir(4000);
  await B.cerrarAvisos(page);
  B.latencia(ms);

  const medidas = { "Semana siguiente": [], "Semana anterior": [], Mes: [], Mover: [] };
  const cambiar = async (nombre, boton, i) => {
    const periodo = await page.locator("[data-ms-periodo]").innerText();
    const { inicio, ms: util } = await B.desdeElToque(
      page,
      () => a(boton).click(),
      (p) =>
        document.querySelector("[data-ms-periodo]")?.innerText !== p &&
        ![...document.querySelectorAll("#contenido [aria-busy=true]")].some(
          (e) => e.getClientRects().length,
        ),
      periodo,
    );
    await B.dormir(1500);
    if (i) medidas[nombre].push({ util, viajes: B.viajes(inicio).total });
  };
  for (let i = 0; i <= Number(tomas); i++) {
    await cambiar("Semana siguiente", "[data-ms-siguiente]", i);
    await cambiar("Semana anterior", "[data-ms-anterior]", i);
  }
  for (let i = 0; i <= Number(tomas); i++) {
    await cambiar("Mes", "button[data-ms-vista='mes']", i);
    await a("button[data-ms-vista='semana']").click();
    await B.dormir(1200);
  }

  /** Levanta algo y lo suelta en un espacio libre de otro turno. Devuelve la medida y el turno. */
  const arrastrar = async (origen, de) => {
    await origen.scrollIntoViewIfNeeded();
    const o = await origen.boundingBox();
    const [x, y] = [o.x + o.width / 2, o.y + o.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 14, y + 8, { steps: 4 });
    await B.dormir(300);
    const destinos = page.locator("[data-ms-destino='ok'][data-ms-soltar^='espacio|']");
    const cual = await destinos.evaluateAll(
      (lista, turno) =>
        lista.findIndex((e) => {
          const r = e.getBoundingClientRect();
          const cabe = r.width && r.top > 0 && r.bottom < innerHeight;
          return cabe && e.closest("[data-ms-turno]")?.dataset.msTurno !== turno;
        }),
      de,
    );
    if (cual < 0) throw new Error("No hay un espacio libre a la vista donde soltar la cirugía");
    const d = await destinos.nth(cual).boundingBox();
    const turno = await destinos
      .nth(cual)
      .evaluate((e) => e.closest("[data-ms-turno]").dataset.msTurno);
    await page.mouse.move(d.x + d.width / 2, d.y + d.height / 2, { steps: 12 });
    await B.dormir(150);
    const medida = await B.desdeElToque(
      page,
      () => page.mouse.up(),
      (t) =>
        [...document.querySelectorAll("[data-ms-turno] [data-ms-chip]")].some(
          (e) => e.closest("[data-ms-turno]").dataset.msTurno === t,
        ),
      turno,
    );
    return { ...medida, turno };
  };
  const guardada = () =>
    page
      .waitForFunction(() => !document.querySelector("[data-ms-guardando]"), null, {
        polling: "raf",
      })
      .then(() => Date.now());

  // La demo no trae cirugías programadas: se programa una externa, que ya trae sus códigos.
  await a("[data-ms-siguiente]").click();
  await B.dormir(2000);
  const chips = page.locator("[data-ms-arrastrable^='chip:']");
  if (!(await chips.count())) {
    await a("[data-ms-libre]").click();
    const hoja = page.locator("dialog[open]").last();
    await hoja
      .getByRole("button", { name: / · Externa/ })
      .first()
      .click();
    await chips.first().waitFor();
    await guardada();
    await B.dormir(3000);
  }
  for (let i = 0; i <= Number(tomas); i++) {
    const chip = chips.first();
    const de = await chip.evaluate((e) => e.closest("[data-ms-turno]").dataset.msTurno);
    const { inicio, ms: visible } = await arrastrar(chip, de);
    const guardado = (await guardada()) - inicio;
    await B.dormir(3000);
    const v = B.viajes(inicio);
    if (i) medidas.Mover.push({ visible, guardado, viajes: v.total, errores: v.errores });
  }
  for (const [n, t] of Object.entries(medidas))
    console.log(
      `${n} · ${ms} ms · ${B.resumen(t, n === "Mover" ? ["visible", "guardado", "viajes", "errores"] : ["util", "viajes"])}`,
    );
});
