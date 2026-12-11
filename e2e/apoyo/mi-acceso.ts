import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import sharp from "sharp";
import { escribirPin } from "./entrada";
import { psql } from "./supabase";

/**
 * Apoyo de «Mi acceso», la foto del primer ingreso y la transición (0806, 0808, 0809). Solo datos
 * ficticios: la foto es una imagen GENERADA (degradado con círculos), nunca la de una persona.
 */

function uuid(valor: string): string {
  if (!/^[0-9a-f-]{36}$/.test(valor)) throw new Error("id inválido");
  return valor;
}

/** Imagen generada de 480 × 600 (PNG): un degradado con dos círculos, sin nada de nadie. */
export async function imagenGenerada(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="600">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#7fb3e6"/><stop offset="1" stop-color="#2f5f8f"/></linearGradient></defs>
    <rect width="480" height="600" fill="url(#g)"/>
    <circle cx="240" cy="250" r="120" fill="#f2c9a0"/>
    <circle cx="240" cy="560" r="200" fill="#3a6ea5"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/**
 * Deja una foto vigente a la persona sin pasar por la pantalla (para pruebas que no tratan de la
 * foto: un residente sin foto vuelve a «Tu foto»). El objeto no existe en Storage: el avatar cae a
 * iniciales.
 */
export function darFoto(personaId: string) {
  const id = uuid(personaId);
  psql(`insert into public.fotos_perfil (unidad_id, servicio_id, personal_id, ruta, bytes,
                                         creado_por_sesion, confirmada_en)
        select p.unidad_id, p.servicio_id, p.id,
               p.unidad_id || '/' || p.servicio_id || '/' || p.id || '/${randomUUID()}.webp', 1000,
               '${randomUUID()}', now()
          from public.personal p where p.id = '${id}'`);
}

/** En «Tu foto»: «Elegir de mis fotos» con la imagen generada, hasta «Encuadra tu cara». */
export async function elegirFotoGenerada(page: Page) {
  const selector = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Elegir de mis fotos" }).click();
  await (
    await selector
  ).setFiles({ name: "generada.png", mimeType: "image/png", buffer: await imagenGenerada() });
  await expect(page.getByRole("heading", { name: "Encuadra tu cara" })).toBeVisible();
}

/** Crea el PIN de 6 en el flujo de dos pasos (se envía solo al sexto número). */
export async function crearPin(page: Page, pin: string) {
  await expect(page.locator("label", { hasText: /^PIN nuevo$/ })).toBeVisible();
  // Si la pantalla aún no termina de hidratarse, lo escrito no llega: se vuelve a escribir.
  await expect(async () => {
    await escribirPin(page, "");
    await escribirPin(page, pin);
    await expect(page.locator("label", { hasText: /^Escríbelo otra vez$/ })).toBeVisible({
      timeout: 2_000,
    });
  }).toPass({ timeout: 15_000 });
  await escribirPin(page, pin);
}

/** Las sesiones con nombre de una persona: «origen:recordado:abierta:migrada», por antigüedad. */
export function sesionesDe(personaId: string): string[] {
  return psql(`select origen || ':' || recordado || ':' || (revocada_en is null) || ':' || (migrada_en is not null)
                 from public.sesiones_dispositivo
                where personal_declarado_id = '${uuid(personaId)}' and nombre_fijo
                order by creado_en`)
    .split("\n")
    .filter(Boolean);
}

/** «8 ene»: el día en que se apagan los enlaces del servicio, como lo escribe la pantalla. */
export function enlacesHastaCorto(servicioId: string): string {
  return psql(`select extract(day from enlaces_hasta)::int || ' ' ||
                      (array['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'])[extract(month from enlaces_hasta)::int]
                 from privado.transicion_acceso where servicio_id = '${uuid(servicioId)}'`);
}

/**
 * Empieza hoy el plazo de 30 días de los enlaces del servicio, como lo hace la base con la primera
 * entrada con código o PIN (0823).
 */
export function iniciarPlazo(servicioId: string) {
  psql(`update privado.transicion_acceso
           set plazo_desde = now(), enlaces_hasta = app.hoy_del_servicio(servicio_id) + 30
         where servicio_id = '${uuid(servicioId)}'`);
}

/** Termina la transición del servicio hoy (sus enlaces personales se apagan). */
export function terminarTransicion(servicioId: string) {
  psql(`update privado.transicion_acceso
           set plazo_desde = now() - interval '30 days', enlaces_hasta = app.hoy_del_servicio(servicio_id)
         where servicio_id = '${uuid(servicioId)}'`);
}
