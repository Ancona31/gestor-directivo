import type { EnvioDeCodigo } from "@/lib/acceso/accesos-jefatura";
import type { TipoCodigo } from "@/lib/acceso/codigos";
import {
  comoEstadoColegiada,
  type EstadoColegiada,
  type GrupoColegiada,
} from "@/lib/acceso/colegiada";
import type { ContextoAcceso } from "@/lib/datos/acceso";
import type { ClienteSupabase } from "@/lib/datos/cookies";

export interface PersonaColegiada {
  id: string;
  nombre: string;
  grupo: GrupoColegiada;
  servicioOrigen: string | null;
  estado: EstadoColegiada;
  codigoVence: string | null;
  /** Código vencido: cuándo venció su código de alta (0814). */
  vencioEn: string | null;
  ultimoIngreso: string | null;
  equipos: number;
  /** Tipo de su código vigente, si tiene. */
  codigoTipo: TipoCodigo | null;
  /** «···· 0177», o null sin teléfono (0816). */
  telefonoTapado: string | null;
  /** Último envío de su código vigente. */
  envio: EnvioDeCodigo | null;
}

export interface Moderador {
  /** Membresía (nulo: el jefe titular del anfitrión, de fábrica). */
  id: string | null;
  personaId: string;
  nombre: string;
  servicio: string;
  desde: string | null;
  deFabrica: boolean;
  esYo: boolean;
  /** Moderador sin cuenta en otro servicio: se le puede dar el enlace de su cuenta. */
  conEnlace: boolean;
}

/**
 * Lo que ve el moderador de la colegiada (0810): su gente, los moderadores y el hospital, con la
 * sesión de quien mira (la base decide; nada viene del cliente). Lo usan /colegiada y
 * Configuración › Personas y acceso › Colegiada (entrega 2A), para que las dos lean lo mismo.
 */
export async function leerModeracion(
  cliente: ClienteSupabase,
  contexto: Pick<ContextoAcceso, "personalId">,
): Promise<{
  personas: PersonaColegiada[];
  moderadores: Moderador[];
  hospital: { hospital: string; anfitrion: string; codigo: string | null } | null;
}> {
  const app = cliente.schema("app");
  const [personas, moderadores, hospital] = await Promise.all([
    app.rpc("personas_de_la_colegiada"),
    app.rpc("moderadores_de_la_colegiada"),
    app.rpc("hospital_de_la_colegiada"),
  ]);
  if (personas.error || moderadores.error)
    throw new Error("No se pudo leer la colegiada. Vuelve a intentarlo.");
  // Quién puede recibir el enlace de su cuenta: el moderador sin cuenta en otro servicio (lo decide
  // la base, app.fn_puede_instalar_cuenta). Son pocos: una pregunta por cada uno.
  const lista: Moderador[] = await Promise.all(
    (moderadores.data ?? []).map(async (m) => ({
      id: m.id,
      personaId: m.personal_id,
      nombre: m.nombre,
      servicio: m.servicio_nombre,
      desde: m.desde,
      deFabrica: m.de_fabrica,
      esYo: m.personal_id === contexto.personalId,
      conEnlace:
        !m.de_fabrica &&
        (await app.rpc("fn_puede_instalar_cuenta", { persona: m.personal_id })).data === true,
    })),
  );
  const gente: PersonaColegiada[] = (personas.data ?? []).map((p) => ({
    id: p.personal_id,
    nombre: p.nombre,
    grupo: p.grupo as GrupoColegiada,
    servicioOrigen: p.servicio_origen_nombre,
    estado: comoEstadoColegiada(p.estado),
    codigoVence: p.codigo_vence_en,
    vencioEn: p.codigo_vencio_en ?? null,
    ultimoIngreso: p.ultimo_ingreso,
    equipos: p.equipos ?? 0,
    codigoTipo: p.codigo_tipo === "alta" || p.codigo_tipo === "pin" ? p.codigo_tipo : null,
    telefonoTapado: p.telefono_tapado ?? null,
    envio:
      (p.envio_canal === "telegram" ||
        p.envio_canal === "compartido" ||
        p.envio_canal === "hoja") &&
      p.envio_estado &&
      p.envio_en
        ? { canal: p.envio_canal, estado: p.envio_estado, en: p.envio_en }
        : null,
  }));
  const h = hospital.data?.[0];
  return {
    personas: gente,
    moderadores: lista,
    hospital: h ? { hospital: h.hospital, anfitrion: h.anfitrion, codigo: h.codigo ?? null } : null,
  };
}
