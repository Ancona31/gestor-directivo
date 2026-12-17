import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CicloColegiada } from "@/app/(personal)/quirofano/configuracion/_configuracion/CicloColegiada";
import { CicloVivo } from "@/componentes/quirofano/EncabezadoCiclo";
import { EntradaTableroColegiado } from "@/componentes/quirofano/EntradaTableroColegiado";
import { Esqueleto } from "@/componentes/ui";
import { comoEstadoColegiada, esDeLaColegiada, type GrupoColegiada } from "@/lib/acceso/colegiada";
import { exigirGrupo, pantallaDelGrupo, type ContextoAcceso } from "@/lib/datos/acceso";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerMisEquipos } from "@/lib/datos/mis-equipos";
import { leerEstadoColegiada } from "@/lib/datos/quirofano/colegiada";
import { telegramDisponible } from "@/lib/servidor/envio-codigos";
import { origenPublico } from "@/lib/servidor/origen";
import { AccesosQuirofanoModerador } from "./_quirofano/MarcoQuirofanoColegiada";
import { ModeradorConPersonas } from "./_quirofano/ModeradorConPersonas";
import { Estrenar } from "./Estrenar";
import { Moderacion, type Moderador, type PersonaColegiada } from "./Moderacion";
import { VistaColegiada, type AvisoColegiada, type Equipo } from "./VistaColegiada";

export const metadata: Metadata = { title: "Colegiada" };

/**
 * La colegiada (0810; plan técnico de Acceso §8, especificación §1 y §9). Una sola dirección con
 * tres vistas, según quién entró (src/lib/datos/acceso.ts):
 *  - la persona de la colegiada (sesión de ámbito colegiada; nunca ve Piso): su bienvenida, sus
 *    avisos, su acceso y el lugar donde Quirófano pondrá su contenido;
 *  - el moderador (cuenta con su segundo factor; el jefe titular del anfitrión lo es de fábrica):
 *    la gente de la colegiada, sus códigos y los moderadores;
 *  - el jefe titular de un servicio cuando el hospital aún no tiene colegiada: estrenarla.
 * Quirófano reemplaza el lugar reservado de la vista de la persona; lo demás es de Acceso.
 */
export default function PaginaColegiada() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-gutter py-8">
      <Suspense fallback={<Esqueleto forma="bloque" className="h-64 w-full" />}>
        <Contenido />
      </Suspense>
    </main>
  );
}

async function Contenido() {
  const { cliente, contexto } = await exigirGrupo([
    "colegiada_medico",
    "colegiada_asistente",
    "moderador",
    "jefe",
  ]);
  if (esDeLaColegiada(contexto.grupo)) return <DeLaPersona cliente={cliente} contexto={contexto} />;
  if (contexto.esModerador) return <DelModerador cliente={cliente} contexto={contexto} />;
  if (contexto.grupo === "jefe") return <Estrenar nombre={contexto.nombre} />;
  redirect(pantallaDelGrupo(contexto));
}

async function DeLaPersona({
  cliente,
  contexto,
}: {
  cliente: ClienteSupabase;
  contexto: ContextoAcceso;
}) {
  const app = cliente.schema("app");
  const [avisos, equipos, estado, tope, ciclo] = await Promise.all([
    app.rpc("avisos_de_la_colegiada"),
    app.rpc("mis_dispositivos"),
    app.rpc("fn_estado_sesion", { p_marcar: false }),
    // Solo por su tope (dispositivos_por_persona del anfitrión, 0814).
    leerMisEquipos(cliente),
    // Quirófano (Q4A): el momento del ciclo de la colegiada; nulo si el quirófano no lo deja ver.
    leerEstadoColegiada(cliente).catch(() => null),
  ]);
  const mios: Equipo[] = (equipos.data ?? []).map((d) => ({
    id: d.sesion_id,
    navegador: d.navegador,
    creado: d.creado_en,
    ultimoUso: d.ultimo_uso,
    esEste: d.es_este,
  }));
  const este = mios.find((d) => d.esEste)?.id ?? null;
  const lista: AvisoColegiada[] = (avisos.data ?? [])
    // Sin leer, y nunca el de su propia entrada en este mismo equipo.
    .filter((a) => !a.leida_en && !(a.tipo === "equipo_nuevo" && a.recurso_id === este))
    .map((a) => ({
      id: a.id,
      tipo: a.tipo,
      titulo: a.titulo,
      cuerpo: a.cuerpo,
      creado: a.creado_en,
      sesionId: a.recurso_tipo === "sesion_dispositivo" ? a.recurso_id : null,
    }));
  const fila = estado.data?.[0];
  return (
    <VistaColegiada
      nombre={contexto.nombre}
      grupo={contexto.grupo as GrupoColegiada}
      servicioOrigen={contexto.servicioOrigenNombre}
      avisos={lista}
      equipos={mios}
      maximoEquipos={tope.maximo}
      tienePasskey={Boolean(fila?.tiene_passkey)}
      recordado={fila?.recordado !== false}
      quirofano={
        ciclo?.estrenado ? (
          <>
            <CicloVivo inicial={ciclo} controles={false} />
            <EntradaTableroColegiado />
          </>
        ) : undefined
      }
    />
  );
}

async function DelModerador({
  cliente,
  contexto,
}: {
  cliente: ClienteSupabase;
  contexto: ContextoAcceso;
}) {
  const app = cliente.schema("app");
  const [personas, moderadores, hospital, ciclo] = await Promise.all([
    app.rpc("personas_de_la_colegiada"),
    app.rpc("moderadores_de_la_colegiada"),
    app.rpc("hospital_de_la_colegiada"),
    // Quirófano (Q4A, E4A): el ciclo de la colegiada con los controles del moderador y, plegados,
    // los días y horas de la junta (el moderador que no es jefe no llega a la configuración).
    leerEstadoColegiada(cliente).catch(() => null),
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
  // Dirección fija del hospital (la del QR del servicio): la hoja de códigos la imprime.
  const origen = origenPublico(await headers());
  const moderacion = (
    <Moderacion
      hospital={h?.hospital ?? null}
      anfitrion={h?.anfitrion ?? null}
      codigoHospital={h?.codigo ?? null}
      origen={origen}
      personas={gente}
      moderadores={lista}
      conCuentaPropia={contexto.grupo === "moderador"}
      telegram={await telegramDisponible()}
    />
  );
  // Sin quirófano estrenado no hay lista única de Personas: queda la pantalla de Acceso completa.
  if (!ciclo?.estrenado) return moderacion;
  // Con quirófano: la lista de personas (y sus códigos) vive solo en Personas (/colegiada/personas;
  // la jefatura, Configuración › Personas). Aquí, el ciclo, los accesos y los moderadores.
  return (
    <ModeradorConPersonas
      hospital={h?.hospital ?? null}
      anfitrion={h?.anfitrion ?? null}
      moderadores={lista}
      conCuentaPropia={contexto.grupo === "moderador"}
    >
      <div className="cq flex flex-col gap-3">
        <CicloColegiada inicial={ciclo} plegable />
        {/* E4C: personas, actas y enlace público de la colegiada. */}
        <AccesosQuirofanoModerador />
      </div>
      <EntradaTableroColegiado detalle="Todas las salas, la junta, los compromisos y el cierre" />
    </ModeradorConPersonas>
  );
}
