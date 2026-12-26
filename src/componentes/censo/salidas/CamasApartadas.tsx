"use client";

/**
 * Camas apartadas por una salida de la unidad (0191), donde alguien choca con ellas: al elegir cama
 * en el ingreso y en el cambio de cama. Cada una se ve "Apartada · Nombre · fuera desde 10:30" y
 * ofrece "Liberar y usar" con una confirmación integrada en el renglón (no un diálogo del
 * navegador): quien está fuera sigue en el censo, sin cama, y queda registrado quién la liberó. Si no se pudo, el aviso se queda
 * aunque su renglón ya no esté, y si la cama quedó libre ofrece usarla (1359).
 */
import { useState } from "react";
import { useReloj } from "@/componentes/RelojDelHospital";
import { Aviso, Boton, EncabezadoGrupo, clases } from "@/componentes/ui";
import { horaCorta, queYDonde } from "@/lib/dominio/censo";
import type { CamaApartada } from "./camas-apartadas";

export interface FalloDeCama {
  titulo: string;
  texto: string;
}

/** Lo que contestó «Liberar la cama» cuando no la liberó. */
export const falloAlLiberar = (r: { codigo: string; error: string }): FalloDeCama => ({
  titulo: r.codigo === "red" ? "No llegó la respuesta" : "No se liberó",
  texto: r.error,
});

export function CamasApartadas({
  apartadas,
  libres,
  alUsar,
  alUsarLibre,
}: {
  apartadas: readonly CamaApartada[];
  /** Las que están libres ahora: tras un aviso, se ofrece usar la misma si quedó libre. */
  libres: readonly string[];
  /** Libera la cama y la usa; devuelve qué no se pudo (o null si salió bien). */
  alUsar: (c: CamaApartada) => Promise<FalloDeCama | null>;
  alUsarLibre: (cama: string) => Promise<FalloDeCama | null>;
}) {
  const reloj = useReloj();
  const [abierta, setAbierta] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<(FalloDeCama & { cama: string }) | null>(null);
  if (!apartadas.length && !error) return null;
  const aviso = error ? (
    <Aviso tono="atencion" titulo={error.titulo} anunciar="urgente">
      <span className="flex flex-col items-start gap-2.5">
        {error.texto}
        {libres.includes(error.cama) ? (
          <Boton
            variante="tintado"
            tamano="compacto"
            cargando={ocupado}
            onClick={async () => {
              setOcupado(true);
              const e = await alUsarLibre(error.cama);
              setOcupado(false);
              setError(e && { ...e, cama: error.cama });
            }}
          >
            Usar la {error.cama}: está libre
          </Boton>
        ) : null}
      </span>
    </Aviso>
  ) : null;
  // El aviso va en su renglón; si ya no está (la cama cambió), arriba de los demás.
  const enSuRenglon = !!error && apartadas.some((c) => c.cama === error.cama && abierta === c.cama);
  return (
    <>
      {enSuRenglon ? null : aviso}
      {apartadas.length ? <EncabezadoGrupo>Apartadas · {apartadas.length}</EncabezadoGrupo> : null}
      <div role="group" aria-label="Camas apartadas" className="flex flex-col gap-2.5">
        {apartadas.map((c) => {
          const confirmando = abierta === c.cama;
          return (
            <div
              key={c.cama}
              data-cama-apartada={c.cama}
              className="esquina-continua flex flex-col rounded-[20px] bg-superficie py-2.5 pr-3 pl-3 shadow-[0_0_0_0.5px_var(--vidrio-canto)]"
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex min-w-12 shrink-0 items-center justify-center rounded-[12px] bg-relleno px-2 py-2 text-[18px] font-bold tracking-[-0.02em] text-texto-secundario tabular-nums">
                  {c.cama}
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[16px] leading-5 font-semibold tracking-[-0.02em] text-texto">
                    Apartada · {c.nombre}
                  </b>
                  <small
                    className="block truncate text-pie leading-[17px] text-texto-secundario"
                    suppressHydrationWarning
                  >
                    Fuera desde {horaCorta(c.salioEn, reloj.ahora(), reloj.zona)} ·{" "}
                    {queYDonde({ ...c, motivo_texto: c.motivoTexto })}
                  </small>
                </span>
                {confirmando ? null : (
                  <Boton
                    variante="tintado"
                    tamano="compacto"
                    disabled={ocupado}
                    aria-label={`Liberar y usar la cama ${c.cama}`}
                    onClick={() => {
                      setError(null);
                      setAbierta(c.cama);
                    }}
                  >
                    Liberar y usar
                  </Boton>
                )}
              </div>
              {confirmando ? (
                <div
                  data-confirmar-liberar=""
                  className="mt-2.5 flex animate-aparecer flex-col gap-2.5"
                >
                  <p className="text-pie text-texto-secundario">
                    {c.nombre} sigue en el censo, sin cama; al volver se le asigna una. Queda
                    registrado que tú la liberaste.
                  </p>
                  {enSuRenglon ? aviso : null}
                  <div className={clases("flex gap-2")}>
                    <Boton
                      variante="gris"
                      tamano="compacto"
                      className="flex-1"
                      disabled={ocupado}
                      onClick={() => {
                        setAbierta(null);
                        setError(null);
                      }}
                    >
                      Cancelar
                    </Boton>
                    <Boton
                      variante="relleno"
                      tamano="compacto"
                      className="flex-1"
                      cargando={ocupado}
                      textoCargando="Liberando…"
                      data-confirmar-cama={c.cama}
                      onClick={async () => {
                        setOcupado(true);
                        const e = await alUsar(c);
                        setOcupado(false);
                        if (e) setError({ ...e, cama: c.cama });
                        else setAbierta(null);
                      }}
                    >
                      Liberar y usar la {c.cama}
                    </Boton>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </>
  );
}
