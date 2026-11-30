import type { BrowserContext } from "@playwright/test";
import { psql } from "./supabase";

/** El jefe de la semilla entra con su cuenta (se le pone una contraseña de prueba). */
export async function entrarJefeSemilla(ctx: BrowserContext, servicio: string) {
  const correo = psql(
    `select u.email from auth.users u join public.personal p on p.auth_user_id = u.id
      where p.servicio_id = '${servicio}' and p.tipo = 'jefe' limit 1`,
  );
  const contrasena = "Prueba-acabado-visual";
  // La semilla crea la cuenta sin contraseña ni los campos que Auth espera: se completan aquí
  // (solo en la base local; contraseña de prueba).
  psql(`update auth.users set
          instance_id = '00000000-0000-0000-0000-000000000000', aud = 'authenticated',
          role = 'authenticated', email_confirmed_at = coalesce(email_confirmed_at, now()),
          encrypted_password = extensions.crypt('${contrasena}', extensions.gen_salt('bf')),
          confirmation_token = coalesce(confirmation_token, ''),
          recovery_token = coalesce(recovery_token, ''),
          email_change_token_new = coalesce(email_change_token_new, ''),
          email_change = coalesce(email_change, ''),
          raw_app_meta_data = coalesce(raw_app_meta_data, '{"provider":"email","providers":["email"]}'),
          raw_user_meta_data = coalesce(raw_user_meta_data, '{}'),
          created_at = coalesce(created_at, now()), updated_at = coalesce(updated_at, now()),
          email_change_token_current = coalesce(email_change_token_current, ''),
          phone_change = coalesce(phone_change, ''),
          phone_change_token = coalesce(phone_change_token, ''),
          reauthentication_token = coalesce(reauthentication_token, '')
        where email = '${correo}'`);
  psql(`insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
        select id::text, id, jsonb_build_object('sub', id::text, 'email', email), 'email', now(), now()
          from auth.users where email = '${correo}'
        on conflict do nothing`);
  const page = await ctx.newPage();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña").fill(contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/(jefatura|proteger|hoy)/);
  return page;
}
