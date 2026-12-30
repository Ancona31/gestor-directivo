"use client";

/**
 * Tarjeta con lo que quedó al egresar a quien tenía cirugía programada: «Se canceló», con «Deshacer»; y, al deshacer, si la cirugía
 * regresó a su lugar o quedó por programar (1590, maqueta egresar-con-cirugia c, d y e). Va en el marco del personal, encima de la
 * pantalla a la que se regresó.
 */
import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Aviso, Boton, CuadroIcono, TarjetaModal } from "@/componentes/ui";
import { RenglonesCirugia } from "@/componentes/censo/salidas/RenglonesCirugia";
import { camaQuePerdio } from "@/lib/dominio/censo";
import { loQueRegreso } from "@/lib/dominio/censo/egreso-con-cirugia";
import { noSabemos } from "@/lib/navegacion/acciones";
import { deshacerEseEgresoAccion } from "../censo/[estancia]/acciones-salidas";
import { deshacerRegistroAccion } from "./acciones";
import { useAnunciaDeshacer } from "./deshacer-a-la-vista";
import {
  mostrarResultado,
  useResultadoDeEgreso,
  type EgresadoSinCirugia,
  type ResultadoDeEgreso,
} from "./resultado-egreso";

export function ResultadoDelEgreso() {
  const vigente = useResultadoDeEgreso();
  const router = useRouter();
  // Mientras la tarjeta se va, sigue diciendo lo mismo.
  const [ultimo, setUltimo] = useState<ResultadoDeEgreso | null>(vigente);
  if (vigente && vigente !== ultimo) setUltimo(vigente);
  const r = vigente ?? ultimo;
  const [error, setError] = useState<string | null>(null);
  const [deshaciendo, iniciar] = useTransition();
  const idTitulo = useId();
  useAnunciaDeshacer(vigente?.tipo === "egresado");

  const listo = () => {
    if (deshaciendo) return;
    setError(null);
    mostrarResultado(null);
  };
  const deshacer = (e: EgresadoSinCirugia) =>
    iniciar(async () => {
      setError(null);
      const d = await (
        e.deshace === "registro"
          ? deshacerRegistroAccion(e.estanciaId, e.egreso)
          : deshacerEseEgresoAccion(e.estanciaId, { egreso: e.egreso, desde: "aviso" })
      ).catch(noSabemos);
      if (d.ok)
        mostrarResultado({
          tipo: "regreso",
          paciente: e.paciente,
          cama: d.valor.cama,
          perdida: camaQuePerdio(e, d.valor.cama),
          cirugia: loQueRegreso(d.valor.cirugias, e.confirmados),
        });
      else setError(d.error);
      router.refresh();
    });

  if (!r) return null;
  const regreso = r.tipo === "regreso" ? r : null;
  const egresado = r.tipo === "egresado" ? r : null;
  const titulo = egresado ? egresado.titulo : "Sigue en el censo";
  const detalle = egresado
    ? egresado.detalle
    : regreso?.perdida
      ? `Sin cama: la ${regreso.perdida} ya la ocupa otro paciente`
      : [regreso?.cama ? `Cama ${regreso.cama}` : "Espera cama", regreso?.cirugia?.estado]
          .filter(Boolean)
          .join(" · ");
  return (
    <TarjetaModal
      abierto={vigente !== null}
      alCerrar={listo}
      cerrarConGesto={!deshaciendo}
      ancho={500}
      className="rounded-[1.75rem]"
      aria-labelledby={idTitulo}
    >
      <div
        data-desplazable
        data-prueba={egresado ? "egresado-sin-cirugia" : "egreso-deshecho"}
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pt-6 pb-3"
      >
        <div className="flex flex-col items-center gap-1.5 px-2 pb-2 text-center">
          <CuadroIcono
            tamano="enorme"
            icono={egresado ? egresado.icono : "deshacer"}
            color={
              egresado ? egresado.color : regreso?.cirugia?.enSuLugar === false ? "naranja" : "azul"
            }
          />
          <h2 id={idTitulo} role="status" className="mt-1.5 text-titulo-2 text-texto">
            {titulo}
          </h2>
          <p className="text-subencabezado text-texto-secundario">
            {r.paciente}
            {detalle ? (
              <>
                <br />
                {detalle}
              </>
            ) : null}
          </p>
        </div>
        {egresado?.seCancelo.length ? (
          <RenglonesCirugia titulo="Se canceló" renglones={egresado.seCancelo} />
        ) : null}
        {egresado?.conserva ? (
          <p className="mx-1.5 text-subencabezado text-texto-secundario">{egresado.conserva}</p>
        ) : null}
        {regreso?.cirugia ? (
          <RenglonesCirugia
            titulo={regreso.cirugia.titulo}
            renglones={regreso.cirugia.renglones}
            tono={regreso.cirugia.enSuLugar ? "verde" : undefined}
          />
        ) : null}
        {egresado?.plazo ? (
          <p className="mx-1.5 text-subencabezado text-texto-secundario">{egresado.plazo}</p>
        ) : null}
        {error ? (
          <Aviso tono="atencion" titulo="No se deshizo" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-col gap-1 px-4 pt-2.5 pb-5">
        <Boton
          ancho="completo"
          tamano="grande"
          forma="redondeada"
          onClick={listo}
          disabled={deshaciendo}
        >
          Listo
        </Boton>
        {egresado?.egreso ? (
          <Boton
            ancho="completo"
            variante="plano"
            onClick={() => deshacer(egresado)}
            disabled={deshaciendo}
            aria-busy={deshaciendo || undefined}
          >
            {deshaciendo ? "Deshaciendo…" : "Deshacer"}
          </Boton>
        ) : null}
      </div>
    </TarjetaModal>
  );
}
