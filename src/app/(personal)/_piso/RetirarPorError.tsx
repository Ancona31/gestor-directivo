"use client";

/**
 * Solo el jefe: retirar del censo por error, con motivo (sin egreso). Si se pidió una cirugía en ese ingreso, sale la misma tarjeta
 * del egreso con lo que se cancela, y ahí mismo se escribe el motivo: los mismos toques que sin cirugía (1497).
 */
import { enOrden, los, useGuardarEnOrden } from "./cierres-en-orden";
import { lazy, Suspense, useState } from "react";
import { Boton, Campo, Modal } from "@/componentes/ui";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import { tieneCirugiaPorDelante } from "@/lib/dominio/censo";
import { loVistoDe } from "@/lib/dominio/censo/egreso-con-cirugia";
import { loQueConserva, type CirugiasDelRegistro } from "@/lib/dominio/censo/registro-por-error";
import { guardarAccion, siFallaLaAccion } from "@/lib/navegacion/acciones";
import { leerCirugiasDelRegistroAccion, retirarPorErrorAccion } from "./acciones";
import { usePiso } from "./contexto";
import { useRegistroQuitado } from "./registro-quitado";
import { soloLeer } from "@/lib/navegacion/fila";

const Tarjeta = lazy(() =>
  import("@/componentes/censo/salidas/RegistroConCirugia").then((m) => ({
    default: m.RegistroConCirugia,
  })),
);

const NINGUNA: CirugiasDelRegistro = { cirugias: [], separadas: [] };

/** Sin respuesta en este tiempo se abre igual: al guardar, la base dice si hay cirugía. */
const TOPE_MS = 2_500;

export function useRetirarPorError(p: PacienteDelCenso) {
  const piso = usePiso();
  const terminado = useRegistroQuitado();
  const [abierto, setAbierto] = useState(false);
  const [abriendo, setAbriendo] = useState(false);
  const [{ cirugias, separadas }, setCirugias] = useState(NINGUNA);
  const [cambio, setCambio] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useGuardarEnOrden();

  async function abrir() {
    if (abriendo) return;
    setError(null);
    setCambio(false);
    let leidas = NINGUNA;
    if (tieneCirugiaPorDelante(p)) {
      setAbriendo(true);
      const r = await Promise.race([
        soloLeer(leerCirugiasDelRegistroAccion, p.estancia_id).catch(siFallaLaAccion(() => null)),
        new Promise<null>((listo) => window.setTimeout(() => listo(null), TOPE_MS)),
      ]);
      setAbriendo(false);
      if (r?.ok) leidas = r.valor;
    }
    setCirugias(leidas);
    setAbierto(true);
  }

  function retirar() {
    guardarAccion(
      iniciar,
      {
        nombre: "Retirar por error",
        accion: enOrden(retirarPorErrorAccion, { de: los() }),
        args: () => [p.estancia_id, motivo, loVistoDe(cirugias)],
        repetible: true,
      },
      (r) => {
        if (!r.ok) {
          if (r.sesionVencida) piso.revisar(r);
          setError(r.error);
          return;
        }
        setError(null);
        if (!r.valor.hecho) {
          setCambio(cirugias.length > 0);
          setCirugias(r.valor);
          return;
        }
        setMotivo("");
        setAbierto(false);
        terminado("retirar", p, r.valor, cirugias);
      },
    );
  }

  const cerrar = () => setAbierto(false);
  const conTarjeta = cirugias.length > 0;
  const conserva = loQueConserva(separadas);
  const campo = (
    <Campo
      variante="area"
      etiqueta={`Motivo · ${p.paciente.nombre}`}
      placeholder="Ej. Se capturó dos veces"
      rows={2}
      value={motivo}
      onChange={(e) => setMotivo(e.target.value)}
      error={(!conTarjeta && error) || undefined}
      maxLength={300}
    />
  );
  const nodo = (
    <>
      <Modal
        abierto={abierto && !conTarjeta}
        alCerrar={cerrar}
        titulo="Retirar por error"
        descripcion={`Sale del censo sin egreso y no cuenta en ninguna estadística. Se puede restituir desde Jefatura.${conserva ? ` ${conserva}` : ""}`}
        tamano="chico"
        cerrarConVelo={!motivo}
        acciones={
          <>
            <Boton
              variante="peligro"
              onClick={retirar}
              cargando={guardando}
              textoCargando="Guardando…"
              disabled={!motivo.trim()}
            >
              Retirar del censo
            </Boton>
            <Boton variante="gris" onClick={cerrar}>
              Cancelar
            </Boton>
          </>
        }
      >
        {conTarjeta ? null : campo}
      </Modal>
      {conTarjeta ? (
        <Suspense>
          <Tarjeta
            abierto={abierto}
            como="retirar"
            paciente={p.paciente.nombre}
            cirugias={cirugias}
            conserva={conserva}
            cambio={cambio}
            motivo={campo}
            listo={!!motivo.trim()}
            guardando={guardando}
            error={error}
            alConfirmar={retirar}
            alCerrar={cerrar}
          />
        </Suspense>
      ) : null}
    </>
  );
  return { abrir: () => void abrir(), abriendo, nodo };
}
