import { createElement } from "react";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerZonaDeLaUnidad } from "@/lib/datos/censo/zona";
import { unidadImpresa } from "@/lib/dominio/identidad";
import { urgenciaDeLaBase } from "@/lib/dominio/quirofano/urgencias";
import {
  PlantillaPaqueteUrgencia,
  hojasDePaquete,
  type DatosPaqueteUrgencia,
} from "@/lib/pdf/plantillas/quirofano/paquete-urgencia";
import { renderizarPDF } from "@/lib/pdf/renderizar";
import { contarHojasPDF, LEYENDA_IMPRESO } from "../censo-impreso";
import { leerIdentidad, logosParaImprimir } from "../identidad";

/**
 * El paquete impreso de una urgencia (quirofano-dia.md §2): solicitud con QR, laboratorios y, si se
 * piden paquetes, banco de sangre. Con el cliente de quien lo pide: la base decide si la urgencia
 * es de su servicio (`app.fn_paquete_urgencia`, 0950: de la vecina u otro servicio es «no existe»),
 * entrega el QR de la cirugía (0966: el mismo en cada impresión; solo mientras siga abierta) y anota
 * la impresión en la bitácora. El QR abre `/q/<código>` (la ruta del canje y el cierre son de Q3B). Sin
 * caché de ningún tipo.
 */
export interface PaqueteImpreso {
  pdf: Buffer;
  archivo: string;
  hojas: number;
}

/** Error con su estado HTTP y un mensaje en llano para quien imprime. */
export class ErrorPaquete extends Error {
  constructor(
    readonly estado: 401 | 403 | 404 | 500,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

export async function generarPaqueteUrgencia(
  cliente: ClienteSupabase,
  cirugiaId: string,
  origen: string,
  ahora = new Date(),
): Promise<PaqueteImpreso> {
  const { data, error } = await cliente.schema("app").rpc("fn_paquete_urgencia", {
    p_cirugia: cirugiaId,
  });
  if (error) {
    if (error.code === "42501")
      throw new ErrorPaquete(403, "Solo el personal médico del servicio imprime el paquete.");
    if (error.code === "P0002") throw new ErrorPaquete(404, "Esa urgencia no existe.");
    throw new ErrorPaquete(500, "No se pudo leer la urgencia. Vuelve a intentarlo.");
  }
  const crudo = (data ?? {}) as Record<string, unknown>;
  const u = urgenciaDeLaBase(crudo);
  if (!u) throw new ErrorPaquete(404, "Esa urgencia no existe.");
  const zona = typeof crudo.zona === "string" ? crudo.zona : await leerZonaDeLaUnidad(cliente);
  const token = typeof crudo.token === "string" ? crudo.token : null;
  const identidad = await leerIdentidad(cliente).catch(() => null);
  const logos = identidad
    ? await logosParaImprimir(cliente, identidad, false)
    : { logo: null, logoSecundario: null };
  const solicito = u.solicito.grado
    ? `${u.solicito.nombre} (${u.solicito.grado})`
    : u.solicito.nombre;
  const datos: DatosPaqueteUrgencia = {
    identidad: {
      instituciones: identidad?.instituciones ?? [],
      unidad: identidad ? unidadImpresa(identidad) : "Unidad médica",
      servicio:
        identidad?.servicio ?? (typeof crudo.servicio === "string" ? crudo.servicio : "Servicio"),
      logo: logos.logo,
      logoSecundario: logos.logoSecundario,
    },
    folio: u.folio,
    urlCierre: token ? `${origen}/q/${token}` : null,
    entradaEn: new Date(u.entradaEn),
    zona,
    guardiaTexto: u.guardiaTexto,
    motivo: u.motivoTexto,
    paciente: {
      nombre: u.paciente.nombre,
      nss: u.paciente.nss,
      agregado: u.paciente.agregado,
      edad: u.paciente.edad,
      sexo: u.paciente.sexo,
      cama: u.paciente.cama,
      provisional: u.paciente.provisional,
    },
    diagnostico: u.diagnostico,
    procedimiento: u.procedimiento,
    cirujano: u.cirujano ? { nombre: u.cirujano.nombre, matricula: u.cirujano.matricula } : null,
    solicito,
    sangre: u.sangre,
    material: u.material?.nombre ?? null,
    leyenda: LEYENDA_IMPRESO,
    generadoEn: ahora,
  };
  const pdf = await renderizarPDF(createElement(PlantillaPaqueteUrgencia, { datos }));
  const hojas = contarHojasPDF(pdf);
  if (hojas !== hojasDePaquete(datos))
    throw new ErrorPaquete(500, "El paquete no salió completo. Vuelve a intentarlo.");
  return { pdf, archivo: `paquete-urgencia-${u.folio}.pdf`, hojas };
}
