import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EstadoVacio, MarcaAutoria } from "@/componentes/ui";
import { DEMASIADAS_ENTRADAS } from "@/lib/acceso/configuracion-acceso";
import { RUTA_ENTRAR_JEFE } from "@/lib/acceso/rutas-acceso";
import { SIN_LEER, SIN_SABER, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";

export const metadata: Metadata = {
  title: "Pide el enlace",
  robots: { index: false, follow: false },
};

/**
 * Página única para "sin sesión", "sesión revocada", "enlace no válido" y "demasiados
 * intentos": no revela cuál de ellos fue. Tres excepciones, que no dependen de la persona ni
 * del enlace: `?motivo=limite` (Supabase rechazó la sesión por su límite de inicios anónimos: que
 * espere), `?motivo=sin_leer` (el sistema falló y no se pudo comprobar nada: no dice si el enlace
 * existe) y `?motivo=sin_saber` (se perdió la respuesta al abrirlo: pudo quedar usado). Cualquier otro motivo se ignora.
 * «Jefatura» lleva a la entrada con cuenta: el jefe que cerró sesión también puede llegar aquí con «Atrás».
 * El motivo se lee dentro de un Suspense: el resto de la página sigue siendo estático.
 */
export default function SinAcceso({ searchParams }: PageProps<"/sin-acceso">) {
  return (
    <>
      <main className="flex flex-1 items-center justify-center p-6">
        <Suspense fallback={null}>
          <AvisoSegunMotivo searchParams={searchParams} />
        </Suspense>
      </main>
      <MarcaAutoria lugar="entrada" />
    </>
  );
}

async function AvisoSegunMotivo({
  searchParams,
}: {
  searchParams: PageProps<"/sin-acceso">["searchParams"];
}) {
  const { motivo } = await searchParams;
  if (motivo === SIN_LEER)
    return (
      <EstadoVacio
        icono="atencion"
        titulo={TEXTO_SIN_COMPROBAR}
        descripcion="Abre otra vez tu enlace."
      />
    );
  if (motivo === SIN_SABER)
    return (
      <EstadoVacio
        icono="atencion"
        titulo="No sabemos si se terminó"
        descripcion="Abre otra vez tu enlace; si ya no sirve, pide uno nuevo a tu jefe de servicio."
      />
    );
  return <Aviso limite={motivo === "limite"} />;
}

function Aviso({ limite }: { limite: boolean }) {
  return (
    <EstadoVacio
      icono={limite ? "reloj" : "persona"}
      titulo={limite ? "Espera un minuto" : "Pide el enlace a tu jefe de servicio"}
      descripcion={
        limite
          ? DEMASIADAS_ENTRADAS
          : "Para entrar necesitas el enlace vigente de tu servicio. Ábrelo desde este dispositivo."
      }
      accion={
        limite ? null : (
          <Link
            href={RUTA_ENTRAR_JEFE}
            className="inline-flex min-h-toque items-center text-pie text-texto-secundario underline-offset-2 hover:underline"
          >
            Jefatura
          </Link>
        )
      }
    />
  );
}
