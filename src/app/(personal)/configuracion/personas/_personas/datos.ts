import type { PersonaAcceso } from "@/lib/acceso/accesos-jefatura";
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
import { leerAccesos } from "../../../jefatura/accesos/datos";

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
  /** Ids de quienes moderan la colegiada; null si quien mira no puede verlo. */
  moderadores: string[] | null;
  /** Quien mira es el jefe titular (solo él nombra suplente). */
  titular: boolean;
  telegram: boolean;
  datosHoja: DatosHoja;
  /** Todos los nombres del personal (el alta los marca como «ya está»). */
  existentes: string[];
  hoy: string;
}

export async function leerPersonas(clase: ClaseLista): Promise<LecturaPersonas> {
  const tipo = clase === "medicos" ? "medico_base" : "residente";
  const { cliente, jefe } = await jefeDeLaPeticion();
  const [{ personas, hoy }, accesos, guardias, moderadores] = await Promise.all([
    leerPlantilla(),
    leerAccesos(),
    clase === "residentes"
      ? leerGuardias(1).then((g) => g.catalogo)
      : Promise.resolve([] as GuardiaCatalogo[]),
    cliente
      .schema("app")
      .rpc("moderadores_de_la_colegiada")
      .then(
        (r) => (r.error ? null : (r.data ?? []).map((m) => m.personal_id)),
        () => null,
      ),
  ]);
  const suyas = personas.filter((p) => p.tipo === tipo);
  const fotos = await fotosDelServicio(
    cliente,
    suyas.map((p) => p.id),
  );
  return {
    clase,
    personas: suyas,
    accesos: Object.fromEntries(accesos.personas.map((p) => [p.id, p])),
    fotos,
    guardias,
    moderadores,
    titular: jefe.titular,
    telegram: accesos.telegram,
    datosHoja: {
      hospital: accesos.direccion.hospital,
      servicio: accesos.direccion.servicio,
      codigoHospital: accesos.direccion.codigo,
      origen: accesos.origen,
    },
    existentes: accesos.personas.map((p) => p.nombre),
    hoy,
  };
}

/** Cuántas personas esperan autorización (la insignia de «Solicitudes»). */
export async function leerEsperan(): Promise<number> {
  const a = await leerAvisosAcceso().catch(() => null);
  return a?.solicitudes.length ?? 0;
}
