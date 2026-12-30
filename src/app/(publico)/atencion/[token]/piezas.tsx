"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { Aviso, Icono, IconoRecuadro } from "@/componentes/ui";
import { diaCompleto, horaHablada, renglonesDeFaltas, type Falta } from "@/lib/dominio/atencion";
import type { Pedir } from "./usePaciente";

export const Titulo = ({ children }: { children: ReactNode }) => (
  <h1 className="text-titulo-1 font-bold text-balance">{children}</h1>
);
export const Ayuda = ({ children }: { children: ReactNode }) => (
  <p className="mt-1.5 text-cuerpo text-texto-secundario">{children}</p>
);
/** Lo que se toca para seguir, siempre abajo. */
export const Final = ({ children }: { children: ReactNode }) => (
  <div className="mt-auto flex flex-col gap-3">{children}</div>
);
export const Tarjeta = ({ children, fuerte }: { children: ReactNode; fuerte?: boolean }) => (
  <div
    className={`esquina-continua flex flex-col gap-1.5 rounded-grupo px-5 py-6 text-center ${
      fuerte ? "bg-acento-solido text-sobre-acento" : "bg-superficie"
    }`}
  >
    {children}
  </div>
);

export function Atras({ alVolver }: { alVolver: () => void }) {
  return (
    <button
      type="button"
      onClick={alVolver}
      className="-mt-3 -mb-3 -ml-1.5 flex min-h-toque items-center gap-0.5 self-start text-cuerpo font-medium text-acento active:opacity-50"
    >
      <Icono nombre="chevron-derecha" tamano={21} grosor={2.4} className="rotate-180" />
      Atrás
    </button>
  );
}

/** Va siempre, para todos: así su presencia no dice nada de cómo salió un estudio. */
export const Informes = () => (
  <p className="px-2 text-center text-cuerpo text-balance text-texto-secundario">{INFORMES}</p>
);
/** El día y la hora probables. */
export const Cuando = ({
  que,
  fecha,
  hora,
}: {
  que: string;
  fecha: string;
  hora: string | null;
}) => (
  <Tarjeta>
    <p className="text-cuerpo text-texto-secundario">{que}</p>
    <p className="text-titulo-grande font-bold text-balance">{diaCompleto(fecha)}</p>
    {hora ? <p className="text-titulo-2 font-semibold tabular-nums">{horaHablada(hora)}</p> : null}
  </Tarjeta>
);

export const YA_PROGRAMADA = "Su cirugía ya está programada";
/** Ya se programó y su lugar no está confirmado: no se dice el día. */
export const EnProgramacion = () => (
  <Tarjeta>
    <p className="text-titulo-3 font-semibold text-balance">Su cirugía está en programación.</p>
    <p className="text-cuerpo text-texto-secundario">Falta confirmar la fecha.</p>
  </Tarjeta>
);
export const SE_SUSPENDIO = "Su cirugía se suspendió";
export const EnRevision = () => (
  <Tarjeta>
    <p className="text-titulo-1 font-bold text-balance">Jefatura está revisando su caso</p>
    <p className="text-cuerpo text-texto-secundario">Aquí va a ver su fecha nueva.</p>
  </Tarjeta>
);
/** Mientras Piso lo tenga grave, solo esto (Ángel, 30-dic). */
export const Delicado = () => (
  <Solo
    titulo="El paciente está delicado."
    texto="Acuda con su médico tratante para recibir informes."
  />
);
/** Su día ya pasó y Quirófano no la ha cerrado ni movido. */
export const YaPasoSuDia = ({ fecha, children }: { fecha: string; children?: ReactNode }) => (
  <Tarjeta>
    <p className="text-titulo-3 font-semibold text-balance">
      {`Su cirugía estaba programada para el ${diaCompleto(fecha).toLowerCase()}.`}
    </p>
    <p className="text-cuerpo text-texto-secundario">
      Estamos actualizando su información; vuelva a consultar más tarde.
    </p>
    {children}
  </Tarjeta>
);

export const INFORMES = "Pregunte cómo sigue en el módulo de informes.";

export function Solo({
  titulo,
  texto,
  children,
}: {
  titulo: string;
  texto: string;
  children?: ReactNode;
}) {
  return (
    <>
      <div className="my-auto text-center" role="status">
        <Titulo>{titulo}</Titulo>
        <Ayuda>{texto}</Ayuda>
      </div>
      {children}
    </>
  );
}

/** Manda, y dice qué pasó sin borrar lo escrito. */
export function useEnvio(pedir: Pedir) {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function enviar(
    p: Parameters<Pedir>[0],
    alTerminar: (r: Awaited<ReturnType<Pedir>>) => void,
  ) {
    if (enviando) return;
    setEnviando(true);
    setError(null);
    const r = await pedir(p);
    setEnviando(false);
    setError(r.error);
    if (!r.error) alTerminar(r);
  }
  return {
    enviando,
    enviar,
    aviso: error ? (
      <Aviso tono="error" anunciar="urgente">
        {error}
      </Aviso>
    ) : null,
  };
}

/** Una cosa que se puede pedir. */
export function Opcion({
  icono,
  color,
  titulo,
  detalle,
  ocupada,
  onClick,
}: {
  icono: ComponentProps<typeof IconoRecuadro>["icono"];
  color: ComponentProps<typeof IconoRecuadro>["color"];
  titulo: string;
  detalle?: string;
  ocupada?: boolean;
  /** Sin él no se toca: su detalle dice dónde se hace. */
  onClick?: () => void;
}) {
  const clase =
    "esquina-continua flex min-h-20 items-center gap-3.5 rounded-grupo bg-superficie px-4 py-3 text-left";
  const contenido = (
    <>
      <IconoRecuadro icono={icono} color={color} className="size-11! rounded-[13px]!" />
      <span className="min-w-0 flex-1 text-titulo-3 font-semibold">
        {titulo}
        {detalle ? (
          <small className="block text-subencabezado font-normal text-texto-secundario">
            {detalle}
          </small>
        ) : null}
      </span>
      {onClick ? (
        <Icono nombre="chevron-derecha" tamano={18} className="text-texto-cuaternario" />
      ) : null}
    </>
  );
  if (!onClick) return <div className={clase}>{contenido}</div>;
  return (
    <button type="button" onClick={onClick} disabled={ocupada} className={`boton-resorte ${clase}`}>
      {contenido}
    </button>
  );
}

/** Lleva al primer campo que falta. */
export const enfocar = (forma: HTMLFormElement, campo: string) =>
  forma.querySelector<HTMLElement>(`[name="${campo}"]`)?.focus();

export const Cuidado = ({ children }: { children: ReactNode }) => (
  <p className="esquina-continua flex gap-2.5 rounded-grupo bg-naranja-suave px-4 py-3.5 text-cuerpo font-semibold text-naranja-texto">
    <Icono nombre="atencion" tamano={20} className="mt-0.5 shrink-0" />
    {children}
  </p>
);

/** Sus estudios y su material, con las frases fijas: los que ya están o los que faltan. */
export const LoSuyo = ({
  titulo,
  cuales,
  valoraciones,
  ya = false,
}: {
  titulo: string;
  cuales: Falta[];
  valoraciones?: (string | null)[];
  ya?: boolean;
}) => (
  <section className="flex flex-col gap-2">
    <h2 className="px-1 text-encabezado font-semibold">{titulo}</h2>
    <ul className="esquina-continua divide-y divide-separador rounded-grupo bg-superficie">
      {renglonesDeFaltas(cuales, valoraciones).map((f) => (
        <li
          key={f}
          className="flex min-h-14 items-center gap-3 px-4 py-2.5 text-titulo-3 font-medium"
        >
          {ya ? (
            <Icono nombre="cheque" tamano={28} grosor={2.6} className="shrink-0 text-verde-texto" />
          ) : (
            <span
              aria-hidden
              className="size-7 shrink-0 rounded-full border-[2.5px] border-naranja-texto"
            />
          )}
          {f}
        </li>
      ))}
    </ul>
  </section>
);
