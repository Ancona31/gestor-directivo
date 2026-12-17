"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { BuscadorCie } from "@/componentes/quirofano/BuscadorCie";
import type { OpcionCie } from "@/lib/dominio/quirofano/cie";
import type { ResultadoSugerencias } from "@/lib/dominio/quirofano/procedimientos-quirurgicos";
import {
  Alerta,
  AlertaClinica,
  Avatar,
  BarraBusqueda,
  Boton,
  Burbuja,
  Campo,
  Casilla,
  ControlSegmentado,
  EstadoVacio,
  FilaCampo,
  FilaLista,
  GrupoOpciones,
  Hoja,
  HojaAcciones,
  Icono,
  Indicador,
  Insignia,
  Notificacion,
  RelojFractura,
  Interruptor,
  Lista,
  Menu,
  Modal,
  Aviso,
  Selector,
  Semaforo,
  Stepper,
  Tabla,
  type ColumnaTabla,
  BarraHerramientas,
  BotonHerramienta,
  Popover,
  TablaDatos,
  useTeclaMando,
  type ColumnaDatos,
} from "@/componentes/ui";
import {
  ENCABEZADO_COPIA,
  pacientesPrueba,
  textoCopiaPaciente,
  type PacientePrueba,
} from "./datos";

export function DemoBotones() {
  const [cargando, setCargando] = useState(false);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <Boton variante="relleno">Relleno</Boton>
        <Boton variante="tintado">Tintado</Boton>
        <Boton variante="gris">Gris</Boton>
        <Boton variante="plano">Plano</Boton>
        <Boton variante="vidrio" icono="grafica">
          Vidrio
        </Boton>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Boton variante="peligro" icono="basura">
          Dar de alta
        </Boton>
        <Boton variante="peligro-tintado">Revocar</Boton>
        <Boton disabled>Deshabilitado</Boton>
        <Boton
          variante="tintado"
          cargando={cargando}
          textoCargando="Guardando…"
          onClick={() => {
            setCargando(true);
            setTimeout(() => setCargando(false), 1600);
          }}
        >
          Probar cargando
        </Boton>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Boton tamano="compacto" variante="tintado" icono="mas">
          Compacto
        </Boton>
        <Boton tamano="normal" icono="lapiz">
          Normal
        </Boton>
        <Boton tamano="grande" iconoFinal="flecha-derecha">
          Grande
        </Boton>
      </div>
      <Boton tamano="grande" ancho="movil">
        Ancho completo en el teléfono
      </Boton>
    </div>
  );
}

export function DemoControles() {
  const [segmento, setSegmento] = useState("dia");
  const [busqueda, setBusqueda] = useState("");
  const [nocturno, setNocturno] = useState(true);
  const [hb, setHb] = useState(10);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <ControlSegmentado
          etiqueta="Periodo"
          valor={segmento}
          alCambiar={setSegmento}
          opciones={[
            { valor: "dia", etiqueta: "Día" },
            { valor: "semana", etiqueta: "Semana" },
            { valor: "mes", etiqueta: "Mes" },
            { valor: "anio", etiqueta: "Año" },
          ]}
        />
        <ControlSegmentado
          etiqueta="Turno"
          anchoCompleto
          className="max-w-md"
          valorInicial="m"
          opciones={[
            { valor: "m", etiqueta: "Matutino" },
            { valor: "v", etiqueta: "Vespertino" },
            { valor: "n", etiqueta: "Nocturno" },
          ]}
        />
      </div>
      <BarraBusqueda
        valor={busqueda}
        alCambiar={setBusqueda}
        marcador="Buscar paciente de prueba"
        className="max-w-md"
      />
      <Lista titulo="Controles en lista" className="max-w-md">
        <FilaLista
          icono="luna"
          colorIcono="indigo"
          titulo="Guardia nocturna"
          accesorio={
            <Interruptor
              etiquetaAccesible="Guardia nocturna"
              checked={nocturno}
              onChange={(e) => setNocturno(e.currentTarget.checked)}
            />
          }
        />
        <FilaLista
          icono="escudo"
          colorIcono="gris"
          titulo="Interruptor deshabilitado"
          accesorio={<Interruptor etiquetaAccesible="Deshabilitado" disabled />}
        />
        <FilaLista
          icono="gota"
          colorIcono="rojo"
          titulo="Hb mínima"
          accesorio={
            <Stepper
              etiqueta="hemoglobina mínima"
              valor={hb}
              alCambiar={setHb}
              minimo={7}
              maximo={13}
              paso={0.5}
              formato={(v) => v.toFixed(1)}
            />
          }
        />
        <FilaLista
          icono="mas-opciones"
          colorIcono="azul"
          titulo="Menú contextual"
          accesorio={
            <Menu
              etiqueta="Abrir menú de ejemplo"
              opciones={[
                { etiqueta: "Editar", icono: "lapiz", alElegir: () => undefined },
                { etiqueta: "Compartir", icono: "compartir", alElegir: () => undefined },
                "separador",
                {
                  etiqueta: "Eliminar ejemplo",
                  icono: "basura",
                  destructiva: true,
                  alElegir: () => undefined,
                },
              ]}
            />
          }
        />
      </Lista>
      <div className="flex flex-col">
        <Casilla etiqueta="Ayuno confirmado" defaultChecked />
        <Casilla
          etiqueta="Profilaxis aplicada"
          descripcion="Casilla redonda con palomita, como en Recordatorios."
        />
      </div>
    </div>
  );
}

export function DemoCampos() {
  return (
    <div className="grid gap-8 md:grid-cols-2">
      <Lista
        titulo="Campos en grupo (como Ajustes)"
        pie="La etiqueta a la izquierda; el valor se edita a la derecha."
      >
        <FilaCampo etiqueta="Nombre" defaultValue="Paciente Prueba 11" />
        <FilaCampo etiqueta="Hemoglobina" inputMode="decimal" defaultValue="9.5" sufijo="g/dL" />
        <FilaCampo etiqueta="Teléfono" placeholder="999 000 0000" inputMode="tel" />
      </Lista>
      <div className="flex flex-col gap-4">
        <Campo
          etiqueta="Nombre de prueba"
          placeholder="Paciente Prueba 12"
          ayuda="Solo datos ficticios."
          obligatorio
        />
        <Campo variante="numero" etiqueta="Edad" sufijo="años" defaultValue="45" />
        <Campo
          etiqueta="Correo de prueba"
          type="email"
          defaultValue="no-es-correo"
          error="Escribe un correo válido, p. ej. alguien@ejemplo.org."
        />
        <Selector
          etiqueta="Cama"
          marcador="Elige una cama"
          opciones={[
            { valor: "a", etiqueta: "Cama 00-A" },
            { valor: "b", etiqueta: "Cama 00-B" },
          ]}
        />
        <Campo variante="area" etiqueta="Nota ficticia" placeholder="Texto libre…" />
      </div>
    </div>
  );
}

const PARECIDAS_DEMO: OpcionCie[] = [
  ["77.59", "Otra bunionectomía"],
  ["83.42", "Otra tendonectomía"],
  ["80.70", "Sinovectomía, sitio no especificado"],
  ["83.39", "Escisión de lesión de otros tejidos blandos"],
  ["80.76", "Sinovectomía, rodilla"],
  ["77.58", "Otra escisión, fusión y reparación de dedos del pie"],
  ["38.59", "Ligadura y extirpación de venas varicosas, venas de miembros inferiores"],
].map(([codigo, descripcion]) => ({
  codigo: codigo!,
  descripcion: descripcion!,
  origen: "catalogo" as const,
  completa: false,
}));

/**
 * El buscador de operaciones con sugerencias, con datos fijos (sin base ni API): lo del catálogo
 * solo «se parece» y las sugerencias tardan un poco, como en la app. Para revisar el orden
 * (sugeridas arriba), el aviso de espera y que la selección no brinque.
 */
export function DemoBuscadorOperacion() {
  const [valor, setValor] = useState<{ codigo: OpcionCie | null; texto: string }>({
    codigo: null,
    texto: "",
  });
  const buscar = useCallback(async () => PARECIDAS_DEMO, []);
  const sugerir = useCallback(
    (): Promise<ResultadoSugerencias> =>
      new Promise((listo) =>
        window.setTimeout(
          () =>
            listo({
              estado: "ok",
              opciones: [
                {
                  codigo: "38.59",
                  descripcion:
                    "Ligadura y extirpación de venas varicosas, venas de miembros inferiores",
                  origen: "sugerida",
                  motivo: "La safenectomía es la extirpación de la vena safena.",
                  confianza: "alta",
                },
                {
                  codigo: "38.69",
                  descripcion: "Otra escisión de vasos, venas de miembros inferiores",
                  origen: "sugerida",
                  motivo: "Si no fue por várices.",
                  confianza: "baja",
                },
              ],
            }),
          1500,
        ),
      ),
    [],
  );
  return (
    <div className="max-w-xl" data-demo="buscador-operacion">
      <BuscadorCie
        catalogo="cie9"
        buscar={buscar}
        sugerir={sugerir}
        codigo={valor.codigo}
        texto={valor.texto}
        alCambiar={setValor}
      />
    </div>
  );
}

export function DemoOpciones() {
  const [turno, setTurno] = useState<string | null>("m");
  const [checklist, setChecklist] = useState<string[]>(["ayuno"]);
  const [tarjeta, setTarjeta] = useState<string | null>("piso");
  return (
    <div className="grid gap-8 md:grid-cols-2">
      <GrupoOpciones
        etiqueta="Turno (elección única)"
        valor={turno}
        alCambiar={setTurno}
        opciones={[
          { valor: "m", etiqueta: "Matutino" },
          { valor: "v", etiqueta: "Vespertino" },
          { valor: "n", etiqueta: "Nocturno", descripcion: "Guardia de prueba" },
        ]}
      />
      <GrupoOpciones
        multiple
        etiqueta="Checklist (varias)"
        valor={checklist}
        alCambiar={setChecklist}
        ayuda={`${checklist.length} de 4 marcados`}
        opciones={[
          { valor: "ayuno", etiqueta: "Ayuno" },
          { valor: "labs", etiqueta: "Laboratorios" },
          { valor: "material", etiqueta: "Material" },
          { valor: "profilaxis", etiqueta: "Profilaxis" },
        ]}
      />
      <GrupoOpciones
        apariencia="tarjetas"
        columnas={3}
        className="md:col-span-2"
        etiqueta="Apariencia de tarjetas"
        valor={tarjeta}
        alCambiar={setTarjeta}
        opciones={[
          { valor: "piso", etiqueta: "Piso de ejemplo" },
          { valor: "urgencias", etiqueta: "Urgencias de ejemplo" },
          { valor: "quirofano", etiqueta: "Quirófano de ejemplo" },
        ]}
      />
    </div>
  );
}

export function DemoBurbujas() {
  return (
    <div className="flex flex-wrap items-center gap-6">
      <Burbuja cantidad={3} etiqueta="3 pendientes de prueba">
        <button
          type="button"
          aria-label="Pendientes, 3 sin atender"
          className="vidrio inline-flex size-11 items-center justify-center rounded-full text-acento"
        >
          <Icono nombre="campana" tamano={22} />
        </button>
      </Burbuja>
      <Burbuja cantidad={128} etiqueta="128 avisos de prueba">
        <Avatar texto="07" semilla="p07" />
      </Burbuja>
      <span className="inline-flex items-center gap-2 text-cuerpo">
        Pendientes <Burbuja cantidad={7} tono="acento" etiqueta="7 pendientes" />
      </span>
      <span className="flex flex-wrap gap-2">
        <Insignia>Neutro</Insignia>
        <Insignia tono="acento">Turno B</Insignia>
        <Insignia tono="verde" icono="cheque">
          Confirmado
        </Insignia>
        <Insignia tono="naranja">En espera</Insignia>
        <Insignia tono="rojo" intensidad="fuerte" icono="atencion">
          Grave
        </Insignia>
        <Insignia tono="gris">Sin turno</Insignia>
      </span>
    </div>
  );
}

export function DemoCapas() {
  const [hoja, setHoja] = useState(false);
  const [modal, setModal] = useState(false);
  const [alerta, setAlerta] = useState(false);
  const [acciones, setAcciones] = useState(false);
  const [banner, setBanner] = useState(false);
  const [sesion, setSesion] = useState(false);
  return (
    <div className="flex flex-wrap gap-3">
      <Boton variante="gris" onClick={() => setBanner(true)}>
        Notificación
      </Boton>
      <Boton variante="gris" onClick={() => setSesion(true)}>
        Aviso de sesión
      </Boton>
      <Notificacion
        visible={banner}
        alCerrar={() => setBanner(false)}
        titulo="Pendiente nuevo"
        mensaje="Paciente Prueba 07 · tomar biometría de control"
        icono="campana"
        tono="rojo"
      />
      <Alerta
        abierto={sesion}
        alCerrar={() => setSesion(false)}
        icono="escudo"
        titulo="Tu sesión terminó"
        mensaje="El jefe revocó este dispositivo (simulado). Abre de nuevo el enlace del servicio."
        acciones={[{ etiqueta: "Entendido", estilo: "cancelar", alElegir: () => setSesion(false) }]}
      />
      <Boton variante="tintado" onClick={() => setHoja(true)}>
        Hoja con detentes
      </Boton>
      <Boton variante="tintado" onClick={() => setModal(true)}>
        Hoja completa
      </Boton>
      <Boton variante="gris" onClick={() => setAcciones(true)}>
        Hoja de acciones
      </Boton>
      <Boton variante="peligro-tintado" onClick={() => setAlerta(true)}>
        Alerta
      </Boton>

      <Hoja
        abierto={hoja}
        alCerrar={() => setHoja(false)}
        titulo="Nota de prueba"
        detentes={["media", "completa"]}
        accionIzquierda={
          <button
            type="button"
            onClick={() => setHoja(false)}
            className="min-h-toque px-2 text-cuerpo text-acento active:opacity-50"
          >
            Cancelar
          </button>
        }
        accionDerecha={
          <button
            type="button"
            onClick={() => setHoja(false)}
            className="min-h-toque px-2 text-cuerpo font-semibold text-acento active:opacity-50"
          >
            Listo
          </button>
        }
      >
        <div className="flex flex-col gap-6">
          <p className="px-1 text-subencabezado text-texto-secundario">
            Arrastra el asa: se detiene a media altura o a pantalla completa. Suelta con fuerza
            hacia abajo para cerrar. Se puede agarrar a media animación.
          </p>
          <Lista titulo="Datos de prueba">
            <FilaCampo etiqueta="Título" placeholder="Escribe algo" />
            <FilaLista icono="calendario" colorIcono="naranja" titulo="Fecha" valor="Hoy" />
            <FilaLista
              icono="campana"
              colorIcono="rojo"
              titulo="Avisar"
              accesorio={<Interruptor etiquetaAccesible="Avisar" defaultChecked />}
            />
          </Lista>
          {Array.from({ length: 4 }, (_, i) => (
            <Lista key={i} titulo={`Sección de relleno ${i + 1}`}>
              <FilaLista titulo="Fila de ejemplo" valor="Valor" />
              <FilaLista titulo="Otra fila de ejemplo" valor="Valor" />
            </Lista>
          ))}
        </div>
      </Hoja>

      <Modal
        abierto={modal}
        alCerrar={() => setModal(false)}
        titulo="Hoja completa"
        descripcion="La API de Modal de la primera vuelta, ahora como hoja."
        acciones={
          <>
            <Boton variante="gris" onClick={() => setModal(false)} ancho="movil">
              Cancelar
            </Boton>
            <Boton onClick={() => setModal(false)} ancho="movil">
              Guardar
            </Boton>
          </>
        }
      >
        <div className="flex flex-col gap-4 pb-2">
          <Campo etiqueta="Título de prueba" placeholder="Escribe algo" />
          <Campo
            variante="area"
            etiqueta="Detalle"
            ayuda="El foco no sale de la hoja; Escape la cierra."
          />
        </div>
      </Modal>

      <HojaAcciones
        abierto={acciones}
        alCerrar={() => setAcciones(false)}
        titulo="Paciente Prueba 07"
        acciones={[
          {
            etiqueta: "Marcar laboratorios",
            icono: "documento",
            alElegir: () => setAcciones(false),
          },
          {
            etiqueta: "Programar cirugía",
            icono: "calendario",
            alElegir: () => setAcciones(false),
          },
          {
            etiqueta: "Dar de alta",
            icono: "basura",
            destructiva: true,
            alElegir: () => setAcciones(false),
          },
        ]}
      />

      <Alerta
        abierto={alerta}
        alCerrar={() => setAlerta(false)}
        icono="basura"
        tonoIcono="rojo"
        titulo="¿Dar de alta a Paciente Prueba 07?"
        mensaje="Es una demostración: no se guarda nada."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setAlerta(false) },
          { etiqueta: "Dar de alta", estilo: "destructiva", alElegir: () => setAlerta(false) },
        ]}
      />
    </div>
  );
}

const columnas: ColumnaTabla<PacientePrueba>[] = [
  {
    clave: "nombre",
    titulo: "Paciente",
    valor: (p) => p.nombre,
    ocultable: false,
    celda: (p) => (
      <span className="flex items-center gap-2.5">
        <span className="font-semibold">{p.nombre}</span>
        {p.alergia ? (
          <AlertaClinica forma="icono" tipo="alergia" detalle={p.alergia} tamano="chico" />
        ) : null}
        {p.anticoagulante ? (
          <AlertaClinica
            forma="icono"
            tipo="anticoagulante"
            detalle={p.anticoagulante}
            tamano="chico"
          />
        ) : null}
      </span>
    ),
  },
  { clave: "cama", titulo: "Cama", valor: (p) => p.cama, className: "tabular-nums" },
  {
    clave: "semaforo",
    titulo: "Operable",
    valor: (p) => p.semaforo,
    celda: (p) => <Semaforo estado={p.semaforo} faltantes={p.faltantes} />,
  },
  { clave: "edad", titulo: "Edad", valor: (p) => p.edad, alinear: "fin" },
  { clave: "sexo", titulo: "Sexo", valor: (p) => p.sexo, alinear: "centro" },
  {
    clave: "hb",
    titulo: "Hb g/dL",
    valor: (p) => p.hb,
    alinear: "fin",
    celda: (p) => (p.hb === null ? "—" : p.hb.toFixed(1)),
  },
];

export function DemoTabla() {
  const [elegida, setElegida] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <Tabla
        titulo="Censo de prueba"
        columnas={columnas}
        filas={pacientesPrueba.slice(0, 6)}
        claveFila={(p) => p.id}
        alElegirFila={(p) => setElegida(p.nombre)}
        etiquetaFila={(p) => `Abrir ${p.nombre}`}
        ocultasIniciales={["sexo"]}
        primeraColumnaFija
        altoMaximo="24rem"
      />
      <p className="px-4 text-pie text-texto-secundario" aria-live="polite">
        {elegida ? `Tocaste: ${elegida}.` : "Toca una fila para abrirla."}
      </p>
      <EstadoVacio
        icono="bandeja"
        titulo="Sin pacientes de prueba"
        descripcion="Así se ve una tabla o lista vacía."
        accion={<Boton variante="tintado">Agregar ingreso</Boton>}
      />
    </div>
  );
}

function Par({ titulo, reposo, activo }: { titulo: string; reposo: ReactNode; activo: ReactNode }) {
  return (
    <li className="grid grid-cols-1 gap-3 border-b border-separador px-4 py-4 last:border-b-0 sm:grid-cols-[11rem_1fr_1fr] sm:items-center">
      <span className="text-encabezado text-texto">{titulo}</span>
      <span className="flex flex-col gap-1.5">
        <span className="text-leyenda text-texto-secundario uppercase">En reposo</span>
        <span className="flex flex-wrap items-center gap-2">{reposo}</span>
      </span>
      <span className="flex flex-col gap-1.5">
        <span className="text-leyenda text-texto-secundario uppercase">Activo</span>
        <span className="flex flex-wrap items-center gap-2">{activo}</span>
      </span>
    </li>
  );
}

export function DemoAlertas() {
  const [horas, setHoras] = useState(31);
  return (
    <ul
      role="list"
      className="esquina-continua list-none overflow-hidden rounded-grupo bg-superficie pl-0"
    >
      <Par
        titulo="Alergia"
        reposo={<Indicador icono="cheque" tono="gris" texto="Sin alergias conocidas" />}
        activo={
          <>
            <AlertaClinica tipo="alergia" detalle="Sustancia ficticia X" />
            <AlertaClinica tipo="alergia" forma="icono" detalle="Sustancia ficticia X" />
            <span className="w-full text-pie text-texto-secundario">
              Momento de riesgo (dentro del embudo, no en reposo):
            </span>
            <AlertaClinica
              tipo="alergia"
              forma="bloque"
              detalle="Sustancia ficticia X (dato de prueba)"
              nota="Reacción registrada: urticaria"
              className="w-full"
            />
          </>
        }
      />
      <Par
        titulo="Anticoagulante"
        reposo={<Indicador icono="cheque" tono="gris" texto="Sin anticoagulante" />}
        activo={
          <>
            <AlertaClinica tipo="anticoagulante" detalle="Fármaco ficticio Y" />
            <AlertaClinica tipo="anticoagulante" forma="icono" detalle="Fármaco ficticio Y" />
            <span className="w-full text-pie text-texto-secundario">
              Momento de riesgo (dentro del embudo, no en reposo):
            </span>
            <AlertaClinica
              tipo="anticoagulante"
              forma="franja"
              detalle="Toma fármaco ficticio Y"
              nota="suspender antes de la cirugía"
              className="w-full"
            />
            <AlertaClinica
              tipo="anticoagulante"
              forma="bloque"
              detalle="Fármaco ficticio Y · última dosis hace 10 h"
              nota="Confirmar antes de cirugía o bloqueo"
              className="w-full"
            />
          </>
        }
      />
      <Par
        titulo="Listo para programar"
        reposo={<Semaforo estado="verde" />}
        activo={
          <div className="flex w-full flex-col gap-3">
            <Semaforo
              estado="amarillo"
              forma="detalle"
              faltantes={["Valoración preanestésica (VPA)", "Plaquetas sin capturar"]}
            />
            <Semaforo estado="rojo" forma="detalle" faltantes={["Glucosa 236 mg/dL (> 190)"]} />
          </div>
        }
      />
      <Par
        titulo="Pendientes"
        reposo={
          <Burbuja cantidad={0}>
            <Avatar texto="07" semilla="p07" />
          </Burbuja>
        }
        activo={
          <Burbuja cantidad={3} etiqueta="3 pendientes">
            <Avatar texto="07" semilla="p07" />
          </Burbuja>
        }
      />
      <Par
        titulo="Hemoglobina posquirúrgica"
        reposo={<Indicador icono="gota" tono="verde" texto="Hb 11.2 g/dL" />}
        activo={
          <Aviso
            tono="error"
            llamativo
            titulo="Valorar transfusión"
            className="w-full"
            accion={
              <Boton variante="vidrio" tamano="compacto" className="text-white!">
                Agregar pendiente
              </Boton>
            }
          >
            Hb 7.6 g/dL, menor de 8 tras la cirugía (dato ficticio).
          </Aviso>
        }
      />
      <Par
        titulo="Al programar"
        reposo={<Indicador icono="cheque" tono="verde" texto="Laboratorios en rango" />}
        activo={
          <Aviso
            tono="atencion"
            llamativo
            titulo="La última hemoglobina es menor de 10"
            className="w-full"
            accion={
              <Boton variante="vidrio" tamano="compacto" className="text-black!">
                Programar igual
              </Boton>
            }
          >
            9.1 g/dL, ayer 22:10 (ficticio). No bloquea: solo te avisa.
          </Aviso>
        }
      />
      <Par
        titulo="Tiempo en estado"
        reposo={<Indicador icono="reloj" tono="verde" texto="Listo para alta · hoy" />}
        activo={<Indicador icono="reloj" tono="naranja" texto="Listo para alta · 2 días" />}
      />
      <Par
        titulo="Fractura de cadera"
        reposo={<RelojFractura horas={6} />}
        activo={
          <>
            <RelojFractura horas={horas} />
            <RelojFractura horas={52} />
            <Boton
              variante="gris"
              tamano="compacto"
              onClick={() => setHoras((h) => (h >= 60 ? 6 : h + 9))}
            >
              +9 h
            </Boton>
          </>
        }
      />
      <Par
        titulo="Actualización diaria"
        reposo={<Indicador icono="cheque" tono="verde" texto="Actualizado 07:40" />}
        activo={<Indicador icono="reloj" tono="naranja" texto="Sin actualizar hoy" />}
      />
      <Par
        titulo="Traslado a otra unidad"
        reposo={<Indicador icono="enviar" tono="gris" texto="Sin envío" />}
        activo={
          <Indicador
            icono="enviar"
            tono="indigo"
            texto="Traslado a otra unidad · folio 000-PRUEBA"
          />
        }
      />
      <Par
        titulo="Cama"
        reposo={<Indicador icono="cama" tono="acento" texto="Cama 07" />}
        activo={<Indicador icono="cama" tono="naranja" texto="En espera de asignación" punteado />}
      />
    </ul>
  );
}

const ambientes = [
  ["clinico", "Clínico", "Censo, ingreso y fichas: azules clínicos profundos a azul claro."],
  ["quirurgico", "Quirúrgico", "Programación y quirófano: verde militar a verde claro."],
  ["administrativo", "Administrativo", "Ajustes, plantilla y reportes: grafito y pizarra."],
  ["neutro", "Neutro", "Galería, acceso y pantallas sin zona: grises de sistema."],
] as const;

/** Los cuatro ambientes: lienzo con profundidad sutil y un vidrio encima para ver cómo lo refracta. */
export function DemoAmbientes() {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {ambientes.map(([clave, nombre, uso]) => (
        <div
          key={clave}
          data-ambiente={clave}
          className="esquina-continua relative flex min-h-40 flex-col justify-end overflow-hidden rounded-grupo p-3"
        >
          <div aria-hidden="true" className="bloque-ambiente absolute inset-0" />
          <div
            aria-hidden="true"
            className="absolute -top-6 -right-6 size-32 rounded-full bg-white/25 blur-2xl"
          />
          <div className="vidrio vidrio-barra esquina-continua relative rounded-[1.125rem] px-3.5 py-2.5">
            <p className="texto-sobre-vidrio text-encabezado text-texto">{nombre}</p>
            <p className="texto-sobre-vidrio text-pie text-texto-secundario">{uso}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

const columnasDatos: ColumnaDatos<PacientePrueba>[] = [
  { clave: "cama", titulo: "Cama", ancho: 64, fija: true, valor: (p) => p.cama, numerica: true },
  {
    clave: "nombre",
    titulo: "Nombre",
    ancho: 190,
    copiable: true,
    valor: (p) => p.nombre,
    celda: (p) => <span className="font-semibold">{p.nombre}</span>,
  },
  { clave: "nss", titulo: "NSS", ancho: 124, copiable: true, valor: (p) => p.nss, numerica: true },
  {
    clave: "edad",
    titulo: "Edad",
    ancho: 56,
    valor: (p) => p.edad,
    alinear: "fin",
    numerica: true,
  },
  {
    clave: "diagnostico",
    titulo: "Diagnóstico",
    ancho: 200,
    valor: (p) => p.diagnostico,
    secundaria: true,
  },
];

/** Piezas de escritorio: barra de herramientas de vidrio, tabla densa, popover y atajos. */
export function DemoEscritorio() {
  const [seleccion, setSeleccion] = useState<Set<string>>(() => new Set());
  const [activa, setActiva] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [popover, setPopover] = useState(false);
  const ancla = useRef<HTMLButtonElement>(null);
  const mando = useTeclaMando();
  return (
    <div
      data-ambiente="clinico"
      className="lienzo-ambiente ambiente-local esquina-continua flex flex-col gap-2 rounded-grupo p-2"
    >
      <BarraHerramientas
        titulo="Censo"
        subtitulo="6 pacientes ficticios"
        className="static!"
        acciones={
          <>
            <BotonHerramienta
              ref={ancla}
              etiqueta="Filtros"
              activo={popover}
              onClick={() => setPopover((v) => !v)}
            >
              <Icono nombre="filtro" tamano={16} />
            </BotonHerramienta>
            <BotonHerramienta
              etiqueta="Imprimir"
              atajo={`${mando}P`}
              onClick={() => setAviso("Impresión simulada.")}
            >
              <Icono nombre="imprimir" tamano={16} />
            </BotonHerramienta>
          </>
        }
      >
        <ControlSegmentado
          etiqueta="Vista"
          opciones={[
            { valor: "tabla", etiqueta: "Tabla" },
            { valor: "lista", etiqueta: "Lista" },
          ]}
        />
      </BarraHerramientas>
      <Popover
        abierto={popover}
        alCerrar={() => setPopover(false)}
        ancla={ancla}
        ancho={264}
        alinear="fin"
        velo="ninguno"
        aria-label="Filtros"
        className="rounded-[0.875rem] p-3"
      >
        <p className="mb-2 text-leyenda font-semibold text-texto-secundario uppercase">Filtrar</p>
        <div className="flex flex-col gap-1">
          <Casilla etiqueta="Solo graves" />
          <Casilla etiqueta="Estancia mayor de 7 días" />
          <Casilla etiqueta="Con pendientes" defaultChecked />
        </div>
      </Popover>
      <TablaDatos
        titulo="Tabla de datos densa de prueba"
        columnas={columnasDatos}
        filas={pacientesPrueba.slice(0, 6)}
        claveFila={(p) => p.id}
        seleccion={seleccion}
        alCambiarSeleccion={setSeleccion}
        activa={activa}
        alActivar={(p) => setActiva(p.id)}
        textoFila={textoCopiaPaciente}
        encabezadoCopia={ENCABEZADO_COPIA}
        alCopiar={setAviso}
        etiquetaFila={(p) => p.nombre}
        altoMaximo="18rem"
      />
      <p
        className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 pb-1 text-leyenda text-texto-secundario"
        aria-live="polite"
      >
        <span>{aviso ?? "Selecciona con la casilla; ⇧ clic para un rango."}</span>
        <span className="flex items-center gap-1">
          <kbd className="tecla">{mando}C</kbd> copia la selección separada por tabuladores
        </span>
      </p>
    </div>
  );
}
