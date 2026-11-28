import { clases } from "./clases";

const pasteles = [
  "bg-[#dbe9ff] text-[#1d4f9c] dark:bg-[#1d3557] dark:text-[#b9d4ff]",
  "bg-[#dcf5e3] text-[#1c6b37] dark:bg-[#183d26] dark:text-[#a6e8bb]",
  "bg-[#ffe7d1] text-[#9a4a06] dark:bg-[#47301a] dark:text-[#ffc996]",
  "bg-[#efe1ff] text-[#6232a8] dark:bg-[#352450] dark:text-[#d9bfff]",
  "bg-[#ffdfe6] text-[#a3234a] dark:bg-[#4a1f2b] dark:text-[#ffb8c8]",
  "bg-[#d8f3f7] text-[#155e75] dark:bg-[#163c44] dark:text-[#a3e5f0]",
];

export interface PropsAvatar {
  /** Iniciales o número corto ("07", "JS"). */
  texto: string;
  /** Semilla para escoger el pastel (p. ej. el id). */
  semilla?: string;
  tamano?: "chico" | "normal" | "grande";
  className?: string;
}

/** Círculo con iniciales sobre un pastel estable por persona. Decorativo. */
export function Avatar({ texto, semilla, tamano = "normal", className }: PropsAvatar) {
  const base = semilla ?? texto;
  let h = 0;
  for (const c of base) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <span
      aria-hidden="true"
      className={clases(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold tabular-nums",
        tamano === "chico"
          ? "size-8 text-pie"
          : tamano === "grande"
            ? "size-16 text-titulo-2"
            : "size-10 text-subencabezado",
        pasteles[h % pasteles.length],
        className,
      )}
    >
      {texto}
    </span>
  );
}
