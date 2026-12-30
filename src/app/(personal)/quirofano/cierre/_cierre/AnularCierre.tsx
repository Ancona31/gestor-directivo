"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Aviso, Boton, Hoja, clasesBoton } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import type { CierreBd } from "@/lib/datos/quirofano/cierre";
import { SIN_SABER_SI_SE_GUARDO } from "@/lib/dominio/quirofano/sin-respuesta";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { anularCierreAccion } from "@/lib/servidor/quirofano/cierre";

/** Los de siempre, de un toque; «Otro» abre el campo. */
const MOTIVOS = ["Paciente equivocado", "Datos mal capturados", "No se operó"] as const;

/**
 * «Anular cierre» (quirofano-dia.md §3 ter; Ángel, 23-dic): solo el jefe o su suplente, con motivo. La
 * cirugía vuelve a estar por cerrar y su ingreso se retira si nadie lo ha tocado; si Piso ya le puso
 * cama o datos, se dice qué hacer primero.
 */
export function AnularCierre({ c }: { c: CierreBd }) {
  const router = useRouter();
  const [, iniciar] = useTransition();
  const [abierta, setAbierta] = useState(false);
  const [elegido, setElegido] = useState<string | null>(null);
  const [otro, setOtro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idOtro = useId();
  if (!c.puede_anular) return null;
  const motivo = elegido === "Otro" ? otro.trim() : (elegido ?? "");
  const tocado = c.externa?.tocado ?? null;
  const conIngreso = c.externa?.resultado === "creado" && !!c.estancia_id && !c.externa.retirado;

  async function anular() {
    setEnviando(true);
    setError(null);
    const r = await anularCierreAccion(c.cirugia_id, motivo).catch(fallaDeAccionCallada);
    if (!r || !r.ok) {
      setEnviando(false);
      return setError(r ? r.mensaje : SIN_SABER_SI_SE_GUARDO);
    }
    // Vuelve el formulario del cierre: esta pantalla se cambia sola.
    window.scrollTo(0, 0);
    iniciar(() => router.refresh());
  }

  return (
    <>
      <Boton
        variante="peligro-tintado"
        tamano="grande"
        ancho="completo"
        className="mt-5"
        data-anular-cierre=""
        onClick={() => setAbierta(true)}
      >
        Anular cierre
      </Boton>
      <Hoja
        abierto={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={tocado ? "No se puede anular todavía" : "¿Anular el cierre?"}
        tamano="chico"
        acciones={
          tocado ? (
            <EnlaceTransicion
              href={`/censo?paciente=${c.estancia_id}`}
              transicion="avanzar"
              className={clasesBoton({ variante: "relleno", tamano: "grande", ancho: "completo" })}
            >
              Ir a su ingreso
            </EnlaceTransicion>
          ) : (
            <Boton
              variante="peligro"
              tamano="grande"
              ancho="completo"
              disabled={motivo.length < 3 || enviando}
              cargando={enviando}
              data-confirmar-anular=""
              onClick={() => void anular()}
            >
              Anular cierre
            </Boton>
          )
        }
      >
        {tocado ? (
          <Aviso tono="atencion" titulo="Piso ya trabajó en este ingreso">
            {c.cama ? `Tiene la cama ${c.cama}. ` : "Ya le completaron datos. "}
            Primero retira su ingreso por error en Piso; después anula el cierre.
          </Aviso>
        ) : (
          <div className="cz flex flex-col gap-3">
            <p className="text-subencabezado text-texto-secundario">
              La cirugía vuelve a estar por cerrar.
              {conIngreso ? " También se retira su ingreso, que nadie ha tocado." : ""}
              {c.suspendida_operada ? " La cirugía suspendida regresa a Suspendidas." : ""}
            </p>
            <div className="cz-quick" role="group" aria-label="Motivo">
              {[...MOTIVOS, "Otro"].map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={elegido === m}
                  onClick={() => setElegido(m)}
                >
                  {m}
                </button>
              ))}
            </div>
            {elegido === "Otro" ? (
              <label className="flex flex-col gap-1.5" htmlFor={idOtro}>
                <span className="px-1 text-pie text-texto-secundario">¿Cuál?</span>
                <input
                  id={idOtro}
                  className="cz-in"
                  autoFocus
                  maxLength={300}
                  value={otro}
                  onChange={(ev) => setOtro(ev.target.value)}
                />
              </label>
            ) : null}
            {error ? (
              <Aviso tono="error" anunciar="urgente">
                {error}
              </Aviso>
            ) : null}
          </div>
        )}
      </Hoja>
    </>
  );
}
