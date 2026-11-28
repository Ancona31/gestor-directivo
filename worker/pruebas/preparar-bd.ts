import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { BD, ROL_WORKER, conAdmin } from "./ayudas.js";

// Recrea la base local con todas las migraciones y crea un usuario con login que solo es
// miembro de trabajador_mensajes (lo mismo que se configura en Railway).
export default async function preparar() {
  const script = fileURLToPath(new URL("../../scripts/bd-local.sh", import.meta.url));
  execFileSync(script, ["reiniciar"], { env: { ...process.env, BD_LOCAL: BD }, stdio: "pipe" });
  await conAdmin(async (c) => {
    await c.query(`
      do $$ begin
        if not exists (select from pg_roles where rolname = '${ROL_WORKER}') then
          create role ${ROL_WORKER} login password 'solo-pruebas-locales';
        end if;
      end $$;
      grant trabajador_mensajes to ${ROL_WORKER};
    `);
  });
}
