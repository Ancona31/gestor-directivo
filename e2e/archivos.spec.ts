import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { confirmarSubida, prepararSubida, urlDeLectura } from "../src/lib/servidor/archivos";
import {
  clienteAnonimo,
  dispositivoDe,
  haySupabase,
  motivoSinSupabase,
  sembrarServicio,
} from "./apoyo/supabase";

// Archivos contra el Storage REAL del Supabase local (F0-14, migración 0018): subida directa con
// URL firmada, confirmación con SHA-256, lectura firmada que caduca, y que otro servicio, un
// anónimo o un borrado no lleguen al objeto. No usa el navegador: prueba las funciones de
// servidor con la sesión del dispositivo, que es lo que hará cada pantalla.
test.skip(!haySupabase, motivoSinSupabase);

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

test("subir una cartilla, confirmarla y leerla solo desde su servicio", async () => {
  test.setTimeout(60_000);
  const a = await sembrarServicio();
  const b = await sembrarServicio();
  const residenteA = await dispositivoDe(a.servicioId, a.residente);
  const otroDeA = await dispositivoDe(a.servicioId);
  const residenteB = await dispositivoDe(b.servicioId, b.residente);
  const anonimo = clienteAnonimo();

  // (El contenido no tiene que ser un JPEG real: Storage solo revisa el tipo declarado.)
  const foto = new Uint8Array(randomBytes(4096));
  const subida = await prepararSubida(residenteA, {
    tipo: "cartilla",
    mime: "image/jpeg",
    bytes: foto.byteLength,
  });
  expect(subida.bucket).toBe("temporal");
  expect(subida.ruta.startsWith(`${a.servicioId}/cartilla/`)).toBe(true);

  // Nadie más firma una subida a esa ruta, ni a una inventada
  const ajena = await residenteB.storage.from("temporal").createSignedUploadUrl(subida.ruta);
  expect(ajena.error).not.toBeNull();
  const mismaUnidad = await otroDeA.storage.from("temporal").createSignedUploadUrl(subida.ruta);
  expect(mismaUnidad.error).not.toBeNull();
  const inventada = await residenteA.storage
    .from("temporal")
    .createSignedUploadUrl(`${a.servicioId}/cartilla/2026/11/inventada.jpg`);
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
    const bucket = quien.storage.from("temporal");
    expect((await bucket.download(subida.ruta)).error).not.toBeNull();
    expect((await bucket.createSignedUrl(subida.ruta, 60)).error).not.toBeNull();
    const varias = await bucket.createSignedUrls([subida.ruta], 60);
    expect(varias.error ?? varias.data?.[0]?.error).toBeTruthy();
    expect((await bucket.list(`${a.servicioId}/cartilla`)).data ?? []).toEqual([]);
  }

  // Otro servicio y anónimo: ni URL firmada ni descarga
  await expect(urlDeLectura(residenteB, subida.archivoId)).rejects.toThrow();
  expect((await residenteB.storage.from("temporal").download(subida.ruta)).error).not.toBeNull();
  expect(
    (await residenteB.storage.from("temporal").createSignedUrl(subida.ruta, 60)).error,
  ).not.toBeNull();
  expect((await anonimo.storage.from("temporal").download(subida.ruta)).error).not.toBeNull();
  expect(anonimo.storage.from("temporal").getPublicUrl(subida.ruta).data.publicUrl).toBeTruthy();
  const publica = await fetch(
    anonimo.storage.from("temporal").getPublicUrl(subida.ruta).data.publicUrl,
  );
  expect(publica.status).not.toBe(200);
  expect((await anonimo.from("archivos").select("id")).data ?? []).toHaveLength(0);

  // Sin borrado desde la app: remove no quita nada
  await residenteA.storage.from("temporal").remove([subida.ruta]);
  const sigue = await urlDeLectura(residenteA, subida.archivoId);
  expect((await fetch(sigue.url)).status).toBe(200);

  // La URL firmada caduca
  await new Promise((r) => setTimeout(r, 12_000));
  expect((await fetch(lectura.url)).status).not.toBe(200);
});

test("lo subido distinto de lo reservado no se confirma; tamaño y formato se validan", async () => {
  const a = await sembrarServicio();
  const residente = await dispositivoDe(a.servicioId, a.residente);

  await expect(
    prepararSubida(residente, { tipo: "cartilla", mime: "image/jpeg", bytes: 11 * 1024 * 1024 }),
  ).rejects.toThrow(/MB/);
  await expect(
    prepararSubida(residente, { tipo: "cartilla", mime: "application/pdf", bytes: 100 }),
  ).rejects.toThrow(/Formato/);
  await expect(
    prepararSubida(residente, { tipo: "pdf_snapshot", mime: "application/pdf", bytes: 100 }),
  ).rejects.toThrow(/permiso/);

  const subida = await prepararSubida(residente, {
    tipo: "otro",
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
  // Pendiente: no se puede abrir
  await expect(urlDeLectura(residente, subida.archivoId)).rejects.toThrow();
});
