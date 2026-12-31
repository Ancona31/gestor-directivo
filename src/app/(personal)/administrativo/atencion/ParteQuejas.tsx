"use client";

import { useRef, useState } from "react";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";
import {
  Aviso,
  Boton,
  EstadoVacio,
  FilaLista,
  Hoja,
  Icono,
  Insignia,
  Lista,
  useVisto,
} from "@/componentes/ui";
import type { Resultado } from "@/lib/datos/jefatura/comun";
import { diaYMes } from "@/lib/dominio/agenda-calendario";
import { porMedico, type Queja, type Quejas } from "@/lib/dominio/atencion";
import { congelar } from "@/lib/dominio/guardado";
import { MESES } from "@/lib/dominio/historial-censos";
import { inicioDeMes, sumarMeses, tituloMes } from "@/lib/dominio/quirofano/dia";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import type { useCambios } from "../../jefatura/_componentes/useCambios";
import { descartar as descartarQueja, quejasDe } from "./acciones";
import { Cita, Telefono } from "./piezas";
import { soloLeer } from "@/lib/navegacion/fila";

const SIN_DATOS = {};

/** Las quejas del servicio: cuántas van en el año y, mes por mes, con quién y qué pasó. */
export function ParteQuejas({
  quejas,
  hoy,
  cambios: { guardar: guardarCambio, ocupado },
}: {
  quejas: Quejas;
  hoy: string;
  cambios: ReturnType<typeof useCambios>;
}) {
  const { clave, soltarClave } = useVisto("quejas", SIN_DATOS);
  // Otro mes, ya leído; null, el de hoy. `pedido`: el que se está leyendo.
  const [otro, setOtro] = useState<Quejas | null>(null);
  const [pedido, setPedido] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ultimoPedido = useRef<string | null>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const { anio, total, desde, mes } = otro ?? quejas;
  const elMes = pedido ?? desde;
  const primero = inicioDeMes(quejas.primera ?? quejas.desde);
  const [medico, setMedico] = useState<string | null>(null);
  const [abierta, setAbierta] = useState<Queja | null>(null);
  // La última que se abrió: mientras la hoja se va, sigue diciendo lo mismo.
  const [ultima, setUltima] = useState<Queja | null>(null);
  if (abierta && abierta !== ultima) setUltima(abierta);

  const medicos = porMedico(mes);
  const elegido = medicos.find((m) => m.id === medico) ?? null;
  const visibles = elegido ? mes.filter((q) => q.medicoId === elegido.id) : mes;
  const nombreDelMes = MESES[Number(desde.slice(5, 7)) - 1];
  const cuando = (q: Queja) => (q.fecha === hoy ? "hoy" : diaYMes(q.fecha));

  const irA = async (m: string) => {
    ultimoPedido.current = m;
    setError(null);
    setMedico(null);
    if (m === quejas.desde) {
      setPedido(null);
      return setOtro(null);
    }
    setPedido(m);
    const r = await soloLeer(quejasDe, m).catch(
      siFallaLaAccion(() => ({
        ok: false as const,
        error: "No hubo conexión. Vuelve a intentarlo.",
      })),
    );
    if (ultimoPedido.current !== m) return;
    setPedido(null);
    if (r.ok) setOtro(r.valor);
    else setError(r.error);
  };

  /** Un toque la quita; «Deshacer» la regresa. */
  const descartar = (queja: string) => {
    const envio = (descartada: boolean) => {
      const cambio = { nuevo: { descartada }, visto: congelar({ descartada: !descartada }) };
      return { queja, ...cambio, clave: clave([queja, cambio]) };
    };
    const contesto = (r: Resultado) => {
      // Volver a tocar es otro cambio, aunque sea el mismo.
      soltarClave();
      // El mes de hoy llega solo; otro, se vuelve a leer.
      if (r.ok && otro) void irA(otro.desde);
      return r;
    };
    setAbierta(null);
    guardarCambio(
      async () => contesto(await descartarQueja(envio(true))),
      () => ({
        mensaje: "Queja descartada.",
        deshacer: async () => contesto(await descartarQueja(envio(false))),
      }),
      // El aviso con «Deshacer» sale arriba: si la lista ya iba abajo, regresa.
      () => {
        if (raiz.current && raiz.current.getBoundingClientRect().top < 160)
          raiz.current.scrollIntoView({ block: "start" });
      },
    );
  };

  return (
    <div
      ref={raiz}
      aria-busy={pedido !== null}
      className="grid scroll-mt-44 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]"
    >
      <div className="flex min-w-0 flex-col gap-4">
        <section className="esquina-continua flex items-center gap-3.5 rounded-grupo bg-superficie px-4.5 py-3.5">
          <b className="text-[2.75rem] leading-none font-bold tracking-tight tabular-nums">
            {total}
          </b>
          <p className="text-encabezado font-semibold">
            {`${total === 1 ? "queja" : "quejas"} en ${anio}`}
            <small className="block text-pie font-normal text-texto-secundario">
              Solo las ve usted
            </small>
          </p>
        </section>
        <div className="flex items-center justify-between">
          <FlechaDeMes
            hacia="anterior"
            inactiva={elMes <= primero}
            alTocar={() => irA(sumarMeses(elMes, -1))}
          />
          <b aria-live="polite" className="text-encabezado font-semibold">
            {tituloMes(elMes)}
          </b>
          <FlechaDeMes
            hacia="siguiente"
            inactiva={elMes >= quejas.desde}
            alTocar={() => irA(sumarMeses(elMes, 1))}
          />
        </div>
        {error ? <Aviso tono="error">{error}</Aviso> : null}
        {medicos.length ? (
          <Lista titulo={`Por médico · ${nombreDelMes}`}>
            {medicos.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  aria-pressed={m === elegido}
                  onClick={() => setMedico(m === elegido ? null : m.id)}
                  className="grid min-h-toque w-full grid-cols-[minmax(0,1fr)_minmax(0,1fr)_1.5rem] items-center gap-3 px-4 py-2.5 text-left active:bg-relleno aria-pressed:bg-acento-suave"
                >
                  <span className="text-cuerpo font-medium [overflow-wrap:anywhere]">
                    {m.medico}
                  </span>
                  <span
                    aria-hidden
                    className="h-2 rounded-full bg-acento"
                    style={{ width: `${(m.cuantas / medicos[0].cuantas) * 100}%` }}
                  />
                  <b className="text-right text-cuerpo font-semibold tabular-nums">{m.cuantas}</b>
                </button>
              </li>
            ))}
          </Lista>
        ) : null}
      </div>
      {mes.length ? (
        <Lista
          titulo={elegido?.medico ?? `${nombreDelMes} · ${mes.length}`}
          accion={
            elegido ? (
              <Boton variante="plano" tamano="compacto" onClick={() => setMedico(null)}>
                Ver todas
              </Boton>
            ) : undefined
          }
        >
          {visibles.map((q) => (
            <FilaLista
              key={q.id}
              titulo={q.nombre}
              detalle={`${q.folio} · ${cuando(q)} · ${q.medico}${q.motivo ? " · pide cambiar de médico" : ""}`}
              onClick={() => setAbierta(q)}
            />
          ))}
        </Lista>
      ) : (
        <EstadoVacio icono="portapapeles" titulo={`Sin quejas en ${nombreDelMes.toLowerCase()}`} />
      )}
      <Hoja
        abierto={abierta !== null}
        alCerrar={() => setAbierta(null)}
        titulo={ultima ? `Queja ${ultima.folio}` : ""}
        justa
      >
        {ultima ? (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="text-titulo-2 font-bold [overflow-wrap:anywhere]">{ultima.nombre}</h2>
              <p className="text-subencabezado text-texto-secundario tabular-nums">
                {ultima.afiliacion}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Insignia tono="rojo">{ultima.medico}</Insignia>
              <Insignia>{ultima.fecha === hoy ? "Hoy" : diaYMes(ultima.fecha)}</Insignia>
            </div>
            <Cita>{ultima.texto}</Cita>
            {ultima.motivo ? (
              <section className="flex flex-col gap-2">
                <h3 className="text-encabezado font-semibold">Pide cambiar de médico</h3>
                <Cita>{ultima.motivo}</Cita>
              </section>
            ) : null}
            {ultima.telefono ? (
              <dl>
                <Telefono numero={ultima.telefono} />
              </dl>
            ) : null}
            {ultima.solicitud ? <VerSolicitud token={ultima.solicitud} /> : null}
            <Boton
              variante="gris"
              ancho="completo"
              cargando={ocupado}
              onClick={() => descartar(ultima.id)}
            >
              Descartar
            </Boton>
          </div>
        ) : null}
      </Hoja>
    </div>
  );
}

const FlechaDeMes = ({
  hacia,
  inactiva,
  alTocar,
}: {
  hacia: "anterior" | "siguiente";
  inactiva: boolean;
  alTocar: () => void;
}) => (
  <button
    type="button"
    aria-label={`Mes ${hacia}`}
    disabled={inactiva}
    onClick={alTocar}
    className="grid size-toque place-items-center rounded-md text-acento active:bg-relleno disabled:opacity-30"
  >
    <Icono
      nombre="chevron-derecha"
      tamano={18}
      grosor={2.4}
      className={hacia === "anterior" ? "rotate-180" : undefined}
    />
  </button>
);

/** La misma hoja que tiene el paciente, para verla o imprimirla. */
export const VerSolicitud = ({ token }: { token: string }) => (
  <HojaImprimirPDF
    ruta={`/api/atencion/solicitud/${token}`}
    titulo="Solicitud de cambio de médico"
    tituloVista="Vista previa de la solicitud"
    sujeto="La solicitud"
    descripcion="La misma que tiene el paciente."
    orientacion="vertical"
    archivo="solicitud-cambio-de-medico.pdf"
    errorGenerico="No se pudo abrir la solicitud."
    disparador={
      <Boton variante="gris" ancho="completo" icono="documento">
        Ver solicitud
      </Boton>
    }
  />
);
