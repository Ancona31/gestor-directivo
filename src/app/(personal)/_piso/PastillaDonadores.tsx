import { clases, Icono } from "@/componentes/ui";
import { textoDonadores, type DonadoresPaciente } from "@/lib/dominio/censo";

const TONOS = {
  verde: "bg-verde-suave text-verde-texto",
  naranja: "bg-naranja-suave text-naranja-texto",
  gris: "bg-relleno text-texto-secundario",
} as const;

/**
 * «Donadores: 1 de 2» en la ficha (pedido 127 f). Solo desde que alguien contesta cuántos llegaron. Si se
 * contestó 0 y sigue pendiente, debajo, el comentario que se dejó.
 */
export function PastillaDonadores({
  donadores,
}: {
  donadores: DonadoresPaciente | null | undefined;
}) {
  const t = textoDonadores(donadores);
  if (!t) return null;
  const comentario = Object.values(donadores!.abiertos)
    .flatMap((cuentas) => cuentas.at(-1) ?? [])
    .sort((a, b) => Date.parse(a.en) - Date.parse(b.en))
    .at(-1)?.comentario;
  return (
    <div className="flex flex-col items-start gap-1 pt-1">
      <p
        data-donadores-ficha=""
        className={clases(
          "inline-flex items-center gap-1.5 rounded-[10px] py-1.5 pr-2.5 pl-2 text-subencabezado",
          TONOS[t.tono],
        )}
      >
        <Icono nombre="gota" tamano={16} grosor={2.1} className="shrink-0" />
        {t.texto}
      </p>
      {comentario ? (
        <p className="text-pie wrap-anywhere text-texto-secundario select-text">{comentario}</p>
      ) : null}
    </div>
  );
}
