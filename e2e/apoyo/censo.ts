import { randomBytes, randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import {
  BANDERAS_E2E,
  crearEnlacePersona,
  dispositivoDe,
  clienteDePruebas,
  sembrarPersonas,
} from "./supabase";

/**
 * Datos ficticios para el embudo de ingreso contra el Supabase LOCAL: un servicio con jefe,
 * residente y tres médicos de base en el rol, catálogos sembrados y 20 camas censables.
 */
function bd() {
  return clienteDePruebas();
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

/** Lo sembrado, con su jefe (opera, pero no puede ser médico tratante). */
export async function sembrarCensoIngreso(): Promise<
  ServicioCenso & { jefe: { id: string; nombre: string } }
> {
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
    await b.from("configuracion_servicio").insert({
      servicio_id: servicioId,
      unidad_id: unidadId,
      camas_censables: 20,
      banderas: BANDERAS_E2E,
    }),
    "configuración",
  );
  sinError(
    await b.schema("app").rpc("sembrar_catalogos_servicio", { servicio: servicioId }),
    "catálogos",
  );
  const residente = `Residente E2E ${sufijo}`;
  const jefe = `Jefe E2E ${sufijo}`;
  const nombres = ["Uno", "Dos", "Tres"].map((n) => `Dr. Prueba ${n} ${sufijo}`);
  const ids = sembrarPersonas(unidadId, servicioId, [
    { tipo: "jefe", nombre: jefe },
    { tipo: "residente", nombre: residente, grado: "R2", guardia: "A" },
    ...nombres.map((nombre, i) => ({ tipo: "medico_base" as const, nombre, ordenRol: i + 1 })),
  ]);
  const medicos = nombres.map((n) => ({
    id: ids.get(n)!,
    nombre: n,
  }));
  return {
    servicioId,
    unidadId,
    residente,
    jefe: { id: ids.get(jefe)!, nombre: jefe },
    medicos,
    sufijo,
  };
}

/** NSS ficticio (prefijo 99) de 10 dígitos, distinto en cada llamada. */
export function nssFicticio(): string {
  return `99${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
}

/**
 * Un paciente que ya estuvo internado (sus antecedentes se conocen) y al que hoy operó el
 * Dr. Prueba Tres (u otro, `cirujanoId`): la cirugía realizada sin internamiento que ofrece el posquirúrgico.
 */
export async function prepararCirugia(s: ServicioCenso, cirujanoId = s.medicos[2].id) {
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
    await cliente.schema("app").rpc("fn_egresar_censo", {
      p_estancia: r.estancia_id,
      p_pendientes: "no_aplican", // 0593: ningún egreso deja pendientes sin decidir.
      p_tipo: "alta",
      p_medio: "propios_medios",
    } as never),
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
        // Quien operó (1240): de aquí sale el tratante del posquirúrgico, no de quien cerró.
        cirujano_id: cirujanoId,
        cerrada_por: s.medicos[0].id,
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
 * va sola) y "Ir al censo" (o «Listo», el botón único cuando no le falta protocolo) lleva al
 * censo con el paciente abierto.
 */
export async function irAlCensoTrasIngresar(page: Page) {
  await expect(page.locator("[data-prueba=resultado-ingreso]")).toBeVisible({ timeout: 15_000 });
  await page
    .getByRole("link", { name: /^(Ir al censo|Listo)$/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/censo\?paciente=[0-9a-f-]{36}$/, { timeout: 15_000 });
}

/**
 * «¿Requiere material de osteosíntesis?» (0968): obligatoria, sin valor por omisión, cuando el
 * paciente queda para cirugía. «Ir al resumen» pasa antes por ella si falta; donde el camino no
 * la pide (posquirúrgico, sin protocolo), no hace nada. Contesta con un toque.
 */
export async function materialSiLoPide(page: Page, respuesta: "si" | "no" = "no") {
  const actual = page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
  const pregunta = actual.locator("[data-pregunta]");
  await expect(pregunta).toHaveText(/^(¿Requiere material de osteosíntesis\?|Revisa y confirma)$/, {
    timeout: 15_000,
  });
  if ((await pregunta.textContent()) === "¿Requiere material de osteosíntesis?")
    await actual.locator(`#o-material-${respuesta}`).click();
}

/** Foto ficticia (no es de ningún paciente) para las ranuras del estudio de imagen. */
export const FOTO_ESTUDIO = "e2e/apoyo/fotos/orientacion-6.jpg";

/**
 * «Fotos del estudio de la lesión» (1129), obligatorio en todo ingreso justo después del
 * diagnóstico (y, en el posquirúrgico, «Resultado posquirúrgico · AP y lateral» enseguida):
 *  - "no_aplica" (por omisión, un toque): la lesión no requiere estudio; no queda pendiente.
 *  - "sin_estudio" (dos toques): «Sin estudio › El estudio se está tomando»; queda «Radiografía
 *    de la lesión» abierto (lo que antes era «Ninguno todavía» con protocolo).
 *  - "en_espera" (solo el resultado): «Aún no hay»; queda el estudio de imagen abierto.
 *  - "ap" o "ap_lateral": toma la(s) foto(s) con la cámara y «Listo».
 *  - "tac": elige TAC y toma un corte con la cámara y «Listo».
 * Espera a que el paso sea el actual antes de tocar.
 */
export async function estudioDeImagen(
  page: Page,
  como: "no_aplica" | "sin_estudio" | "en_espera" | "ap" | "ap_lateral" | "tac" = "no_aplica",
  momento: "lesion" | "resultado" = "lesion",
) {
  const paso = momento === "lesion" ? "imagenLesion" : "imagenResultado";
  const actual = page.locator(`[data-paso="${paso}"]:not([data-saliente])`);
  await expect(actual.locator("[data-pregunta]")).toHaveText(
    momento === "lesion"
      ? "Fotos del estudio de la lesión"
      : "Resultado posquirúrgico · AP y lateral",
    { timeout: 15_000 },
  );
  if (como === "no_aplica") {
    await actual.locator(`#o-${momento}-no-aplica`).click();
  } else if (como === "sin_estudio") {
    await actual.locator("#f-sin-estudio").click();
    const hoja = page.getByRole("dialog", { name: "¿Ingresa sin estudio?" });
    await hoja.getByRole("button", { name: "El estudio se está tomando" }).click();
    // Que la hoja termine de irse: los `getByRole("dialog")` sin nombre de las pruebas del embudo
    // encontrarían dos diálogos mientras baja.
    await expect(hoja).toHaveCount(0, { timeout: 15_000 });
  } else if (como === "en_espera") {
    await actual.locator("#f-en-espera").click();
  } else if (como === "tac") {
    await actual.locator(`#${momento}-tipo-tac`).click();
    const elegir = page.waitForEvent("filechooser");
    await actual.locator(`#${momento}-corte`).click();
    await (await elegir).setFiles(FOTO_ESTUDIO);
    await expect(actual.getByRole("button", { name: "Quitar el corte 1" })).toBeVisible({
      timeout: 15_000,
    });
    await actual.locator("#f-ok").click();
  } else {
    for (const v of como === "ap" ? ["ap"] : ["ap", "lateral"]) {
      const elegir = page.waitForEvent("filechooser");
      await actual.locator(`#${momento}-${v}`).click();
      await (await elegir).setFiles(FOTO_ESTUDIO);
      await expect(actual.locator(`#${momento}-${v}`)).toHaveAccessibleName(/Repetir foto/, {
        timeout: 15_000,
      });
    }
    await actual.locator("#f-ok").click();
  }
  await expect(
    page.locator(`[data-paso="${paso}"]:not([data-saliente]) [data-pregunta]`),
  ).toHaveCount(0, { timeout: 15_000 });
}
