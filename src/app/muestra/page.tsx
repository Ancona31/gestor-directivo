import type { Metadata } from "next";
import type { ReactNode } from "react";
import {
  AlertaClinica,
  Aviso,
  Boton,
  Campo,
  Casilla,
  Esqueleto,
  EstadoVacio,
  Insignia,
  Selector,
  Semaforo,
  Tarjeta,
} from "@/componentes/ui";
import { DemoBotones, DemoBurbujas, DemoEmbudo, DemoGrupos, DemoModal, DemoTabla } from "./demos";

export const metadata: Metadata = {
  title: "Muestra del sistema de diseño · Gestor Directivo",
  robots: { index: false },
};

function Seccion({ id, titulo, descripcion, children }: { id: string; titulo: string; descripcion?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex scroll-mt-20 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id={id} className="text-titulo text-texto">
          {titulo}
        </h2>
        {descripcion ? <p className="text-nota text-texto-secundario">{descripcion}</p> : null}
      </div>
      {children}
    </section>
  );
}

const indice = [
  ["botones", "Botones"],
  ["campos", "Campos"],
  ["opciones", "Opciones"],
  ["semaforos", "Semáforos"],
  ["insignias", "Insignias"],
  ["tarjetas", "Tarjetas"],
  ["avisos", "Avisos"],
  ["tabla", "Tabla"],
  ["embudo", "Embudo"],
  ["modal", "Modal"],
  ["carga", "Carga y vacío"],
] as const;

export default function Muestra() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="material-traslucido sticky top-0 z-10 border-b border-borde bg-fondo/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-gutter pt-3 pb-2 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-subtitulo text-texto">Sistema de diseño</h1>
            <Insignia tono="amarillo" intensidad="fuerte" icono="atencion">
              DATOS FICTICIOS
            </Insignia>
          </div>
          <nav aria-label="Secciones de la muestra" className="-mx-gutter overflow-x-auto px-gutter sm:mx-0 sm:px-0">
            <ul className="flex gap-1 whitespace-nowrap">
              {indice.map(([id, texto]) => (
                <li key={id}>
                  <a
                    href={`#${id}`}
                    className="inline-flex min-h-toque items-center rounded-full px-3 text-nota font-medium text-acento hover:bg-acento-suave"
                  >
                    {texto}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-col gap-12 px-gutter py-8 sm:px-6">
        <p className="text-cuerpo text-texto-secundario">
          Todos los componentes de <code className="font-mono text-nota">src/componentes/ui</code> con datos de prueba
          evidentes. Cambia el tema del sistema a oscuro para ver la otra paleta.
        </p>

        <Seccion id="botones" titulo="Botones" descripcion="Todos miden al menos 44 px de alto. El grande (56 px) es para acciones de pase de visita.">
          <DemoBotones />
        </Seccion>

        <Seccion id="campos" titulo="Campos" descripcion="Etiqueta arriba, ayuda abajo, error con ícono y texto.">
          <div className="grid gap-5 md:grid-cols-2">
            <Campo etiqueta="Nombre de prueba" placeholder="Paciente Prueba Seis" ayuda="Solo datos ficticios." obligatorio />
            <Campo variante="numero" etiqueta="Hemoglobina de prueba" sufijo="g/dL" defaultValue="9.5" step="0.1" />
            <Campo etiqueta="Correo de prueba" type="email" defaultValue="no-es-correo" error="Escribe un correo válido, p. ej. alguien@ejemplo.org." />
            <Selector
              etiqueta="Cama de prueba"
              marcador="Elige una cama"
              opciones={[
                { valor: "a", etiqueta: "Cama 00-A" },
                { valor: "b", etiqueta: "Cama 00-B" },
                { valor: "c", etiqueta: "Cama 00-C (ocupada)", deshabilitada: true },
              ]}
            />
            <Campo variante="area" etiqueta="Nota de evolución ficticia" className="md:col-span-2" placeholder="Texto libre…" />
            <Campo etiqueta="Campo deshabilitado" defaultValue="No editable" disabled />
            <div className="flex flex-col">
              <Casilla etiqueta="Ayuno confirmado" defaultChecked />
              <Casilla etiqueta="Profilaxis aplicada" descripcion="Casilla con descripción de apoyo." />
              <Casilla etiqueta="Opción deshabilitada" disabled />
            </div>
          </div>
        </Seccion>

        <Seccion id="opciones" titulo="Grupos de opciones" descripcion="Botones grandes para responder con un toque. Flechas y espacio también funcionan.">
          <DemoGrupos />
        </Seccion>

        <Seccion id="semaforos" titulo="Semáforos y alertas clínicas" descripcion="Cada estado tiene forma propia y texto; nunca solo color.">
          <div className="grid gap-4 md:grid-cols-2">
            <Tarjeta titulo="Pastilla" nivel={3}>
              <div className="flex flex-wrap gap-2">
                <Semaforo estado="verde" />
                <Semaforo estado="amarillo" />
                <Semaforo estado="rojo" />
                <Semaforo estado="gris" />
              </div>
            </Tarjeta>
            <Tarjeta titulo="Punto (para tablas densas)" nivel={3}>
              <div className="flex flex-wrap gap-3">
                <Semaforo estado="verde" forma="punto" />
                <Semaforo estado="amarillo" forma="punto" faltantes={["Laboratorios"]} />
                <Semaforo estado="rojo" forma="punto" />
                <Semaforo estado="gris" forma="punto" />
              </div>
            </Tarjeta>
            <Tarjeta titulo="Con lista de faltantes" nivel={3}>
              <Semaforo estado="amarillo" forma="detalle" faltantes={["Valoración prequirúrgica", "Material de prueba confirmado", "Turno quirúrgico"]} />
            </Tarjeta>
            <Tarjeta titulo="Alerta clínica" descripcion="Rojo sólido, símbolo distinto por tipo. Siempre visible." nivel={3}>
              <div className="flex flex-col items-start gap-3">
                <div className="flex gap-3">
                  <AlertaClinica tipo="alergia" detalle="Sustancia ficticia X" />
                  <AlertaClinica tipo="anticoagulante" detalle="Fármaco ficticio Y" />
                </div>
                <AlertaClinica tipo="alergia" forma="etiqueta" detalle="Sustancia ficticia X" />
                <AlertaClinica tipo="anticoagulante" forma="etiqueta" detalle="Fármaco ficticio Y" />
              </div>
            </Tarjeta>
          </div>
        </Seccion>

        <Seccion id="insignias" titulo="Insignias y burbujas">
          <DemoBurbujas />
        </Seccion>

        <Seccion id="tarjetas" titulo="Tarjetas">
          <div className="grid gap-4 md:grid-cols-3">
            <Tarjeta titulo="Cirugías hoy" descripcion="Conteo de prueba">
              <p className="text-titulo-grande text-texto tabular-nums">4</p>
            </Tarjeta>
            <Tarjeta titulo="Listas" descripcion="Semáforo verde">
              <p className="text-titulo-grande text-verde-texto tabular-nums">2</p>
            </Tarjeta>
            <Tarjeta
              titulo="En riesgo"
              descripcion="Semáforo rojo"
              acciones={
                <Boton variante="sutil" tamano="compacto">
                  Ver
                </Boton>
              }
              pie={<p className="text-mini text-texto-secundario">Actualizado: dato de prueba</p>}
            >
              <p className="text-titulo-grande text-rojo-texto tabular-nums">1</p>
            </Tarjeta>
          </div>
        </Seccion>

        <Seccion id="avisos" titulo="Avisos">
          <div className="flex flex-col gap-3">
            <Aviso tono="info" titulo="Información">
              La entrega de guardia de prueba se genera a las 07:00.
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
                <Boton variante="secundario" tamano="compacto">
                  Reintentar
                </Boton>
              }
            >
              Sin conexión (simulado). Lo capturado sigue en el dispositivo.
            </Aviso>
          </div>
        </Seccion>

        <Seccion
          id="tabla"
          titulo="Tabla"
          descripcion="Toca un encabezado para ordenar (asc → desc → sin orden). Oculta columnas; nombre y alertas no se ocultan. En móvil se desplaza a los lados con la primera columna fija."
        >
          <DemoTabla />
        </Seccion>

        <Seccion
          id="embudo"
          titulo="Embudo"
          descripcion="Una pregunta por pantalla. Si recargas la página, lo capturado sigue aquí."
        >
          <DemoEmbudo />
        </Seccion>

        <Seccion id="modal" titulo="Modal" descripcion="Foco atrapado, Escape cierra, hoja inferior en móvil.">
          <DemoModal />
        </Seccion>

        <Seccion id="carga" titulo="Carga y estado vacío">
          <div className="grid gap-4 md:grid-cols-2">
            <Tarjeta titulo="Esqueleto" nivel={3}>
              <div className="flex items-start gap-3">
                <Esqueleto forma="circulo" />
                <Esqueleto lineas={3} className="flex-1" />
              </div>
              <Esqueleto forma="bloque" className="mt-4" />
            </Tarjeta>
            <Tarjeta nivel={3}>
              <EstadoVacio
                titulo="Sin pendientes de prueba"
                descripcion="Cuando el sistema genere pendientes aparecerán aquí."
                icono="cheque"
                accion={<Boton variante="secundario">Agregar pendiente</Boton>}
              />
            </Tarjeta>
          </div>
        </Seccion>
      </main>
    </div>
  );
}
