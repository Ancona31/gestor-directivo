"use client";

import { useState } from "react";
import {
  Alerta,
  Avatar,
  ControlSegmentado,
  FilaCampo,
  FilaLista,
  GrupoOpciones,
  Hoja,
  HojaAcciones,
  Interruptor,
  Lista,
  Menu,
  Pantalla,
  Stepper,
} from "@/componentes/ui";

const membretes = [
  { valor: "azul", etiqueta: "Azul institucional de prueba" },
  { valor: "verde", etiqueta: "Verde de prueba" },
  { valor: "gris", etiqueta: "Gris sobrio" },
];

const dispositivosIniciales = [
  {
    id: "d1",
    nombre: "iPhone de prueba",
    detalle: "Residente Prueba 02 · hoy, 07:12",
    icono: "telefono" as const,
  },
  {
    id: "d2",
    nombre: "iPad de prueba",
    detalle: "Jefe de Servicio Prueba · ayer",
    icono: "telefono" as const,
  },
  {
    id: "d3",
    nombre: "Computadora de prueba",
    detalle: "Jefe de Servicio Prueba · hace 3 días",
    icono: "barra-lateral" as const,
  },
];

export function Ajustes() {
  const [nombre, setNombre] = useState("Servicio de prueba");
  const [hb, setHb] = useState(10);
  const [edad, setEdad] = useState(45);
  const [avisos, setAvisos] = useState({ pendientes: true, guardia: true, telegram: false });
  const [vista, setVista] = useState("lista");
  const [membrete, setMembrete] = useState("azul");
  const [hojaMembrete, setHojaMembrete] = useState(false);
  const [dispositivos, setDispositivos] = useState(dispositivosIniciales);
  const [revocar, setRevocar] = useState<string | null>(null);
  const [acciones, setAcciones] = useState(false);
  const [cerrarTodo, setCerrarTodo] = useState(false);

  const aRevocar = dispositivos.find((d) => d.id === revocar);

  return (
    <Pantalla titulo="Ajustes" subtitulo="Configuración del jefe · datos ficticios">
      <div className="flex flex-col gap-8 pb-8">
        <Lista aria-label="Cuenta">
          <FilaLista
            href="/muestra/ajustes"
            inicio={
              <Avatar
                texto="JS"
                semilla="jefe"
                tamano="grande"
                className="my-2.5 size-[3.75rem]!"
              />
            }
            titulo={<span className="text-titulo-3">Jefe de Servicio Prueba</span>}
            detalle="Servicio de prueba"
          />
        </Lista>

        <Lista titulo="Servicio">
          <FilaCampo
            etiqueta="Nombre"
            value={nombre}
            onChange={(e) => setNombre(e.currentTarget.value)}
          />
          <FilaLista icono="reloj" colorIcono="gris" titulo="Corte del día" valor="07:00" />
          <FilaLista
            icono="documento"
            colorIcono="azul"
            titulo="Membrete"
            valor={membretes.find((m) => m.valor === membrete)?.etiqueta.split(" ")[0]}
            onClick={() => setHojaMembrete(true)}
          />
        </Lista>

        <Lista
          titulo="Umbrales clínicos"
          pie="Solo señalan en el semáforo; nunca bloquean la programación."
        >
          <FilaLista
            icono="gota"
            colorIcono="rojo"
            titulo="Hb mínima"
            detalle={<span className="tabular-nums">{hb.toFixed(1)} g/dL</span>}
            accesorio={
              <Stepper
                etiqueta="hemoglobina mínima"
                valor={hb}
                alCambiar={setHb}
                minimo={7}
                maximo={13}
                paso={0.5}
                mostrarValor={false}
              />
            }
          />
          <FilaLista
            icono="persona"
            colorIcono="indigo"
            titulo="Pedir valoración"
            detalle={<span className="tabular-nums">Desde los {edad} años</span>}
            accesorio={
              <Stepper
                etiqueta="edad para pedir valoración"
                valor={edad}
                alCambiar={setEdad}
                minimo={18}
                maximo={90}
                mostrarValor={false}
              />
            }
          />
        </Lista>

        <Lista titulo="Avisos">
          <FilaLista
            icono="campana"
            colorIcono="rojo"
            titulo="Pendientes nuevos"
            accesorio={
              <Interruptor
                etiquetaAccesible="Pendientes nuevos"
                checked={avisos.pendientes}
                onChange={(e) => setAvisos({ ...avisos, pendientes: e.currentTarget.checked })}
              />
            }
          />
          <FilaLista
            icono="documento"
            colorIcono="naranja"
            titulo="Resumen de guardia"
            detalle="Cada día a las 07:00"
            accesorio={
              <Interruptor
                etiquetaAccesible="Resumen de guardia"
                checked={avisos.guardia}
                onChange={(e) => setAvisos({ ...avisos, guardia: e.currentTarget.checked })}
              />
            }
          />
          <FilaLista
            icono="enviar"
            colorIcono="turquesa"
            titulo="Avisos por Telegram"
            accesorio={
              <Interruptor
                etiquetaAccesible="Avisos por Telegram"
                checked={avisos.telegram}
                onChange={(e) => setAvisos({ ...avisos, telegram: e.currentTarget.checked })}
              />
            }
          />
        </Lista>

        <section className="flex flex-col gap-1.5">
          <h3 className="px-4 text-pie text-texto-secundario uppercase">Vista inicial del censo</h3>
          <ControlSegmentado
            etiqueta="Vista inicial del censo"
            anchoCompleto
            valor={vista}
            alCambiar={setVista}
            opciones={[
              { valor: "lista", etiqueta: "Lista" },
              { valor: "tarjetas", etiqueta: "Tarjetas" },
              { valor: "tabla", etiqueta: "Tabla" },
            ]}
          />
          <p className="px-4 text-pie text-texto-secundario">
            En el teléfono, “Tarjetas” muestra un paciente a la vez para el pase de visita.
          </p>
        </section>

        <Lista
          titulo="Dispositivos con acceso"
          pie="Revocar un dispositivo lo saca en su siguiente toque."
        >
          {dispositivos.map((d) => (
            <FilaLista
              key={d.id}
              icono={d.icono}
              colorIcono="gris"
              titulo={d.nombre}
              detalle={d.detalle}
              accesorio={
                <Menu
                  etiqueta={`Opciones de ${d.nombre}`}
                  claseDisparador="relative inline-flex size-9 items-center justify-center rounded-full text-acento active:bg-relleno after:absolute after:-inset-1 after:content-['']"
                  opciones={[
                    { etiqueta: "Cambiar nombre", icono: "lapiz", alElegir: () => undefined },
                    "separador",
                    {
                      etiqueta: "Revocar acceso",
                      icono: "basura",
                      destructiva: true,
                      alElegir: () => setRevocar(d.id),
                    },
                  ]}
                />
              }
            />
          ))}
        </Lista>

        <Lista>
          <FilaLista accion titulo="Enlace del servicio…" onClick={() => setAcciones(true)} />
          <FilaLista
            accion
            destructiva
            titulo="Cerrar sesión en todos los dispositivos"
            onClick={() => setCerrarTodo(true)}
          />
        </Lista>
      </div>

      <Hoja
        abierto={hojaMembrete}
        alCerrar={() => setHojaMembrete(false)}
        titulo="Membrete"
        detentes={["media", "completa"]}
        accionDerecha={
          <button
            type="button"
            onClick={() => setHojaMembrete(false)}
            className="min-h-toque px-2 text-cuerpo font-semibold text-acento active:opacity-50"
          >
            Listo
          </button>
        }
      >
        <div className="flex flex-col gap-6 pt-2">
          <GrupoOpciones
            etiqueta="Color del membrete"
            opciones={membretes}
            valor={membrete}
            alCambiar={setMembrete}
          />
          <div className="esquina-continua rounded-grupo bg-superficie p-4">
            <p className="text-pie text-texto-secundario uppercase">Vista previa</p>
            <div className="mt-3 flex items-center gap-3">
              <span
                className={`h-10 w-1.5 rounded-full ${membrete === "azul" ? "bg-sistema-azul" : membrete === "verde" ? "bg-sistema-verde" : "bg-sistema-gris"}`}
              />
              <div>
                <p className="text-encabezado text-texto">{nombre}</p>
                <p className="text-pie text-texto-secundario">
                  Hospital ficticio · Jefe de Servicio Prueba
                </p>
              </div>
            </div>
          </div>
        </div>
      </Hoja>

      <HojaAcciones
        abierto={acciones}
        alCerrar={() => setAcciones(false)}
        titulo="Enlace del servicio de prueba"
        mensaje="Quien lo abra puede elegir su nombre y entrar."
        acciones={[
          { etiqueta: "Copiar enlace", icono: "compartir", alElegir: () => setAcciones(false) },
          {
            etiqueta: "Mostrar código QR",
            icono: "cuadricula",
            alElegir: () => setAcciones(false),
          },
          {
            etiqueta: "Regenerar enlace",
            icono: "basura",
            destructiva: true,
            alElegir: () => setAcciones(false),
          },
        ]}
      />

      <Alerta
        abierto={revocar !== null}
        alCerrar={() => setRevocar(null)}
        titulo={`¿Revocar “${aRevocar?.nombre ?? ""}”?`}
        mensaje="Tendrá que volver a abrir el enlace del servicio para entrar."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setRevocar(null) },
          {
            etiqueta: "Revocar",
            estilo: "destructiva",
            alElegir: () => {
              setDispositivos((ds) => ds.filter((d) => d.id !== revocar));
              setRevocar(null);
            },
          },
        ]}
      />

      <Alerta
        abierto={cerrarTodo}
        alCerrar={() => setCerrarTodo(false)}
        titulo="¿Cerrar sesión en todos?"
        mensaje="Todos, incluido este dispositivo, tendrán que volver a entrar con el enlace."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setCerrarTodo(false) },
          {
            etiqueta: "Cerrar sesiones",
            estilo: "destructiva",
            alElegir: () => setCerrarTodo(false),
          },
        ]}
      />
    </Pantalla>
  );
}
