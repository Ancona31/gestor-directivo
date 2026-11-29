#!/usr/bin/env node
// Enlace de instalación (o restablecimiento) de la cuenta del jefe o de un médico de base suplente
// (0082). Script de OPERADOR: usa la clave de servicio de Supabase desde el entorno; nunca la
// guarda ni la imprime. El enlace es de un solo uso y vence a las 72 horas.
//
// Uso:
//   SUPABASE_URL=https://<proyecto>.supabase.co SUPABASE_SECRET_KEY=<clave> \
//     node scripts/instalar-cuenta.mjs --personal <uuid> --base https://<dominio de la app>
//
//   --personal  fila de public.personal (jefe titular, o médico de base para suplente).
//   --base      origen público de la app (producción o preview), sin barra final.
//
// Si la persona ya tiene cuenta, el mismo enlace sirve para poner una contraseña nueva (es el
// procedimiento alterno mientras la recuperación por correo esté apagada). La huella o cara
// registradas se conservan: al entrar se sigue pidiendo el segundo factor.
// Local: sin SUPABASE_URL se usa NEXT_PUBLIC_SUPABASE_URL de .env.local.
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const { values } = parseArgs({
  options: {
    personal: { type: "string" },
    base: { type: "string", default: "http://localhost:3000" },
  },
});
const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const clave = process.env.SUPABASE_SECRET_KEY;
if (!url || !clave || !values.personal || !/^[0-9a-f-]{36}$/i.test(values.personal)) {
  console.error(
    "uso: node scripts/instalar-cuenta.mjs --personal <uuid> --base <origen> (con SUPABASE_URL y SUPABASE_SECRET_KEY)",
  );
  process.exit(2);
}

const respuesta = await fetch(`${url}/rest/v1/rpc/crear_instalacion_cuenta`, {
  method: "POST",
  headers: {
    apikey: clave,
    Authorization: `Bearer ${clave}`,
    "Content-Type": "application/json",
    "Content-Profile": "app",
    "Accept-Profile": "app",
  },
  body: JSON.stringify({ persona: values.personal }),
});
if (!respuesta.ok) {
  console.error(`No se pudo crear el enlace (${respuesta.status}): ${await respuesta.text()}`);
  process.exit(1);
}
const token = await respuesta.json();
console.log(`${values.base.replace(/\/$/, "")}/instalar/${token}`);
console.error("Enlace de un solo uso, vence en 72 h. Entrégalo en persona o por un canal seguro.");
