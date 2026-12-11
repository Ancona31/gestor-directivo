import { expect, test, type Browser } from "@playwright/test";
import { abrirHospital, elegirNombre, escribirPin, sembrarHospital } from "./apoyo/entrada";
import {
  darPin,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sembrarPersonas,
  sembrarServicio,
} from "./apoyo/supabase";

// Cambio de turno detrás de la IP del hospital (tercera auditoría, B), con el servidor de verdad:
// 80 personas estrenan teléfono por la MISMA IP en unos minutos y 12 (15 %) se equivocan una vez
// antes de escribir bien su PIN. Todas entran: el freno por IP del servidor cuenta solo los fallos
// (nunca los «ok») con ventana deslizante, y los frenos de la base no castigan a nadie. Antes de la
// tercera auditoría el servidor respondía «Demasiados intentos» desde la entrada 61. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 390, height: 844 } });

const PERSONAS = Number(process.env.TURNO_PERSONAS ?? 80);
const EN_PARALELO = 8;

async function entrar(
  navegador: Browser,
  ip: string,
  hospital: string,
  nombre: string,
  busqueda: string,
  seEquivoca: boolean,
) {
  const contexto = await navegador.newContext({
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-forwarded-for": ip },
  });
  const page = await contexto.newPage();
  try {
    await abrirHospital(page, hospital);
    await elegirNombre(page, nombre, busqueda);
    if (seEquivoca) {
      await escribirPin(page, "975318");
      await expect(
        page.getByRole("alert").filter({ hasText: "Nombre o PIN incorrectos." }),
      ).toBeVisible();
      await escribirPin(page, "");
    }
    await escribirPin(page, PIN_DE_PRUEBA);
    await expect(page.getByRole("heading", { name: "Listo" })).toBeVisible({ timeout: 15_000 });
  } finally {
    await contexto.close();
  }
}

test("cambio de turno: 80 personas por la misma IP, 12 con un error, todas entran", async ({
  browser,
}) => {
  test.setTimeout(600_000);
  const s = await sembrarServicio();
  const unidad = psql(`select unidad_id from public.servicios where id = '${s.servicioId}'`);
  // Un apellido propio por persona («Relaa», «Relab», …): se busca por él (una cifra en la búsqueda
  // coincidiría también con el sufijo del servicio de prueba).
  const letra = (n: number) => String.fromCharCode(97 + n);
  const apellidos = Array.from(
    { length: PERSONAS },
    (_, i) => `Rel${letra(Math.floor(i / 26))}${letra(i % 26)}`,
  );
  const nombres = apellidos.map((a) => `${a} Turno ${s.residente}`);
  const ids = sembrarPersonas(
    unidad,
    s.servicioId,
    nombres.map((nombre) => ({ tipo: "residente" as const, nombre })),
  );
  for (const id of ids.values()) darPin(id, PIN_DE_PRUEBA);
  const hospital = sembrarHospital(s.servicioId);
  const ip = ipDePrueba();

  // De 8 en 8, como llegan al relevo; 3 de cada 20 (12 de 80, el 15 %) se equivocan una vez.
  const pendientes = nombres.map((nombre, i) => ({
    nombre,
    busqueda: apellidos[i],
    seEquivoca: i % 20 < 3,
  }));
  expect(pendientes.filter((p) => p.seEquivoca)).toHaveLength((PERSONAS / 20) * 3);
  const trabajadores = Array.from({ length: EN_PARALELO }, async () => {
    for (let p = pendientes.shift(); p; p = pendientes.shift())
      await entrar(browser, ip, hospital, p.nombre, p.busqueda, p.seEquivoca);
  });
  await Promise.all(trabajadores);

  expect(
    psql(`select count(distinct s.personal_declarado_id) from public.sesiones_dispositivo s
           where s.servicio_id = '${s.servicioId}' and s.origen = 'pin' and s.revocada_en is null`),
  ).toBe(String(PERSONAS));
  // Nadie quedó en pausa ni con el PIN apagado, y no hubo avisos de origen frenado.
  expect(
    psql(`select count(*) from privado.pin_fallos f join public.personal p on p.id = f.personal_id
           where p.servicio_id = '${s.servicioId}' and f.pausado_hasta is not null`),
  ).toBe("0");
  expect(
    psql(`select count(*) from public.notificaciones
           where servicio_id = '${s.servicioId}' and tipo = 'origen_frenado'`),
  ).toBe("0");
});
