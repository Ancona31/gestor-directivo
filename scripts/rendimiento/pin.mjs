// Desbloquear con el PIN y llegar a Hoy, en un iPhone simulado.
//   node scripts/rendimiento/pin.mjs [latencia] [tomas]
// armados = cuántas veces se pidió la pantalla de Hoy (debe ser 1).
import * as B from "./comun.mjs";

const [, , ms = "15", tomas = "5"] = process.argv;

await B.correr(async (navegador) => {
  const { PIN_DE_PRUEBA } = await B.apoyo();
  const [quien] = B.personas("residente");
  const { page, pedidos } = await B.sesion(navegador, quien, "iphone");
  B.latencia(ms);
  const medidas = [];
  for (let i = 0; i <= Number(tomas); i++) {
    B.psql(`update privado.actividad_sesiones set bloqueada_en = clock_timestamp()
             where sesion_id in (select d.id from sesiones_dispositivo d
                                   join personal p on p.id = d.personal_declarado_id
                                  where p.nombre_completo = '${quien}' and d.revocada_en is null)`);
    await page.goto("/hoy");
    await page.waitForURL(/desbloquear/);
    await B.dormir(1500);
    const usarPin = page.getByRole("button", { name: "Usar mi PIN" });
    if (await usarPin.count()) await usarPin.click();
    const campo = page.getByLabel(/PIN/).first();
    await campo.fill(PIN_DE_PRUEBA.slice(0, -1));
    await B.dormir(300);
    const inicio = Date.now();
    await campo.fill(PIN_DE_PRUEBA);
    await page.waitForFunction(
      () =>
        location.pathname === "/hoy" &&
        ![...document.querySelectorAll("[aria-busy=true]")].some(
          (e) => e.getClientRects().length,
        ) &&
        document.querySelector("#contenido, main")?.innerText.length > 250,
      null,
      { polling: "raf" },
    );
    const util = Date.now() - inicio;
    await B.dormir(3500);
    const armados = pedidos.filter(
      (p) => p.inicio >= inicio && p.ruta === "/hoy" && ["pantalla", "document"].includes(p.tipo),
    ).length;
    if (i) medidas.push({ util, viajes: B.viajes(inicio).total, armados });
  }
  console.log(`PIN a Hoy · ${ms} ms · ${B.resumen(medidas, ["util", "viajes", "armados"])}`);
});
