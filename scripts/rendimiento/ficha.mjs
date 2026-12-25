// Abrir la ficha de un paciente desde el censo y pasar rápido por cinco pacientes seguidos.
//   node scripts/rendimiento/ficha.mjs [quien] [latencia] [tomas]
// tarjeta = se ve la ficha; todo = terminó su última lectura; tras = después del último cambio.
import * as B from "./comun.mjs";

const [, , pedido = "jefe", ms = "15", tomas = "5"] = process.argv;

await B.correr(async (navegador) => {
  const quien = pedido === "residente" ? B.personas("residente")[0] : pedido;
  const { page, pedidos } = await B.sesion(navegador, quien);
  await page.goto("/censo");
  await B.dormir(4000);
  await B.cerrarAvisos(page);
  B.latencia(ms);
  const cerrar = async () => {
    await page.keyboard.press("Escape");
    await B.dormir(900);
  };

  // Un paciente distinto cada vez: así ninguna toma es de una ficha ya leída.
  const una = [];
  for (let i = 0; i <= Number(tomas); i++) {
    const { inicio, ms: tarjeta } = await B.abrirPaciente(page, i);
    const suyas = await B.calma(pedidos, inicio);
    const fin = Math.max(inicio + tarjeta, ...suyas.map((p) => p.fin));
    const v = B.viajes(inicio, fin);
    if (i)
      una.push({
        tarjeta,
        todo: fin - inicio,
        acciones: suyas.length,
        viajes: v.total,
        cadena: v.cadena,
      });
    await cerrar();
  }
  console.log(
    `Ficha · ${ms} ms · ${B.resumen(una, ["tarjeta", "todo", "acciones", "viajes", "cadena"])}`,
  );

  const rapido = [];
  for (let i = 0; i < 4; i++) {
    const { inicio } = await B.abrirPaciente(page, 10 + i * 6);
    await B.dormir(400);
    let ultimo;
    for (let k = 0; k < 5; k++) {
      ultimo = Date.now();
      await page.keyboard.press("ArrowRight");
      await B.dormir(250);
    }
    const suyas = await B.calma(pedidos, inicio);
    const fin = Math.max(ultimo, ...suyas.map((p) => p.fin));
    if (i)
      rapido.push({ tras: fin - ultimo, acciones: suyas.length, viajes: B.viajes(inicio).total });
    await cerrar();
  }
  console.log(`Pasar por 5 · ${ms} ms · ${B.resumen(rapido, ["tras", "acciones", "viajes"])}`);
});
