"use client";

import { AYUDA_TIEMPO_SALA, ETIQUETA_TIEMPO_SALA } from "@/lib/dominio/quirofano/tiempo-sala";
import { useCallback, useMemo, useState } from "react";
import { Boton, Hoja, Interruptor } from "@/componentes/ui";
import { errorComplementoDe, type OpcionCie } from "@/lib/dominio/quirofano/cie";
import {
  agregadoValido,
  limpiarAgregado,
  pistaAgregado,
} from "@/lib/dominio/quirofano/colegiada/pendientes";
import {
  limpiarNssCaptura,
  nssParaGuardar,
  pistaNssQuirofano,
  validarNssQuirofano,
} from "@/lib/dominio/quirofano/nss";
import {
  DURACIONES_CORTO,
  huecosDeCelda,
  type TableroColegiado,
} from "@/lib/dominio/quirofano/colegiada/tablero";
import { fechaCorta, mayuscula } from "@/lib/dominio/quirofano/dia";
import { TIPOS_SANGRE, tipoVisible, type TipoSangre } from "@/lib/dominio/quirofano/sangre";
import type { LugarSala } from "@/lib/dominio/quirofano/tablero/tipos";
import {
  duracionCorta,
  horaDeMinuto,
  NOMBRE_TURNO,
  turnoDelMinuto,
  ventanaDeTurno,
} from "@/lib/dominio/quirofano/tiempo";
import type { ResultadoSugerencias } from "@/lib/dominio/quirofano/procedimientos-quirurgicos";
import type { CirugiaCorta } from "@/lib/servidor/quirofano/colegiada-tablero";
import { BuscadorCie } from "./BuscadorCie";
import { Resultado } from "./Piezas";

/** Para qué se abre: cargar (propuesta o, tras el cierre, cambio posterior del moderador) o pedirlo. */
export type ModoCarga = "cargar" | "posterior" | "solicitud";

export interface PropsHojaCargar {
  abierto: boolean;
  tablero: TableroColegiado;
  lugar: LugarSala | null;
  modo: ModoCarga;
  /** El servicio que opera de entrada (el moderador lo cambia; los demás cargan el suyo). */
  servicioInicial: string | null;
  buscarDiagnostico: (texto: string) => Promise<OpcionCie[] | null>;
  buscarOperacion: (texto: string) => Promise<OpcionCie[] | null>;
  sugerir: (texto: string) => Promise<ResultadoSugerencias>;
  alCancelar: () => void;
  /** Devuelve el error en llano o null. */
  alGuardar: (d: {
    cirugia: CirugiaCorta;
    servicioHospitalId: string | null;
    lugar: LugarSala;
    motivo: string | null;
  }) => Promise<string | null>;
}

/**
 * «Agregar cirugía» con el formulario corto de la colegiada (quirofano-colegiada.md §6.2; origen
 * §4 y §16): los servicios que no usan Piso capturan paciente, NSS y agregado, edad, diagnóstico
 * (CIE-10) y operación (CIE-9) con los buscadores de siempre, cirujano, duración, material y sangre
 * (paquetes de un toque y tipo; «Sin tipificar» queda como pendiente). La app propone el primer
 * horario libre del tramo; la hora se puede cambiar. Lista de ajustes, poco texto.
 */
export function HojaCargarColegiada(props: PropsHojaCargar) {
  const { abierto, lugar, alCancelar, modo } = props;
  return (
    <Hoja
      abierto={abierto && !!lugar}
      alCerrar={alCancelar}
      titulo={modo === "solicitud" ? "Solicitar agregar una cirugía" : "Agregar cirugía"}
      descripcion={
        lugar
          ? `${mayuscula(fechaCorta(lugar.fecha))} · ${props.tablero.salas.find((s) => s.id === lugar.salaId)?.nombre ?? ""}`
          : undefined
      }
      tamano="mediano"
      cerrarConGesto={false}
    >
      {lugar ? (
        <Formulario
          key={`${lugar.fecha}${lugar.salaId}${lugar.inicioMin}`}
          {...props}
          lugar={lugar}
        />
      ) : null}
    </Hoja>
  );
}

function Formulario({
  tablero: t,
  lugar,
  modo,
  servicioInicial,
  buscarDiagnostico,
  buscarOperacion,
  sugerir,
  alCancelar,
  alGuardar,
}: PropsHojaCargar & { lugar: LugarSala }) {
  const moderador = t.sesion.moderador;
  const operan = useMemo(() => t.servicios.filter((s) => s.opera), [t.servicios]);
  const [servicio, setServicio] = useState<string>(
    (moderador ? servicioInicial : t.sesion.servicioHospitalId) ?? operan[0]?.id ?? "",
  );
  const [paciente, setPaciente] = useState("");
  const [nss, setNss] = useState("");
  const [agregado, setAgregado] = useState("");
  const [edad, setEdad] = useState("");
  // La edad sale sola del agregado (como en el ingreso de Piso); si se escribe a mano, se respeta.
  const [edadAMano, setEdadAMano] = useState(false);
  const pistaN = pistaNssQuirofano(nss);
  const pistaA = pistaAgregado(agregado, t.hoy);
  const [dx, setDx] = useState<{ codigo: OpcionCie | null; texto: string }>({
    codigo: null,
    texto: "",
  });
  const [op, setOp] = useState<{ codigo: OpcionCie | null; texto: string }>({
    codigo: null,
    texto: "",
  });
  const [cirujano, setCirujano] = useState("");
  const [duracion, setDuracion] = useState<number | null>(null);
  const turno = turnoDelMinuto(lugar.inicioMin, t.turnos);
  const [inicio, setInicio] = useState(lugar.inicioMin);
  const [material, setMaterial] = useState(false);
  const [materialTexto, setMaterialTexto] = useState("");
  const [sangre, setSangre] = useState(false);
  const [paquetes, setPaquetes] = useState(2);
  const [tipo, setTipo] = useState<TipoSangre | null>(null);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  // Las horas del turno en pasos de 15 minutos; propuesta: el primer momento libre.
  const horas = useMemo(() => {
    const h = turno ? t.turnos.find((x) => x.turno === turno) : null;
    if (!h) return [lugar.inicioMin];
    const v = ventanaDeTurno(h);
    const out: number[] = [];
    for (let m = v.inicio; m < v.fin; m += 15) out.push(m);
    return out;
  }, [t.turnos, turno, lugar.inicioMin]);
  const libres = turno ? huecosDeCelda(t, lugar.salaId, lugar.fecha, turno, 15) : [];
  const conMotivo = modo !== "cargar";
  const listo =
    !ocupado &&
    !!servicio &&
    paciente.trim().length >= 3 &&
    validarNssQuirofano(nss).valido &&
    agregadoValido(agregado, t.hoy) &&
    edad !== "" &&
    Number(edad) <= 120 &&
    !!dx.codigo &&
    !!op.codigo &&
    // 1136: el complemento es obligatorio (es lo que se ve en el tablero y en la hoja).
    !errorComplementoDe("cie10", dx) &&
    !errorComplementoDe("cie9", op) &&
    cirujano.trim().length > 0 &&
    !!duracion &&
    (!material || materialTexto.trim().length > 0) &&
    (!conMotivo || motivo.trim().length > 0);

  const guardar = useCallback(async () => {
    if (!duracion || !dx.codigo || !op.codigo) return;
    setOcupado(true);
    const e = await alGuardar({
      cirugia: {
        paciente: paciente.trim(),
        nss: nssParaGuardar(nss) ?? nss,
        agregado: agregado.trim().toUpperCase(),
        edad: Number(edad),
        diagnosticoCie10: dx.codigo.codigo,
        // Código y complemento (obligatorio): el nombre del catálogo no se copia.
        diagnostico: dx.texto.trim(),
        procedimientoCie9: op.codigo.codigo,
        procedimiento: op.texto.trim(),
        cirujano: cirujano.trim(),
        duracionMin: duracion,
        material,
        materialTexto: material ? materialTexto.trim() : "",
        sangre: sangre ? { paquetes, tipo: tipo ?? "sin_tipificar" } : null,
      },
      servicioHospitalId: moderador ? servicio : null,
      lugar: { ...lugar, inicioMin: inicio },
      motivo: conMotivo ? motivo.trim() : null,
    });
    setOcupado(false);
    setError(e);
  }, [
    alGuardar,
    agregado,
    cirujano,
    conMotivo,
    duracion,
    dx,
    edad,
    inicio,
    lugar,
    material,
    materialTexto,
    moderador,
    motivo,
    nss,
    op,
    paciente,
    paquetes,
    sangre,
    servicio,
    tipo,
  ]);

  return (
    <div className="qx pb-2" data-hoja-cargar="">
      {modo === "solicitud" ? (
        <Resultado tono="aviso" titulo="La colegiada ya se cerró">
          Se manda como solicitud: el moderador la aprueba o la rechaza.
        </Resultado>
      ) : modo === "posterior" ? (
        <Resultado tono="aviso" titulo="Cambio posterior al cierre">
          Queda autorizada y marcada como cambio posterior. Escribe el motivo.
        </Resultado>
      ) : null}
      <div className="qx-gt">Lugar</div>
      <div className="qx-grp">
        {moderador ? (
          <label className="qx-set">
            <span className="qx-k">Servicio que opera</span>
            <select
              aria-label="Servicio que opera"
              value={servicio}
              onChange={(e) => setServicio(e.target.value)}
            >
              {operan.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.abreviatura} · {s.nombre}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="qx-set">
          <span className="qx-k">
            Hora de inicio
            <small>
              {libres.length
                ? `Primer momento libre: ${horaDeMinuto(libres[0].inicio)}`
                : "Ese turno ya no tiene tiempo libre"}
            </small>
          </span>
          <select
            aria-label="Hora de inicio"
            value={inicio}
            onChange={(e) => setInicio(Number(e.target.value))}
          >
            {horas.map((m) => (
              <option key={m} value={m}>
                {horaDeMinuto(m)}
                {turno ? ` · ${NOMBRE_TURNO[turno].toLowerCase()}` : ""}
              </option>
            ))}
          </select>
        </label>
        <div className="qx-set" data-columna="">
          <span className="qx-k">
            {ETIQUETA_TIEMPO_SALA}
            <span className="qx-obl">obligatoria</span>
            <small>{AYUDA_TIEMPO_SALA}</small>
            {duracion ? (
              <small>
                {horaDeMinuto(inicio)} a {horaDeMinuto(inicio + duracion)}
              </small>
            ) : null}
          </span>
          <div className="qx-quick" role="group" aria-label={ETIQUETA_TIEMPO_SALA}>
            {DURACIONES_CORTO.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={duracion === d}
                onClick={() => setDuracion(d)}
              >
                {duracionCorta(d)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="qx-gt">Paciente</div>
      <div className="qx-grp">
        <label className="qx-set">
          <span className="qx-k">Nombre</span>
          <input
            className="qx-campo"
            aria-label="Nombre del paciente"
            autoComplete="off"
            maxLength={120}
            value={paciente}
            onChange={(e) => setPaciente(e.target.value)}
          />
        </label>
        <label className="qx-set" data-columna="">
          <span className="qx-k">
            NSS <small>10 dígitos</small>
          </span>
          <input
            className="qx-campo tabular-nums"
            aria-label="NSS"
            inputMode="numeric"
            autoComplete="off"
            maxLength={11}
            placeholder="0000000000"
            value={nss}
            aria-invalid={pistaN.tono === "error" || undefined}
            onChange={(e) => setNss(limpiarNssCaptura(e.target.value))}
          />
          {pistaN.texto ? (
            <small className="qx-pista-campo" data-tono={pistaN.tono ?? undefined}>
              {pistaN.texto}
            </small>
          ) : null}
        </label>
        <label className="qx-set" data-columna="">
          <span className="qx-k">Agregado</span>
          <input
            className="qx-campo uppercase"
            aria-label="Agregado"
            autoComplete="off"
            placeholder="1M1985OR"
            maxLength={10}
            value={agregado}
            aria-invalid={pistaA.tono === "error" || undefined}
            onChange={(e) => {
              const a = limpiarAgregado(e.target.value);
              const p = pistaAgregado(a, t.hoy);
              setAgregado(a);
              if (p.edad !== null) {
                setEdad(String(p.edad));
                setEdadAMano(false);
              } else if (!edadAMano) setEdad("");
            }}
          />
          {pistaA.texto ? (
            <small className="qx-pista-campo" data-tono={pistaA.tono ?? undefined}>
              {pistaA.texto}
            </small>
          ) : null}
        </label>
        <label className="qx-set">
          <span className="qx-k">
            Edad
            {!edadAMano && pistaA.edad !== null ? <small>calculada del agregado</small> : null}
          </span>
          <input
            className="qx-campo tabular-nums"
            aria-label="Edad"
            inputMode="numeric"
            maxLength={3}
            value={edad}
            onChange={(e) => {
              setEdad(e.target.value.replace(/\D/g, ""));
              setEdadAMano(true);
            }}
          />
        </label>
      </div>

      <div className="qx-gt">Diagnóstico y operación</div>
      <div className="qx-grp">
        <div className="qx-set" data-columna="">
          <BuscadorCie
            catalogo="cie10"
            buscar={buscarDiagnostico}
            codigo={dx.codigo}
            texto={dx.texto}
            alCambiar={setDx}
            maxTexto={300}
            error={(dx.texto.trim() && errorComplementoDe("cie10", dx)) || undefined}
          />
        </div>
        <div className="qx-set" data-columna="">
          <BuscadorCie
            catalogo="cie9"
            buscar={buscarOperacion}
            sugerir={sugerir}
            codigo={op.codigo}
            texto={op.texto}
            alCambiar={setOp}
            error={(op.texto.trim() && errorComplementoDe("cie9", op)) || undefined}
          />
        </div>
        <label className="qx-set">
          <span className="qx-k">Cirujano</span>
          <input
            className="qx-campo"
            aria-label="Cirujano"
            autoComplete="off"
            maxLength={120}
            value={cirujano}
            onChange={(e) => setCirujano(e.target.value)}
          />
        </label>
      </div>

      <div className="qx-gt">Material y sangre</div>
      <div className="qx-grp">
        <div className="qx-set">
          <Interruptor
            className="w-full"
            etiqueta="Requiere material"
            checked={material}
            onChange={(e) => setMaterial(e.target.checked)}
          />
        </div>
        {material ? (
          <label className="qx-set">
            <span className="qx-k">¿Cuál?</span>
            <input
              className="qx-campo"
              aria-label="Qué material"
              maxLength={300}
              value={materialTexto}
              onChange={(e) => setMaterialTexto(e.target.value)}
            />
          </label>
        ) : null}
        <div className="qx-set">
          <Interruptor
            className="w-full"
            etiqueta="Requiere sangre"
            checked={sangre}
            onChange={(e) => setSangre(e.target.checked)}
          />
        </div>
        {sangre ? (
          <div className="qx-set" data-columna="">
            <span className="qx-k">
              Paquetes y tipo
              {!tipo ? <small>Sin tipo, queda «Sin tipificar» como pendiente</small> : null}
            </span>
            <div className="qx-quick" role="group" aria-label="Paquetes">
              {[1, 2, 3, 4].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={paquetes === n}
                  onClick={() => setPaquetes(n)}
                >
                  {n}
                </button>
              ))}
              <select
                aria-label="Otro número de paquetes"
                value={paquetes > 4 ? paquetes : ""}
                onChange={(e) => e.target.value && setPaquetes(Number(e.target.value))}
              >
                <option value="">Otro</option>
                {[5, 6, 7, 8, 9, 10].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            <div className="qx-quick" role="group" aria-label="Tipo de sangre">
              {TIPOS_SANGRE.map((x) => (
                <button key={x} type="button" aria-pressed={tipo === x} onClick={() => setTipo(x)}>
                  {tipoVisible(x)}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={tipo === "sin_tipificar"}
                onClick={() => setTipo("sin_tipificar")}
              >
                Sin tipificar
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {conMotivo ? (
        <>
          <div className="qx-gt">Motivo</div>
          <div className="qx-grp">
            <div className="qx-set">
              <textarea
                aria-label="Motivo"
                className="min-h-14 w-full resize-y bg-transparent text-subencabezado outline-none"
                maxLength={300}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
              />
            </div>
          </div>
        </>
      ) : null}

      {error ? (
        <div className="mt-2" role="alert">
          <Resultado tono="mal" titulo={error} />
        </div>
      ) : null}
      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Boton variante="gris" onClick={alCancelar}>
          Cancelar
        </Boton>
        <Boton disabled={!listo} cargando={ocupado} data-cargar-colegiada="" onClick={guardar}>
          {modo === "solicitud" ? "Solicitar" : "Agregar"}
        </Boton>
      </div>
    </div>
  );
}
