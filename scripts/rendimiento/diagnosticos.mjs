// Buscar un diagnóstico y un procedimiento en «Solicitar cirugía», tecleando a ritmo normal.
//   node scripts/rendimiento/diagnosticos.mjs [latencia] [tomas]
// tras = de la última tecla a la última respuesta.
import * as B from "./comun.mjs";

const [, , ms = "80", tomas = "5"] = process.argv;

await B.correr(async (navegador) => {
  const { page, pedidos } = await B.sesion(navegador, "jefe");
  await page.goto("/quirofano/solicitar");
  await B.dormir(3000);
  await B.cerrarAvisos(page);
  B.latencia(ms);
  for (const [catalogo, texto] of [
    ["cie10", "fractura de humero"],
    ["cie9", "rafi de femur"],
  ]) {
    const medidas = [];
    const campo = page.locator(`[data-buscador-cie="${catalogo}"] input[role=combobox]`).first();
    for (let i = 0; i <= Number(tomas); i++) {
      await campo.fill("");
      await B.dormir(500);
      const inicio = Date.now();
      await campo.click();
      await campo.pressSequentially(texto, { delay: 150 });
      const ultima = Date.now();
      await B.dormir(400);
      await B.calma(pedidos, inicio, 700);
      const v = B.viajes(inicio);
      const fin = Math.max(
        ultima,
        ...v.lista.filter((x) => /cie|buscar/i.test(x.ruta)).map((x) => x.fin),
      );
      const busquedas = v.lista.filter((x) => /cie|buscar/i.test(x.ruta)).length;
      if (i) medidas.push({ tras: fin - ultima, busquedas, viajes: v.total });
    }
    console.log(`«${texto}» · ${ms} ms · ${B.resumen(medidas, ["tras", "busquedas", "viajes"])}`);
  }
});
