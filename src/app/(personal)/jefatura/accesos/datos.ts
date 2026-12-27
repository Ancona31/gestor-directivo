import { headers } from "next/headers";
import type { SolicitudBandeja } from "@/lib/acceso/registro";
import { leerAccesosDelServicio, type LecturaAccesos } from "@/lib/datos/jefatura/lecturas";
import { telegramDisponible } from "@/lib/servidor/envio-codigos";
import { fotosDelServicio } from "@/lib/servidor/fotos-perfil";
import { origenPublico } from "@/lib/servidor/origen";
import { faltasDelAcceso } from "@/lib/servidor/salud-acceso";
import { jefeDeLaPeticion, leerSolicitudesDeAcceso } from "../datos";

/**
 * Lecturas de Jefatura › Accesos, con la sesión del jefe o del suplente: la base decide el servicio
 * y la unidad (las consultas viven en src/lib/datos/jefatura/lecturas.ts, leerAccesosDelServicio).
 * Aquí se suma lo que no es una consulta: las fotos en UN lote (fotosDelServicio), lo que le falta al
 * acceso, el origen público de la petición y si hay Telegram.
 */

export type { DireccionHospital, LecturaAccesos } from "@/lib/datos/jefatura/lecturas";

export async function leerAccesos(): Promise<LecturaAccesos> {
  const { cliente, jefe } = await jefeDeLaPeticion();
  const [base, cabeceras, solicitudes] = await Promise.all([
    leerAccesosDelServicio(cliente),
    headers(),
    leerSolicitudesDeAcceso().catch(() => [] as SolicitudBandeja[]),
  ]);
  const { personas, colegiada, proveedores, empresas, resumen, direccion, invitacion, guardias } =
    base;
  // Fotos de la gente de Piso del servicio, en un solo lote (la colegiada no tiene foto, 0809).
  const fotos = await fotosDelServicio(
    cliente,
    personas.map((p) => p.id),
  );
  return {
    personas,
    colegiada,
    proveedores,
    empresas,
    resumen,
    faltan: await faltasDelAcceso(cliente),
    titular: jefe.titular,
    direccion,
    origen: origenPublico(cabeceras),
    fotos,
    generadoEn: new Date().toISOString(),
    telegram: await telegramDisponible(),
    invitacion,
    solicitudes,
    guardias,
  };
}
