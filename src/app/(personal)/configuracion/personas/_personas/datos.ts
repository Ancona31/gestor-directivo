import type { PersonaAcceso } from "@/lib/acceso/accesos-jefatura";
import { leerIdsDeModeradores } from "@/lib/datos/jefatura/lecturas";
import { fotosDelServicio } from "@/lib/servidor/fotos-perfil";
import type { DatosHoja } from "../../../_acceso/HojaCodigos";
import {
  jefeDeLaPeticion,
  leerAvisosAcceso,
  leerGuardias,
  leerPlantilla,
  type GuardiaCatalogo,
  type PersonaFicha,
} from "../../../jefatura/datos";
import { leerAccesos, type LecturaAccesos } from "../../../jefatura/accesos/datos";

/**
 * Lecturas de Personas y acceso (entrega 2A): las MISMAS de Plantilla, Residentes y Accesos, con la
 * sesión del jefe o del suplente (la base decide el servicio y la unidad; nada viene del cliente).
 * Se juntan por persona para la ficha única: sus datos de plantilla y su estado de acceso.
 */

export type ClaseLista = "medicos" | "residentes";

export interface LecturaPersonas {
  clase: ClaseLista;
  /** Las de la pestaña, activas y dadas de baja (de la plantilla). */
  personas: PersonaFicha[];
  /** Su estado de acceso (Accesos), por id; solo de las activas. */
  accesos: Record<string, PersonaAcceso>;
  fotos: Record<string, string>;
  /** Catálogo de guardias (residentes). */
  guardias: GuardiaCatalogo[];
  /** La que cubre ahora y la que recibe en el siguiente relevo (residentes); null sin rotación. */
  cubre: GuardiaCatalogo | null;
  sigue: GuardiaCatalogo | null;
  /** El día de las 07:00 siguientes: desde ahí vale un cambio de guardia. */
  relevo: string;
  /** Ids de quienes moderan la colegiada; null si quien mira no puede verlo. */
  moderadores: string[] | null;
  /** Quien mira es el jefe titular (solo él nombra suplente). */
  titular: boolean;
  telegram: boolean;
  datosHoja: DatosHoja;
  /** El enlace con el que se registra quien falta; null si no se pudo leer. */
  invitacion: LecturaAccesos["invitacion"];
  /** El momento de la lectura, para las fechas de los códigos. */
  generadoEn: string;
  hoy: string;
}

export async function leerPersonas(clase: ClaseLista): Promise<LecturaPersonas> {
  const tipo = clase === "medicos" ? "medico_base" : "residente";
  const { cliente, jefe } = await jefeDeLaPeticion();
  const [{ personas, hoy, relevo }, accesos, guardias, moderadores] = await Promise.all([
    leerPlantilla(),
    leerAccesos(),
    clase === "residentes"
      ? leerGuardias(2)
      : Promise.resolve({ catalogo: [] as GuardiaCatalogo[], calendario: [] }),
    leerIdsDeModeradores(cliente),
  ]);
  const suyas = personas.filter((p) => p.tipo === tipo);
  const fotos = await fotosDelServicio(
    cliente,
    suyas.map((p) => p.id),
  );
  const guardiaDelDia = (i: number) =>
    guardias.catalogo.find((g) => g.id === guardias.calendario[i]?.guardia?.id) ?? null;
  return {
    clase,
    personas: suyas,
    accesos: Object.fromEntries(accesos.personas.map((p) => [p.id, p])),
    fotos,
    guardias: guardias.catalogo,
    cubre: guardiaDelDia(0),
    sigue: guardiaDelDia(1),
    relevo,
    moderadores,
    titular: jefe.titular,
    telegram: accesos.telegram,
    datosHoja: {
      hospital: accesos.direccion.hospital,
      servicio: accesos.direccion.servicio,
      codigoHospital: accesos.direccion.codigo,
      origen: accesos.origen,
    },
    invitacion: accesos.invitacion,
    generadoEn: accesos.generadoEn,
    hoy,
  };
}

/** Cuántas personas esperan autorización (la insignia de «Solicitudes»). */
export async function leerEsperan(): Promise<number> {
  const a = await leerAvisosAcceso().catch(() => null);
  return a?.solicitudes.length ?? 0;
}
