import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, type Page } from "@playwright/test";
import type { Database } from "../../src/tipos/bd";
import { crearEnlacePersona, dispositivoDe } from "./supabase";

/**
 * Datos ficticios para el embudo de ingreso contra el Supabase LOCAL: un servicio con jefe,
 * residente y tres médicos de base en el rol, catálogos sembrados y 20 camas censables.
 */
function bd() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

function sinError<T>(r: { data: T | null; error: { message: string } | null }, que: string): T {
  if (r.error) throw new Error(`${que}: ${r.error.message}`);
  return r.data as T;
}

export interface ServicioCenso {
  servicioId: string;
  unidadId: string;
  residente: string;
  medicos: { id: string; nombre: string }[];
  sufijo: string;
}

export async function sembrarCensoIngreso(): Promise<ServicioCenso> {
  const b = bd();
  const unidadId = randomUUID();
  const servicioId = randomUUID();
  const sufijo = randomBytes(3).toString("hex");
  sinError(
    await b.from("unidades").insert({ id: unidadId, nombre: `Hospital E2E ${sufijo}` }),
    "unidad",
  );
  sinError(
    await b.from("servicios").insert({
      id: servicioId,
      unidad_id: unidadId,
      nombre: `Ortopedia E2E ${sufijo}`,
      clave: "ortopedia",
    }),
    "servicio",
  );
  sinError(
    await b
      .from("configuracion_servicio")
      .insert({ servicio_id: servicioId, unidad_id: unidadId, camas_censables: 20 }),
    "configuración",
  );
  sinError(
    await b.schema("app").rpc("sembrar_catalogos_servicio", { servicio: servicioId }),
    "catálogos",
  );
  const residente = `Residente E2E ${sufijo}`;
  const nombres = ["Uno", "Dos", "Tres"].map((n) => `Dr. Prueba ${n} ${sufijo}`);
  const filas = sinError(
    await b
      .from("personal")
      .insert([
        {
          unidad_id: unidadId,
          servicio_id: servicioId,
          tipo: "jefe",
          nombre_completo: `Jefe E2E ${sufijo}`,
        },
        {
          unidad_id: unidadId,
          servicio_id: servicioId,
          tipo: "residente",
          nombre_completo: residente,
          grado: "R2",
        },
        ...nombres.map((nombre, i) => ({
          unidad_id: unidadId,
          servicio_id: servicioId,
          tipo: "medico_base" as const,
          nombre_completo: nombre,
          matricula: String(10_000_000 + Math.floor(Math.random() * 89_999_999)),
          orden_rol: i + 1,
        })),
      ])
      .select("id, nombre_completo, tipo"),
    "personal",
  );
  const medicos = nombres.map((n) => ({
    id: filas.find((f) => f.nombre_completo === n)!.id,
    nombre: n,
  }));
  return { servicioId, unidadId, residente, medicos, sufijo };
}

/** NSS ficticio (prefijo 99) de 10 dígitos, distinto en cada llamada. */
export function nssFicticio(): string {
  return `99${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
}

/**
 * Un paciente que ya estuvo internado (sus antecedentes se conocen) y al que hoy operó el
 * Dr. Prueba Tres: la cirugía realizada sin internamiento que ofrece el posquirúrgico.
 */
export async function prepararCirugia(s: ServicioCenso) {
  const cliente = await dispositivoDe(s.servicioId, s.residente);
  const nss = nssFicticio();
  const nombre = `Paciente Prueba Posqx ${s.sufijo}`;
  const r = sinError(
    await cliente.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: nombre,
      p_via_ingreso: "urgencias",
      p_nss: nss,
      p_agregado: "4F1949ES",
      p_diagnostico_cie10: "S72.0",
      p_diagnostico_texto: "Fractura de cuello femoral izquierdo",
      p_lado: "izquierdo",
      p_cama: "305-A",
      p_comorbilidades: ["hipertension"],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
      p_ingreso_en: new Date(Date.now() - 40 * 86_400_000).toISOString(),
    } as never),
    "ingreso previo",
  ) as unknown as { estancia_id: string; paciente_id: string };
  sinError(
    await cliente
      .schema("app")
      .rpc("fn_egresar", { p_estancia: r.estancia_id, p_tipo: "alta" } as never),
    "egreso previo",
  );
  const ahora = Date.now();
  const cx = sinError(
    await bd()
      .from("cirugias")
      .insert({
        unidad_id: s.unidadId,
        servicio_id: s.servicioId,
        paciente_id: r.paciente_id,
        origen: "externa",
        estado: "realizada",
        diagnostico_cie10: "S72.0",
        diagnostico_texto: "Fractura de cuello femoral izquierdo",
        procedimiento_realizado_texto: "Hemiartroplastia de cadera izquierda",
        cerrada_en: new Date(ahora - 3_600_000).toISOString(),
        cerrada_por: s.medicos[2].id,
        entrada_quirofano: new Date(ahora - 3 * 3_600_000).toISOString(),
        salida_quirofano: new Date(ahora - 3_600_000).toISOString(),
        sangrado_ml: 420,
      })
      .select("id")
      .single(),
    "cirugía",
  );
  return { cirugiaId: (cx as unknown as { id: string }).id, nombre, nss };
}

/** Recién ingresado por urgencias (sin labs, ECG ni tele; con valoraciones por la edad). */
export async function prepararRecienIngresado(s: ServicioCenso) {
  const cliente = await dispositivoDe(s.servicioId, s.residente);
  const r = sinError(
    await cliente.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: randomUUID(),
      p_nombre_completo: `Paciente Prueba Protocolo ${s.sufijo}`,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "3F1959PE",
      p_diagnostico_cie10: "S52.5",
      p_diagnostico_texto: "Fractura de radio distal izquierdo",
      p_lado: "izquierdo",
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
    } as never),
    "recién ingresado",
  ) as unknown as { estancia_id: string };
  return { estanciaId: r.estancia_id };
}

/** El navegador entra con el enlace personal del residente (0050). */
export async function entrarComoResidente(page: Page, s: ServicioCenso) {
  await page.goto(`/e/${await crearEnlacePersona(s.servicioId, s.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  // /hoy termina de cargar (y de pedir lo suyo) antes de la siguiente navegación.
  await page.waitForLoadState("networkidle");
}

export async function estanciaDe(nss: string, unidadId: string) {
  const { data } = await bd()
    .from("pacientes")
    .select(
      "id, nombre_completo, estancias(id, estado, estado_motivo, via_ingreso, medico_tratante_id, suplente_cirujano_id, suplente_de_id, cama, via_ingreso_detalle, requiere_protocolo, lado, egreso_en, tratamiento_requerido, egreso_tipo, grave, grave_motivo, diagnostico_cie10, diagnostico_texto)",
    )
    .eq("nss", nss)
    .eq("unidad_id", unidadId)
    .maybeSingle();
  return data;
}

export async function pendientesDe(estanciaId: string) {
  const { data } = await bd()
    .from("pendientes")
    .select("tipo, descripcion, estado")
    .eq("estancia_id", estanciaId)
    .eq("estado", "abierto");
  return data ?? [];
}

/** La marca del médico (Sí/No) de cirugía mayor; null si nadie la marcó. */
export async function cirugiaMayorMarcada(cirugiaId: string): Promise<boolean | null> {
  const { data } = await bd()
    .from("cirugias")
    .select("mayor_medico")
    .eq("id", cirugiaId)
    .maybeSingle();
  return (data as { mayor_medico: boolean | null } | null)?.mayor_medico ?? null;
}

/**
 * Tras "Ingresar al censo": la pantalla final se queda hasta el toque (prueba 1 de Ángel: no se
 * va sola) y "Ir al censo" lleva al censo con el paciente abierto.
 */
export async function irAlCensoTrasIngresar(page: Page) {
  await expect(page.locator("[data-prueba=resultado-ingreso]")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: "Ir al censo" }).click();
  await expect(page).toHaveURL(/\/censo\?paciente=[0-9a-f-]{36}$/, { timeout: 15_000 });
}
