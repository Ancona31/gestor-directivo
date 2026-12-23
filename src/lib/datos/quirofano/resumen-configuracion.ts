/** Lo que hay puesto en cada grupo de Configuración › Quirófano (un renglón por grupo). */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  resumenFestivos,
  resumenJunta,
  resumenSalas,
  resumenServicios,
  resumenVigencias,
} from "@/lib/dominio/quirofano/resumen-configuracion";
import type { ClaveGrupoQuirofano } from "@/lib/navegacion/configuracion";
import { leerEstadoColegiada } from "./colegiada";
import { leerConfiguracionQuirofano } from "./configuracion";
import { leerCambiosDeFestivos } from "./festivos";
import { leerSalasMesa } from "./mesa/configuracion";
import { leerVigenciasExterna } from "./solicitud-externa";

/** Lo que no se pueda leer no sale (la pantalla deja su descripción de siempre). */
export async function leerResumenQuirofano(
  cliente: ClienteSupabase,
): Promise<Partial<Record<ClaveGrupoQuirofano, string>>> {
  const nada = () => null;
  const [config, vigencias] = await Promise.all([
    leerConfiguracionQuirofano(cliente).catch(nada),
    leerVigenciasExterna(cliente).catch(nada),
  ]);
  const base = vigencias ? { vigencias: resumenVigencias(vigencias.vigencias) } : {};
  if (!config?.estrenado) return base;
  const anio = Number(config.hoy.slice(0, 4));
  const [salas, colegiada, ...cambios] = await Promise.all([
    leerSalasMesa(cliente).catch(nada),
    leerEstadoColegiada(cliente).catch(nada),
    leerCambiosDeFestivos(cliente, anio).catch(nada),
    leerCambiosDeFestivos(cliente, anio + 1).catch(nada),
  ]);
  const [este, siguiente] = cambios;
  return {
    ...base,
    servicios: resumenServicios(config.servicios),
    ...(salas ? { salas: resumenSalas(salas) } : {}),
    ...(este && siguiente
      ? { festivos: resumenFestivos(config.hoy, [...este, ...siguiente]) }
      : {}),
    ...(colegiada ? { colegiada: resumenJunta(colegiada.juntas, Boolean(colegiada.pausa)) } : {}),
  };
}
