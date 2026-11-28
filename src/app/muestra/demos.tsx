"use client";

import { useState } from "react";
import {
  AlertaClinica,
  Aviso,
  Boton,
  Burbuja,
  Campo,
  EstadoVacio,
  Embudo,
  GrupoOpciones,
  Insignia,
  Modal,
  Semaforo,
  Tabla,
  type ColumnaTabla,
  type EstadoSemaforo,
  type PasoEmbudo,
  type Respuestas,
} from "@/componentes/ui";

/* Datos 100 % ficticios: nombres de prueba evidentes, camas de mentira. */
interface FilaPrueba {
  id: string;
  cama: string;
  nombre: string;
  edad: number;
  sexo: "F" | "M";
  diagnostico: string;
  dias: number;
  hb: number | null;
  semaforo: EstadoSemaforo;
  faltantes: string[];
  alergia?: string;
  anticoagulante?: string;
}

const filasPrueba: FilaPrueba[] = [
  { id: "1", cama: "Cama 00-A", nombre: "Paciente Prueba Uno", edad: 67, sexo: "F", diagnostico: "Diagnóstico de ejemplo A", dias: 4, hb: 11.2, semaforo: "verde", faltantes: [], alergia: "Sustancia ficticia X" },
  { id: "2", cama: "Cama 00-B", nombre: "Paciente Prueba Dos", edad: 34, sexo: "M", diagnostico: "Diagnóstico de ejemplo B", dias: 1, hb: 9.1, semaforo: "amarillo", faltantes: ["Laboratorios", "Turno quirúrgico"] },
  { id: "3", cama: "Cama 00-C", nombre: "Paciente Prueba Tres", edad: 81, sexo: "F", diagnostico: "Diagnóstico de ejemplo C", dias: 9, hb: 8.0, semaforo: "rojo", faltantes: ["Hb menor a 10"], anticoagulante: "Fármaco ficticio Y" },
  { id: "4", cama: "Cama 00-D", nombre: "Paciente Prueba Cuatro", edad: 52, sexo: "M", diagnostico: "Diagnóstico de ejemplo D", dias: 2, hb: null, semaforo: "gris", faltantes: [] },
  { id: "5", cama: "Cama 00-10", nombre: "Paciente Prueba Cinco", edad: 45, sexo: "F", diagnostico: "Diagnóstico de ejemplo E", dias: 12, hb: 12.4, semaforo: "verde", faltantes: [], alergia: "Sustancia ficticia Z", anticoagulante: "Fármaco ficticio Y" },
];

const columnasPrueba: ColumnaTabla<FilaPrueba>[] = [
  {
    clave: "nombre",
    titulo: "Nombre",
    valor: (f) => f.nombre,
    ocultable: false,
    className: "min-w-44",
    celda: (f) => (
      <span className="flex items-center gap-2">
        <span className="font-semibold">{f.nombre}</span>
        {f.alergia ? <AlertaClinica tipo="alergia" detalle={f.alergia} /> : null}
        {f.anticoagulante ? <AlertaClinica tipo="anticoagulante" detalle={f.anticoagulante} /> : null}
      </span>
    ),
  },
  { clave: "cama", titulo: "Cama", valor: (f) => f.cama },
  {
    clave: "semaforo",
    titulo: "Operable",
    valor: (f) => ["verde", "amarillo", "rojo", "gris"].indexOf(f.semaforo),
    celda: (f) => <Semaforo estado={f.semaforo} faltantes={f.faltantes} />,
    className: "min-w-36",
  },
  { clave: "edad", titulo: "Edad", valor: (f) => f.edad, alinear: "fin" },
  { clave: "sexo", titulo: "Sexo", valor: (f) => f.sexo, alinear: "centro" },
  { clave: "diagnostico", titulo: "Diagnóstico", valor: (f) => f.diagnostico, className: "min-w-48" },
  { clave: "dias", titulo: "Días", valor: (f) => f.dias, alinear: "fin" },
  { clave: "hb", titulo: "Hb (g/dL)", valor: (f) => f.hb, alinear: "fin", celda: (f) => (f.hb === null ? "—" : f.hb.toFixed(1)) },
];

export function DemoTabla() {
  const [elegida, setElegida] = useState<FilaPrueba | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <Tabla
        titulo="Censo de prueba"
        columnas={columnasPrueba}
        filas={filasPrueba}
        claveFila={(f) => f.id}
        alElegirFila={setElegida}
        etiquetaFila={(f) => `Abrir ${f.nombre}, ${f.cama}`}
        ocultasIniciales={["sexo"]}
        primeraColumnaFija
        altoMaximo="22rem"
      />
      <p className="text-nota text-texto-secundario" aria-live="polite">
        {elegida ? `Tocaste: ${elegida.nombre} (${elegida.cama}).` : "Toca una fila para abrirla."}
      </p>
      <Tabla
        titulo="Tabla sin registros"
        columnas={columnasPrueba.slice(0, 3)}
        filas={[]}
        claveFila={(f) => f.id}
        vacio={<EstadoVacio titulo="Sin pacientes de prueba" descripcion="Cuando haya ingresos aparecerán aquí." />}
      />
    </div>
  );
}

const pasosPrueba: PasoEmbudo[] = [
  {
    id: "servicio",
    tipo: "unica",
    pregunta: "¿A qué área de prueba va?",
    ayuda: "Toca una opción y pasa sola a la siguiente pregunta.",
    opciones: [
      { valor: "piso", etiqueta: "Piso de ejemplo" },
      { valor: "urgencias", etiqueta: "Urgencias de ejemplo" },
      { valor: "quirofano", etiqueta: "Quirófano de ejemplo" },
    ],
  },
  { id: "nombre", tipo: "texto", pregunta: "Nombre ficticio", marcador: "p. ej. Paciente Prueba Seis" },
  { id: "edad", tipo: "numero", pregunta: "Edad (dato de prueba)", minimo: 0, maximo: 120, sufijo: "años" },
  {
    id: "valoracion",
    tipo: "unica",
    pregunta: "¿Ya tiene valoración prequirúrgica?",
    ayuda: "Solo aparece si la edad es mayor de 45.",
    mostrarSi: (r) => Number(r.edad) > 45,
    columnas: 2,
    opciones: [
      { valor: "si", etiqueta: "Sí" },
      { valor: "no", etiqueta: "No" },
    ],
  },
  {
    id: "comorbilidades",
    tipo: "multiple",
    pregunta: "Comorbilidades (ficticias)",
    obligatorio: false,
    columnas: 2,
    opciones: [
      { valor: "c1", etiqueta: "Condición ficticia 1" },
      { valor: "c2", etiqueta: "Condición ficticia 2" },
      { valor: "c3", etiqueta: "Condición ficticia 3" },
      { valor: "c4", etiqueta: "Condición ficticia 4" },
    ],
  },
];

export function DemoEmbudo() {
  const [terminado, setTerminado] = useState<Respuestas | null>(null);
  return (
    <div className="flex flex-col gap-4">
      {terminado ? (
        <Aviso tono="exito" titulo="Embudo de prueba terminado" anunciar="cortes" accion={<Boton variante="sutil" tamano="compacto" onClick={() => setTerminado(null)}>Ocultar</Boton>}>
          <code className="text-mini break-all">{JSON.stringify(terminado)}</code>
        </Aviso>
      ) : null}
      <Embudo
        id="muestra"
        titulo="Ingreso de prueba"
        pasos={pasosPrueba}
        alTerminar={async (r) => {
          await new Promise((listo) => setTimeout(listo, 600));
          setTerminado(r);
        }}
      />
    </div>
  );
}

export function DemoModal() {
  const [abierto, setAbierto] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  return (
    <div className="flex flex-wrap gap-3">
      <Boton variante="secundario" onClick={() => setAbierto(true)} ancho="movil">
        Abrir modal
      </Boton>
      <Boton variante="peligro" onClick={() => setConfirmar(true)} ancho="movil">
        Confirmar acción
      </Boton>
      <Modal
        abierto={abierto}
        alCerrar={() => setAbierto(false)}
        titulo="Nota de prueba"
        descripcion="En el celular sube como hoja desde abajo; en escritorio aparece al centro."
        acciones={
          <>
            <Boton variante="secundario" onClick={() => setAbierto(false)} ancho="movil">
              Cancelar
            </Boton>
            <Boton onClick={() => setAbierto(false)} ancho="movil">
              Guardar
            </Boton>
          </>
        }
      >
        <div className="flex flex-col gap-4 pb-2">
          <Campo etiqueta="Título de prueba" placeholder="Escribe algo" />
          <Campo variante="area" etiqueta="Detalle" ayuda="El foco no sale del modal; Escape lo cierra." />
        </div>
      </Modal>
      <Modal
        abierto={confirmar}
        alCerrar={() => setConfirmar(false)}
        titulo="¿Dar de baja el registro de prueba?"
        descripcion="Es una demostración: no se borra nada."
        tamano="chico"
        acciones={
          <>
            <Boton variante="secundario" onClick={() => setConfirmar(false)} ancho="movil">
              Cancelar
            </Boton>
            <Boton variante="peligro" onClick={() => setConfirmar(false)} ancho="movil">
              Dar de baja
            </Boton>
          </>
        }
      />
    </div>
  );
}

export function DemoGrupos() {
  const [turno, setTurno] = useState<string | null>("matutino");
  const [checklist, setChecklist] = useState<string[]>(["ayuno"]);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <GrupoOpciones
        etiqueta="Turno (elección única)"
        opciones={[
          { valor: "matutino", etiqueta: "Matutino" },
          { valor: "vespertino", etiqueta: "Vespertino" },
          { valor: "nocturno", etiqueta: "Nocturno", descripcion: "Guardia de prueba" },
        ]}
        valor={turno}
        alCambiar={setTurno}
      />
      <GrupoOpciones
        multiple
        etiqueta="Checklist de prueba (varias)"
        columnas={2}
        opciones={[
          { valor: "ayuno", etiqueta: "Ayuno" },
          { valor: "labs", etiqueta: "Laboratorios" },
          { valor: "material", etiqueta: "Material" },
          { valor: "profilaxis", etiqueta: "Profilaxis" },
        ]}
        valor={checklist}
        alCambiar={setChecklist}
        ayuda={`${checklist.length} de 4 marcados`}
      />
    </div>
  );
}

export function DemoBotones() {
  const [cargando, setCargando] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Boton>Primario</Boton>
        <Boton variante="secundario">Secundario</Boton>
        <Boton variante="sutil">Sutil</Boton>
        <Boton variante="peligro">Peligro</Boton>
        <Boton disabled>Deshabilitado</Boton>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Boton tamano="compacto" icono="mas">
          Compacto
        </Boton>
        <Boton tamano="normal" icono="lapiz">
          Normal
        </Boton>
        <Boton tamano="grande" iconoFinal="flecha-derecha">
          Grande
        </Boton>
        <Boton
          variante="secundario"
          cargando={cargando}
          textoCargando="Guardando…"
          onClick={() => {
            setCargando(true);
            setTimeout(() => setCargando(false), 1500);
          }}
        >
          Probar cargando
        </Boton>
        <Boton cargando textoCargando="Guardando…">
          Guardar
        </Boton>
      </div>
      <Boton tamano="grande" ancho="movil">
        Ancho completo en móvil
      </Boton>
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
          className="inline-flex size-toque items-center justify-center rounded-full bg-superficie-hundida text-texto"
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15Z" />
            <path d="M10 20.5a2 2 0 0 0 4 0" />
          </svg>
        </button>
      </Burbuja>
      <Burbuja cantidad={128} etiqueta="128 avisos de prueba">
        <Boton variante="secundario">Avisos</Boton>
      </Burbuja>
      <span className="inline-flex items-center gap-2 text-nota">
        Pendientes <Burbuja cantidad={7} tono="acento" etiqueta="7 pendientes" />
      </span>
      <span className="flex flex-wrap gap-2">
        <Insignia>Neutro</Insignia>
        <Insignia tono="acento">Turno B</Insignia>
        <Insignia tono="verde" icono="cheque">Confirmado</Insignia>
        <Insignia tono="amarillo">En espera</Insignia>
        <Insignia tono="rojo" intensidad="fuerte" icono="atencion">Grave</Insignia>
        <Insignia tono="gris">Sin turno</Insignia>
      </span>
    </div>
  );
}
