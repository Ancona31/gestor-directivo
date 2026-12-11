import { createHmac, randomBytes } from "node:crypto";
import { expect, type Browser, type Page } from "@playwright/test";
import { ipDePrueba, psql, versionDePimientaDePrueba } from "./supabase";

/**
 * Apoyo de la entrada en equipo nuevo (tanda 2b de Acceso): dirección fija del hospital, códigos
 * de un solo uso y los pasos de /entrada. Datos ficticios; la base es la local.
 */

function uuid(valor: string): string {
  if (!/^[0-9a-f-]{36}$/.test(valor)) throw new Error("id inválido");
  return valor;
}

/**
 * Código de la dirección del hospital (/h/<código>) de la unidad del servicio. Desde 0822 la unidad
 * nace con el suyo, al azar: aquí solo se LEE (nada del acceso se siembra a mano).
 */
export function sembrarHospital(servicioId: string): string {
  const codigo = psql(`select c.codigo from privado.codigos_hospital c
                         join public.servicios s on s.unidad_id = c.unidad_id
                        where s.id = '${uuid(servicioId)}' and c.revocado_en is null`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(codigo))
    throw new Error("La unidad no tiene dirección del hospital (¿faltan las migraciones 0822?).");
  return codigo;
}

/** Nombre de la unidad del servicio (lo que /entrada muestra arriba). */
export function nombreDelHospital(servicioId: string): string {
  return psql(`select u.nombre from public.unidades u join public.servicios s on s.unidad_id = u.id
                where s.id = '${uuid(servicioId)}'`);
}

/** Huella del código como la calcula el servidor (privilegiado/pimienta.ts::huellaCodigo). */
function huella(codigo: string): string {
  const pimienta = process.env.ACCESO_PIMIENTA;
  if (!pimienta) throw new Error("Falta ACCESO_PIMIENTA: corre `npm run supabase:local`.");
  return createHmac("sha256", Buffer.from(pimienta, "base64"))
    .update(`codigo:${codigo}`)
    .digest("hex");
}

function codigoAlAzar(): string {
  return [...randomBytes(4)].map((b) => String(b % 10)).join("");
}

/**
 * Código de un solo uso para alguien del servicio, como lo deja la jefatura (0805, 0816): de alta
 * (7 días) o de PIN (10 min), los dos de 4 números. Devuelve el código.
 */
export function crearCodigo(
  personaId: string,
  tipo: "alta" | "pin",
  { sinVersion = false }: { sinVersion?: boolean } = {},
): string {
  const codigo = codigoAlAzar();
  const id = uuid(personaId);
  // Como la app desde 0824: con la versión de la pimienta. `sinVersion` solo para la prueba de
  // compatibilidad (las altas en bloque de colegiada y proveedores siguen sin versión).
  const version = sinVersion ? "null" : String(versionDePimientaDePrueba());
  psql(`update privado.codigos_acceso set anulado_en = now()
         where personal_id = '${id}' and tipo = '${tipo}' and usado_en is null and anulado_en is null;
        insert into privado.codigos_acceso (unidad_id, servicio_id, personal_id, tipo, huella,
                                            pimienta_version, creado_por, vence_en)
        select p.unidad_id, p.servicio_id, p.id, '${tipo}', '\\x${huella(codigo)}'::bytea, ${version}, p.id,
               now() + ${tipo === "alta" ? "interval '7 days'" : "interval '10 minutes'"}
          from public.personal p where p.id = '${id}'`);
  return codigo;
}

/** Equipo nuevo: contexto limpio (sin cookies) con su propia IP de prueba. */
export async function equipoNuevo(navegador: Browser) {
  const contexto = await navegador.newContext({
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  return { contexto, page: await contexto.newPage() };
}

/** El fragmento del QR de la hoja (0816): la persona y su código, nunca en la consulta. */
export function fragmentoHoja(personaId: string, codigo: string): string {
  return `#p=${uuid(personaId).replace(/-/g, "")}&c=${codigo.replace(/\D/g, "")}`;
}

/**
 * Abre la dirección fija del hospital y llega a /entrada. Con `hoja`, como el QR de la hoja: la
 * persona y su código en el fragmento, que la página lee y borra de la barra.
 */
export async function abrirHospital(
  page: Page,
  codigo: string,
  hoja?: { persona: string; codigo: string },
) {
  await page.goto(`/h/${codigo}${hoja ? fragmentoHoja(hoja.persona, hoja.codigo) : ""}`);
  await expect(page).toHaveURL(/\/entrada$/);
}

/** «Tengo un código» (o «Olvidé mi PIN»): nombre primero y luego el código de 4 números. */
export async function escribirCodigo(
  page: Page,
  nombre: string,
  codigo: string,
  busqueda = nombre,
) {
  await page.getByLabel("Tu nombre").fill(busqueda);
  await page.getByRole("button", { name: new RegExp(`^${escapar(nombre)}`) }).click();
  await page.getByLabel("Código de 4 números").fill(codigo);
  await page.getByRole("button", { name: "Continuar" }).click();
}

/** Escribe en «Escribe tu nombre» y toca la coincidencia. */
export async function elegirNombre(page: Page, nombre: string, busqueda = nombre) {
  await page.getByLabel("Escribe tu nombre").fill(busqueda);
  await page.getByRole("button", { name: new RegExp(`^${escapar(nombre)}`) }).click();
  await expect(page.getByRole("heading", { name: nombre })).toBeVisible();
}

/** El PIN de 6 en casillas: se envía solo al sexto número. */
export async function escribirPin(page: Page, pin: string) {
  await page.getByLabel("PIN de 6 números").fill(pin);
}

function escapar(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
