"use client";

import { useState, useTransition } from "react";
import { BurbujaIcono, Icono, Notificacion } from "@/componentes/ui";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";
import { fechaLarga, mayuscula, sumarDias } from "@/lib/dominio/quirofano/dia";
import {
  cambiosDeProgramacion,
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
 * el tablero en vista Día, como una franja delgada de un renglón (QY, «el tablero manda»). Dice si la programación de ese día es tentativa o ya se publicó (cuándo y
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
  const [verAvisos, setVerAvisos] = useState(false);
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
  // Suspender o cancelar no es un cambio de la programación (0963): se dice, pero no marca el día.
  const hayCambios = cambiosDeProgramacion(cambios).length > 0;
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

  // Avisos del día (festivo, material, lo que cambió después de publicar): un botón con su número
  // en la franja; el detalle se despliega debajo al tocarlo (QY: la franja no le quita alto al
  // tablero). Lo desplegado queda en la página aunque esté plegado (se lee con lector de pantalla).
  const avisos: React.ReactNode[] = [];
  if (festivo)
    avisos.push(
      <div className="qx-bn" data-tono="naranja" key="festivo">
        <Icono nombre="calendario" tamano={18} />
        <div className="qx-bn-t">
          <b>Es día festivo: {festivo}</b>
          <small>No bloquea: se puede publicar igual.</small>
        </div>
      </div>,
    );
  if (faltaMaterial.length && !pasado)
    avisos.push(
      <div className="qx-bn" data-tono="naranja" key="material">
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
      </div>,
    );
  if (publicacion)
    for (const c of reimprimir as CambioTrasPublicar[])
      avisos.push(
        <div
          className="qx-bn"
          data-tono="rojo"
          key={c.cirugiaId}
          data-cambio-publicado={c.programacionId}
        >
          <Icono nombre="lapiz" tamano={18} />
          <div className="qx-bn-t">
            <b>
              {c.tipo === "nueva" ? "Se agregó después de publicar" : "Cambió después de publicar"}:{" "}
              {c.paciente}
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
        </div>,
      );
  if (publicacion && quitadas.length)
    avisos.push(
      <div className="qx-bn" data-tono="gris" key="quitadas">
        <Icono nombre="info" tamano={18} />
        <div className="qx-bn-t">
          <b>
            {quitadas.length === 1
              ? quitadas[0].motivo
                ? `${quitadas[0].paciente}: se ${quitadas[0].motivo === "suspendida" ? "suspendió" : "canceló"}`
                : `${quitadas[0].paciente} ya no está programada`
              : `${quitadas.length} cirugías ya no van`}
          </b>
          <small>Su hoja impresa ya no aplica.</small>
        </div>
      </div>,
    );
  const urgentes = hayCambios || faltaMaterial.length > 0;

  const estado = publicacion
    ? {
        corto: `Publicada · ${momentoCorto(publicacion.publicadaEn, zona)}${
          publicacion.version > 1 ? ` · versión ${publicacion.version}` : ""
        }`,
        largo: `${publicacion.publicadaPor ? `Por ${publicacion.publicadaPor}. ` : ""}${
          hayCambios
            ? "Hay cambios después de publicar: quedan marcados en el tablero."
            : "Desde ahora todo cambio queda marcado «cambió después de publicar»."
        }`,
      }
    : {
        corto: `Programación ${delDia}`,
        largo: n
          ? `${n} ${n === 1 ? "cirugía" : "cirugías"} del servicio. Es tentativa hasta que el jefe la publique.${
              !puedePublicar && !pasado ? " Solo el jefe o su suplente la publica." : ""
            }`
          : "Sin cirugías del servicio este día.",
      };

  return (
    <div className="qy-franja-w" data-banda-del-dia={fecha}>
      <div className="qy-franja" role="group" aria-label={`Día de quirófano ${delDia}`}>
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
        <BurbujaIcono
          titulo={estado.corto}
          texto={estado.largo}
          datos={{ "data-burbuja-de": "dia" }}
        >
          <span className="qy-franja-t">
            {publicacion ? estado.corto.replace(/^Publicada · /, "") : estado.corto}
          </span>
        </BurbujaIcono>
        {avisos.length ? (
          <button
            type="button"
            className="qy-franja-av"
            data-tono={urgentes ? "naranja" : undefined}
            aria-expanded={verAvisos}
            aria-controls={`avisos-${fecha}`}
            onClick={() => setVerAvisos((v) => !v)}
            data-avisos-del-dia=""
          >
            <Icono nombre="atencion" tamano={14} />
            {avisos.length} {avisos.length === 1 ? "aviso" : "avisos"}
            <Icono nombre="chevron-abajo" tamano={13} data-arriba={verAvisos ? "" : undefined} />
          </button>
        ) : null}
        <span className="qy-franja-esp" />
        {/* Una suspendida o cancelada también deja publicar la versión nueva (sin ella). */}
        {puedePublicarAqui && (!publicacion || cambios.length > 0) ? (
          <button
            type="button"
            className="qy-franja-pub"
            onClick={publicar}
            disabled={publicando}
            aria-busy={publicando || undefined}
            aria-label={publicacion ? "Publicar los cambios" : `Publicar programación ${delDia}`}
            data-publicar={fecha}
          >
            <Icono nombre="enviar" tamano={15} />
            {publicacion ? "Publicar cambios" : "Publicar"}
          </button>
        ) : null}
        {n || publicacion
          ? hojaDelDia(
              <button
                type="button"
                className="qy-franja-b"
                data-hoja-dia=""
                aria-label={publicacion ? "Hoja del día" : "Vista previa de la hoja del día"}
                data-pista={publicacion ? "Hoja del día" : "Vista previa de la hoja del día"}
              >
                <Icono nombre="documento" tamano={16} />
                <span className="qy-solo-ancho">Hoja del día</span>
              </button>,
            )
          : null}
        {publicacion && puedePublicar && n
          ? hojasQuirurgicas(
              <button
                type="button"
                className="qy-franja-b"
                data-tono="solida"
                data-hojas-quirurgicas=""
                aria-label={`Imprimir hojas quirúrgicas (${n})`}
                data-pista={`Hojas quirúrgicas (${n})`}
              >
                <Icono nombre="imprimir" tamano={16} />
                <span className="qy-solo-ancho">Hojas quirúrgicas</span>
                <span className="qy-num">{n}</span>
              </button>,
            )
          : null}
      </div>
      {avisos.length ? (
        <div className="qy-franja-avl" id={`avisos-${fecha}`} hidden={!verAvisos}>
          {avisos}
        </div>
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
