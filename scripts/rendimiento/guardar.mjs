// Una persona agrega un pendiente y otra lo ve aparecer; después lo palomea.
//   node scripts/rendimiento/guardar.mjs [latencia] [tomas]
// visible = ya está en su lista; cede = la hoja empieza a irse y deja usar la pantalla; fuera = ya no
// se ve la hoja; otra = lo ve la otra persona. viajes y censos = de quien guarda, en los 5 s que
// siguen; viajesOtra = de la otra persona; sinDueno = los que la app hace a nombre propio.
// Los pendientes quedan en la base local.
import * as B from "./comun.mjs";

const [, , ms = "15", tomas = "5"] = process.argv;

/** Viajes de cada quien desde `inicio`. */
const deCadaQuien = (inicio, uno, otro) => {
  const todos = B.viajes(inicio);
  const suyos = B.viajes(inicio, Date.now(), uno.ip);
  const deOtra = B.viajes(inicio, Date.now(), otro.ip);
  return {
    viajes: suyos.total,
    censos: suyos.por.censo_del_dia ?? 0,
    viajesOtra: deOtra.total,
    sinDueno: todos.total - suyos.total - deOtra.total,
    errores: todos.errores,
  };
};

await B.correr(async (navegador) => {
  const [quien] = B.personas("residente");
  const uno = await B.sesion(navegador, quien);
  const otro = await B.sesion(navegador, "jefe");
  for (const s of [uno, otro]) {
    await s.page.goto("/censo");
    await B.dormir(4000);
    await B.cerrarAvisos(s.page);
  }
  await B.abrirPaciente(uno.page, 3);
  await B.dormir(2500);
  B.latencia(ms);
  const ficha = uno.page.locator("dialog[data-tarjeta-paciente][open]");
  const agregar = [];
  const palomear = [];
  for (let i = 0; i <= Number(tomas); i++) {
    const texto = `Medición ${Date.now() % 1e7}`;
    await ficha.getByRole("button", { name: "Agregar pendiente", exact: true }).click();
    const hoja = uno.page.getByRole("dialog", { name: "Agregar pendiente" });
    await hoja.getByRole("textbox", { name: "Pendiente" }).fill(texto);
    await B.dormir(300);
    const loVe = otro.page
      .waitForFunction((t) => document.body.innerText.includes(t), texto, {
        timeout: 15000,
        polling: 50,
      })
      .then(
        () => Date.now(),
        () => NaN,
      );
    await B.vigilarHoja(uno.page);
    const { inicio, ms: visible } = await B.desdeElToque(
      uno.page,
      async () => {
        await hoja.getByRole("button", { name: "Agregar", exact: true }).click();
      },
      (t) => document.querySelector("dialog[data-tarjeta-paciente]")?.innerText.includes(t),
      texto,
    );
    await hoja.waitFor({ state: "hidden" });
    const { cede, fuera } = await uno.page.evaluate(() => window.__hoja);
    const otra = (await loVe) - inicio;
    await B.dormir(Math.max(0, 5000 - (Date.now() - inicio)));
    if (i) agregar.push({ visible, cede, fuera, otra, ...deCadaQuien(inicio, uno, otro) });

    const casilla = ficha.locator(`[aria-label^="Resolver: "][aria-label*="${texto}"]`).first();
    await casilla.scrollIntoViewIfNeeded();
    const p = await B.desdeElToque(
      uno.page,
      () => casilla.click(),
      (t) =>
        ![...document.querySelectorAll("dialog[data-tarjeta-paciente] [aria-label]")].some(
          (e) =>
            e.getAttribute("aria-label").startsWith("Resolver: ") &&
            e.getAttribute("aria-label").includes(t),
        ),
      texto,
    );
    await B.dormir(5000);
    if (i) palomear.push({ visible: p.ms, ...deCadaQuien(p.inicio, uno, otro) });
  }
  const cuentas = ["viajes", "censos", "viajesOtra", "sinDueno", "errores"];
  console.log(
    `Agregar · ${ms} ms · ${B.resumen(agregar, ["visible", "cede", "fuera", "otra", ...cuentas])}`,
  );
  console.log(`Palomear · ${ms} ms · ${B.resumen(palomear, ["visible", ...cuentas])}`);
});
