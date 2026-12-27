import { unstable_rethrow } from "next/navigation";
import { EstadoVacio, FilaLista, Lista, Pantalla } from "@/componentes/ui";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerCopiasDeColegiadas } from "@/lib/datos/quirofano/copias";
import {
  rangoDeColegiada,
  textoCirugias,
  textoGuardadaCorto,
  type CopiaDeColegiada,
} from "@/lib/dominio/quirofano/copias";
import { fechaEnPalabras } from "@/lib/dominio/historial-censos";
import { FallaLectura } from "../../../jefatura/_componentes/FallaLectura";

/**
 * «Colegiadas anteriores» (1572): una copia de cada colegiada del hospital, como quedó al terminar su
 * último día. La misma lista en las dos entradas a la mesa (`ruta`).
 */
export async function ListadoDeColegiadas({
  cliente,
  ruta,
  volver,
}: {
  cliente: ClienteSupabase;
  ruta: string;
  volver: string;
}) {
  let copias: CopiaDeColegiada[] | null = null;
  try {
    copias = await leerCopiasDeColegiadas(cliente);
  } catch (e) {
    unstable_rethrow(e);
  }
  const primera = copias?.at(-1);
  return (
    <Pantalla
      titulo="Colegiadas anteriores"
      volver={{ href: volver, etiqueta: "Colegiada" }}
      subtitulo="Una copia de cada colegiada, como quedó al terminar su último día. No se modifica."
    >
      {!copias ? (
        <FallaLectura que="las colegiadas anteriores" className="px-4" />
      ) : primera ? (
        <div className="flex flex-col gap-4 pb-8" data-colegiadas-anteriores="">
          <Lista aria-label="Colegiadas anteriores">
            {copias.map((c) => (
              <FilaLista
                key={c.id}
                href={`${ruta}/${c.cicloId}`}
                titulo={<span data-colegiada-guardada={c.desde}>{rangoDeColegiada(c)}</span>}
                detalle={`${textoGuardadaCorto(c)} · ${textoCirugias(c.cirugias)}`}
              />
            ))}
          </Lista>
          <p className="px-4 text-pie text-texto-secundario" data-copias-inicio={primera.desde}>
            Las copias empiezan con la colegiada del {fechaEnPalabras(primera.desde)}.
          </p>
        </div>
      ) : (
        <EstadoVacio
          icono="calendario"
          titulo="Aún no hay copias"
          descripcion="Cada colegiada se guarda sola a las 23:59 de su último día."
        />
      )}
    </Pantalla>
  );
}
