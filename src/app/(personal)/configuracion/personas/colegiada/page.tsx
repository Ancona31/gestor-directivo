import type { Metadata } from "next";
import { headers } from "next/headers";
import { EstadoVacio, Lista } from "@/componentes/ui";
import { leer, SIN_LEER, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { contextoAcceso } from "@/lib/datos/acceso";
import { leerEstadoColegiada } from "@/lib/datos/quirofano/colegiada";
import { pestanaPersonas } from "@/lib/navegacion/configuracion";
import { telegramDisponible } from "@/lib/servidor/envio-codigos";
import { origenPublico } from "@/lib/servidor/origen";
import { SinComprobar } from "@/app/(publico)/entrar/SinComprobar";
import { leerModeracion } from "../../../colegiada/datos";
import { Estrenar } from "../../../colegiada/Estrenar";
import { Moderacion } from "../../../colegiada/Moderacion";
import { Moderadores } from "../../../colegiada/Moderadores";
import { jefeDeLaPeticion } from "../../../jefatura/datos";
import { PersonasDeLaColegiada } from "../../../quirofano/configuracion/_configuracion/PersonasDeLaColegiada";
import { PaginaDelJefe } from "../../_comun/piezas";
import { leerEsperan } from "../_personas/datos";
import { PantallaPersonas } from "../_personas/PantallaPersonas";
import "@/componentes/quirofano/quirofano.css";
import "../../../quirofano/configuracion/_configuracion/configuracion.css";

const PESTANA = pestanaPersonas("colegiada");
export const metadata: Metadata = { title: `${PESTANA.etiqueta} · Configuración` };

/**
 * Personas y acceso › Colegiada (entrega 2A): arriba los moderadores (nombrar y quitar: la pieza de
 * /colegiada) y abajo la gente de otros servicios (el panel de Quirófano, lista y editor; si el
 * quirófano aún no se estrena, la lista de Acceso). Siempre aquí, se haya estrenado o no el
 * quirófano. Quién ve y cambia qué no cambia: lo decide la base (la colegiada la administran sus
 * moderadores; el jefe titular sin colegiada la estrena). El moderador sin jefatura sigue en
 * /colegiada y /colegiada/personas.
 */
export default function Pagina() {
  return (
    <PaginaDelJefe activo={PESTANA.href} titulo="Personas y acceso">
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const { cliente } = await jefeDeLaPeticion();
  const [contexto, esperan] = await Promise.all([leer(contextoAcceso(cliente)), leerEsperan()]);
  return (
    <PantallaPersonas actual="colegiada" esperan={esperan}>
      <Cuerpo cliente={cliente} contexto={contexto} />
    </PantallaPersonas>
  );
}

async function Cuerpo({
  cliente,
  contexto,
}: {
  cliente: Awaited<ReturnType<typeof jefeDeLaPeticion>>["cliente"];
  contexto: Awaited<ReturnType<typeof contextoAcceso>> | typeof SIN_LEER;
}) {
  if (contexto === SIN_LEER) return <SinComprobar texto={TEXTO_SIN_COMPROBAR} />;
  if (!contexto) return <SinColegiada />;
  if (!contexto.esModerador) {
    // El jefe titular cuyo hospital aún no tiene colegiada la estrena (como en /colegiada).
    if (contexto.grupo === "jefe") return <Estrenar nombre={contexto.nombre} />;
    return <SinColegiada />;
  }
  const [moderacion, ciclo, telegram] = await Promise.all([
    leerModeracion(cliente, contexto),
    leerEstadoColegiada(cliente).catch(() => null),
    hayTelegram(),
  ]);
  const h = moderacion.hospital;
  return (
    <>
      <Moderadores moderadores={moderacion.moderadores} />
      <section aria-labelledby="titulo-externas" className="flex flex-col gap-1.5">
        <h2
          id="titulo-externas"
          className="px-4 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase"
        >
          Personas de otros servicios
        </h2>
        {ciclo?.estrenado ? (
          <div className="qx cq">
            <PersonasDeLaColegiada cliente={cliente} />
          </div>
        ) : (
          <Moderacion
            hospital={h?.hospital ?? null}
            anfitrion={h?.anfitrion ?? null}
            codigoHospital={h?.codigo ?? null}
            origen={origenPublico(await headers())}
            personas={moderacion.personas}
            moderadores={moderacion.moderadores}
            conCuentaPropia={false}
            telegram={telegram}
            incrustada
          />
        )}
      </section>
    </>
  );
}

function SinColegiada() {
  return (
    <Lista>
      <li className="px-4 py-6">
        <EstadoVacio
          icono="candado"
          titulo="La colegiada la administran sus moderadores"
          descripcion="El jefe dueño de la plataforma y los moderadores nombran moderadores y dan de alta a los médicos y asistentes de otros servicios."
        />
      </li>
    </Lista>
  );
}

/** ¿Está configurado el envío de códigos por Telegram? Si no se sabe, no se ofrece. */
async function hayTelegram(): Promise<boolean> {
  try {
    return await telegramDisponible();
  } catch {
    return false;
  }
}
