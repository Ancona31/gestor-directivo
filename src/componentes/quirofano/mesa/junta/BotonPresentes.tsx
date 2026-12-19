"use client";

import { useEffect, useState } from "react";
import { clases } from "@/componentes/ui";
import { inicialesDe } from "@/lib/dominio/quirofano/mesa/junta";
import type { LecturaMesa, PresenteMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { leerPresentesAccion } from "@/lib/servidor/quirofano/mesa/junta";
import { HojaPresentes } from "./HojaPresentes";

const PASTELES = [
  "bg-[#0f6e74] text-white",
  "bg-[#8a4a2b] text-white",
  "bg-[#6e6a10] text-white",
  "bg-[#5f6670] text-white",
  "bg-[#a4206a] text-white",
  "bg-[#3d46a8] text-white",
];
const pastel = (id: string) => {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PASTELES[h % PASTELES.length];
};

/**
 * Bolitas de presentes para la barra superior de la mesa (maqueta: «RK SP JC RP EM +1»): las
 * primeras `maximo` personas con sus iniciales, encimadas a propósito como una pila, y «+N» con el
 * resto. Sin lista (quien no modera) solo dice cuántos. Decorativas: el botón que las contiene lleva
 * el texto.
 */
export function BolitasPresentes({
  presentes,
  total,
  maximo = 5,
}: {
  presentes: Pick<PresenteMesa, "personalId" | "nombre">[] | null;
  total: number;
  maximo?: number;
}) {
  if (!presentes)
    return (
      <span className="inline-flex h-8 items-center rounded-full bg-relleno px-3 text-pie font-semibold whitespace-nowrap tabular-nums">
        {total} {total === 1 ? "presente" : "presentes"}
      </span>
    );
  const vistos = presentes.slice(0, maximo);
  const resto = Math.max(0, total - vistos.length);
  return (
    <span className="flex items-center" aria-hidden="true">
      {vistos.map((p, i) => (
        <span
          key={p.personalId}
          className={clases(
            "grid size-8 place-items-center rounded-full text-[11px] font-bold ring-2 ring-fondo",
            pastel(p.personalId),
            i > 0 && "-ml-1",
          )}
        >
          {inicialesDe(p.nombre)}
        </span>
      ))}
      {resto ? (
        <span
          className={clases(
            "grid h-8 min-w-8 place-items-center rounded-full bg-relleno-fuerte px-1.5 text-[11px] font-bold tabular-nums text-texto ring-2 ring-fondo",
            vistos.length > 0 && "-ml-1",
          )}
        >
          +{resto}
        </span>
      ) : null}
      {!vistos.length && !resto ? (
        <span className="inline-flex h-8 items-center rounded-full bg-relleno px-3 text-pie font-semibold text-texto-secundario">
          Presentes
        </span>
      ) : null}
    </span>
  );
}

/**
 * El botón de presentes de la barra: las bolitas y, al tocar (solo el moderador), la hoja de
 * presentes. Lee la lista solo para el moderador (la base no se la da a nadie más); los demás ven
 * cuántos hay (`lectura.presentes`).
 */
export function BotonPresentes({ lectura }: { lectura: LecturaMesa }) {
  const [abierta, setAbierta] = useState(false);
  const [lista, setLista] = useState<PresenteMesa[] | null>(null);
  const cicloId = lectura.ciclo?.id ?? null;
  const mod = lectura.rol === "moderador";

  useEffect(() => {
    if (!mod || !cicloId) return;
    let vivo = true;
    void leerPresentesAccion({ cicloId })
      .catch(fallaDeAccionCallada)
      .then((r) => {
        if (vivo && r) setLista(r);
      });
    return () => {
      vivo = false;
    };
  }, [mod, cicloId, lectura.generadoEn, lectura.presentes, abierta]);

  if (!cicloId) return null;
  const presentes = lista?.filter((p) => p.presente) ?? null;
  const total = presentes?.length ?? lectura.presentes;
  const texto = `${total} ${total === 1 ? "presente" : "presentes"}`;
  if (!mod)
    return (
      <span className="inline-flex items-center" role="img" aria-label={texto} title={texto}>
        <BolitasPresentes presentes={null} total={total} />
      </span>
    );
  return (
    <>
      <button
        type="button"
        onClick={() => setAbierta(true)}
        aria-label={`Presentes: ${texto}`}
        data-pista="Presentes"
        data-boton-presentes={total}
        className="inline-flex min-h-11 items-center rounded-full px-1 transition-transform duration-100 active:scale-[0.97]"
      >
        <BolitasPresentes presentes={presentes} total={total} />
      </button>
      <HojaPresentes cicloId={cicloId} abierta={abierta} alCerrar={() => setAbierta(false)} />
    </>
  );
}
