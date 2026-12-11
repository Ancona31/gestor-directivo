"use client";

import { useState, useTransition } from "react";
import { Icono, Notificacion } from "@/componentes/ui";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";
import { fechaLarga, mayuscula, sumarDias } from "@/lib/dominio/quirofano/dia";
import {
  momentoCorto,
  porReimprimir,
  textoCambio,
  type CambioTrasPublicar,
  type PublicacionDia,
} from "@/lib/dominio/quirofano/publicacion";
import type { CirugiaTablero } from "@/lib/dominio/quirofano/tablero/tipos";
import { IconoCaja } from "./Piezas";

export type ResultadoPublicar =
  { ok: true; version: number; nueva: boolean } | { ok: false; mensaje: string };

export interface PropsBandaDelDia {
  /** Día que se ve (vista Día del tablero). */
  fecha: string;
  hoy: string;
  /** La última versión publicada de ese día (null: tentativa). */
  publicacion: PublicacionDia | null;
  /** Jefe o suplente: publica e imprime las hojas quirúrgicas. */
  puedePublicar: boolean;
  /** Las cirugías del servicio ese día (las del tablero). */
  cirugias: readonly CirugiaTablero[];
  festivo: string | null;
  /** Zona de la unidad (horas de publicación). */
  zona: string | null;
  alPublicar: (fecha: string) => Promise<ResultadoPublicar>;
}

/** «de mañana», «de hoy» o «del viernes 11 de diciembre». */
export function nombreDelDia(fecha: string, hoy: string): string {
  if (fecha === hoy) return "de hoy";
  if (fecha === sumarDias(hoy, 1)) return "de mañana";
  return `del ${fechaLarga(fecha)}`;
}

const ruta = (q: Record<string, string>) =>
  `/api/quirofano/pdf?${new URLSearchParams(q).toString()}`;

/**
 * Banda del día (quirofano-dia.md §1; maqueta «quirofano-dia-y-hojas.html», pantalla «Mañana»): sobre
 * el tablero en vista Día. Dice si la programación de ese día es tentativa o ya se publicó (cuándo y
 * quién), publica (jefe o suplente) y ofrece la hoja del día y las hojas quirúrgicas. Si algo cambió
 * después de publicar, lo dice y ofrece reimprimir solo su hoja. Lo demás (avisos de material y
 * festivo) en una línea; el detalle, al tocar.
 */
export function BandaDelDia({
  fecha,
  hoy,
  publicacion,
  puedePublicar,
  cirugias,
  festivo,
  zona,
  alPublicar,
}: PropsBandaDelDia) {
  const [publicando, iniciar] = useTransition();
  const [aviso, setAviso] = useState<{
    titulo: string;
    tono: "verde" | "rojo" | "acento";
    clave: number;
  } | null>(null);
  // Una clave por pedido (la base no duplica el impreso si se reintenta).
  const [clave] = useState(() =>
    typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "",
  );
  const delDia = nombreDelDia(fecha, hoy);
  const pasado = fecha < hoy;
  const n = cirugias.length;
  const faltaMaterial = cirugias.filter((c) => c.material && c.material.estado !== "confirmado");
  const cambios = publicacion?.cambios ?? [];
  const reimprimir = porReimprimir(cambios);
  const quitadas = cambios.filter((c) => c.tipo === "quitada");
  const hayCambios = cambios.length > 0;
  const puedePublicarAqui = puedePublicar && !pasado && (n > 0 || !!publicacion);

  const publicar = () =>
    iniciar(async () => {
      const r = await alPublicar(fecha);
      setAviso(
        r.ok
          ? {
              titulo: r.nueva
                ? r.version > 1
                  ? `Cambios publicados · versión ${r.version}`
                  : `Programación ${delDia} publicada`
                : "No cambió nada desde la última publicación",
              tono: r.nueva ? "verde" : "acento",
              clave: Date.now(),
            }
          : { titulo: r.mensaje, tono: "rojo", clave: Date.now() },
      );
    });

  const hojaDelDia = (disparador: React.ReactNode) => (
    <HojaImprimirPDF
      ruta={ruta({ tipo: "hoja_dia", fecha, ...(clave ? { clave } : {}) })}
      titulo="Hoja del día"
      descripcion={`Carta horizontal · ${fechaLarga(fecha)}. Por sala y turno: hora, paciente, NSS, cama u origen, diagnóstico, cirugía, cirujano, material, sangre y avisos.`}
      orientacion="horizontal"
      sujeto="La hoja del día"
      tituloVista="Vista previa de la hoja del día"
      archivo={`hoja-del-dia-${fecha}.pdf`}
      errorGenerico="No se pudo generar la hoja del día. Vuelve a intentarlo."
      disparador={disparador}
      datosBoton={{ "data-imprimir-hoja-dia": "" }}
    />
  );
  const hojasQuirurgicas = (disparador: React.ReactNode, programacion?: string) => (
    <HojaImprimirPDF
      ruta={ruta({
        tipo: "hoja_quirurgica",
        fecha,
        ...(programacion ? { programaciones: programacion } : {}),
        // Reimprimir una: cada pedido es un impreso nuevo (sin clave).
        ...(clave && !programacion ? { clave } : {}),
      })}
      titulo={programacion ? "Reimprimir su hoja" : "Hojas quirúrgicas"}
      descripcion={
        programacion
          ? "Lleva la marca «Reimpresa»: sustituye a la que ya se entregó. Su QR nuevo y el anterior abren la misma cirugía."
          : `Una por cirugía · carta vertical · ${fechaLarga(fecha)}. Cada una con su QR para registrar cómo terminó y el código de barras de su folio. Se entregan a la jefatura de anestesia a más tardar un día antes.`
      }
      orientacion="vertical"
      sujeto={programacion ? "La hoja" : "Las hojas"}
      tituloVista="Vista previa de las hojas quirúrgicas"
      archivo={`hojas-quirurgicas-${fecha}.pdf`}
      errorGenerico="No se pudieron generar las hojas quirúrgicas. Vuelve a intentarlo."
      disparador={disparador}
      datosBoton={{ "data-imprimir-hojas-quirurgicas": "" }}
    />
  );

  return (
    <div className="qx-banda" data-banda-del-dia={fecha}>
      {festivo ? (
        <div className="qx-bn" data-tono="naranja">
          <Icono nombre="calendario" tamano={18} />
          <div className="qx-bn-t">
            <b>Es día festivo: {festivo}</b>
            <small>No bloquea: se puede publicar igual.</small>
          </div>
        </div>
      ) : null}
      {faltaMaterial.length && !pasado ? (
        <div className="qx-bn" data-tono="naranja">
          <IconoCaja className="qx-bn-ic" />
          <div className="qx-bn-t">
            <b>
              Falta material confirmado en {faltaMaterial.length}{" "}
              {faltaMaterial.length === 1 ? "cirugía" : "cirugías"}
            </b>
            <small>
              {faltaMaterial
                .map(
                  (c) =>
                    `${c.paciente.split(" ").slice(0, 2).join(" ")} (${c.material?.estado === "sin_existencia" ? "sin existencia" : "solicitado"})`,
                )
                .join(" · ")}
              . No bloquea la publicación.
            </small>
          </div>
        </div>
      ) : null}
      {publicacion
        ? reimprimir.map((c: CambioTrasPublicar) => (
            <div
              className="qx-bn"
              data-tono="rojo"
              key={c.cirugiaId}
              data-cambio-publicado={c.programacionId}
            >
              <Icono nombre="lapiz" tamano={18} />
              <div className="qx-bn-t">
                <b>
                  {c.tipo === "nueva"
                    ? "Se agregó después de publicar"
                    : "Cambió después de publicar"}
                  : {c.paciente}
                </b>
                <small>
                  {c.tipo === "nueva"
                    ? "Su hoja aún no se imprime."
                    : `${textoCambio(c)}. Su hoja impresa ya no coincide.`}
                </small>
              </div>
              {puedePublicar
                ? hojasQuirurgicas(
                    <button type="button" className="qx-bn-b" data-reimprimir={c.programacionId}>
                      <Icono nombre="imprimir" tamano={15} />
                      {c.tipo === "nueva" ? "Imprimir su hoja" : "Reimprimir su hoja"}
                    </button>,
                    c.programacionId,
                  )
                : null}
            </div>
          ))
        : null}
      {publicacion && quitadas.length ? (
        <div className="qx-bn" data-tono="gris">
          <Icono nombre="info" tamano={18} />
          <div className="qx-bn-t">
            <b>
              {quitadas.length === 1
                ? `${quitadas[0].paciente} ya no está programada`
                : `${quitadas.length} cirugías ya no están programadas`}
            </b>
            <small>Su hoja impresa ya no aplica.</small>
          </div>
        </div>
      ) : null}

      <div className="qx-ciclo">
        {publicacion ? (
          <span className="qx-pl" data-tono="verde">
            <Icono nombre="cheque" tamano={12} />
            Publicada
          </span>
        ) : (
          <span className="qx-pl" data-tono="linea">
            {pasado ? "Sin publicar" : "Tentativa"}
          </span>
        )}
        <div className="qx-ciclo-t">
          {publicacion ? (
            <>
              <b>
                {`Publicada · ${momentoCorto(publicacion.publicadaEn, zona)}`}
                {publicacion.publicadaPor ? ` · por ${publicacion.publicadaPor}` : ""}
                {publicacion.version > 1 ? ` · versión ${publicacion.version}` : ""}
              </b>
              <small>
                {hayCambios
                  ? "Hay cambios después de publicar: quedan marcados en el tablero."
                  : "Desde ahora todo cambio queda marcado «cambió después de publicar»."}
              </small>
            </>
          ) : (
            <>
              <b>Programación {delDia}</b>
              <small>
                {n
                  ? `${n} ${n === 1 ? "cirugía" : "cirugías"} del servicio. Es tentativa hasta que el jefe la publique.`
                  : "Sin cirugías del servicio este día."}
              </small>
            </>
          )}
        </div>
        {puedePublicarAqui && (!publicacion || hayCambios) ? (
          <button
            type="button"
            className="qx-btn-publicar"
            onClick={publicar}
            disabled={publicando}
            aria-busy={publicando || undefined}
            data-publicar={fecha}
          >
            <Icono nombre="enviar" tamano={17} />
            {publicacion ? "Publicar los cambios" : `Publicar programación ${delDia}`}
          </button>
        ) : !puedePublicar && !publicacion && !pasado && n ? (
          <span className="qx-ciclo-n">Solo el jefe o su suplente la publica.</span>
        ) : null}
      </div>

      {n || publicacion ? (
        publicacion ? (
          <div className="qx-acts2">
            {hojaDelDia(
              <button type="button" className="qx-act" data-tono="tinta" data-hoja-dia="">
                <Icono nombre="documento" tamano={19} />
                Hoja del día
              </button>,
            )}
            {puedePublicar && n
              ? hojasQuirurgicas(
                  <button
                    type="button"
                    className="qx-act"
                    data-tono="solida"
                    data-hojas-quirurgicas=""
                  >
                    <Icono nombre="imprimir" tamano={19} />
                    Imprimir hojas quirúrgicas ({n})
                  </button>,
                )
              : null}
          </div>
        ) : (
          <div className="qx-acts">
            {hojaDelDia(
              <button type="button" className="qx-act-sm" data-hoja-dia="">
                <Icono nombre="documento" tamano={15} />
                Vista previa de la hoja del día
              </button>,
            )}
          </div>
        )
      ) : null}
      {aviso ? (
        <Notificacion
          key={aviso.clave}
          visible
          duracion={4200}
          titulo={mayuscula(aviso.titulo)}
          tono={aviso.tono}
          icono={aviso.tono === "rojo" ? "error" : "exito"}
          alCerrar={() => setAviso(null)}
        />
      ) : null}
    </div>
  );
}
