import { notFound, unstable_rethrow } from "next/navigation";
import { CopiaColegiada } from "@/componentes/quirofano/copia/CopiaColegiada";
import { Pantalla } from "@/componentes/ui";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { abrirColegiadaGuardada } from "@/lib/datos/quirofano/copias";
import { colegiadaVecina, type CopiaDeColegiada } from "@/lib/dominio/quirofano/copias";
import { FallaLectura } from "../../../jefatura/_componentes/FallaLectura";

/** La copia de una colegiada, en cualquiera de las dos entradas a la mesa (`ruta`: su lista). */
export async function CopiaDeLaColegiada({
  cliente,
  ciclo,
  ruta,
}: {
  cliente: ClienteSupabase;
  ciclo: string;
  ruta: string;
}) {
  let leida: Awaited<ReturnType<typeof abrirColegiadaGuardada>> | undefined;
  try {
    leida = await abrirColegiadaGuardada(cliente, ciclo);
  } catch (e) {
    unstable_rethrow(e);
  }
  if (leida === null) notFound();
  if (!leida)
    return (
      <Pantalla
        titulo="Colegiada anterior"
        volver={{ href: ruta, etiqueta: "Colegiadas anteriores" }}
      >
        <FallaLectura que="la copia de esa colegiada" className="px-4" />
      </Pantalla>
    );
  const enlace = (c: CopiaDeColegiada | null) =>
    c ? { href: `${ruta}/${c.cicloId}`, texto: colegiadaVecina(c) } : null;
  return (
    <CopiaColegiada
      copia={leida.copia}
      lectura={leida.lectura}
      volver={{ href: ruta, texto: "Colegiadas anteriores" }}
      anterior={enlace(leida.vecinas.anterior)}
      siguiente={enlace(leida.vecinas.siguiente)}
    />
  );
}
