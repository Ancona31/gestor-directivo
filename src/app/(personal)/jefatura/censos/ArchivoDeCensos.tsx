"use client";

import { useState, useTransition } from "react";
import { Aviso, Boton, Campo, ControlSegmentado, FilaLista, Lista, Modal } from "@/componentes/ui";
import {
  candadoDelPeriodo,
  MESES,
  rutaDelZipDelMes,
  textoExportado,
  textoMotivoDepuracion,
  textoTamano,
  type Almacenamiento,
  type MesDelArchivo,
  type MotivoDepuracion,
} from "@/lib/dominio/historial-censos";
import { esPinJefe } from "@/lib/acceso/pin-jefe";
import { CampoPin } from "../../_acceso/CampoPin";
import { depurarCensosAccion, refrescarCensosAccion } from "./acciones";
import { noSabemos } from "@/lib/navegacion/acciones";

type Modo = "mes" | "anio";

const mayuscula = (t: string) => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;
const nombreMes = (anio: number, mes: number) => `${mayuscula(MESES[mes - 1])} de ${anio}`;
const censos = (n: number) => (n === 1 ? "1 censo" : `${n} censos`);

/** Los años con copias, del más nuevo al más viejo, con lo que suman sus meses. */
function anios(meses: readonly MesDelArchivo[]) {
  const porAnio = new Map<
    number,
    { anio: number; copias: number; exportadas: number; bytes: number }
  >();
  for (const m of meses) {
    const a = porAnio.get(m.anio) ?? { anio: m.anio, copias: 0, exportadas: 0, bytes: 0 };
    a.copias += m.copias;
    a.exportadas += Math.min(m.exportadas, m.copias);
    a.bytes += m.bytes;
    porAnio.set(m.anio, a);
  }
  return [...porAnio.values()].sort((x, y) => y.anio - x.anio);
}

/** Nombre del archivo que manda el servidor (Content-Disposition), o el de respaldo. */
function nombreDe(r: Response, respaldo: string): string {
  const m = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "");
  return m?.[1] ?? respaldo;
}

/** Baja un ZIP del servidor y lo entrega como archivo (para poder decir «mes 3 de 12»). */
async function bajarZip(anio: number, mes: number): Promise<void> {
  const r = await fetch(rutaDelZipDelMes(anio, mes), { cache: "no-store" });
  if (!r.ok) throw new Error((await r.text().catch(() => "")) || "No se pudo exportar.");
  const blob = await r.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombreDe(r, `censos-${anio}-${String(mes).padStart(2, "0")}.zip`);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * «Exportar» y «Depurar almacenamiento» de Censos anteriores (m1, 0691; Ángel, 8 dic). Exportar:
 * un mes (un ZIP con un PDF por día) o un año (un ZIP por mes, uno tras otro). Depurar «con
 * candados»: solo lo ya exportado, nunca los últimos 12 meses, con el PIN y la palabra DEPURAR; el
 * diálogo dice qué se borra, cuántos censos y que no se deshace, o por qué no se puede.
 */
export function ArchivoDeCensos({
  meses,
  almacenamiento,
}: {
  meses: MesDelArchivo[];
  almacenamiento: Almacenamiento | null;
}) {
  const [abierto, setAbierto] = useState<"exportar" | "depurar" | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  return (
    <>
      {aviso ? (
        <div className="px-4">
          <Aviso tono="exito" anunciar="cortes" titulo="Listo">
            <span data-aviso-archivo="">{aviso}</span>
          </Aviso>
        </div>
      ) : null}
      <Lista
        titulo="Exportar y depurar"
        pie="Las copias se guardan para siempre. Para liberar espacio, primero exporta (PDF o ZIP) y guárdalo; después puedes depurar los meses que tengan más de un año."
      >
        <FilaLista
          icono="compartir"
          colorIcono="azul"
          titulo="Exportar un mes o un año"
          detalle="Un ZIP por mes, con un PDF por día"
          onClick={() => setAbierto("exportar")}
        />
        <FilaLista
          icono="basura"
          colorIcono="rojo"
          titulo="Depurar almacenamiento"
          detalle="Solo lo ya exportado y con más de un año"
          onClick={() => setAbierto("depurar")}
        />
      </Lista>
      <Exportar
        abierto={abierto === "exportar"}
        alCerrar={() => setAbierto(null)}
        meses={meses}
        alTerminar={(t) => setAviso(t)}
      />
      <Depurar
        abierto={abierto === "depurar"}
        alCerrar={() => setAbierto(null)}
        meses={meses}
        almacenamiento={almacenamiento}
        alTerminar={(t) => {
          setAbierto(null);
          setAviso(t);
        }}
      />
    </>
  );
}

function Exportar({
  abierto,
  alCerrar,
  meses,
  alTerminar,
}: {
  abierto: boolean;
  alCerrar: () => void;
  meses: MesDelArchivo[];
  alTerminar: (texto: string) => void;
}) {
  const [modo, setModo] = useState<Modo>("mes");
  const [progreso, setProgreso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ocupado = progreso !== null;

  async function exportar(lista: MesDelArchivo[], que: string) {
    setError(null);
    try {
      for (const [i, m] of lista.entries()) {
        setProgreso(
          lista.length > 1
            ? `Preparando ${nombreMes(m.anio, m.mes).toLowerCase()} (${i + 1} de ${lista.length})…`
            : `Preparando ${nombreMes(m.anio, m.mes).toLowerCase()}…`,
        );
        await bajarZip(m.anio, m.mes);
      }
      setProgreso(null);
      await refrescarCensosAccion();
      alTerminar(
        `Se exportó ${que}: ${lista.length === 1 ? "1 ZIP" : `${lista.length} ZIP, uno por mes`}. Guárdalo en un lugar seguro.`,
      );
      alCerrar();
    } catch (e) {
      setProgreso(null);
      setError(e instanceof Error && e.message ? e.message : "No se pudo exportar.");
    }
  }

  return (
    <Modal
      abierto={abierto}
      alCerrar={() => !ocupado && alCerrar()}
      titulo="Exportar censos"
      descripcion="Cada mes sale en un ZIP con un PDF por día, la misma hoja del censo impreso. Queda registrado quién exportó y cuándo."
      cerrarConVelo={!ocupado}
    >
      <div className="flex flex-col gap-4" data-exportar-censos="">
        <ControlSegmentado
          etiqueta="Qué exportar"
          anchoCompleto
          valor={modo}
          alCambiar={(v) => setModo(v as Modo)}
          opciones={[
            { valor: "mes", etiqueta: "Un mes" },
            { valor: "anio", etiqueta: "Un año" },
          ]}
        />
        {error ? (
          <Aviso tono="error" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
        {progreso ? (
          <p
            className="text-subencabezado text-texto-secundario"
            aria-live="polite"
            data-exportando=""
          >
            {progreso} Puede tardar un minuto por mes.
          </p>
        ) : null}
        <Lista aria-label={modo === "mes" ? "Meses" : "Años"}>
          {modo === "mes"
            ? meses.map((m) => (
                <FilaLista
                  key={`${m.anio}-${m.mes}`}
                  titulo={nombreMes(m.anio, m.mes)}
                  detalle={`${censos(m.copias)} · ${textoTamano(m.bytes)} · ${textoExportado(m)}`}
                  icono="compartir"
                  colorIcono="azul"
                  deshabilitada={ocupado}
                  chevron={false}
                  etiqueta={`Exportar ${nombreMes(m.anio, m.mes)}`}
                  onClick={() => exportar([m], nombreMes(m.anio, m.mes).toLowerCase())}
                />
              ))
            : anios(meses).map((a) => (
                <FilaLista
                  key={a.anio}
                  titulo={String(a.anio)}
                  detalle={`${censos(a.copias)} · ${textoTamano(a.bytes)} · ${textoExportado(a)}`}
                  icono="compartir"
                  colorIcono="azul"
                  deshabilitada={ocupado}
                  chevron={false}
                  etiqueta={`Exportar ${a.anio}`}
                  onClick={() =>
                    exportar(
                      meses.filter((m) => m.anio === a.anio).sort((x, y) => x.mes - y.mes),
                      String(a.anio),
                    )
                  }
                />
              ))}
        </Lista>
      </div>
    </Modal>
  );
}

interface Elegido {
  anio: number;
  mes: number | null;
}

function Depurar({
  abierto,
  alCerrar,
  meses,
  almacenamiento,
  alTerminar,
}: {
  abierto: boolean;
  alCerrar: () => void;
  meses: MesDelArchivo[];
  almacenamiento: Almacenamiento | null;
  alTerminar: (texto: string) => void;
}) {
  const [modo, setModo] = useState<Modo>("mes");
  const [elegido, setElegido] = useState<Elegido | null>(null);
  const [palabra, setPalabra] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const corte = almacenamiento?.corte ?? null;

  function cerrar() {
    if (ocupado) return;
    setElegido(null);
    setPalabra("");
    setPin("");
    setError(null);
    alCerrar();
  }

  const candado = elegido ? candadoDelPeriodo(meses, corte, elegido.anio, elegido.mes) : null;
  const motivo: MotivoDepuracion | null = !candado
    ? null
    : (candado.motivo ??
      (almacenamiento && !almacenamiento.titular
        ? "suplente"
        : almacenamiento && !almacenamiento.tienePin
          ? "pin_sin_pin"
          : null));
  const nombre = elegido
    ? elegido.mes === null
      ? `todo ${elegido.anio}`
      : nombreMes(elegido.anio, elegido.mes).toLowerCase()
    : "";
  const listo = palabra.trim().toUpperCase() === "DEPURAR" && esPinJefe(pin);

  function depurar() {
    if (!elegido || !listo) return;
    setError(null);
    iniciar(async () => {
      const r = await depurarCensosAccion(elegido.anio, elegido.mes, pin, palabra).catch(noSabemos);
      if (r.ok) {
        setElegido(null);
        setPalabra("");
        setPin("");
        alTerminar(r.valor.mensaje);
      } else {
        setPin("");
        setError(r.error);
      }
    });
  }

  const filas = (
    modo === "mes"
      ? meses.map((m) => ({ anio: m.anio, mes: m.mes as number | null }))
      : anios(meses).map((a) => ({ anio: a.anio, mes: null as number | null }))
  ).map((p) => ({ ...p, c: candadoDelPeriodo(meses, corte, p.anio, p.mes) }));

  return (
    <Modal
      abierto={abierto}
      alCerrar={cerrar}
      titulo={elegido ? `Depurar ${nombre}` : "Depurar almacenamiento"}
      descripcion={
        elegido
          ? undefined
          : "Borra para siempre las copias de un mes o de un año. Solo lo que ya exportaste y que tenga más de 12 meses. Queda registrado quién y cuándo."
      }
      cerrarConVelo={!ocupado}
      acciones={
        elegido ? (
          <>
            {motivo ? null : (
              <Boton
                variante="peligro"
                ancho="completo"
                disabled={!listo}
                cargando={ocupado}
                onClick={depurar}
                data-depurar-confirmar=""
              >
                {`Depurar ${censos(candado?.copias ?? 0)}`}
              </Boton>
            )}
            <Boton
              variante="gris"
              ancho="completo"
              disabled={ocupado}
              onClick={() => {
                setElegido(null);
                setError(null);
                setPin("");
                setPalabra("");
              }}
            >
              Elegir otro periodo
            </Boton>
          </>
        ) : undefined
      }
    >
      {elegido && candado ? (
        <div
          className="flex flex-col gap-4"
          data-depurar-periodo={`${elegido.anio}-${elegido.mes ?? "todo"}`}
        >
          {motivo ? (
            <Aviso tono="atencion" titulo="No se puede depurar">
              <span data-depurar-bloqueado={motivo}>
                {textoMotivoDepuracion(motivo, { ...candado, corte })}
              </span>
            </Aviso>
          ) : (
            <>
              <p className="text-cuerpo text-texto" data-depurar-resumen="">
                Se borrarán para siempre <b>{censos(candado.copias)}</b> de {nombre} (
                {textoTamano(candado.bytes)}). Ya están exportados. <b>Esto no se puede deshacer</b>
                : después solo quedarán en los archivos que exportaste.
              </p>
              {error ? (
                <Aviso tono="error" anunciar="urgente">
                  <span data-depurar-error="">{error}</span>
                </Aviso>
              ) : null}
              <Campo
                etiqueta="Escribe DEPURAR para confirmar"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={palabra}
                onChange={(e) => setPalabra(e.currentTarget.value)}
              />
              {/* 4 o 6 números (0821): aquí hay botón, así que no hace falta saber el largo. */}
              <CampoPin
                etiqueta="Tu PIN de la computadora"
                valor={pin}
                alCambiar={setPin}
                largo={6}
              />
            </>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4" data-depurar-censos="">
          <ControlSegmentado
            etiqueta="Qué depurar"
            anchoCompleto
            valor={modo}
            alCambiar={(v) => setModo(v as Modo)}
            opciones={[
              { valor: "mes", etiqueta: "Un mes" },
              { valor: "anio", etiqueta: "Un año" },
            ]}
          />
          {filas.length ? (
            <Lista aria-label={modo === "mes" ? "Meses" : "Años"}>
              {filas.map(({ anio, mes, c }) => {
                const titulo = mes === null ? String(anio) : nombreMes(anio, mes);
                return (
                  <FilaLista
                    key={`${anio}-${mes ?? "todo"}`}
                    titulo={titulo}
                    detalle={
                      c.motivo === "reciente"
                        ? "Menos de 12 meses: no se depura"
                        : c.motivo === "sin_exportar"
                          ? `Falta exportar ${censos(c.copias - c.exportadas)}`
                          : `${censos(c.copias)} · ${textoTamano(c.bytes)} · Exportado`
                    }
                    etiqueta={`Depurar ${titulo}`}
                    onClick={() => setElegido({ anio, mes })}
                  />
                );
              })}
            </Lista>
          ) : (
            <p className="text-subencabezado text-texto-secundario">Aún no hay censos guardados.</p>
          )}
        </div>
      )}
    </Modal>
  );
}
