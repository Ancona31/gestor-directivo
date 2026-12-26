"use client";

import { useState } from "react";
import { Boton, Campo, Hoja, Icono, Selector } from "@/componentes/ui";
import {
  textoCierre,
  type CierreSala,
  type SalaConfigurada,
} from "@/lib/dominio/quirofano/mesa/configuracion";
import type { Turno } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  cerrarFechaMsAccion,
  quitarCierreMsAccion,
} from "@/lib/servidor/quirofano/mi-servicio/acciones";
import {
  textoMotivo,
  textosDeCierre,
  textosDeQuitarCierre,
  vistoDelCierre,
} from "@/lib/dominio/quirofano/mesa/choque-sala";
import { SE_CORTO, SIN_SABER_SI_SE_GUARDO } from "@/lib/dominio/quirofano/sin-respuesta";
import type { AvisarMesa, SinPisar } from "./comun";

const TURNO_OPCIONES = [
  { valor: "", etiqueta: "Todo el día" },
  { valor: "matutino", etiqueta: "Matutino" },
  { valor: "vespertino", etiqueta: "Vespertino" },
  { valor: "nocturno", etiqueta: "Nocturno" },
];

/**
 * «Cerrar por fecha · mantenimiento u otro motivo» de una sala (S5; maqueta v2, capturas
 * config-cerrar-por-fecha y config-hoja-cerrar): la lista de cierres de hoy en adelante, cada uno con
 * su «×» para quitarlo (con «Deshacer»), y «Cerrar un día» abre la hoja con fecha, turno (o todo el
 * día) y motivo. La base niega cerrar con cirugías o un préstamo ese día y lo dice (1205).
 */
export function CerrarPorFecha({
  sala,
  editable,
  propia,
  alGuardar,
  avisar,
  sinPisar,
}: {
  sala: SalaConfigurada;
  editable: boolean;
  propia: boolean;
  alGuardar(): Promise<void>;
  avisar: AvisarMesa;
  sinPisar: SinPisar;
}) {
  const cierres = sala.cierres ?? [];
  const [abierta, setAbierta] = useState(false);
  // Los cierres que se veían al abrir la hoja: si otra persona cierra esa fecha mientras tanto, se pregunta.
  const [alAbrir, setAlAbrir] = useState(cierres);

  /** El mensaje si no se pudo. Si otra persona ya la había cerrado: «dejado», con su motivo; «sigue», lo escrito. */
  async function cerrar(d: { fecha: string; turno: Turno | null; motivo: string }) {
    const visto = vistoDelCierre(alAbrir.find((c) => c.fecha === d.fecha && c.turno === d.turno));
    const r = await sinPisar.guardar({
      envio: ["cerrar-fecha", sala.salaId, d],
      visto,
      lanzar: (visto, clave) =>
        cerrarFechaMsAccion({ salaId: sala.salaId, ...d, visto, clave }).catch(
          fallaDeAccionCallada,
        ),
      textos: (c) => textosDeCierre(c, d.motivo, `${sala.nombre} · ${textoCierre(d)}`),
    });
    // La hoja sigue abierta: repetirlo es seguro, y si otra persona lo cambió se pregunta.
    if (!r) return { error: SE_CORTO };
    if (!r.ok && !r.choque) {
      if (r.codigo === "conflicto") await alGuardar();
      return { error: r.mensaje };
    }
    await alGuardar();
    return !r.ok ? (r.dejo ? "dejado" : "sigue") : null;
  }

  async function quitar(c: CierreSala) {
    const visto = vistoDelCierre(c);
    const deEsta = `${sala.nombre} · ${textoCierre(c)}`;
    const r = await sinPisar.guardar({
      envio: ["quitar-cierre", c.id],
      visto,
      lanzar: (visto, clave) =>
        quitarCierreMsAccion({ excepcionId: c.id, version: c.version, visto, clave }).catch(
          fallaDeAccionCallada,
        ),
      textos: (x) => textosDeQuitarCierre(x, textoMotivo({ motivo: c.motivo }), deEsta),
    });
    if (!r) return avisar(SIN_SABER_SI_SE_GUARDO, "naranja");
    if (!r.ok) {
      if (!r.choque) avisar("No se quitó el cierre", "naranja", r.mensaje);
      await alGuardar();
      return;
    }
    await alGuardar();
    // «Deshacer» la cierra con el motivo que tenía en la base; si otra persona ya había quitado el cierre, nada.
    const motivo = r.motivo ?? "";
    avisar(
      `${sala.nombre} abre el ${textoCierre(c)}`,
      "verde",
      undefined,
      r.cambio
        ? async () => {
            const d = await sinPisar.deshacer({
              envio: ["cerrar-fecha", sala.salaId, c.fecha, c.turno, motivo],
              visto: vistoDelCierre(null),
              lanzar: (visto, clave) =>
                cerrarFechaMsAccion({
                  salaId: sala.salaId,
                  fecha: c.fecha,
                  turno: c.turno,
                  motivo,
                  visto,
                  clave,
                }).catch(fallaDeAccionCallada),
              textos: (x) => ({
                tuyo: "Quitar el cierre",
                ahora: textoMotivo(x.ahora),
                descripcion: deEsta,
              }),
            });
            if (d && !d.ok && !d.choque) avisar("No se pudo deshacer", "naranja", d.mensaje);
            await alGuardar();
          }
        : undefined,
    );
  }

  return (
    <div className="cm-bloque" data-cerrar-por-fecha="">
      <div className="cm-sub cm-sub-acciones">
        <span>
          Cerrar por fecha <small className="cm-sub-nota">· mantenimiento u otro motivo</small>
        </span>
        {editable ? (
          <Boton
            variante="plano"
            tamano="compacto"
            onClick={() => {
              setAlAbrir(cierres);
              setAbierta(true);
            }}
            className="cm-cerrar-dia"
          >
            <Icono nombre="mas" tamano={15} grosor={2.4} />
            Cerrar un día
          </Boton>
        ) : null}
      </div>
      {cierres.length ? (
        <ul className="cm-cierres">
          {cierres.map((c) => (
            <li key={c.id} className="cm-cierre" data-cierre={c.fecha}>
              <span className="cm-cerrada">Cerrada</span>
              <span className="cm-cierre-k">
                <b>{textoCierre(c)}</b>
                {c.motivo ? <small>{c.motivo}</small> : null}
              </span>
              {editable ? (
                <button
                  type="button"
                  className="cm-ib"
                  aria-label={`Quitar el cierre del ${textoCierre(c)}`}
                  data-cm-pista="Quitar el cierre"
                  data-cm-pista-der=""
                  onClick={() => void quitar(c)}
                >
                  <Icono nombre="cruz" tamano={16} />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="cm-nota">Abre todos los días marcados.</p>
      )}
      {propia ? (
        <p className="cm-nota cm-pie">
          Para prestar un espacio o un turno, tócalo en «Mi servicio».
        </p>
      ) : null}
      {editable ? (
        <HojaCerrar
          abierta={abierta}
          sala={sala}
          alCerrar={() => setAbierta(false)}
          alCerrarFecha={async (d) => {
            const e = await cerrar(d);
            if (e === "sigue") return null;
            if (e && e !== "dejado") return e.error;
            setAbierta(false);
            if (e) return null;
            avisar(`${sala.nombre} cerrada el ${textoCierre(d)}`, "verde", d.motivo || undefined);
            return null;
          }}
        />
      ) : null}
    </div>
  );
}

function HojaCerrar({
  abierta,
  sala,
  alCerrar,
  alCerrarFecha,
}: {
  abierta: boolean;
  sala: SalaConfigurada;
  alCerrar(): void;
  alCerrarFecha(d: { fecha: string; turno: Turno | null; motivo: string }): Promise<string | null>;
}) {
  const [fecha, setFecha] = useState("");
  const [turno, setTurno] = useState("");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [antes, setAntes] = useState(abierta);
  if (abierta !== antes) {
    setAntes(abierta);
    if (abierta) {
      setFecha("");
      setTurno("");
      setMotivo("");
      setError(null);
    }
  }

  async function guardar() {
    if (!fecha) return setError("Elige la fecha.");
    setGuardando(true);
    const e = await alCerrarFecha({
      fecha,
      turno: (turno || null) as Turno | null,
      motivo: motivo.trim(),
    });
    setGuardando(false);
    setError(e);
  }

  return (
    <Hoja
      abierto={abierta}
      alCerrar={alCerrar}
      titulo="Cerrar por fecha"
      descripcion={sala.nombre}
      tamano="chico"
      acciones={
        <>
          <Boton variante="gris" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton cargando={guardando} disabled={!fecha} onClick={() => void guardar()}>
            {turno ? "Cerrar ese turno" : "Cerrar ese día"}
          </Boton>
        </>
      }
    >
      <div className="cm-hoja">
        <Campo
          etiqueta="Fecha"
          type="date"
          value={fecha}
          onChange={(e) => {
            setError(null);
            setFecha(e.target.value);
          }}
        />
        <Selector
          etiqueta="Turno"
          opciones={TURNO_OPCIONES}
          value={turno}
          onChange={(e) => {
            setError(null);
            setTurno(e.target.value);
          }}
        />
        <Campo
          etiqueta="Motivo"
          value={motivo}
          maxLength={200}
          placeholder="Por ejemplo, mantenimiento"
          onChange={(e) => setMotivo(e.target.value)}
        />
        {error ? (
          <p className="cm-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Hoja>
  );
}
