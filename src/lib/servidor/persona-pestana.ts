import { createHash } from "node:crypto";

/** El valor de COOKIE_PERSONA (lib/navegacion/pestana.ts): distingue a cada persona sin decir quién es. */
export const resumenDePersona = (personaId: string) =>
  createHash("sha256").update(`pestana:${personaId}`).digest("base64url").slice(0, 22);
