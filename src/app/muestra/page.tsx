import type { Metadata } from "next";
import type { ReactNode } from "react";
import {
  AlertaClinica,
  Aviso,
  Boton,
  Esqueleto,
  FilaLista,
  Lista,
  MarcoApp,
  Pantalla,
  Semaforo,
  Tarjeta,
} from "@/componentes/ui";
import {
  DemoAmbientes,
  DemoEscritorio,
  DemoAlertas,
  DemoBuscadorOperacion,
  DemoBotones,
  DemoBurbujas,
  DemoCampos,
  DemoCapas,
  DemoControles,
  DemoOpciones,
  DemoTabla,
} from "./demos";
import { destinosMuestra, NOMBRE_APP } from "./navegacion";
import { PieLateral } from "./PieLateral";

export const metadata: Metadata = {
  title: "Componentes · Muestra",
  robots: { index: false },
};

function Seccion({
  id,
  titulo,
  descripcion,
  children,
}: {
  id: string;
  titulo: string;
  descripcion?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex scroll-mt-20 flex-col gap-4">
      <div className="flex flex-col gap-1 px-1">
        <h2 id={id} className="text-titulo-2 text-texto">
          {titulo}
        </h2>
        {descripcion ? (
          <p className="text-subencabezado text-texto-secundario">{descripcion}</p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

const estilosTexto = [
  ["text-titulo-grande", "Título grande", "34 · Large Title"],
  ["text-titulo-1", "Título 1", "28 · Title 1"],
  ["text-titulo-2", "Título 2", "22 · Title 2"],
  ["text-titulo-3", "Título 3", "20 · Title 3"],
  ["text-encabezado", "Encabezado", "17 · Headline"],
  ["text-cuerpo", "Cuerpo de texto", "17 · Body"],
  ["text-llamada", "Llamada", "16 · Callout"],
  ["text-subencabezado", "Subencabezado", "15 · Subheadline"],
  ["text-pie", "Pie de nota", "13 · Footnote"],
  ["text-leyenda", "Leyenda", "12 · Caption 1"],
] as const;

const colores = [
  ["bg-acento-solido", "Acento"],
  ["bg-verde", "Verde"],
  ["bg-amarillo", "Amarillo"],
  ["bg-naranja", "Naranja"],
  ["bg-rojo", "Rojo"],
  ["bg-gris", "Gris"],
  ["bg-sistema-indigo", "Índigo"],
  ["bg-sistema-morado", "Morado"],
  ["bg-sistema-rosa", "Rosa"],
  ["bg-sistema-turquesa", "Turquesa"],
] as const;

export default function Muestra() {
  return (
    <MarcoApp
      nombre={NOMBRE_APP}
      destinos={destinosMuestra}
      activo="/muestra"
      pieLateral={<PieLateral />}
    >
      <Pantalla
        titulo="Componentes"
        subtitulo="Sistema de diseño · todo con datos ficticios"
        ancho="amplio"
      >
        <div className="flex flex-col gap-12 pb-10">
          <Lista
            titulo="Pantallas de ejemplo"
            pie="Pantallas completas armadas solo con estos componentes."
          >
            <FilaLista
              href="/muestra/censo"
              icono="lista"
              colorIcono="azul"
              titulo="Censo"
              detalle="Lista en el teléfono, tabla en escritorio, detalle en hoja"
            />
            <FilaLista
              href="/muestra/ingreso"
              icono="persona-mas"
              colorIcono="verde"
              titulo="Ingreso"
              detalle="Asistente de cuatro pasos a pantalla completa"
            />
            <FilaLista
              href="/muestra/embudo"
              icono="lista"
              colorIcono="indigo"
              titulo="Embudo guiado"
              detalle="El de la maqueta aprobada: piezas, avance al tocar, resumen editable"
            />
            <FilaLista
              href="/muestra/guardados"
              icono="deshacer"
              colorIcono="naranja"
              titulo="Alguien lo cambió antes"
              detalle="La tarjeta de choque al guardar, con sus seis casos"
            />
            <FilaLista
              href="/muestra/ajustes"
              icono="ajustes"
              colorIcono="gris"
              titulo="Ajustes del jefe"
              detalle="Listas agrupadas, interruptores y steppers"
            />
          </Lista>

          <Seccion
            id="tipografia"
            titulo="Tipografía"
            descripcion="Estilos de texto de iOS con la fuente del sistema."
          >
            <Lista>
              {estilosTexto.map(([clase, texto, medida]) => (
                <li
                  key={clase}
                  className="flex items-baseline justify-between gap-4 border-b border-separador px-4 py-3 last:border-b-0"
                >
                  <span className={`${clase} min-w-0 truncate text-texto`}>{texto}</span>
                  <span className="shrink-0 text-pie text-texto-secundario tabular-nums">
                    {medida}
                  </span>
                </li>
              ))}
            </Lista>
          </Seccion>

          <Seccion
            id="color"
            titulo="Color"
            descripcion="Colores de sistema; el oscuro usa negro y superficies elevadas."
          >
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
              {colores.map(([clase, nombre]) => (
                <div
                  key={clase}
                  className="esquina-continua flex min-w-0 items-center gap-3 rounded-grupo bg-superficie p-3"
                >
                  <span className={`size-8 shrink-0 rounded-full ${clase}`} />
                  <span className="truncate text-subencabezado text-texto">{nombre}</span>
                </div>
              ))}
            </div>
          </Seccion>

          <Seccion
            id="botones"
            titulo="Botones"
            descripcion="Relleno, tintado, gris y plano; cápsula por omisión. Uno relleno por pantalla."
          >
            <Tarjeta>
              <DemoBotones />
            </Tarjeta>
          </Seccion>

          <Seccion
            id="controles"
            titulo="Controles"
            descripcion="Segmentado con píldora deslizante, búsqueda, interruptor, stepper y menú contextual."
          >
            <DemoControles />
          </Seccion>

          <Seccion id="campos" titulo="Campos">
            <DemoCampos />
          </Seccion>

          <Seccion
            id="buscador-operacion"
            titulo="Buscador de operaciones"
            descripcion="Con sugerencias: llegan arriba, sin mover lo que ya se está mirando."
          >
            <DemoBuscadorOperacion />
          </Seccion>

          <Seccion
            id="opciones"
            titulo="Opciones"
            descripcion="Para responder con un toque. Flechas y espacio también funcionan."
          >
            <DemoOpciones />
          </Seccion>

          <Seccion
            id="clinico"
            titulo="Estado clínico"
            descripcion="Cada estado tiene forma propia y texto; nunca solo color."
          >
            <div className="grid gap-4 md:grid-cols-2">
              <Tarjeta titulo="Semáforo" nivel={3}>
                <div className="flex flex-col gap-4">
                  <div className="flex flex-wrap gap-2">
                    <Semaforo estado="verde" />
                    <Semaforo estado="amarillo" />
                    <Semaforo estado="rojo" />
                    <Semaforo estado="gris" />
                  </div>
                  <div className="flex gap-3">
                    <Semaforo estado="verde" forma="punto" />
                    <Semaforo estado="amarillo" forma="punto" faltantes={["Laboratorios"]} />
                    <Semaforo estado="rojo" forma="punto" />
                    <Semaforo estado="gris" forma="punto" />
                  </div>
                  <Semaforo
                    estado="amarillo"
                    forma="detalle"
                    faltantes={[
                      "Valoración prequirúrgica",
                      "Material confirmado",
                      "Turno quirúrgico",
                    ]}
                  />
                </div>
              </Tarjeta>
              <Tarjeta
                titulo="Alerta clínica"
                descripcion="En línea junto al nombre por omisión, quieta y siempre visible; símbolo propio por tipo. El bloque llamativo es solo para el momento de riesgo."
                nivel={3}
              >
                <div className="flex flex-col items-start gap-3.5">
                  <div className="flex items-center gap-3">
                    <AlertaClinica tipo="alergia" detalle="Sustancia ficticia X" />
                    <AlertaClinica tipo="anticoagulante" detalle="Fármaco ficticio Y" />
                    <AlertaClinica tipo="alergia" detalle="Sustancia ficticia X" tamano="chico" />
                    <AlertaClinica
                      tipo="anticoagulante"
                      detalle="Fármaco ficticio Y"
                      tamano="chico"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <AlertaClinica tipo="alergia" forma="icono" detalle="Sustancia ficticia X" />
                    <AlertaClinica
                      tipo="anticoagulante"
                      forma="icono"
                      tamano="chico"
                      detalle="Fármaco ficticio Y"
                    />
                    <span className="text-pie text-texto-secundario">en tablas densas</span>
                  </div>
                </div>
              </Tarjeta>
            </div>
            <Tarjeta titulo="Insignias y burbujas" nivel={3}>
              <DemoBurbujas />
            </Tarjeta>
          </Seccion>

          <Seccion
            id="alertas"
            titulo="Alertas del censo"
            descripcion="Cada alerta en reposo y activa. Ícono propio y texto; el color refuerza, nunca es lo único. Nada bloquea."
          >
            <DemoAlertas />
          </Seccion>

          <Seccion id="avisos" titulo="Avisos">
            <div className="grid gap-3 md:grid-cols-2">
              <Aviso tono="info" titulo="Entrega de guardia">
                Se genera a las 07:00 con los datos de prueba.
              </Aviso>
              <Aviso tono="exito" titulo="Guardado">
                Registro de prueba guardado.
              </Aviso>
              <Aviso tono="atencion" titulo="Le falta un dato">
                El paciente de prueba no tiene turno quirúrgico.
              </Aviso>
              <Aviso
                tono="error"
                titulo="No se pudo guardar"
                accion={
                  <Boton variante="tintado" tamano="compacto">
                    Reintentar
                  </Boton>
                }
              >
                Sin conexión (simulado). Vuelve a intentarlo cuando regrese la señal.
              </Aviso>
            </div>
          </Seccion>

          <Seccion
            id="capas"
            titulo="Capas"
            descripcion="Tarjeta modal que crece y se materializa (se arrastra para cerrar), alerta, hoja de acciones, hoja con detentes y notificación con fundido. Detrás: velo del 22 % y desenfoque de 7 px, sin retraer la pantalla."
          >
            <DemoCapas />
          </Seccion>

          <Seccion
            id="tabla"
            titulo="Tabla y estado vacío"
            descripcion="Toca un encabezado para ordenar. Encabezado de vidrio fijo; la cama queda fija al desplazar a los lados."
          >
            <DemoTabla />
          </Seccion>

          <Seccion
            id="escritorio"
            titulo="Escritorio"
            descripcion="Estilo macOS: barra de herramientas de vidrio unificada, tabla de datos densa (13 px, filas de 34 px) con selección, copiado y atajos, y popover de vidrio."
          >
            <DemoEscritorio />
          </Seccion>

          <Seccion
            id="ambientes"
            titulo="Ambientes"
            descripcion="Un fondo sobrio por zona de la app, con profundidad sutil que el vidrio refracta. No cambian los colores de alertas ni de íconos."
          >
            <DemoAmbientes />
          </Seccion>

          <Seccion id="carga" titulo="Cargando">
            <Tarjeta>
              <div className="flex items-start gap-3">
                <Esqueleto forma="circulo" />
                <Esqueleto lineas={3} className="flex-1" />
              </div>
              <Esqueleto forma="bloque" className="mt-4" />
            </Tarjeta>
          </Seccion>
        </div>
      </Pantalla>
    </MarcoApp>
  );
}
