"use client";

import { useRef, useState } from "react";
import { Boton, EstadoVacio, Icono, Stepper } from "@/componentes/ui";
import { claveDe, congelar, type ClaveDeGuardado } from "@/lib/dominio/guardado";
import {
  textosDeHorario,
  textosDeRegla,
  type HorarioVisto,
  type ReglasVistas,
} from "@/lib/dominio/quirofano/mesa/choque-horario";
import {
  ESPACIOS_MAX,
  ESPACIOS_MIN,
  errorDeHorarios,
  EXTRA_MAX,
  EXTRA_MIN,
  EXTRA_PASO,
  horariosCompletos,
  horariosParaGuardar,
  textoExtra,
  textoTiempoSala,
  TIEMPO_SALA_FABRICA,
  TIEMPO_SALA_MAX,
  TIEMPO_SALA_MIN,
  TIEMPO_SALA_PASO,
  versionDeHorarios,
} from "@/lib/dominio/quirofano/mesa/configuracion";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  agregarSalaAccion,
  guardarHorarioAccion,
  guardarReglasAccion,
} from "@/lib/servidor/quirofano/mesa/configuracion";
import {
  Ayuda,
  useConfiguracionMesa,
  type DatosConfiguracionMesa,
  type PropsSeccion,
} from "./comun";
import { EditorHorario } from "./EditorHorario";
import { SalaMesa } from "./SalaMesa";
import { useBorradorHorario } from "./useBorradorHorario";
import "../mesa.css";
import "./configuracion-mesa.css";

/**
 * Configuración › Quirófano › Salas y horario (S5; miservicio-decisiones §3 y §11; maqueta v2,
 * lámina «Configuración»): UNA sola configuración de salas para «Mi servicio» y la mesa. De arriba
 * abajo: el horario del hospital (uno solo), las reglas de los espacios (con el tiempo de sala de
 * fábrica; la preparación ya va dentro), las salas (quién puede usarlas —un solo servicio es su sala
 * propia—, días y turnos que abre, ofrecer sus libres, cerrar por fecha, agregar y quitar) y lo que
 * ya no está. La editan la jefatura del anfitrión y los moderadores (la base lo vuelve a comprobar en
 * cada guardado); agregar, renombrar y quitar salas, solo la jefatura (`gestionaSalas`).
 */
export function SalasYHorario({
  inicial,
  gestionaSalas = false,
}: {
  inicial: DatosConfiguracionMesa;
  /** Agregar, renombrar y quitar salas: la jefatura que configura el quirófano. */
  gestionaSalas?: boolean;
}) {
  const { datos, recargar, avisar, sinPisar, aviso } = useConfiguracionMesa(inicial);
  const claveNueva = useRef<ClaveDeGuardado | null>(null);
  const [agregando, setAgregando] = useState(false);
  // Las que ya estaban: una que no, se acaba de agregar (teléfono: sale abierta).
  const [conocidas] = useState(() => new Set(inicial.salas.map((s) => s.salaId)));
  const config = datos.config;
  if (!config)
    return (
      <EstadoVacio
        icono="candado"
        titulo="No se pudo abrir la configuración de las salas"
        descripcion="Tu sesión no ve el quirófano de este hospital."
      />
    );
  const editable = config.puedeEditar;
  const puedeGestionar = editable && gestionaSalas;

  async function agregar() {
    setAgregando(true);
    // La misma clave hasta saber que quedó: repetirlo por mala señal no la duplica.
    claveNueva.current = claveDe(claveNueva.current, "sala", () => crypto.randomUUID());
    const r = await agregarSalaAccion({ clave: claveNueva.current.clave }).catch(
      fallaDeAccionCallada,
    );
    setAgregando(false);
    if (!r) return;
    claveNueva.current = null;
    if (!r.ok) return avisar("No se agregó la sala", "naranja", r.mensaje);
    await recargar();
    avisar("Sala agregada", "verde", "Ponle nombre y elige quién la usa.");
  }

  return (
    <div className="cm" data-salas-y-horario="" data-editable={editable ? "" : undefined}>
      {editable ? null : (
        <p className="cm-solo-lectura" role="note">
          <Icono nombre="candado" tamano={16} />
          Las configuran la jefatura del quirófano y los moderadores. Aquí solo se ven.
        </p>
      )}
      <HorarioHospital
        config={config}
        editable={editable}
        alGuardar={recargar}
        avisar={avisar}
        sinPisar={sinPisar}
      />
      <Reglas
        config={config}
        editable={editable}
        alGuardar={recargar}
        avisar={avisar}
        sinPisar={sinPisar}
      />
      <section className="cm-seccion" aria-labelledby="cm-salas" id="salas">
        <div className="cm-titulo-fila">
          <h2 id="cm-salas" className="cm-titulo">
            Salas · {datos.salas.length}
          </h2>
          <Ayuda
            titulo="Salas"
            texto="Con un solo servicio en «Servicios que pueden usarla», la sala es propia de ese servicio y se programa en su «Mi servicio». Con varios o «Todos», es de la colegiada y se reparte en la mesa."
          />
        </div>
        {datos.salas.length === 0 ? (
          <p className="cm-nota cm-tarjeta">Aún no hay salas.</p>
        ) : (
          datos.salas.map((s) => (
            <SalaMesa
              key={s.salaId}
              config={config}
              sala={s}
              editable={editable}
              gestionaSalas={puedeGestionar}
              alInicioAbierta={!conocidas.has(s.salaId)}
              alGuardar={recargar}
              avisar={avisar}
              sinPisar={sinPisar}
            />
          ))
        )}
        {puedeGestionar ? (
          <Boton
            variante="tintado"
            tamano="compacto"
            cargando={agregando}
            onClick={() => void agregar()}
            className="cm-agregar"
          >
            <Icono nombre="mas" tamano={16} grosor={2.4} />
            Agregar sala
          </Boton>
        ) : null}
      </section>
      <YaNoEsta />
      {aviso}
    </div>
  );
}

// ── A. Horario del hospital ─────────────────────────────────────────────────────
function HorarioHospital({ config, editable, alGuardar, avisar, sinPisar }: PropsSeccion) {
  const guardado = horariosCompletos(config.hospital);
  const borrador = useBorradorHorario(guardado, versionDeHorarios(config.hospital));
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    const { valor, version } = borrador;
    const e = errorDeHorarios(valor);
    if (e) return setError(e.texto);
    setGuardando(true);
    const horarios = horariosParaGuardar(valor);
    const visto = congelar<HorarioVisto>(borrador.visto);
    const r = await sinPisar.guardar({
      envio: ["horario", visto, horarios],
      visto,
      lanzar: (visto, clave) =>
        guardarHorarioAccion({ salaId: null, horarios, version, visto, clave }).catch(
          fallaDeAccionCallada,
        ),
      textos: (c, visto) => textosDeHorario(c, valor, visto, "Horario del hospital"),
    });
    setGuardando(false);
    if (!r) return;
    if (!r.ok && r.choque && r.choque.tipo !== "egresado") {
      // Se dejó lo de ahora: esa hora, como está; lo demás que se escribió sigue sin guardar.
      setError(null);
      borrador.dejar(r.choque.datos[0]);
      return alGuardar();
    }
    if (!r.ok) {
      setError(r.mensaje);
      if (r.codigo !== "conflicto") return;
      borrador.reintentar();
      return alGuardar();
    }
    setError(null);
    borrador.quedo();
    await alGuardar();
    avisar(
      "Horario del hospital guardado",
      "verde",
      r.recalculados ? `Se recalcularon ${r.recalculados} turnos.` : undefined,
    );
  }

  return (
    <section className="cm-seccion" aria-labelledby="cm-horario" data-horario-hospital="">
      <div className="cm-titulo-fila">
        <h2 id="cm-horario" className="cm-titulo">
          Horario del hospital
        </h2>
        <Ayuda
          titulo="Horario del hospital"
          texto="Un solo horario para «Mi servicio» y la mesa. Vale para todas las salas, salvo la que tenga horario propio."
        />
      </div>
      <div className="cm-tarjeta">
        <EditorHorario
          valor={borrador.valor}
          alCambiar={(h) => {
            setError(null);
            borrador.editar(h);
          }}
          soloLectura={!editable}
        />
        {error ? (
          <p className="cm-error" role="alert">
            {error}
          </p>
        ) : null}
        {editable && borrador.tocado ? (
          <div className="cm-acciones">
            <Boton
              variante="gris"
              tamano="compacto"
              onClick={() => {
                setError(null);
                borrador.descartar();
              }}
            >
              Descartar
            </Boton>
            <Boton tamano="compacto" cargando={guardando} onClick={guardar}>
              Guardar horario
            </Boton>
          </div>
        ) : null}
      </div>
      <p className="cm-nota cm-pie">
        Las horas se encadenan: la primera cirugía empieza a su hora y cada una sigue a la anterior.
      </p>
    </section>
  );
}

// ── B. Reglas ──────────────────────────────────────────────────────────────────
interface ValoresReglas {
  espaciosPorTurno: number;
  extraSiSobranMin: number;
  tiempoSalaMin: number;
}

function Reglas({ config, editable, alGuardar, avisar, sinPisar }: PropsSeccion) {
  const deLaBase = (): ValoresReglas => ({
    espaciosPorTurno: config.reglas.espaciosPorTurno,
    extraSiSobranMin: config.reglas.extraSiSobranMin,
    tiempoSalaMin: config.reglas.tiempoSalaMin ?? TIEMPO_SALA_FABRICA,
  });
  const [reglas, setReglas] = useState<ValoresReglas>(deLaBase);
  const [base, setBase] = useState(config.reglas);
  if (base !== config.reglas) {
    setBase(config.reglas);
    setReglas(deLaBase());
  }
  const cola = useRef(Promise.resolve());
  const tanda = useRef(0);

  function cambiar(dato: keyof ReglasVistas, cambio: Partial<ValoresReglas>) {
    if (!editable) return;
    const clave = Object.keys(cambio)[0] as keyof ValoresReglas;
    const mia = cambio[clave]!;
    const visto = congelar<ReglasVistas>({ [dato]: reglas[clave] });
    const nuevas = { ...reglas, ...cambio };
    const suya = tanda.current;
    setReglas(nuevas);
    // En fila: cada toque del stepper espera al anterior (la versión la pone la base).
    cola.current = cola.current.then(async () => {
      // Se dejó lo de otra persona: los toques que venían detrás partían de lo que ya no es.
      if (suya !== tanda.current) return;
      const r = await sinPisar.guardar({
        envio: ["regla", visto, nuevas],
        visto,
        lanzar: (visto, clave) =>
          guardarReglasAccion({ ...nuevas, visto, clave }).catch(fallaDeAccionCallada),
        textos: (c, visto) => textosDeRegla(c, mia, visto),
      });
      if (r && !r.ok && r.choque) tanda.current += 1;
      else if (r && !r.ok) avisar("No se guardó", "rojo", r.mensaje);
      await alGuardar();
    });
  }

  const apagado = editable ? undefined : "cm-apagado";
  return (
    <section className="cm-seccion" aria-labelledby="cm-reglas" data-reglas="">
      <h2 id="cm-reglas" className="cm-titulo">
        Reglas
      </h2>
      <div className="cm-tarjeta">
        <div className="cm-regla">
          <span className="cm-regla-k">
            <b>Espacios por turno</b>
            <small>Con cuántos nace cada turno, en todas las salas.</small>
          </span>
          <Stepper
            etiqueta="Espacios por turno"
            valor={reglas.espaciosPorTurno}
            minimo={ESPACIOS_MIN}
            maximo={ESPACIOS_MAX}
            alCambiar={(v) => cambiar("espacios", { espaciosPorTurno: v })}
            className={apagado}
          />
        </div>
        <div className="cm-regla">
          <span className="cm-regla-k">
            <b>Espacio extra si sobran más de</b>
            <small>Con los espacios llenos y ese tiempo libre, aparece otro «+».</small>
          </span>
          <Stepper
            etiqueta="Espacio extra si sobran más de"
            valor={reglas.extraSiSobranMin}
            minimo={EXTRA_MIN}
            maximo={EXTRA_MAX}
            paso={EXTRA_PASO}
            formato={textoExtra}
            alCambiar={(v) => cambiar("extra", { extraSiSobranMin: v })}
            className={apagado}
          />
        </div>
        <div className="cm-regla">
          <span className="cm-regla-k">
            <b>Tiempo de sala si la cirugía no lo trae</b>
            <small>Desde que entra el paciente hasta que la sala queda limpia.</small>
          </span>
          <Stepper
            etiqueta="Tiempo de sala si la cirugía no lo trae"
            valor={reglas.tiempoSalaMin}
            minimo={TIEMPO_SALA_MIN}
            maximo={TIEMPO_SALA_MAX}
            paso={TIEMPO_SALA_PASO}
            formato={textoTiempoSala}
            alCambiar={(v) => cambiar("tiempo_sala", { tiempoSalaMin: v })}
            className={apagado}
          />
        </div>
        <div className="cm-regla" data-preparacion="">
          <span className="cm-regla-k">
            <b>
              Preparación entre cirugías
              <Ayuda
                titulo="Preparación entre cirugías"
                texto="Ya no se pide aparte: va dentro del tiempo de sala (incluye la salida y el aseo). Antes eran 45 min sumados a cada cirugía."
              />
            </b>
            <small>Ya va dentro del tiempo de sala.</small>
          </span>
          <span className="cm-estado">Incluida</span>
        </div>
      </div>
    </section>
  );
}

// ── D. Lo que ya no está ───────────────────────────────────────────────────────
const YA_NO: readonly [string, string][] = [
  [
    "«¿Esta sala es fija de un solo servicio?»",
    "Lo dicen los chips: un solo servicio es sala propia.",
  ],
  [
    "Semana tipo con un servicio por casilla",
    "Una sala es de un servicio o de la colegiada. Para cerrar un día, «Cerrar por fecha».",
  ],
  ["Prestar la sala por periodo", "Se presta por espacio o turno, tocándolo en «Mi servicio»."],
  ["Salas en Colegiada", "Colegiada queda con la junta, apoyo, iconos y actas."],
  ["Dos horarios de turnos", "Uno solo, aquí. «Mi servicio» y la mesa leen el mismo."],
  ["Preparación de 45 min", "Va dentro del tiempo de sala."],
];

function YaNoEsta() {
  return (
    <section className="cm-seccion" aria-labelledby="cm-ya-no" data-ya-no-esta="">
      <h2 id="cm-ya-no" className="cm-titulo">
        Lo que ya no está
      </h2>
      <ul className="cm-tarjeta cm-ya-no">
        {YA_NO.map(([que, porque]) => (
          <li key={que}>
            <s>{que}</s>
            <span>{porque}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
