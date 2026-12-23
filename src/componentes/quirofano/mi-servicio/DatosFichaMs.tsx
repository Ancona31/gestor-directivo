"use client";

import { useState } from "react";
import { Boton, Icono, Interruptor } from "@/componentes/ui";
import {
  esTipoSangre,
  textoSangre,
  TIPOS_SANGRE,
  tipoVisible,
  type TipoSangre,
} from "@/lib/dominio/quirofano/sangre";
import type { CirugiaMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { RUTA_CIERRE } from "@/lib/navegacion/bloques";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { guardarDatosMsAccion } from "@/lib/servidor/quirofano/mi-servicio/acciones";
import { marcarMaterialAccion, pedirMaterialAccion } from "@/lib/servidor/quirofano/programar";
import { CompletarCodigo } from "../SinCodigo";
import "./datos-ficha.css";

/**
 * Lo que la ficha de «Mi servicio» comparte entre escritorio y teléfono (S6): «Poner código» ahí
 * mismo, el material (pedirlo, cambiarlo o confirmarlo) y cirujano, sangre y notas (lo que tenía la
 * hoja de programar por horas), con «Cambiar». Cada escritura avisa con `alGuardar` para leer de nuevo.
 */

const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";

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
 * «Pedir material» de un paciente de Piso (0980): un toque abre «¿Qué material?». También en la cola,
 * donde «Falta pedir el material» es lo único que detiene.
 */
export function PedirMaterialMs({
  estanciaId,
  etiqueta = "Pedir material",
  alGuardar,
}: {
  estanciaId: string;
  etiqueta?: string;
  alGuardar: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clave] = useState(() => crypto.randomUUID());
  if (!abierto)
    return (
      <Boton
        variante="gris"
        tamano="compacto"
        onClick={() => setAbierto(true)}
        data-ms-pedir-material=""
      >
        {etiqueta}
      </Boton>
    );
  const pedir = async () => {
    setOcupado(true);
    setError(null);
    const r = await pedirMaterialAccion(estanciaId, texto, clave).catch(fallaDeAccionCallada);
    setOcupado(false);
    if (!r) return setError(NO_SE_PUDO);
    if (!r.ok) return setError(r.mensaje);
    setAbierto(false);
    alGuardar();
  };
  return (
    <form
      className="msd-material"
      onSubmit={(e) => {
        e.preventDefault();
        void pedir();
      }}
    >
      <input
        type="text"
        className="msd-campo"
        aria-label="¿Qué material?"
        placeholder="¿Qué material? Por ejemplo: DHS 135°"
        maxLength={200}
        autoFocus
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
      />
      <span className="msd-pie">
        <Boton type="button" variante="gris" tamano="compacto" onClick={() => setAbierto(false)}>
          Cancelar
        </Boton>
        <Boton type="submit" tamano="compacto" disabled={ocupado}>
          Pedir
        </Boton>
      </span>
      {error ? (
        <p className="msd-error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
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
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tipo = c.sangre && esTipoSangre(c.sangre.tipo) ? c.sangre.tipo : null;
  const sangre = c.sangre
    ? textoSangre({ paquetes: c.sangre.paquetes, tipo: tipo ?? "sin_tipificar" }).replace(
        /^Sangre: /,
        "",
      )
    : "No";
  const material = c.protocolo.material;
  const confirmar = async () => {
    setOcupado(true);
    setError(null);
    const r = await marcarMaterialAccion({ cirugiaId: c.cirugiaId }, "confirmado").catch(
      fallaDeAccionCallada,
    );
    setOcupado(false);
    if (!r) return setError(NO_SE_PUDO);
    if (!r.ok) return setError(r.mensaje);
    alGuardar();
  };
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
      <Fila k="Material">
        {material === "sin_confirmar"
          ? "Sin confirmar"
          : material === "confirmado"
            ? "Confirmado"
            : "No requiere"}
        {editable && material === "sin_confirmar" ? (
          <Boton
            variante="gris"
            tamano="compacto"
            disabled={ocupado}
            onClick={() => void confirmar()}
          >
            Confirmar
          </Boton>
        ) : null}
        {editable && c.ref.tipo === "estancia" ? (
          <PedirMaterialMs
            estanciaId={c.ref.id}
            etiqueta={material === "no_requiere" ? "Pedir material" : "Cambiar"}
            alGuardar={alGuardar}
          />
        ) : null}
      </Fila>
      <Fila k="Sangre">{sangre}</Fila>
      <Fila k="Notas">{c.notas || "—"}</Fila>
      {error ? (
        <p className="msd-error" role="alert">
          {error}
        </p>
      ) : null}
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
  const [error, setError] = useState<string | null>(null);
  const guardar = async () => {
    setOcupado(true);
    setError(null);
    const r = await guardarDatosMsAccion({
      programacionId: c.programacionId,
      version: c.version,
      cirujanoId: cirujano || null,
      sangre: conSangre ? { paquetes, tipo } : null,
      notas,
    }).catch(fallaDeAccionCallada);
    setOcupado(false);
    if (!r) return setError(NO_SE_PUDO);
    if (!r.ok) return setError(r.mensaje);
    alCerrar();
    alGuardar();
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
          {error}
        </p>
      ) : null}
      <span className="msd-pie">
        <Boton variante="gris" onClick={alCerrar}>
          Cancelar
        </Boton>
        <Boton disabled={ocupado} onClick={() => void guardar()} data-ms-guardar-datos="">
          Guardar
        </Boton>
      </span>
    </section>
  );
}
