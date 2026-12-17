import { headers } from "next/headers";
import type { FaltaDeAcceso } from "@/lib/acceso/configuracion-acceso";
import type { EnvioDeCodigo, EstadoAcceso, PersonaAcceso } from "@/lib/acceso/accesos-jefatura";
import { empresasDe, type EmpresaProveedora } from "@/lib/acceso/proveedor";
import { telegramDisponible } from "@/lib/servidor/envio-codigos";
import { fotosDelServicio } from "@/lib/servidor/fotos-perfil";
import { origenPublico } from "@/lib/servidor/origen";
import { faltasDelAcceso } from "@/lib/servidor/salud-acceso";
import type { SolicitudBandeja } from "@/lib/acceso/registro";
import { jefeDeLaPeticion, leerSolicitudesDeAcceso } from "../datos";

/**
 * Lecturas de Jefatura › Accesos, con la sesión del jefe o del suplente: la base decide el servicio
 * y la unidad (app.accesos_del_servicio y app.resumen_accesos_del_servicio, 0807;
 * app.direccion_del_hospital, 0812). Las fotos van en UN lote (fotosDelServicio). La colegiada se
 * lista solo si quien mira la modera (app.personas_de_la_colegiada, 0810); si no, no aparece. Los
 * proveedores activos del servicio (app.proveedores_del_servicio, 0819–0820) van en su propia lista,
 * con los mismos estados que el personal.
 */

export interface DireccionHospital {
  /** Código de la dirección fija (/h/<código>); null si la unidad aún no tiene uno. */
  codigo: string | null;
  hospital: string;
  servicio: string;
}

export interface LecturaAccesos {
  personas: PersonaAcceso[];
  /** Quien modera la colegiada la ve en el filtro «Colegiada» (solo lista). */
  colegiada: PersonaAcceso[] | null;
  /** Proveedores activos del servicio (lista propia; no cuentan en «N de M»). */
  proveedores: PersonaAcceso[];
  /** Empresas que ya existen en el servicio (sugerencias de «Agregar proveedores»). */
  empresas: EmpresaProveedora[];
  resumen: {
    total: number;
    conPin: number;
    /** Día en que se apagan los enlaces personales; null si el plazo aún no empieza (0823). */
    enlacesHasta: string | null;
    /** Hoy en el reloj del servicio (para contar los días que faltan). */
    hoy: string | null;
    /** Personas del servicio que aún tienen un enlace personal vivo. */
    conEnlace: number;
  };
  /** Lo que le falta al acceso fuera de la app (aviso rojo); vacío si nada. */
  faltan: FaltaDeAcceso[];
  /** Quien mira es el jefe titular (solo él cambia la dirección). */
  titular: boolean;
  direccion: DireccionHospital;
  /** Origen público de la app (para la dirección y el QR de la hoja). */
  origen: string;
  fotos: Record<string, string>;
  /** Hoy en el reloj del servicio, para la fecha mínima del fin de rotación. */
  generadoEn: string;
  /** ¿Está configurado el envío de códigos por Telegram? (si no, compartir o imprimir). */
  telegram: boolean;
  /** El enlace de invitación del servicio (/r/<código>, 0829); null si no se pudo leer. */
  invitacion: { codigo: string; recibe: boolean; esperan: number } | null;
  /** La bandeja: pendientes y no autorizadas de los últimos 30 días. */
  solicitudes: SolicitudBandeja[];
}

const ESTADOS = new Set<EstadoAcceso>([
  "activo",
  "falta_pin",
  "codigo_vencido",
  "codigo_anulado",
  "pin_apagado",
  "termina_rotacion",
  "baja",
]);

function estado(texto: string | null): EstadoAcceso {
  return ESTADOS.has(texto as EstadoAcceso) ? (texto as EstadoAcceso) : "falta_pin";
}

function codigo(tipo: string | null, vence: string | null): PersonaAcceso["codigo"] {
  return (tipo === "alta" || tipo === "pin") && vence ? { tipo, venceEn: vence } : null;
}

function envio(
  canal: string | null,
  estadoEnvio: string | null,
  en: string | null,
): EnvioDeCodigo | null {
  return (canal === "telegram" || canal === "compartido" || canal === "hoja") && estadoEnvio && en
    ? { canal, estado: estadoEnvio, en }
    : null;
}

function falla(que: string, error: { message: string } | null): never {
  throw new Error(`No se pudo leer ${que}: ${error?.message ?? "sin datos"}`);
}

export async function leerAccesos(): Promise<LecturaAccesos> {
  const { cliente, jefe } = await jefeDeLaPeticion();
  const [
    filas,
    resumen,
    direccion,
    residentes,
    personal,
    colegiada,
    proveedores,
    cabeceras,
    invitacion,
    solicitudes,
  ] = await Promise.all([
    cliente.schema("app").rpc("accesos_del_servicio"),
    cliente.schema("app").rpc("resumen_accesos_del_servicio"),
    cliente.schema("app").rpc("direccion_del_hospital"),
    cliente.from("residentes").select("personal_id, grado"),
    cliente.from("personal").select("id, version").eq("activo", true),
    cliente.schema("app").rpc("personas_de_la_colegiada"),
    cliente.schema("app").rpc("proveedores_del_servicio"),
    headers(),
    cliente.schema("app").rpc("invitacion_de_mi_servicio"),
    leerSolicitudesDeAcceso().catch(() => [] as SolicitudBandeja[]),
  ]);
  if (filas.error || !filas.data) falla("los accesos", filas.error);
  if (resumen.error) falla("el resumen de accesos", resumen.error);
  if (direccion.error) falla("la dirección del hospital", direccion.error);
  const grado = new Map((residentes.data ?? []).map((r) => [r.personal_id, r.grado]));
  const version = new Map((personal.data ?? []).map((p) => [p.id, p.version]));

  const personas = filas.data.map((f): PersonaAcceso => ({
    id: f.personal_id,
    nombre: f.nombre,
    grupo: f.grupo === "medico_base" ? "medico_base" : "residente",
    detalle: f.grupo === "residente" ? (grado.get(f.personal_id) ?? null) : null,
    estado: estado(f.estado),
    codigo: codigo(f.codigo_tipo, f.codigo_vence_en),
    vencioEn: f.codigo_vencio_en ?? null,
    fin: f.fin_acceso,
    ultimoIngreso: f.ultimo_ingreso,
    equipos: f.equipos ?? 0,
    faltaFoto: f.falta_foto === true,
    version: version.get(f.personal_id) ?? null,
    telefonoTapado: f.telefono_tapado ?? null,
    envio: envio(f.envio_canal, f.envio_estado, f.envio_en),
  }));
  // La colegiada: solo si quien mira la modera (si no, la base responde 42501 y no se muestra).
  const deColegiada = colegiada.error
    ? null
    : (colegiada.data ?? [])
        .filter((c) => c.activo)
        .map((c): PersonaAcceso => ({
          id: c.personal_id,
          nombre: c.nombre,
          grupo: "colegiada",
          detalle: c.servicio_origen_nombre,
          estado: estado(c.estado),
          codigo: codigo(c.codigo_tipo, c.codigo_vence_en),
          vencioEn: c.codigo_vencio_en ?? null,
          fin: null,
          ultimoIngreso: c.ultimo_ingreso,
          equipos: c.equipos ?? 0,
          faltaFoto: false,
          version: null,
          telefonoTapado: c.telefono_tapado ?? null,
          envio: envio(c.envio_canal, c.envio_estado, c.envio_en),
        }));

  // Proveedores: solo la jefatura los lee (si la base dice que no, la lista sale vacía).
  const todosProveedores = proveedores.error ? [] : (proveedores.data ?? []);
  const deProveedores = todosProveedores
    .filter((p) => p.activo)
    .map((p): PersonaAcceso => ({
      id: p.personal_id,
      nombre: p.nombre,
      grupo: "proveedor",
      detalle: p.empresa_nombre,
      estado: estado(p.estado),
      codigo: codigo(p.codigo_tipo, p.codigo_vence_en),
      vencioEn: p.codigo_vencio_en ?? null,
      fin: null,
      ultimoIngreso: p.ultimo_ingreso,
      equipos: p.equipos ?? 0,
      faltaFoto: false,
      version: null,
      telefonoTapado: p.tiene_telefono ? (p.telefono_tapado ?? null) : null,
      envio: envio(p.envio_canal, p.envio_estado, p.envio_en),
    }));

  const r = resumen.data?.[0];
  const d = direccion.data?.[0];
  // Fotos de la gente de Piso del servicio, en un solo lote (la colegiada no tiene foto, 0809).
  const fotos = await fotosDelServicio(
    cliente,
    personas.map((p) => p.id),
  );
  return {
    personas,
    colegiada: deColegiada && deColegiada.length ? deColegiada : null,
    proveedores: deProveedores,
    empresas: empresasDe(
      todosProveedores.map((p) => ({
        empresa: p.empresa_nombre,
        referencia: p.referencia ?? null,
      })),
    ),
    resumen: {
      total: r?.total ?? 0,
      conPin: r?.con_pin ?? 0,
      enlacesHasta: r?.enlaces_hasta ?? null,
      hoy: r?.hoy ?? null,
      conEnlace: r?.con_enlace ?? 0,
    },
    faltan: await faltasDelAcceso(cliente),
    titular: jefe.titular,
    direccion: {
      codigo: d?.codigo ?? null,
      hospital: d?.hospital ?? "",
      servicio: d?.servicio ?? "",
    },
    origen: origenPublico(cabeceras),
    fotos,
    generadoEn: new Date().toISOString(),
    telegram: await telegramDisponible(),
    invitacion: invitacion.data?.[0]
      ? {
          codigo: invitacion.data[0].codigo,
          recibe: invitacion.data[0].recibe,
          esperan: invitacion.data[0].esperan,
        }
      : null,
    solicitudes,
  };
}
