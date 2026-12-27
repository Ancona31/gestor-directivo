"use client";

import { useId, useState } from "react";
import { clases, Icono, Menu } from "@/componentes/ui";
import {
  esGrado,
  problemaPeriodo,
  type AltaDeResidente,
  type SolicitudBandeja,
} from "@/lib/acceso/registro";
import { GRADOS, type Grado } from "@/lib/dominio/plantilla";

export const FECHA =
  "min-h-11 rounded-[10px] bg-relleno px-3 text-subencabezado text-texto tabular-nums disabled:opacity-40";
export const TOQUE =
  "inline-flex min-h-11 items-center justify-center rounded-[10px] text-subencabezado font-semibold transition-transform duration-(--duracion-corta) active:scale-[0.97] disabled:opacity-40 motion-reduce:transition-none";

/**
 * Lo que falta para autorizar a un residente (maqueta del pedido 120): su grado, que llega puesto y se
 * corrige tocándolo; al rotante, su periodo; y su guardia: tocarla autoriza. «Asignar después» autoriza
 * sin guardia. Si el servicio aún no tiene guardias, solo «Autorizar».
 */
export function AutorizarResidente({
  s,
  guardias,
  hoy,
  bloqueado,
  alAutorizar,
}: {
  s: SolicitudBandeja;
  guardias: readonly { id: string; nombre: string }[];
  /** Hoy en el reloj del hospital (AAAA-MM-DD). */
  hoy: string;
  bloqueado: boolean;
  alAutorizar: (alta: AltaDeResidente) => void;
}) {
  const id = useId();
  const [grado, setGrado] = useState<Grado | null>(esGrado(s.grado) ? s.grado : null);
  const [inicio, setInicio] = useState(hoy);
  const [fin, setFin] = useState("");
  const problema = s.rotante ? problemaPeriodo(inicio, fin, hoy) : null;
  const falta = bloqueado || !grado || (s.rotante && (!inicio || !fin || problema !== null));
  const verbo = s.estado === "rechazada" ? "Autorizar de todos modos" : "Autorizar";
  const poner = (guardia: string | null) =>
    grado &&
    alAutorizar({
      grado,
      guardia,
      inicio: s.rotante ? inicio : null,
      fin: s.rotante ? fin : null,
    });

  return (
    <span
      className={clases(
        "flex flex-wrap items-center gap-x-4 gap-y-2.5",
        !s.rotante && "@[900px]:gap-x-2",
      )}
      data-autorizar-residente=""
    >
      <span className="flex items-center gap-2">
        <span
          className={clases(
            "text-subencabezado text-texto-secundario",
            !s.rotante && "@[900px]:hidden",
          )}
        >
          Grado
        </span>
        <Menu
          etiqueta={`Grado de ${s.nombre}: ${grado ?? "falta"}. Cambiar`}
          titulo="Grado"
          compacto
          opciones={GRADOS.map((g) => ({
            etiqueta: g,
            marcada: g === grado,
            alElegir: () => setGrado(g),
          }))}
          disparador={
            <>
              {grado ?? "Elegir"}
              <Icono nombre="chevron-abajo" tamano={14} grosor={2.4} />
            </>
          }
          claseDisparador={clases(
            TOQUE,
            "gap-1 px-3",
            grado ? "bg-relleno text-texto" : "bg-naranja-suave text-naranja-texto",
          )}
        />
      </span>
      {s.rotante ? (
        <span className="flex flex-wrap items-center gap-2 text-subencabezado text-texto-secundario">
          <span className="flex items-center gap-2">
            <label htmlFor={`${id}-inicio`}>Rota del</label>
            <input
              id={`${id}-inicio`}
              type="date"
              value={inicio}
              disabled={bloqueado}
              onChange={(e) => setInicio(e.target.value)}
              className={FECHA}
            />
          </span>
          <span className="flex items-center gap-2">
            <label htmlFor={`${id}-fin`}>al</label>
            <input
              id={`${id}-fin`}
              type="date"
              aria-label="Último día de su rotación"
              value={fin}
              min={inicio > hoy ? inicio : hoy}
              disabled={bloqueado}
              aria-invalid={problema !== null}
              aria-describedby={`${id}-problema`}
              onChange={(e) => setFin(e.target.value)}
              className={FECHA}
            />
          </span>
          <span id={`${id}-problema`} role="status" className="text-rojo-texto">
            {problema}
          </span>
        </span>
      ) : null}
      {guardias.length ? (
        <span
          role="group"
          aria-labelledby={`${id}-guardia`}
          className="flex flex-wrap items-center gap-1.5"
        >
          <span id={`${id}-guardia`} className="pr-0.5 text-subencabezado text-texto-secundario">
            {verbo} en la guardia
          </span>
          {guardias.map((g) => (
            <button
              key={g.id}
              type="button"
              disabled={falta}
              onClick={() => poner(g.id)}
              aria-label={`${g.nombre}: autorizar a ${s.nombre} en esta guardia`}
              className={clases(TOQUE, "min-w-11 bg-verde-suave px-3 text-verde-texto")}
            >
              {g.nombre}
            </button>
          ))}
          <button
            type="button"
            disabled={falta}
            onClick={() => poner(null)}
            aria-label={`Asignar después la guardia de ${s.nombre} y autorizar`}
            className={clases(TOQUE, "bg-relleno px-3 text-texto")}
          >
            Asignar después
          </button>
        </span>
      ) : (
        <button
          type="button"
          disabled={falta}
          onClick={() => poner(null)}
          aria-label={`${verbo} a ${s.nombre}`}
          className={clases(TOQUE, "bg-verde px-4 text-sobre-verde")}
        >
          {verbo}
        </button>
      )}
    </span>
  );
}
