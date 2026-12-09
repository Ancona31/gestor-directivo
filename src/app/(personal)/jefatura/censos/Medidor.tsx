import { clases, EnlaceTransicion } from "@/componentes/ui";
import {
  fechaEnPalabras,
  nivelAlmacenamiento,
  textoTamano,
  type Almacenamiento,
} from "@/lib/dominio/historial-censos";

const RUTA_LIMITE = "/jefatura/servicio";

function textoLimite(mb: number): string {
  return mb >= 1000 ? `${(mb / 1000).toLocaleString("es-MX")} GB` : `${mb} MB`;
}

/**
 * Medidor del archivo de censos (m1, 0691; Ángel, 8 dic: «avisar y seguir guardando»): lo usado
 * contra el límite del servicio, cuántas copias y desde cuándo. Al 80 % avisa en naranja y al 100 %
 * en rojo, y sugiere exportar y depurar; la copia diaria nunca deja de tomarse.
 */
export function Medidor({ a }: { a: Almacenamiento }) {
  const { porcentaje, nivel } = nivelAlmacenamiento(a);
  const color =
    nivel === "lleno" ? "bg-rojo" : nivel === "aviso" ? "bg-naranja" : "bg-acento-solido";
  return (
    <section aria-label="Almacenamiento" className="flex flex-col" data-medidor={nivel}>
      <h2 className="px-4 pb-1.5 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
        Almacenamiento
      </h2>
      <div className="esquina-continua flex flex-col gap-2.5 rounded-grupo bg-superficie px-4 py-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <span
            className="text-encabezado font-semibold text-texto tabular-nums"
            data-medidor-usado=""
          >
            {textoTamano(a.usadoBytes)} de {textoLimite(a.limiteMb)}
          </span>
          <span
            className={clases(
              "text-subencabezado font-semibold tabular-nums",
              nivel === "lleno"
                ? "text-rojo-texto"
                : nivel === "aviso"
                  ? "text-naranja-texto"
                  : "text-texto-secundario",
            )}
            data-medidor-porcentaje={porcentaje}
          >
            {porcentaje} %
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Espacio usado del archivo de censos"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.min(100, porcentaje)}
          className="h-2 overflow-hidden rounded-full bg-relleno"
        >
          <div
            className={clases("h-full rounded-full", color)}
            style={{ width: `${Math.max(porcentaje > 0 ? 2 : 0, Math.min(100, porcentaje))}%` }}
          />
        </div>
        <p className="text-pie text-texto-secundario">
          {a.copias === 1 ? "1 copia" : `${a.copias.toLocaleString("es-MX")} copias`}
          {a.desde ? ` desde el ${fechaEnPalabras(a.desde)}` : ""}. Se guardan para siempre hasta
          que las depures.{" "}
          <EnlaceTransicion href={RUTA_LIMITE} className="font-semibold text-acento">
            Cambiar el límite
          </EnlaceTransicion>
        </p>
        {nivel !== "normal" ? (
          <p
            role="status"
            data-medidor-aviso={nivel}
            className={clases(
              "rounded-md px-3 py-2 text-subencabezado font-semibold",
              nivel === "lleno"
                ? "bg-rojo-suave text-rojo-texto"
                : "bg-naranja-suave text-naranja-texto",
            )}
          >
            {nivel === "lleno"
              ? `El archivo pasó su límite (${porcentaje} %). La copia de cada día se sigue tomando. Exporta los meses viejos y depúralos, o sube el límite.`
              : `El archivo va en el ${porcentaje} % de su límite. Exporta los meses viejos y depúralos para liberar espacio; la copia de cada día se sigue tomando.`}
          </p>
        ) : null}
      </div>
    </section>
  );
}
