/** La foto del acta valida y contesta igual para cualquier entrada: cliente de la sesión y datos planos. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";

const firmado = { data: { signedUrl: "https://almacen.test/x" }, error: null };
const clave = vi.hoisted(() => vi.fn());
vi.mock("@/lib/servidor/privilegiado/cliente", () => ({
  claveSecreta: () => "clave-secreta-de-prueba",
  clientePrivilegiado: clave,
}));
vi.mock("@/lib/servidor/privilegiado/archivos", () => ({
  confirmarArchivoSubido: async () => undefined,
}));

const { confirmarFotoActa, descartarFotoActa, prepararFotoActa, verFotoActa } =
  await import("./foto-acta");

const ACTA = "22222222-2222-4222-8222-222222222222";
const ARCHIVO = "33333333-3333-4333-8333-333333333333";
const lugar = { archivo_id: ARCHIVO, bucket: "evidencia", ruta: "a/otro/2026/12/x.jpg" };

function sesion(respuesta: { data?: unknown; error?: unknown }) {
  const rpc = vi.fn<(...datos: unknown[]) => Promise<{ data?: unknown; error?: unknown }>>(
    async () => ({
      data: null,
      error: null,
      ...respuesta,
    }),
  );
  const cliente = {
    schema: () => ({ rpc }),
    auth: { getClaims: async () => ({ data: { claims: { sub: "persona" } } }) },
  } as unknown as ClienteSupabase;
  return { cliente, rpc };
}

beforeEach(() => {
  clave.mockReset();
  clave.mockReturnValue({
    storage: {
      from: () => ({
        createSignedUploadUrl: async () => firmado,
        createSignedUrl: async () => firmado,
      }),
    },
  });
});

describe("foto del acta", () => {
  it("lo que no sirve se dice sin tocar la base ni la clave", async () => {
    const { cliente, rpc } = sesion({ data: lugar });
    expect(await prepararFotoActa(cliente, "otra", "image/jpeg", 10)).toEqual({
      ok: false,
      error: "Elige la foto.",
    });
    expect(await prepararFotoActa(cliente, ACTA, "image/jpeg", 1.5)).toMatchObject({ ok: false });
    expect(await prepararFotoActa(cliente, ACTA, "text/html", 10)).toMatchObject({ ok: false });
    expect(await confirmarFotoActa(cliente, ACTA, "x".repeat(201))).toMatchObject({ ok: false });
    expect(await verFotoActa(cliente, "otra")).toEqual({ ok: false, error: "Revisa los datos." });
    await descartarFotoActa(cliente, "otra", "ficha");
    expect(rpc).not.toHaveBeenCalled();
    expect(clave).not.toHaveBeenCalled();
  });

  it("reserva con la sesión, firma, y con su ficha se pone", async () => {
    const { cliente } = sesion({ data: lugar });
    const r = await prepararFotoActa(cliente, ACTA, "image/jpeg", 10);
    expect(r).toMatchObject({ ok: true, urlFirmada: "https://almacen.test/x" });
    const puesta = sesion({ data: { subida_en: "2026-12-27T18:00:00Z", por: "Ana Ficticia" } });
    expect(await confirmarFotoActa(puesta.cliente, ACTA, r.ok ? r.ficha : "")).toEqual({
      ok: true,
      subidaEn: "2026-12-27T18:00:00Z",
      por: "Ana Ficticia",
    });
  });

  it.each([
    ["42501", "Solo el moderador de la colegiada."],
    ["P0002", "Esa acta ya no está."],
    ["22023", "La foto va en JPG, PNG, WEBP o PDF, de hasta 20 MB."],
    ["XX000", "No se pudo subir la foto. Vuelve a intentarlo."],
  ])("si la base contesta %s, dice «%s» y no usa la clave", async (code, error) => {
    const { cliente } = sesion({ error: { code } });
    expect(await prepararFotoActa(cliente, ACTA, "image/jpeg", 10)).toEqual({
      ok: false,
      error,
      choque: null,
    });
    expect(clave).not.toHaveBeenCalled();
  });

  it("si otra persona ya puso otra, trae el choque", async () => {
    const detalle = { datos: [{ dato: "foto", ahora: "x", por: null, en: null }] };
    const { cliente } = sesion({
      error: { code: "PT409", hint: "dato_cambio", details: JSON.stringify(detalle) },
    });
    const r = await prepararFotoActa(cliente, ACTA, "image/jpeg", 10);
    expect(r).toMatchObject({ ok: false, choque: { tipo: "cambio" } });
  });

  it("ver: la dirección, o que esa acta no tiene foto", async () => {
    expect(await verFotoActa(sesion({ data: lugar }).cliente, ACTA)).toEqual({
      ok: true,
      url: "https://almacen.test/x",
    });
    expect(await verFotoActa(sesion({ error: { code: "P0002" } }).cliente, ACTA)).toEqual({
      ok: false,
      error: "Esa acta no tiene foto.",
    });
    expect(await verFotoActa(sesion({ error: { code: "42501" } }).cliente, ACTA)).toEqual({
      ok: false,
      error: "Solo el moderador de la colegiada.",
    });
  });
});
