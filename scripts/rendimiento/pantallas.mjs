// Cuánto tarda en verse cada pantalla al tocarla dentro de la app (no al recargar).
//   node scripts/rendimiento/pantallas.mjs [quien] [latencias] [tomas] [equipo]
//   quien: jefe (por omisión), residente, o un nombre completo · latencias: 15,80 · tomas: 5
// «primera» = nunca vista en esta sesión; «util» = la mediana de las siguientes (ya vista).
import * as B from "./comun.mjs";

const [, , pedido = "jefe", latencias = "15,80", tomas = "5", equipo = "computadora"] =
  process.argv;

/** 0 = otra ruta; 1 = hay algo cargando; 2 = contenido a la vista. */
const listo = (ruta) => {
  const seVe = (e) => e.getClientRects().length > 0 && e.checkVisibility();
  if (location.pathname !== ruta) return false;
  if ([...document.querySelectorAll("[aria-busy=true]")].some(seVe)) return false;
  return [...document.querySelectorAll("#contenido, main")].some(
    (m) => seVe(m) && m.innerText.length > 150,
  );
};

await B.correr(async (navegador) => {
  const quien = pedido === "residente" ? B.personas("residente")[0] : pedido;
  const rutas = ["/censo", "/hoy", "/hoy/pase"].concat(
    quien === "jefe" ? ["/hoy/pendientes", "/quirofano", "/quirofano/colegiada"] : ["/pendientes"],
  );
  for (const ms of latencias.split(",")) {
    B.latencia(0);
    const { page, ctx } = await B.sesion(navegador, quien, equipo);
    await page.goto("/mas");
    await B.dormir(3000);
    await B.cerrarAvisos(page);
    B.latencia(ms);
    const vistas = Object.fromEntries(rutas.map((r) => [r, []]));
    for (let i = 0; i <= Number(tomas); i++)
      for (const ruta of rutas) {
        const enlace = page.locator(`a[href="${ruta}"]`).filter({ visible: true }).first();
        const hay = (await enlace.count()) > 0;
        // Sin enlace a la vista se navega con el enrutador: es lo mismo que hace el enlace.
        const tocar = hay
          ? () => enlace.click({ noWaitAfter: true })
          : () =>
              page.evaluate((r) => {
                window.__toque = Date.now();
                window.next.router.push(r);
              }, ruta);
        const { inicio, ms: util } = await B.desdeElToque(page, tocar, listo, ruta);
        const antes = B.viajes(inicio, inicio + (util || 0));
        await B.dormir(1500 + Number(ms) * 20);
        const todos = B.viajes(inicio);
        const error = await page.evaluate(() =>
          /No se pudieron leer|No se pudo cargar/.test(document.body.innerText),
        );
        vistas[ruta].push({
          util,
          antes: antes.total,
          cadena: antes.cadena,
          viajes: todos.total,
          kb: todos.kb,
          error,
        });
      }
    for (const ruta of rutas) {
      const [primera, ...resto] = vistas[ruta];
      const mal = vistas[ruta].some((v) => v.error) ? " · ¡PANTALLA EN ERROR, NO USAR!" : "";
      console.log(
        `${ruta} · ${equipo} · ${ms} ms · primera ${primera.util} (${primera.viajes} viajes, cadena ${primera.cadena}) · ` +
          B.resumen(resto, ["util", "antes", "cadena", "viajes", "kb"]) +
          mal,
      );
    }
    await ctx.close();
  }
});
