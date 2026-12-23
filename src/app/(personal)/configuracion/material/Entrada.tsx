import { clases, EnlaceTransicion, Icono, Insignia, type NombreIcono } from "@/componentes/ui";

/**
 * Una de las tres entradas del inicio de Material de osteosíntesis, todas del mismo peso (maqueta
 * material-configuracion.html). Sin `href` todavía (etapas por construir): se ve, no es un enlace y
 * dice «Próximamente».
 */
export function Entrada({
  icono,
  titulo,
  estado,
  href,
}: {
  icono: NombreIcono;
  titulo: string;
  estado: string;
  /** Sin destino todavía: se ve, pero no es un enlace. */
  href?: string;
}) {
  const cuerpo = (
    <>
      <span
        aria-hidden="true"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-relleno text-acento"
      >
        <Icono nombre={icono} tamano={22} grosor={2} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 md:mt-auto">
        <span className="text-titulo-3 text-texto">{titulo}</span>
        <span className="text-subencabezado text-texto-secundario">{estado}</span>
      </span>
      {href ? (
        <Icono
          nombre="chevron-derecha"
          tamano={17}
          grosor={2.6}
          className="shrink-0 text-texto-cuaternario md:hidden"
        />
      ) : (
        <Insignia tono="gris" className="shrink-0 md:absolute md:top-4 md:right-4">
          Próximamente
        </Insignia>
      )}
    </>
  );
  const caja =
    "esquina-continua relative flex min-h-[4.5rem] w-full items-center gap-3.5 rounded-grupo bg-superficie p-4 text-left shadow-tarjeta md:min-h-[9.5rem] md:flex-col md:items-start md:gap-4 md:p-[18px]";
  return (
    <li className="flex">
      {href ? (
        <EnlaceTransicion
          href={href}
          transicion="avanzar"
          className={clases(
            caja,
            "boton-resorte transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-foco active:bg-superficie-presionada [@media(hover:hover)]:hover:bg-superficie-presionada/60",
          )}
        >
          {cuerpo}
        </EnlaceTransicion>
      ) : (
        <div aria-disabled="true" className={clases(caja, "text-texto-secundario")}>
          {cuerpo}
        </div>
      )}
    </li>
  );
}
