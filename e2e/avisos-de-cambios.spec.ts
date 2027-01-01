import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { nssFicticio } from "./apoyo/censo";
import { clienteJefe } from "./apoyo/mi-servicio-bloques";
import { dispositivoDe, haySupabase, motivoSinSupabase, sembrarJefatura } from "./apoyo/supabase";

/**
 * Fase 3 · El aviso de que hay cambios (1550) con Realtime de verdad: sale al confirmar un guardado, le
 * llega a quien le toca y a nadie más, y desde un navegador no se puede mandar. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 90_000 });

type Cliente = Awaited<ReturnType<typeof dispositivoDe>>;
interface Aviso {
  tx: string;
  por?: string;
  completa: boolean;
  cambios: { clase: string; sujeto?: string }[];
}

/** Los canales que la base le da a esa sesión. */
async function canalesDe(c: Cliente): Promise<string[]> {
  const { data, error } = await c.schema("app").rpc("cambios_de_la_sesion" as never);
  if (error) throw new Error(`cambios_de_la_sesion: ${error.message}`);
  return (data as { canales: string[] }).canales;
}

/** Pide oír un canal: contesta con qué estado quedó y lo que le vaya llegando. */
async function oir(c: Cliente, canal: string) {
  await c.realtime.setAuth();
  const avisos: Aviso[] = [];
  const suyo = c.channel(canal, { config: { private: true } });
  suyo.on("broadcast", { event: "cambios" }, (m) => avisos.push(m.payload as Aviso));
  const estado = await new Promise<string>((listo) =>
    suyo.subscribe((e) => e !== "CLOSED" && listo(e)),
  );
  return { avisos, estado, suyo };
}

async function ingresar(c: Cliente, nombre: string) {
  const { data, error } = await c.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: nombre,
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1M1980OR",
    p_diagnostico_cie10: "S82.6",
    p_diagnostico_texto: "Fractura de tobillo, Weber B",
    p_lado: "izquierdo",
    p_cama: "301",
    p_requiere_protocolo: false,
    p_comorbilidades: [],
    p_sin_alergias_conocidas: true,
    p_anticoagulante: false,
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  return (data as { estancia_id: string }).estancia_id;
}

test("el aviso le llega al servicio, sin datos del paciente; al de otro hospital no, ni puede oírlo", async () => {
  const [uno, dos] = [await sembrarJefatura(), await sembrarJefatura()];
  const residente = await dispositivoDe(uno.servicioId, uno.residente);
  const vecina = await dispositivoDe(dos.servicioId, dos.residente);
  const jefe = await clienteJefe(uno);
  const canal = `cambios:servicio:${uno.servicioId}`;

  // Cada quien recibe de la base sus canales: su servicio, su hospital y lo suyo.
  const delJefe = await canalesDe(jefe);
  expect(delJefe).toContain(canal);
  expect(delJefe.map((x) => x.split(":")[1]).sort()).toEqual(["hospital", "persona", "servicio"]);
  const deLaVecina = await canalesDe(vecina);
  expect(deLaVecina.filter((x) => delJefe.includes(x))).toEqual([]);

  for (const x of delJefe) expect((await oir(jefe, x)).estado, x).toBe("SUBSCRIBED");
  for (const x of delJefe) {
    const ajeno = await oir(vecina, x);
    expect(ajeno.estado, x).toBe("CHANNEL_ERROR");
    // Sin soltarlo, lo vuelve a pedir; Realtime tarda 5 s en rechazar cada uno, en fila.
    await vecina.removeChannel(ajeno.suyo);
  }
  const suyos = await oir(vecina, `cambios:servicio:${dos.servicioId}`);
  expect(suyos.estado).toBe("SUBSCRIBED");

  const escucha = await oir(residente, canal);
  expect(escucha.estado).toBe("SUBSCRIBED");
  const nombre = `Manuel Prueba ${randomUUID().slice(0, 4)}`;
  const estancia = await ingresar(jefe, nombre);
  await expect.poll(() => escucha.avisos.length, { timeout: 5_000 }).toBeGreaterThan(0);
  const aviso = escucha.avisos[0];
  expect(aviso.cambios).toContainEqual(
    expect.objectContaining({ clase: "paciente", sujeto: estancia }),
  );
  expect(aviso.por, "quién lo hizo").toBeTruthy();
  expect(aviso.tx).toMatch(/^\d+$/);
  expect(JSON.stringify(escucha.avisos)).not.toContain(nombre);

  // Un guardado, un aviso; y nada a la vecina, que sí oye lo suyo.
  expect(new Set(escucha.avisos.map((a) => a.tx)).size).toBe(escucha.avisos.length);
  await ingresar(vecina, "Rosa Prueba Canul");
  await expect.poll(() => suyos.avisos.length, { timeout: 5_000 }).toBeGreaterThan(0);
  expect(JSON.stringify(suyos.avisos)).not.toContain(estancia);
  for (const c of [residente, vecina, jefe]) await c.removeAllChannels();
});

test("desde un navegador no se puede mandar un aviso", async () => {
  const j = await sembrarJefatura();
  const canal = `cambios:servicio:${j.servicioId}`;
  const escucha = await oir(await dispositivoDe(j.servicioId, j.residente), canal);
  const jefe = await clienteJefe(j);
  const quienManda = await oir(jefe, canal);
  await quienManda.suyo.send({ type: "broadcast", event: "cambios", payload: { tx: "1" } });
  // El de verdad sí llega, y antes que él no llegó ningún otro.
  await ingresar(jefe, "Manuel Prueba Dzul");
  await expect.poll(() => escucha.avisos.length, { timeout: 5_000 }).toBeGreaterThan(0);
  expect(escucha.avisos.filter((a) => a.tx === "1")).toEqual([]);
});
