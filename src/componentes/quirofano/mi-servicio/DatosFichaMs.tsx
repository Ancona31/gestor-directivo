"use client";

import { useRef, useState } from "react";
import { Boton, Icono, Interruptor } from "@/componentes/ui";
import {
  esTipoSangre,
  textoSangre,
  TIPOS_SANGRE,
  tipoVisible,
  type TipoSangre,
} from "@/lib/dominio/quirofano/sangre";
import type { CirugiaMs, ItemColaMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { MaterialDeFicha } from "@/app/(personal)/_material/MaterialDeFicha";
import { MaterialEnCola } from "@/app/(personal)/_material/MaterialEnCola";
import { MaterialUsadoDe } from "@/app/(personal)/_material/MaterialUsadoDe";
import { useReleerPantalla } from "@/app/(personal)/_material/useReleerPantalla";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { RUTA_CIERRE } from "@/lib/navegacion/bloques";
import { guardarDatosMsAccion } from "@/lib/servidor/quirofano/mi-servicio/acciones";
import { CompletarCodigo } from "../SinCodigo";
import { CAMBIO, conComprobacion, SIN_SABER, sinRespuesta } from "./conComprobacion";
import "./datos-ficha.css";

/**
 * Lo que la ficha de «Mi servicio» comparte entre escritorio y teléfono (S6): «Poner código» ahí
 * mismo, el material (su tarjeta y su panel) y cirujano, sangre y notas (lo que tenía la hoja de
 * programar por horas), con «Cambiar». Cada escritura avisa con `alGuardar` para leer de nuevo.
 */

/** «Falta decir cómo sale» de una operada que sigue internada (0964): lleva a su cierre. */
export function FaltaComoSaleMs({
  cirugia: c,
  sinComoSale,
}: {
  cirugia: CirugiaMs;
  sinComoSale: readonly string[];
}) {
  if (c.estadoChip !== "operada" || !sinComoSale.includes(c.cirugiaId)) return null;
  return (
    <div className="msd-aviso" role="note" data-ms-aviso="como-sale">
      <Icono nombre="atencion" tamano={16} />
      <span>Falta decir cómo sale.</span>
      <EnlaceTransicion
        href={`${RUTA_CIERRE}/${c.cirugiaId}`}
        transicion="avanzar"
        className="msd-boton"
      >
        Decirlo
      </EnlaceTransicion>
    </div>
  );
}

/** «Falta ingresarlo»: operada de consulta externa cuyo ingreso no se pudo crear (1261). */
export function FaltaIngresarMs({
  cirugia: c,
  sinIngresar,
}: {
  cirugia: CirugiaMs;
  sinIngresar: readonly string[];
}) {
  if (c.estadoChip !== "operada" || !sinIngresar.includes(c.cirugiaId)) return null;
  return (
    <div className="msd-aviso" role="note" data-ms-aviso="falta-ingresar">
      <Icono nombre="atencion" tamano={16} />
      <span>Falta ingresarlo a Piso.</span>
      <EnlaceTransicion
        href={`${RUTA_CIERRE}/${c.cirugiaId}`}
        transicion="avanzar"
        className="msd-boton"
      >
        Ingresarlo
      </EnlaceTransicion>
    </div>
  );
}

/** «Sin código · Poner código»: el código del catálogo y su complemento, sin salir de la ficha. */
export function CodigoFichaMs({
  cirugia: c,
  puede,
  alGuardar,
}: {
  cirugia: CirugiaMs;
  puede: boolean;
  alGuardar: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  if (!c.sinCodigo) return null;
  if (abierto)
    return (
      <div className="qx" data-ms-poner-codigo="">
        <CompletarCodigo
          cirugia={{
            cirugiaId: c.cirugiaId,
            paciente: c.paciente.nombre ?? c.paciente.iniciales,
            cama: c.cama,
            fecha: c.fecha,
            nombre: "",
            procedimiento: c.complemento,
            procedimientoCie9: c.codigo ?? "",
            diagnostico: c.diagnostico?.texto ?? "",
            diagnosticoCie10: c.diagnostico?.codigo ?? "",
          }}
          alCerrar={() => setAbierto(false)}
          alHecho={alGuardar}
        />
      </div>
    );
  return (
    <div className="msd-aviso" role="note" data-ms-aviso="codigo">
      <Icono nombre="atencion" tamano={16} />
      <span>{c.codigo ? "Falta el código del diagnóstico." : "Sin código de la operación."}</span>
      {puede ? (
        <Boton variante="gris" tamano="compacto" onClick={() => setAbierto(true)}>
          Poner código
        </Boton>
      ) : null}
    </div>
  );
}

/**
 * El material de una cirugía del servicio, en la ficha: su pedido (pedirlo, cambiarlo o confirmarlo a
 * mano, solo quien programa) y, ya operada, lo que se usó. Se lee solo.
 */
export function MaterialFichaMs({
  cirugia: c,
  puede,
  marca,
  alGuardar,
}: {
  cirugia: CirugiaMs;
  puede: boolean;
  /** Cambia cada vez que la pantalla se lee de nuevo. */
  marca: string;
  alGuardar: () => void;
}) {
  const releerPantalla = useReleerPantalla();
  if (c.estadoChip === "cancelada") return null;
  if (c.estadoChip === "operada")
    return (
      <MaterialUsadoDe
        cirugiaId={c.cirugiaId}
        pedidoEscrito={c.materialPedido?.nombre}
        alGuardar={alGuardar}
      />
    );
  return (
    <MaterialDeFicha
      destino={{ cirugiaId: c.cirugiaId }}
      estanciaId={c.ref.tipo === "estancia" ? c.ref.id : null}
      paciente={c.paciente.nombre ?? c.paciente.iniciales}
      operacion={c.complemento}
      diagnostico={c.diagnostico?.texto}
      cie9={c.codigo}
      marca={marca}
      soloLectura={!puede}
      alCambiar={() => {
        alGuardar();
        // La lista de urgencias viene con la página: el teléfono solo relee su semana, cola y avisos.
        if (c.origenCola === "urgencia") releerPantalla();
      }}
    />
  );
}

/** Lo mismo desde un renglón de «Por programar». Solo si a esa cirugía le toca. */
export function MaterialColaMs({
  item: i,
  puede,
  alCambiar,
}: {
  item: ItemColaMs;
  puede: boolean;
  alCambiar: () => void;
}) {
  if (!i.materialPedido) return null;
  return (
    <MaterialEnCola
      destino={i.ref.tipo === "estancia" ? { estanciaId: i.ref.id } : { cirugiaId: i.ref.id }}
      estado={i.materialPedido.estado}
      puede={puede}
      paciente={i.paciente.nombre ?? i.paciente.iniciales}
      operacion={i.complemento}
      diagnostico={i.diagnostico ?? ""}
      cie9={i.codigo}
      alCambiar={alCambiar}
    />
  );
}

function Fila({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="msd-fila">
      <span>{k}</span>
      <span>{children}</span>
    </div>
  );
}

export function DatosFichaMs({
  cirugia: c,
  cirujanos,
  editable,
  alGuardar,
}: {
  cirugia: CirugiaMs;
  cirujanos: readonly { id: string; nombre: string }[];
  editable: boolean;
  alGuardar: () => void;
}) {
  const [editando, setEditando] = useState(false);
  const tipo = c.sangre && esTipoSangre(c.sangre.tipo) ? c.sangre.tipo : null;
  const sangre = c.sangre
    ? textoSangre({ paquetes: c.sangre.paquetes, tipo: tipo ?? "sin_tipificar" }).replace(
        /^Sangre: /,
        "",
      )
    : "No";
  if (editando)
    return (
      <EditarDatos
        cirugia={c}
        cirujanos={cirujanos}
        alCerrar={() => setEditando(false)}
        alGuardar={alGuardar}
      />
    );
  return (
    <section className="msd" data-ms-datos="" aria-label="Datos de la cirugía">
      {c.diagnostico?.texto || c.diagnostico?.codigo ? (
        <Fila k="Diagnóstico">
          {c.diagnostico.codigo ? <b>{c.diagnostico.codigo} </b> : null}
          {c.diagnostico.texto}
        </Fila>
      ) : null}
      <Fila k="Cirujano">{c.cirujano || "Sin asignar"}</Fila>
      <Fila k="Sangre">{sangre}</Fila>
      <Fila k="Notas">{c.notas || "—"}</Fila>
      {editable ? (
        <Boton
          variante="gris"
          tamano="compacto"
          onClick={() => setEditando(true)}
          data-ms-cambiar-datos=""
        >
          Cambiar cirujano, sangre o notas
        </Boton>
      ) : null}
    </section>
  );
}

function EditarDatos({
  cirugia: c,
  cirujanos,
  alCerrar,
  alGuardar,
}: {
  cirugia: CirugiaMs;
  cirujanos: readonly { id: string; nombre: string }[];
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  const conocido = (t: string | null | undefined): TipoSangre | null =>
    t && esTipoSangre(t) ? t : null;
  const [cirujano, setCirujano] = useState(c.cirujanoId ?? "");
  const [conSangre, setConSangre] = useState(!!c.sangre);
  const [paquetes, setPaquetes] = useState(c.sangre?.paquetes ?? 2);
  const [tipo, setTipo] = useState<TipoSangre>(
    conocido(c.sangre?.tipo) ?? conocido(c.tipoSangre) ?? "sin_tipificar",
  );
  const [notas, setNotas] = useState(c.notas ?? "");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<{ texto: string; pista?: string | null } | null>(null);
  const dudas = useRef(new Set<string>());
  // Lo escrito sigue aquí: si no se sabe si quedó, se mira (o se guarda otra vez, que deja lo mismo).
  const guardar = async (soloRevisar = false) => {
    setOcupado(true);
    setError(null);
    const datos = {
      programacionId: c.programacionId,
      cirujanoId: cirujano || null,
      sangre: conSangre ? { paquetes, tipo } : null,
      notas,
    };
    const r = await conComprobacion({
      op: { op: "datos", ...datos },
      lanzar: () => guardarDatosMsAccion({ ...datos, version: c.version }).catch(sinRespuesta),
      antes: null,
      pista: { fecha: c.fecha },
      dudas: dudas.current,
      soloRevisar,
    });
    setOcupado(false);
    if (!r.ok) return setError({ texto: r.mensaje, pista: r.pista });
    alCerrar();
    alGuardar();
  };
  const cancelar = () => {
    alCerrar();
    // Otro la cambió: al volver a abrir, con lo suyo a la vista.
    if (error?.pista === CAMBIO) alGuardar();
  };
  const fuera = c.cirujanoId && !cirujanos.some((x) => x.id === c.cirujanoId);
  return (
    <section className="msd" data-ms-datos="editar" aria-label="Cambiar los datos de la cirugía">
      <label className="msd-fila">
        <span>Cirujano</span>
        <select
          className="msd-campo"
          value={cirujano}
          onChange={(e) => setCirujano(e.target.value)}
        >
          <option value="">Sin asignar</option>
          {fuera ? <option value={c.cirujanoId!}>{c.cirujano || "Cirujano actual"}</option> : null}
          {cirujanos.map((x) => (
            <option key={x.id} value={x.id}>
              {x.nombre}
            </option>
          ))}
        </select>
      </label>
      <Interruptor
        etiqueta="Requiere sangre"
        checked={conSangre}
        onChange={(e) => setConSangre(e.currentTarget.checked)}
      />
      {conSangre ? (
        <>
          <div className="msd-opciones" role="group" aria-label="Paquetes">
            {[1, 2, 3, 4, ...(paquetes > 4 ? [paquetes] : [])].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={paquetes === n}
                onClick={() => setPaquetes(n)}
              >
                {n}
              </button>
            ))}
            <small>paquetes</small>
          </div>
          <div className="msd-opciones" role="group" aria-label="Tipo de sangre">
            {[...TIPOS_SANGRE, "sin_tipificar" as const].map((t) => (
              <button key={t} type="button" aria-pressed={tipo === t} onClick={() => setTipo(t)}>
                {t === "sin_tipificar" ? "Sin tipificar" : tipoVisible(t)}
              </button>
            ))}
          </div>
        </>
      ) : null}
      <textarea
        className="msd-campo"
        aria-label="Notas"
        placeholder="Notas. Por ejemplo: torre de artroscopia"
        maxLength={500}
        rows={3}
        value={notas}
        onChange={(e) => setNotas(e.target.value)}
      />
      {error ? (
        <p className="msd-error" role="alert">
          {error.texto}
        </p>
      ) : null}
      <span className="msd-pie">
        {error?.pista === SIN_SABER ? (
          <Boton variante="gris" disabled={ocupado} onClick={() => void guardar(true)}>
            Revisar
          </Boton>
        ) : null}
        <Boton variante="gris" onClick={cancelar}>
          Cancelar
        </Boton>
        <Boton disabled={ocupado} onClick={() => void guardar()} data-ms-guardar-datos="">
          Guardar
        </Boton>
      </span>
    </section>
  );
}
