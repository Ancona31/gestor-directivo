import pg from "pg";

// Base local de pruebas (Postgres en localhost:5432, como scripts/bd-local.sh).
export const BD = process.env.BD_LOCAL ?? "gestor_worker";
const HOST = process.env.PGHOST ?? "localhost";
const PUERTO = process.env.PGPORT ?? "5432";
const ADMIN = `${process.env.PGUSER ?? "postgres"}:${process.env.PGPASSWORD ?? "postgres"}`;

/** Superusuario: solo para preparar datos de prueba, nunca lo usa el worker. */
export const URL_ADMIN = `postgres://${ADMIN}@${HOST}:${PUERTO}/${BD}`;
/** Usuario con login, miembro de trabajador_mensajes: lo mismo que tendrá Railway. */
export const ROL_WORKER = "trabajador_prueba_local";
export const URL_WORKER = `postgres://${ROL_WORKER}:solo-pruebas-locales@${HOST}:${PUERTO}/${BD}`;

export const UNIDAD = "00000000-0000-0000-0000-0000000000a1";
export const SERVICIO = "00000000-0000-0000-0000-0000000000b1";
export const MEDICO = "00000000-0000-0000-0000-0000000000c1";
export const CHAT = 7770001;

export async function conAdmin<T>(f: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: URL_ADMIN });
  await c.connect();
  try {
    return await f(c);
  } finally {
    await c.end();
  }
}

/** Deja la base con una unidad, un servicio, un médico y sin mensajes ni vínculos. */
export async function limpiarYSembrar(): Promise<void> {
  await conAdmin(async (c) => {
    await c.query(`
      truncate public.mensajes_salientes, public.notificaciones, public.telegram_entrantes,
               public.telegram_vinculos, privado.codigos_vinculo_telegram,
               public.personal, public.configuracion_historial, public.configuracion_servicio,
               public.servicios, public.unidades cascade;
      insert into public.unidades (id, nombre) values ('${UNIDAD}', 'Hospital de prueba A');
      insert into public.servicios (id, unidad_id, nombre, clave) values ('${SERVICIO}', '${UNIDAD}', 'Ortopedia', 'ortopedia');
      insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
        values ('${MEDICO}', '${UNIDAD}', '${SERVICIO}', 'medico_base', 'Dr. Prueba Uno');
      insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
        values ('${MEDICO}', '${UNIDAD}', '${SERVICIO}', '99000001');
    `);
  });
}

export async function encolar(
  clave: string,
  canal: "telegram" | "correo" = "telegram",
): Promise<string> {
  return conAdmin(async (c) => {
    const r =
      canal === "telegram"
        ? await c.query<{ id: string }>(
            `select app.fn_encolar_mensaje($1, 'telegram', 'personal', $2, 'prueba', $3, $4) as id`,
            [SERVICIO, MEDICO, { folio: clave }, `prueba:${clave}`],
          )
        : await c.query<{ id: string }>(
            `select app.fn_encolar_mensaje($1, 'correo', 'proveedor', gen_random_uuid(), 'prueba', $2, $3, 'ventas@proveedor.example.org') as id`,
            [SERVICIO, { folio: clave }, `prueba:${clave}`],
          );
    return r.rows[0]!.id;
  });
}

export async function vincularChatDirecto(): Promise<void> {
  await conAdmin(async (c) => {
    const { rows } = await c.query<{ codigo: string }>(
      `select app.generar_codigo_vinculo_telegram($1) as codigo`,
      [MEDICO],
    );
    await c.query(`select app.vincular_telegram_personal($1, $2)`, [CHAT, rows[0]!.codigo]);
  });
}

export async function estadoDe(id: string) {
  return conAdmin(async (c) => {
    const r = await c.query<{
      estado: string;
      intentos: number;
      error: string | null;
      espera_s: number;
    }>(
      `select estado, intentos, error,
              extract(epoch from proximo_intento_en - now())::int as espera_s
         from public.mensajes_salientes where id = $1`,
      [id],
    );
    return r.rows[0]!;
  });
}

/** Adelanta el reloj del mensaje para no esperar el backoff real. */
export async function vencerEspera(id: string): Promise<void> {
  await conAdmin((c) =>
    c.query(`update public.mensajes_salientes set proximo_intento_en = now() where id = $1`, [id]),
  );
}
