"use client";

import { useState, type ReactNode } from "react";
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
        {p.alergia ? <AlertaClinica tipo="alergia" detalle={p.alergia} tamano="chico" /> : null}
        {p.anticoagulante ? (
          <AlertaClinica tipo="anticoagulante" detalle={p.anticoagulante} tamano="chico" />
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
            <AlertaClinica tipo="alergia" forma="etiqueta" detalle="Sustancia ficticia X" />
          </>
        }
      />
      <Par
        titulo="Anticoagulante"
        reposo={<Indicador icono="cheque" tono="gris" texto="Sin anticoagulante" />}
        activo={
          <>
            <AlertaClinica tipo="anticoagulante" detalle="Fármaco ficticio Y" />
            <AlertaClinica tipo="anticoagulante" forma="etiqueta" detalle="Fármaco ficticio Y" />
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
            <Semaforo estado="rojo" forma="detalle" faltantes={["Glucosa 236 mg/dL (> 200)"]} />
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
            titulo="Hb 7.6 g/dL · valorar transfusión"
            className="w-full"
            accion={
              <Boton variante="peligro-tintado" tamano="compacto">
                Agregar pendiente
              </Boton>
            }
          >
            Menor de 8 g/dL tras la cirugía (dato ficticio).
          </Aviso>
        }
      />
      <Par
        titulo="Al programar"
        reposo={<Indicador icono="cheque" tono="verde" texto="Laboratorios en rango" />}
        activo={
          <Aviso
            tono="atencion"
            titulo="La última hemoglobina es menor de 10"
            className="w-full"
            accion={
              <Boton variante="tintado" tamano="compacto">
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
        activo={<Indicador icono="reloj" tono="naranja" texto="Listo para alta · 2 días" latido />}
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
        titulo="Envío a tercer nivel"
        reposo={<Indicador icono="enviar" tono="gris" texto="Sin envío" />}
        activo={
          <Indicador icono="enviar" tono="indigo" texto="Envío a 3.er nivel · folio 000-PRUEBA" />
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
