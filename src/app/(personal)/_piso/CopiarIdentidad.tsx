"use client";

import { copiarTexto, Icono } from "@/componentes/ui";
import { afiliacionDe } from "@/lib/dominio/censo/afiliacion";

/** Avisa qué quedó copiado: «NSS copiado» y, debajo, el dato. */
type AlCopiar = (titulo: string, dato: string) => void;

const TOCABLE =
  "boton-resorte relative text-left select-text hover:text-acento active:text-acento after:absolute after:content-['']";

/** El nombre del paciente en su encabezado: al tocarlo se copia solo el nombre. */
export function NombreQueSeCopia({ nombre, alCopiar }: { nombre: string; alCopiar: AlCopiar }) {
  return (
    <button
      type="button"
      title="Copiar nombre"
      data-copiar-nombre=""
      onClick={async () => {
        if (await copiarTexto(nombre)) alCopiar("Nombre copiado", nombre);
      }}
      // La línea es baja: el toque llega a 44 px sin mover nada de lugar.
      className={`${TOCABLE} after:-inset-x-1 after:-inset-y-2`}
    >
      {nombre}
      <Icono
        nombre="copiar"
        tamano={15}
        grosor={2.2}
        className="ml-2 inline-block align-baseline text-acento"
      />
    </button>
  );
}

/** El NSS con su agregado, siempre a la vista bajo el nombre: al tocarlo se copia solo el número. */
export function AfiliacionQueSeCopia({
  paciente,
  alCopiar,
}: {
  paciente: { nss?: string | null; nss_completo?: string | null; agregado?: string | null };
  alCopiar: AlCopiar;
}) {
  const a = afiliacionDe(paciente);
  const caja = "flex min-h-11 items-center gap-2 rounded-xl bg-relleno px-3 text-cuerpo";
  const rotulo = <span className="shrink-0 text-pie text-texto-secundario">NSS</span>;
  if (!a)
    return (
      <p className={caja} data-sin-nss="">
        {rotulo}
        <span className="text-texto-secundario">Provisional</span>
      </p>
    );
  return (
    <button
      type="button"
      title="Copiar NSS"
      data-copiar-nss=""
      onClick={async () => {
        if (await copiarTexto(a.copia)) alCopiar("NSS copiado", a.copia);
      }}
      className={`${TOCABLE} ${caja} w-full`}
    >
      {rotulo}
      <span className="min-w-0 flex-1 font-semibold break-words tabular-nums">
        {/* Separado solo a la vista: si se selecciona a mano también sale corrido. */}
        {a.grupos.map((g, i) => (
          <span key={i} className={i ? "ml-[0.3em]" : undefined}>
            {g}
          </span>
        ))}
        {a.agregado ? <span> {a.agregado}</span> : null}
      </span>
      <Icono nombre="copiar" tamano={16} grosor={2.2} className="shrink-0 text-acento" />
    </button>
  );
}
