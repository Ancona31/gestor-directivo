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

// Cambio de turno detrás de la IP del hospital (tercera y cuarta auditoría), con el servidor de
// verdad: 150 personas estrenan teléfono por la MISMA IP en unos minutos y 25 se equivocan una vez
// antes de escribir bien su PIN. Todas entran a la segunda, sin esperas: el freno por IP del
// servidor cuenta solo los fallos comprobados, con ventana deslizante, y el de la base deja dos
// intentos inmediatos a cada persona aun en una red barrida. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 390, height: 844 } });

const PERSONAS = Number(process.env.TURNO_PERSONAS ?? 150);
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

test("cambio de turno: 150 personas por la misma IP, 25 con un error de dedo, todas entran a la segunda", async ({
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

  // De 8 en 8, como llegan al relevo; una de cada 6 (25 de 150, el 17 %) se equivoca una vez.
  const pendientes = nombres.map((nombre, i) => ({
    nombre,
    busqueda: apellidos[i],
    seEquivoca: i % 6 === 3,
  }));
  expect(pendientes.filter((p) => p.seEquivoca)).toHaveLength(Math.floor((PERSONAS + 2) / 6));
  const trabajadores = Array.from({ length: EN_PARALELO }, async () => {
    for (let p = pendientes.shift(); p; p = pendientes.shift())
      await entrar(browser, ip, hospital, p.nombre, p.busqueda, p.seEquivoca);
  });
  await Promise.all(trabajadores);

  expect(
    psql(`select count(distinct s.personal_declarado_id) from public.sesiones_dispositivo s
           where s.servicio_id = '${s.servicioId}' and s.origen = 'pin' and s.revocada_en is null`),
  ).toBe(String(PERSONAS));
  // Nadie quedó en pausa ni con el PIN apagado. 25 errores desde una red la «barren» (desde ahí ya
  // no cuentan para pausar a nadie): la jefatura recibe a lo más un aviso, y nadie espera.
  expect(
    psql(`select count(*) from privado.pin_fallos f join public.personal p on p.id = f.personal_id
           where p.servicio_id = '${s.servicioId}' and f.pausado_hasta is not null`),
  ).toBe("0");
  expect(
    Number(
      psql(`select count(*) from public.notificaciones
             where servicio_id = '${s.servicioId}' and tipo = 'origen_frenado'`),
    ),
  ).toBeLessThanOrEqual(1);
});
