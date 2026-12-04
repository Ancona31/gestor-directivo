/**
 * La cama escrita en una insignia o una celda angosta (0500: hasta 8 caracteres). La letra baja un
 * escalón con camas anchas («MI-214») y otro con las más anchas («AISLADO3», «WWWWWWWW»), así cabe
 * completa; como defensa, si aun así llegara algo más largo (una cama de antes de 0500), se corta
 * con «…» y el texto completo queda en `title`: nunca empuja ni se encima con lo de al lado.
 */
import { escalonCama } from "@/lib/dominio/censo";
import { clases } from "@/componentes/ui";

export type TamanosCama = Record<ReturnType<typeof escalonCama>, string>;

export function TextoCama({
  cama,
  tamanos,
  className,
}: {
  cama: string;
  /** Clase de letra de cada escalón (normal, media, chica). */
  tamanos: TamanosCama;
  className?: string;
}) {
  const escalon = escalonCama(cama);
  return (
    <span
      data-texto-cama={escalon}
      title={escalon === "normal" ? undefined : cama}
      className={clases("block max-w-full truncate", tamanos[escalon], className)}
    >
      {cama}
    </span>
  );
}
