import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { CicloColegiada } from "@/app/(personal)/quirofano/configuracion/_configuracion/CicloColegiada";
import { CicloVivo } from "@/componentes/quirofano/EncabezadoCiclo";
import { MisCompromisos } from "@/componentes/quirofano/mesa/apoyo/MisCompromisos";
import { EntradaMesa } from "@/componentes/quirofano/mesa/EntradaMesa";
import { InicioMedicoColegiada } from "@/componentes/quirofano/pendientes/InicioMedicoColegiada";
import { EnlaceTransicion, Esqueleto, Icono } from "@/componentes/ui";
import { esDeLaColegiada, type GrupoColegiada } from "@/lib/acceso/colegiada";
import { exigirGrupo, pantallaDelGrupo, type ContextoAcceso } from "@/lib/datos/acceso";
import { leerAccesoDeLaColegiada } from "@/lib/datos/colegiada-acceso";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerEstadoColegiada } from "@/lib/datos/quirofano/colegiada";
import { leerMisPendientes } from "@/lib/datos/quirofano/colegiada-pendientes-operaciones";
import { leerCompromisosMesa, leerMesaSemana } from "@/lib/datos/quirofano/mesa/lecturas";
import { lunesDe } from "@/lib/dominio/quirofano/dia";
import { telegramDisponible } from "@/lib/servidor/envio-codigos";
import { origenPublico } from "@/lib/servidor/origen";
import { RUTA_QUIROFANO_COLEGIADA } from "@/lib/navegacion/bloques";
import {
  AccesosQuirofanoModerador,
  conJefatura,
  MarcoDeLaColegiada,
} from "./_quirofano/MarcoQuirofanoColegiada";
import { ModeradorConPersonas } from "./_quirofano/ModeradorConPersonas";
import { leerModeracion } from "./datos";
import { Estrenar } from "./Estrenar";
import { Moderacion } from "./Moderacion";
import { VistaColegiada } from "./VistaColegiada";

export const metadata: Metadata = { title: "Colegiada" };

/**
 * La colegiada (0810; plan técnico de Acceso §8, especificación §1 y §9). Una sola dirección con
 * tres vistas, según quién entró (src/lib/datos/acceso.ts):
 *  - la persona de la colegiada (sesión de ámbito colegiada; nunca ve Piso): sus avisos, lo de
 *    Quirófano y, al final, la fila «Mi acceso» que abre su detalle (/colegiada/mi-acceso);
 *  - el moderador (cuenta con su segundo factor; el jefe titular del anfitrión lo es de fábrica):
 *    la gente de la colegiada, sus códigos y los moderadores;
 *  - el jefe titular de un servicio cuando el hospital aún no tiene colegiada: estrenarla.
 * Quirófano reemplaza el lugar reservado de la vista de la persona; lo demás es de Acceso.
 */
export default function PaginaColegiada() {
  return (
    <Suspense
      fallback={
        <SoloContenido>
          <Esqueleto forma="bloque" className="h-64 w-full" />
        </SoloContenido>
      }
    >
      <Contenido />
    </Suspense>
  );
}

/** La pantalla sin la app alrededor (la persona de la colegiada, el estreno). */
function SoloContenido({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-gutter py-8">
      {children}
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
  if (esDeLaColegiada(contexto.grupo))
    return (
      <SoloContenido>
        <DeLaPersona cliente={cliente} contexto={contexto} />
      </SoloContenido>
    );
  // El moderador: con jefatura, dentro de la app (Inicio, bloques, «‹ Mesa»); sin ella, su pantalla.
  if (contexto.esModerador)
    return (
      <MarcoDeLaColegiada contexto={contexto}>
        <DelModerador cliente={cliente} contexto={contexto} />
      </MarcoDeLaColegiada>
    );
  if (contexto.grupo === "jefe")
    return (
      <SoloContenido>
        <Estrenar nombre={contexto.nombre} />
      </SoloContenido>
    );
  redirect(pantallaDelGrupo(contexto));
}

async function DeLaPersona({
  cliente,
  contexto,
}: {
  cliente: ClienteSupabase;
  contexto: ContextoAcceso;
}) {
  const [acceso, ciclo] = await Promise.all([
    leerAccesoDeLaColegiada(cliente),
    // Quirófano (Q4A): el momento del ciclo de la colegiada; nulo si el quirófano no lo deja ver.
    leerEstadoColegiada(cliente).catch(() => null),
  ]);
  // Quirófano (E4K): el médico de la colegiada con su servicio del hospital anota y programa sus
  // cirugías pendientes; nulo para quien no las anota (asistente, sin servicio).
  const pendientes =
    ciclo?.estrenado && contexto.grupo === "colegiada_medico"
      ? await leerMisPendientes(cliente).catch(() => null)
      : null;
  // Mesa (P2): el servicio de apoyo ve solo sus compromisos de la semana y la mesa en lectura.
  const apoyo =
    ciclo?.estrenado && contexto.grupo === "colegiada_asistente"
      ? await Promise.all([
          leerMesaSemana(cliente, { lunes: ciclo.vigente?.semana ?? lunesDe(ciclo.hoy) }).catch(
            () => null,
          ),
          leerCompromisosMesa(cliente).catch(() => null),
        ])
      : null;
  return (
    <VistaColegiada
      nombre={contexto.nombre}
      grupo={contexto.grupo as GrupoColegiada}
      servicioOrigen={contexto.servicioOrigenNombre}
      {...acceso}
      compacto
      // El inicio del médico (E4K) ya lleva su fila «Mi acceso»: una sola.
      filaMiAcceso={!(ciclo?.estrenado && pendientes)}
      quirofano={
        ciclo?.estrenado && pendientes ? (
          // Su entrada a la mesa va dentro de su inicio («Abrir la mesa»): una sola.
          <InicioMedicoColegiada
            datos={pendientes}
            ciclo={ciclo}
            directo={acceso.avisos.length === 0}
          />
        ) : apoyo ? (
          <>
            {/* En el teléfono, sus compromisos van desde arriba. */}
            <div className="max-[699px]:hidden">
              <CicloVivo inicial={ciclo!} controles={false} />
            </div>
            <MisCompromisos
              lectura={apoyo[0]}
              compromisos={apoyo[1]?.actuales ?? []}
              zona={ciclo!.zona}
            />
          </>
        ) : ciclo?.estrenado ? (
          <>
            <CicloVivo inicial={ciclo} controles={false} />
            <EntradaMesa />
          </>
        ) : undefined
      }
    />
  );
}

/** «‹ Mesa»: el mismo botón de volver del encabezado de la app. */
function VolverALaMesa() {
  return (
    <EnlaceTransicion
      href={RUTA_QUIROFANO_COLEGIADA}
      transicion="volver"
      className="vidrio vidrio-barra boton-resorte texto-sobre-vidrio relative inline-flex h-9 max-w-full items-center gap-0.5 rounded-full pr-3.5 pl-2 text-cuerpo text-acento after:absolute after:-inset-1 after:content-['']"
    >
      <Icono nombre="chevron-derecha" tamano={20} grosor={2.6} className="rotate-180" />
      <span className="truncate">Mesa</span>
    </EnlaceTransicion>
  );
}

async function DelModerador({
  cliente,
  contexto,
}: {
  cliente: ClienteSupabase;
  contexto: ContextoAcceso;
}) {
  const [{ personas: gente, moderadores: lista, hospital: h }, ciclo] = await Promise.all([
    leerModeracion(cliente, contexto),
    // Quirófano (Q4A, E4A): el ciclo de la colegiada con los controles del moderador y, plegados,
    // los días y horas de la junta (el moderador que no es jefe no llega a la configuración).
    leerEstadoColegiada(cliente).catch(() => null),
  ]);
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
  if (!ciclo?.estrenado) return <div className="p-gutter">{moderacion}</div>;
  // Con quirófano: la lista de personas (y sus códigos) vive solo en Personas (/colegiada/personas;
  // la jefatura, Configuración › Personas). Aquí, el ciclo, los accesos y los moderadores.
  return (
    <ModeradorConPersonas
      hospital={h?.hospital ?? null}
      anfitrion={h?.anfitrion ?? null}
      moderadores={lista}
      conCuentaPropia={contexto.grupo === "moderador"}
      // Con jefatura, «‹ Mesa» vuelve a la mesa de Quirófano (arriba, Inicio y los bloques).
      izquierda={conJefatura(contexto) ? <VolverALaMesa /> : undefined}
    >
      <div className="cq flex flex-col gap-3">
        <CicloColegiada inicial={ciclo} plegable />
        {/* E4C: personas, actas y enlace público de la colegiada. */}
        <AccesosQuirofanoModerador jefatura={conJefatura(contexto)} />
      </div>
      <EntradaMesa
        detalle="Todas las salas, la junta, por autorizar, la oficial y el acta"
        href={conJefatura(contexto) ? RUTA_QUIROFANO_COLEGIADA : undefined}
      />
    </ModeradorConPersonas>
  );
}
