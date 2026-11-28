"use client";

import { useState } from "react";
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
  Insignia,
  Interruptor,
  Lista,
  Menu,
  Modal,
  Selector,
  Semaforo,
  Stepper,
  Tabla,
  type ColumnaTabla,
} from "@/componentes/ui";
import { pacientesPrueba, type PacientePrueba } from "./datos";

export function DemoBotones() {
  const [cargando, setCargando] = useState(false);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <Boton variante="relleno">Relleno</Boton>
        <Boton variante="tintado">Tintado</Boton>
        <Boton variante="gris">Gris</Boton>
        <Boton variante="plano">Plano</Boton>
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
      <BarraBusqueda valor={busqueda} alCambiar={setBusqueda} marcador="Buscar paciente de prueba" className="max-w-md" />
      <Lista titulo="Controles en lista" className="max-w-md">
        <FilaLista
          icono="luna"
          colorIcono="indigo"
          titulo="Guardia nocturna"
          accesorio={<Interruptor etiquetaAccesible="Guardia nocturna" checked={nocturno} onChange={(e) => setNocturno(e.currentTarget.checked)} />}
        />
        <FilaLista icono="escudo" colorIcono="gris" titulo="Interruptor deshabilitado" accesorio={<Interruptor etiquetaAccesible="Deshabilitado" disabled />} />
        <FilaLista
          icono="gota"
          colorIcono="rojo"
          titulo="Hb mínima"
          accesorio={<Stepper etiqueta="hemoglobina mínima" valor={hb} alCambiar={setHb} minimo={7} maximo={13} paso={0.5} formato={(v) => v.toFixed(1)} />}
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
                { etiqueta: "Eliminar ejemplo", icono: "basura", destructiva: true, alElegir: () => undefined },
              ]}
            />
          }
        />
      </Lista>
      <div className="flex flex-col">
        <Casilla etiqueta="Ayuno confirmado" defaultChecked />
        <Casilla etiqueta="Profilaxis aplicada" descripcion="Casilla redonda con palomita, como en Recordatorios." />
      </div>
    </div>
  );
}

export function DemoCampos() {
  return (
    <div className="grid gap-8 md:grid-cols-2">
      <Lista titulo="Campos en grupo (como Ajustes)" pie="La etiqueta a la izquierda; el valor se edita a la derecha.">
        <FilaCampo etiqueta="Nombre" defaultValue="Paciente Prueba 11" />
        <FilaCampo etiqueta="Hemoglobina" inputMode="decimal" defaultValue="9.5" sufijo="g/dL" />
        <FilaCampo etiqueta="Teléfono" placeholder="999 000 0000" inputMode="tel" />
      </Lista>
      <div className="flex flex-col gap-4">
        <Campo etiqueta="Nombre de prueba" placeholder="Paciente Prueba 12" ayuda="Solo datos ficticios." obligatorio />
        <Campo variante="numero" etiqueta="Edad" sufijo="años" defaultValue="45" />
        <Campo etiqueta="Correo de prueba" type="email" defaultValue="no-es-correo" error="Escribe un correo válido, p. ej. alguien@ejemplo.org." />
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
        <button type="button" aria-label="Pendientes, 3 sin atender" className="vidrio inline-flex size-11 items-center justify-center rounded-full text-acento">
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
  return (
    <div className="flex flex-wrap gap-3">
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
          <button type="button" onClick={() => setHoja(false)} className="min-h-toque px-2 text-cuerpo text-acento active:opacity-50">
            Cancelar
          </button>
        }
        accionDerecha={
          <button type="button" onClick={() => setHoja(false)} className="min-h-toque px-2 text-cuerpo font-semibold text-acento active:opacity-50">
            Listo
          </button>
        }
      >
        <div className="flex flex-col gap-6">
          <p className="px-1 text-subencabezado text-texto-secundario">
            Arrastra el asa: se detiene a media altura o a pantalla completa. Suelta con fuerza hacia abajo para cerrar. Se puede
            agarrar a media animación.
          </p>
          <Lista titulo="Datos de prueba">
            <FilaCampo etiqueta="Título" placeholder="Escribe algo" />
            <FilaLista icono="calendario" colorIcono="naranja" titulo="Fecha" valor="Hoy" />
            <FilaLista icono="campana" colorIcono="rojo" titulo="Avisar" accesorio={<Interruptor etiquetaAccesible="Avisar" defaultChecked />} />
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
          <Campo variante="area" etiqueta="Detalle" ayuda="El foco no sale de la hoja; Escape la cierra." />
        </div>
      </Modal>

      <HojaAcciones
        abierto={acciones}
        alCerrar={() => setAcciones(false)}
        titulo="Paciente Prueba 07"
        acciones={[
          { etiqueta: "Marcar laboratorios", icono: "documento", alElegir: () => setAcciones(false) },
          { etiqueta: "Programar cirugía", icono: "calendario", alElegir: () => setAcciones(false) },
          { etiqueta: "Dar de alta", icono: "basura", destructiva: true, alElegir: () => setAcciones(false) },
        ]}
      />

      <Alerta
        abierto={alerta}
        alCerrar={() => setAlerta(false)}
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
        {p.alergia ? <AlertaClinica tipo="alergia" detalle={p.alergia} tamano="chico" /> : null}
        {p.anticoagulante ? <AlertaClinica tipo="anticoagulante" detalle={p.anticoagulante} tamano="chico" /> : null}
      </span>
    ),
  },
  { clave: "cama", titulo: "Cama", valor: (p) => p.cama, className: "tabular-nums" },
  { clave: "semaforo", titulo: "Operable", valor: (p) => p.semaforo, celda: (p) => <Semaforo estado={p.semaforo} faltantes={p.faltantes} /> },
  { clave: "edad", titulo: "Edad", valor: (p) => p.edad, alinear: "fin" },
  { clave: "sexo", titulo: "Sexo", valor: (p) => p.sexo, alinear: "centro" },
  { clave: "hb", titulo: "Hb g/dL", valor: (p) => p.hb, alinear: "fin", celda: (p) => (p.hb === null ? "—" : p.hb.toFixed(1)) },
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
      <EstadoVacio icono="bandeja" titulo="Sin pacientes de prueba" descripcion="Así se ve una tabla o lista vacía." accion={<Boton variante="tintado">Agregar ingreso</Boton>} />
    </div>
  );
}
