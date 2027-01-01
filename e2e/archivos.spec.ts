import { createHash, randomBytes, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { prepararSubidaAdjunto } from "../src/lib/servidor/adjuntos";
import { confirmarSubida, urlDeLectura } from "../src/lib/servidor/archivos";
import { nssFicticio } from "./apoyo/censo";
import {
  clienteAnonimo,
  clienteDePruebas,
  dispositivoDe,
  haySupabase,
  motivoSinSupabase,
  psql,
  sembrarServicio,
} from "./apoyo/supabase";

// Archivos contra el Storage REAL del Supabase local (F0-14, migración 0018): subida directa con
// URL firmada, confirmación con SHA-256, lectura firmada que caduca, y que otro servicio, un
// anónimo o un borrado no lleguen al objeto. No usa el navegador: prueba las funciones de
// servidor con la sesión del dispositivo, que es lo que hará cada pantalla.
test.skip(!haySupabase, motivoSinSupabase);

/** Un internamiento para colgarle los archivos. */
async function ingresar(c: Awaited<ReturnType<typeof dispositivoDe>>): Promise<string> {
  const { data, error } = await c.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: randomUUID(),
    p_nombre_completo: "Paciente Ficticio De Archivos",
    p_via_ingreso: "urgencias",
    p_nss: nssFicticio(),
    p_agregado: "1F1980OR",
    p_diagnostico_cie10: "T14.2",
    p_diagnostico_texto: "Fractura de prueba",
  } as never);
  if (error) throw new Error(`ingreso: ${error.message}`);
  return (data as { estancia_id: string }).estancia_id;
}

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

test("subir una foto, confirmarla y leerla solo desde su servicio", async () => {
  test.setTimeout(60_000);
  const a = await sembrarServicio();
  const b = await sembrarServicio();
  const residenteA = await dispositivoDe(a.servicioId, a.residente);
  const otroDeA = await dispositivoDe(a.servicioId);
  const residenteB = await dispositivoDe(b.servicioId, b.residente);
  const anonimo = clienteAnonimo();

  // (El contenido no tiene que ser un JPEG real: Storage solo revisa el tipo declarado.)
  const foto = new Uint8Array(randomBytes(4096));
  const subida = await prepararSubidaAdjunto(residenteA, await ingresar(residenteA), {
    tipo: "estudio",
    modalidad: "rx",
    mime: "image/jpeg",
    bytes: foto.byteLength,
  });
  expect(subida.bucket).toBe("evidencia");
  expect(subida.ruta.startsWith(`${a.servicioId}/estudio/`)).toBe(true);

  // Nadie más firma una subida a esa ruta, ni a una inventada
  const ajena = await residenteB.storage.from("evidencia").createSignedUploadUrl(subida.ruta);
  expect(ajena.error).not.toBeNull();
  const mismaUnidad = await otroDeA.storage.from("evidencia").createSignedUploadUrl(subida.ruta);
  expect(mismaUnidad.error).not.toBeNull();
  const inventada = await residenteA.storage
    .from("evidencia")
    .createSignedUploadUrl(`${a.servicioId}/estudio/2026/11/inventada.jpg`);
  expect(inventada.error).not.toBeNull();

  // Subida directa a Storage con el token
  const subido = await residenteA.storage
    .from(subida.bucket)
    .uploadToSignedUrl(subida.ruta, subida.token, foto, {
      contentType: "image/jpeg",
      cacheControl: "0",
    });
  expect(subido.error).toBeNull();
  // Sin reemplazo: el mismo token no sube otra vez
  const otraVez = await residenteA.storage
    .from(subida.bucket)
    .uploadToSignedUrl(subida.ruta, subida.token, new Uint8Array(randomBytes(4096)), {
      contentType: "image/jpeg",
    });
  expect(otraVez.error).not.toBeNull();

  // Confirmar: solo quien la reservó; el hash lo calcula el servidor
  await expect(confirmarSubida(residenteB, subida.archivoId)).rejects.toThrow();
  const confirmado = await confirmarSubida(residenteA, subida.archivoId);
  expect(confirmado.sha256).toBe(`\\x${sha256(foto)}`);
  expect(confirmado.subido_en).not.toBeNull();

  // Lectura con URL firmada corta: devuelve exactamente lo subido
  const lectura = await urlDeLectura(otroDeA, subida.archivoId, { segundos: 10 });
  const respuesta = await fetch(lectura.url);
  expect(respuesta.status).toBe(200);
  expect(sha256(new Uint8Array(await respuesta.arrayBuffer()))).toBe(sha256(foto));

  // Ninguna sesión lee de Storage ni firma, tampoco la que lo subió: solo el servidor
  for (const quien of [residenteA, otroDeA]) {
    const bucket = quien.storage.from("evidencia");
    expect((await bucket.download(subida.ruta)).error).not.toBeNull();
    expect((await bucket.createSignedUrl(subida.ruta, 60)).error).not.toBeNull();
    const varias = await bucket.createSignedUrls([subida.ruta], 60);
    expect(varias.error ?? varias.data?.[0]?.error).toBeTruthy();
    expect((await bucket.list(`${a.servicioId}/estudio`)).data ?? []).toEqual([]);
  }

  // Otro servicio y anónimo: ni URL firmada ni descarga
  await expect(urlDeLectura(residenteB, subida.archivoId)).rejects.toThrow();
  expect((await residenteB.storage.from("evidencia").download(subida.ruta)).error).not.toBeNull();
  expect(
    (await residenteB.storage.from("evidencia").createSignedUrl(subida.ruta, 60)).error,
  ).not.toBeNull();
  expect((await anonimo.storage.from("evidencia").download(subida.ruta)).error).not.toBeNull();
  expect(anonimo.storage.from("evidencia").getPublicUrl(subida.ruta).data.publicUrl).toBeTruthy();
  const publica = await fetch(
    anonimo.storage.from("evidencia").getPublicUrl(subida.ruta).data.publicUrl,
  );
  expect(publica.status).not.toBe(200);
  expect((await anonimo.from("archivos").select("id")).data ?? []).toHaveLength(0);

  // Sin borrado desde la app: remove no quita nada
  await residenteA.storage.from("evidencia").remove([subida.ruta]);
  const sigue = await urlDeLectura(residenteA, subida.archivoId);
  expect((await fetch(sigue.url)).status).toBe(200);

  // La URL firmada caduca
  await new Promise((r) => setTimeout(r, 12_000));
  expect((await fetch(lectura.url)).status).not.toBe(200);
});

test("lo subido distinto de lo reservado no se confirma; tamaño y formato se validan", async () => {
  const a = await sembrarServicio();
  const residente = await dispositivoDe(a.servicioId, a.residente);

  const estancia = await ingresar(residente);

  await expect(
    prepararSubidaAdjunto(residente, estancia, {
      tipo: "documento",
      titulo: "Hoja",
      mime: "application/pdf",
      bytes: 11 * 1024 * 1024,
    }),
  ).rejects.toThrow(/MB/);
  await expect(
    prepararSubidaAdjunto(residente, estancia, {
      tipo: "estudio",
      modalidad: "rx",
      mime: "application/pdf" as never,
      bytes: 100,
    }),
  ).rejects.toThrow(/Formato/);
  // La reserva general es interna (1541)
  const general = await residente
    .schema("app")
    .rpc("fn_reservar_archivo", { p_tipo: "otro", p_mime: "application/pdf", p_bytes: 100 });
  expect(general.error?.code).toBe("42501");

  const subida = await prepararSubidaAdjunto(residente, estancia, {
    tipo: "documento",
    titulo: "Hoja",
    mime: "application/pdf",
    bytes: 100,
  });
  const subido = await residente.storage
    .from(subida.bucket)
    .uploadToSignedUrl(subida.ruta, subida.token, new Uint8Array(randomBytes(200)), {
      contentType: "application/pdf",
    });
  expect(subido.error).toBeNull();
  await expect(confirmarSubida(residente, subida.archivoId)).rejects.toThrow(/no coincide/);
  // Lo que no es lo reservado no se queda en Storage
  const queda = await clienteDePruebas().storage.from(subida.bucket).download(subida.ruta);
  expect(queda.error).not.toBeNull();
  // Pendiente: no se puede abrir
  await expect(urlDeLectura(residente, subida.archivoId)).rejects.toThrow();
});

test("lo que se subió y nadie confirmó a tiempo se borra con la siguiente foto del servicio", async () => {
  const a = await sembrarServicio();
  const vecino = await sembrarServicio();
  const bd = clienteDePruebas();
  const subir = async (servicio: typeof a) => {
    const c = await dispositivoDe(servicio.servicioId, servicio.residente);
    const estancia = await ingresar(c);
    const foto = new Uint8Array(randomBytes(64));
    const una = async () => {
      const r = await prepararSubidaAdjunto(c, estancia, {
        tipo: "estudio",
        modalidad: "rx",
        mime: "image/jpeg",
        bytes: foto.byteLength,
      });
      const { error } = await c.storage
        .from(r.bucket)
        .uploadToSignedUrl(r.ruta, r.token, foto, { contentType: "image/jpeg" });
      expect(error).toBeNull();
      return r;
    };
    return { c, una };
  };
  const existe = async (r: { bucket: string; ruta: string }) =>
    (await bd.storage.from(r.bucket).download(r.ruta)).error === null;

  const propio = await subir(a);
  const ajeno = await subir(vecino);
  const vieja = await propio.una();
  const reciente = await propio.una();
  const deLaVecina = await ajeno.una();
  for (const r of [vieja, deLaVecina])
    psql(
      `set session_replication_role = replica;
       update public.archivos set creado_en = now() - interval '26 hours' where id = '${r.archivoId}'`,
    );

  await expect(confirmarSubida(propio.c, vieja.archivoId)).rejects.toThrow(/venció/);
  await confirmarSubida(propio.c, (await propio.una()).archivoId);
  expect(await existe(vieja)).toBe(false);
  expect(await existe(reciente)).toBe(true);
  expect(await existe(deLaVecina)).toBe(true);
});
