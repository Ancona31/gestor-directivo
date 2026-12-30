/**
 * Con qué abre la hoja de captura de una solicitud: lo del pendiente que la originó, si lo hay, el catálogo
 * del servicio y lo que ya está en la ficha. Desde «Formatos» abre sin pendiente y no mueve ninguno (Ángel,
 * 30 dic). Se lee con la sesión de quien llama: la RLS limita al servicio.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  AVISO_HOJA_QUIRURGICA,
  AVISO_VALE_DE_MATERIAL,
  camposFijos,
  contenidoInicial,
  esFormato,
  esFormatoRetirado,
  seEmite,
  type CatalogosFormato,
  type Contenido,
  type Formato,
} from "@/lib/dominio/formatos";
import {
  ErrorFormato,
  leerCatalogos,
  leerDatosFormato,
  leerPendienteDeFormato,
  uuid,
} from "./formatos";

export interface Preparado {
  formato: Formato;
  contenido: Contenido;
  catalogos: Pick<CatalogosFormato, "laboratorio">;
  /** Lo que Argus ya sabe, para el encabezado de la hoja de captura. */
  paciente: { nombre: string; cama: string | null; edad: number | null; diagnostico: string };
  /** Hay cirugía en curso (consentimiento, hoja quirúrgica, vale). */
  conCirugia: boolean;
  /**
   * Lo que la hoja toma fijo del paciente y no se edita (`camposFijos`, 1137): el diagnóstico y,
   * con cirugía, el procedimiento proyectado. El servidor lo vuelve a poner al dibujar y al emitir.
   */
  fijos: { diagnostico?: string; procedimiento?: string };
}

export async function prepararFormato(
  cliente: ClienteSupabase,
  estanciaId: unknown,
  formato: unknown,
  pendienteId?: unknown,
): Promise<Preparado> {
  const estancia = uuid(estanciaId);
  if (!estancia || !esFormato(formato)) throw new ErrorFormato(400, "No se entendió qué imprimir.");
  // La hoja quirúrgica de Piso se retiró (Q3A): la única es la de Quirófano.
  if (esFormatoRetirado(formato)) throw new ErrorFormato(409, AVISO_HOJA_QUIRURGICA);
  if (!seEmite(formato)) throw new ErrorFormato(409, AVISO_VALE_DE_MATERIAL);
  const suPendiente = uuid(pendienteId);
  const [datos, catalogos, pendiente] = await Promise.all([
    leerDatosFormato(cliente, estancia),
    leerCatalogos(cliente),
    suPendiente ? leerPendienteDeFormato(cliente, estancia, suPendiente, formato) : null,
  ]);
  return {
    formato,
    contenido: contenidoInicial(formato, datos, catalogos, pendiente),
    catalogos: { laboratorio: catalogos.laboratorio },
    paciente: {
      nombre: datos.paciente.nombre,
      cama: datos.estancia.cama,
      edad: datos.paciente.edad,
      diagnostico: datos.estancia.diagnosticoTexto ?? "",
    },
    conCirugia: Boolean(datos.cirugia),
    fijos: camposFijos(formato, datos),
  };
}
