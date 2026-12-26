/**
 * El ingreso que nació al cerrar una cirugía y está «Por completar» (Quirófano, 1261–1263): qué le
 * falta y cómo se guarda cada dato, con las funciones de siempre de Piso (contrato en
 * docs/propuestas/quirofano-ingreso-contrato-piso.md). Con la sesión de quien toca: la base toma el
 * servicio de la sesión, busca dentro de él y decide.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { congelar } from "@/lib/dominio/guardado";
import { leerNombreEnLista } from "@/lib/datos/personal-lista";
import {
  ladoContradice,
  porCompletarDesdeBase,
  textoAnotado,
  type FaltaIngreso,
  type FilaCenso,
  type IngresoPorCompletar,
  type RespuestaIngreso,
} from "@/lib/dominio/censo";
import { ErrorCenso, errorCenso } from "./errores";
import { cerrarEstudioDeImagen, prepararEstudioDeImagen } from "./estudios-de-imagen";
import { contestarAntecedente, corregirDiagnostico, reasignarTratante } from "./operaciones";

/** La lectura tal cual: si falla, lanza (el papel no puede callarse que faltan datos). */
export async function leerIngresosPorCompletarOFallar(
  cliente: ClienteSupabase,
): Promise<Map<string, IngresoPorCompletar>> {
  const { data, error } = await cliente.schema("app").rpc("ingresos_por_completar");
  if (error) throw errorCenso(error);
  return porCompletarDesdeBase(data);
}

/**
 * Los ingresos por completar del servicio, por estancia: lectura pequeña aparte, en paralelo con el
 * censo. Si falla, no existe o el servicio no usa Quirófano, vacío: todo se ve como siempre.
 */
export async function leerIngresosPorCompletar(
  cliente: ClienteSupabase,
): Promise<Map<string, IngresoPorCompletar>> {
  try {
    return await leerIngresosPorCompletarOFallar(cliente);
  } catch {
    return new Map();
  }
}

/**
 * El renglón de UNA estancia, como lo trae el censo, con lo que le falta: «Completar ingreso» no
 * necesita leer a todos los pacientes. null si ya no está en el censo (egresó o es de otro servicio:
 * la RLS de la sesión no la enseña).
 */
export async function leerEstanciaPorCompletar(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<(FilaCenso & { faltan_ingreso?: readonly FaltaIngreso[] }) | null> {
  const [filas, activa, porCompletar] = await Promise.all([
    cliente.schema("app").rpc("censo_filas", { p_estancias: [estanciaId] }),
    cliente.from("estancias").select("id").eq("id", estanciaId).is("egreso_en", null).maybeSingle(),
    leerIngresosPorCompletar(cliente),
  ]);
  if (filas.error) throw errorCenso(filas.error);
  if (activa.error) throw errorCenso(activa.error);
  const fila = filas.data?.[0]?.fila as unknown as FilaCenso | undefined;
  return fila && activa.data ? conFaltasDelIngreso(fila, porCompletar) : null;
}

/** Le pone a cada renglón lo que le falta (el mismo renglón si no le falta nada). */
export function conFaltasDelIngreso<T extends { estancia_id: string }>(
  p: T,
  porCompletar: ReadonlyMap<string, IngresoPorCompletar>,
): T & { faltan_ingreso?: readonly FaltaIngreso[] } {
  const x = porCompletar.get(p.estancia_id);
  return x ? { ...p, faltan_ingreso: x.faltan } : p;
}

export interface DatoCompletado {
  /** false: ya estaba contestado; no se guardó nada encima. */
  guardado: boolean;
  /** Qué quedó, si otra persona se adelantó. */
  aviso: string | null;
  /** Lo que todavía falta, en su orden. */
  faltan: FaltaIngreso[];
}

/** «Dr. X», el tratante de ahora; null si sigue por elegir. */
async function tratanteDeAhora(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<string | null> {
  const { data, error } = await cliente
    .from("estancias")
    .select("medico_tratante_id")
    .eq("id", estanciaId)
    .maybeSingle();
  if (error) throw errorCenso(error);
  if (!data?.medico_tratante_id) return null;
  return (await leerNombreEnLista(cliente, data.medico_tratante_id)) ?? "otro médico";
}

const yaElegido = (nombre: string) => `Alguien más ya eligió al médico tratante: quedó ${nombre}.`;

/**
 * Guarda UN dato de los que faltan. Antes vuelve a leer qué falta: lo que otra persona ya contestó
 * no se pisa (los antecedentes, tampoco si se contestan justo en medio: van con lo visto, 1345), y el
 * lado se guarda con la versión de este momento (crónicas y anticoagulante la mueven y no la devuelven).
 */
export async function completarDatoDelIngreso(
  cliente: ClienteSupabase,
  estanciaId: string,
  r: RespuestaIngreso,
): Promise<DatoCompletado> {
  const x = (await leerIngresosPorCompletarOFallar(cliente)).get(estanciaId);
  const faltaban = x?.faltan ?? [];
  if (!x || !faltaban.includes(r.dato)) {
    const nombre = r.dato === "tratante" ? await tratanteDeAhora(cliente, estanciaId) : null;
    return {
      guardado: false,
      aviso: nombre ? yaElegido(nombre) : "Alguien más ya lo contestó. No se cambió nada.",
      faltan: faltaban,
    };
  }
  const listo: DatoCompletado = {
    guardado: true,
    aviso: null,
    faltan: faltaban.filter((f) => f !== r.dato),
  };
  switch (r.dato) {
    case "lado": {
      const { cie10, texto } = x.diagnostico;
      if (cie10 !== r.visto.cie10 || texto !== r.visto.texto)
        throw new ErrorCenso(
          "conflicto_version",
          "El diagnóstico cambió mientras tanto. Revísalo y confirma el lado.",
        );
      const contradice = ladoContradice(texto, r.lado);
      if (contradice) throw new ErrorCenso("regla", contradice);
      await corregirDiagnostico(cliente, estanciaId, {
        cie10,
        complemento: texto ?? "",
        lado: r.lado,
        version: x.version,
      });
      return listo;
    }
    case "imagen": {
      const { pendienteId } = await prepararEstudioDeImagen(cliente, {
        tipo: "rx_lesion",
        estanciaId,
      });
      await cerrarEstudioDeImagen(
        cliente,
        pendienteId,
        r.decision,
        r.motivo ? { motivo: r.motivo, texto: r.texto } : undefined,
      );
      return listo;
    }
    case "tratante":
      try {
        await reasignarTratante(cliente, estanciaId, r.medicoId);
        return listo;
      } catch (e) {
        // Dos a la vez: la base solo deja elegirlo vacío. Se dice quién quedó, no solo que no.
        const nombre = await tratanteDeAhora(cliente, estanciaId).catch(() => null);
        if (!nombre) throw e;
        return { ...listo, guardado: false, aviso: yaElegido(nombre) };
      }
    default:
      try {
        await contestarAntecedente(cliente, estanciaId, r.dato, r.respuesta, {
          visto: congelar({ [r.dato]: null }),
          ninguna: r.respuesta.length === 0,
          // Con clave queda recordado: el «Deshacer» de otra persona no borra lo que aquí se confirmó (1345).
          clave: crypto.randomUUID(),
        });
        return listo;
      } catch (e) {
        if (!(e instanceof ErrorCenso) || !e.choque || e.choque.tipo === "egresado") throw e;
        const hay = e.choque.datos[0]?.ahora;
        const y = (await leerIngresosPorCompletarOFallar(cliente)).get(estanciaId);
        return {
          guardado: false,
          aviso: `Ya tiene anotado: ${textoAnotado(r.dato, Array.isArray(hay) ? hay.map(String) : [])}. Si no es así, cámbialo en su ficha.`,
          faltan: y?.faltan ?? [],
        };
      }
  }
}
