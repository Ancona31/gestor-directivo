"use client";

import type { CSSProperties, ReactNode } from "react";
import { AlertaEnLinea, clases, Icono, type NombreIcono } from "@/componentes/ui";
import {
  ETIQUETA_ESTADO,
  camaAjena,
  esperaPasaDelUmbral,
  estadoEfectivo,
  estanciaProlongada,
  fueraPasaDelUmbral,
  fueraSinCama,
  haceCuantoFuera,
  lugarEspera,
  queYDonde,
  textoFuera,
  textoHistorialSalida,
  tiempoEsperaDe,
  type EntregaDeGuardiaCrudo,
  type EstadoEstancia,
} from "@/lib/dominio/censo";
import { CLASE_TEXTO_CAMA_AJENA } from "@/app/(personal)/_piso/piezas";
import { AdjuntosEntrega } from "./AdjuntosEntrega";

type Paciente = EntregaDeGuardiaCrudo["secciones"][number]["pacientes"][number];

/**
 * Color e ícono de cada estado, como los chips de estado de la maqueta del censo
 * (docs/maquetas/censo.html, STATES): cian, índigo, azul, naranja, turquesa, verde y café.
 */
const ESTADO: Record<EstadoEstancia, { color: string; icono: NombreIcono }> = {
  recien_ingresado: { color: "#32ade6", icono: "entrar" },
  listo_para_programar: { color: "var(--color-sistema-indigo)", icono: "calendario" },
  programado: { color: "var(--color-sistema-azul)", icono: "bisturi" },
  en_evolucion: { color: "var(--color-sistema-naranja)", icono: "actividad" },
  prealta: { color: "var(--color-sistema-turquesa)", icono: "reloj" },
  listo_para_alta: { color: "var(--color-sistema-verde)", icono: "sello" },
  alta_demorada: { color: "#a2845e", icono: "pausa" },
};

/** Cápsula tintada del color `--c` (texto con contraste: el tono mezclado con el del texto). */
const TINTADA =
  "bg-[color-mix(in_srgb,var(--c)_14%,transparent)] text-[color-mix(in_srgb,var(--c)_70%,var(--color-texto))]";
const CHIP =
  "inline-flex h-7 items-center gap-1.5 rounded-[8px] px-2 text-pie font-semibold whitespace-nowrap tabular-nums";

function Chip({
  color,
  icono,
  solido = false,
  children,
  ...resto
}: {
  color: string;
  icono?: NombreIcono;
  solido?: boolean;
  children: ReactNode;
} & Record<`data-${string}`, string>) {
  return (
    <span
      {...resto}
      style={{ "--c": color } as CSSProperties}
      className={clases(CHIP, solido ? "bg-rojo text-sobre-rojo" : TINTADA)}
    >
      {icono ? <Icono nombre={icono} tamano={13} grosor={2.4} /> : null}
      {children}
    </span>
  );
}

/** El chip de estado: el mosaico de color con su ícono y el nombre, como en el censo. */
function ChipEstado({ estado }: { estado: EstadoEstancia }) {
  const e = ESTADO[estado];
  return (
    <span
      data-chip="estado"
      data-estado={estado}
      style={{ "--c": e.color, "--mosaico": e.color } as CSSProperties}
      className={clases(CHIP, TINTADA, "pl-1")}
    >
      <span
        aria-hidden="true"
        className="mosaico inline-flex size-5 items-center justify-center rounded-[6px]"
      >
        <Icono nombre={e.icono} tamano={12} grosor={2.4} />
      </span>
      {ETIQUETA_ESTADO[estado]}
    </span>
  );
}

/**
 * Tarjeta de un paciente en la entrega (ronda del 2 dic, punto 26): primero lo que decide el
 * relevo, en chips de color (estado como en el censo, grave, días de estancia y pendientes); luego
 * las alertas clínicas en una línea; luego el texto que se lee en voz alta; al final lo que tiene
 * en la ficha (punto 27). La cama toma el color del estado (rojo si está grave).
 */
export function TarjetaEntrega({
  p,
  parrafos,
  ahora,
  umbralFuera,
  esJefe = false,
}: {
  p: Paciente;
  parrafos: readonly string[];
  /** Instante de la lectura (no el reloj del navegador: servidor y cliente coinciden). */
  ahora: Date;
  umbralFuera: number;
  esJefe?: boolean;
}) {
  const estado = estadoEfectivo(p.estado, p.prealta_hasta, ahora);
  const color = p.grave ? "var(--color-sistema-rojo)" : ESTADO[estado].color;
  const pendientes = p.pendientes.length;
  const dias = p.dias_estancia;
  const largo = estanciaProlongada(dias);
  const alertas =
    p.paciente.alergias.length ||
    p.anticoagulante ||
    p.grave_motivo ||
    p.fuera ||
    p.espera_cama ||
    p.salidas_guardia?.length;

  return (
    <article
      data-tarjeta-entrega=""
      style={{ "--c": color } as CSSProperties}
      className="esquina-continua flex flex-col gap-3 rounded-[22px] bg-superficie p-4 shadow-[0_0_0_0.5px_var(--vidrio-canto),0_4px_14px_-10px_var(--sombra-2)]"
    >
      <header className="flex items-center gap-3">
        <span
          data-cama=""
          className={clases(
            "grid size-12 shrink-0 place-items-center rounded-[14px] text-[15px] font-bold tabular-nums",
            // La cama de otro servicio ya tiene su color (morado): sobre fondo neutro.
            camaAjena(p) ? "bg-relleno" : TINTADA,
          )}
        >
          {camaAjena(p) ? (
            <span
              className={`flex flex-col items-center leading-none ${CLASE_TEXTO_CAMA_AJENA}`}
              title="Cama de otro servicio"
            >
              <Icono nombre="edificio" tamano={13} grosor={2} />
              <span className="mt-0.5 max-w-11 truncate text-[11px]">{p.cama ?? "Sin cama"}</span>
            </span>
          ) : (
            (p.cama ?? "—")
          )}
        </span>
        <div className="min-w-0">
          <b className="block text-[19px] leading-6 font-bold tracking-[-0.025em] text-texto">
            {p.paciente.nombre}
          </b>
          {p.medico_tratante?.nombre ? (
            <span className="text-pie text-texto-secundario">{p.medico_tratante.nombre}</span>
          ) : null}
        </div>
      </header>

      <div data-chips-paciente="" className="flex flex-wrap gap-1.5">
        {p.grave ? (
          <Chip data-chip="grave" color="var(--color-sistema-rojo)" icono="atencion" solido>
            Grave
          </Chip>
        ) : null}
        <ChipEstado estado={estado} />
        <Chip
          data-chip="dias"
          color={largo ? "var(--color-sistema-naranja)" : "var(--color-sistema-gris)"}
          icono="cama"
        >
          {dias} {dias === 1 ? "día" : "días"}
        </Chip>
        {pendientes ? (
          <Chip data-chip="pendientes" color="var(--color-sistema-azul)" icono="lista">
            {pendientes} {pendientes === 1 ? "pendiente" : "pendientes"}
          </Chip>
        ) : (
          <Chip data-chip="pendientes" color="var(--color-sistema-verde)" icono="cheque">
            Sin pendientes
          </Chip>
        )}
      </div>

      {alertas ? (
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {p.paciente.alergias.length ? (
            <AlertaEnLinea tipo="alergia">Alergia: {p.paciente.alergias.join(", ")}</AlertaEnLinea>
          ) : null}
          {p.anticoagulante ? (
            <AlertaEnLinea tipo="anticoagulante">
              {p.anticoagulante_detalle ?? "Anticoagulante"}
            </AlertaEnLinea>
          ) : null}
          {p.grave && p.grave_motivo ? (
            <span className="text-pie font-semibold text-rojo-texto">{p.grave_motivo}</span>
          ) : null}
          {p.espera_cama ? (
            // Esperando cama (0193): dónde y cuánto lleva; pasado el umbral, tono de atención.
            <span
              data-espera-cama=""
              className="inline-flex items-center gap-1 text-pie text-texto-secundario"
            >
              <Icono nombre="reloj-arena" tamano={13} grosor={2.2} />
              <span suppressHydrationWarning>
                Espera cama · {lugarEspera(p.espera_cama)} ·{" "}
                <span
                  data-tiempo-espera=""
                  data-alerta={
                    esperaPasaDelUmbral(p.espera_cama, p.espera_cama.umbral_horas ?? undefined)
                      ? ""
                      : undefined
                  }
                  className={
                    esperaPasaDelUmbral(p.espera_cama, p.espera_cama.umbral_horas ?? undefined)
                      ? "font-bold text-naranja-texto"
                      : undefined
                  }
                >
                  {tiempoEsperaDe(p.espera_cama)}
                </span>
              </span>
            </span>
          ) : null}
          {p.fuera ? (
            // Sobria: su cama apartada (o "sin cama" si se liberó); grave sigue siendo lo que grita.
            <span
              data-fuera=""
              className="inline-flex items-center gap-1 text-pie text-texto-secundario"
            >
              <Icono nombre="salir" tamano={13} grosor={2.2} />
              <span suppressHydrationWarning>
                {textoFuera(p.fuera, new Date(), fueraSinCama(p))} ·{" "}
                <span
                  data-antiguedad-fuera=""
                  data-alerta={fueraPasaDelUmbral(p.fuera, umbralFuera) ? "" : undefined}
                  className={
                    fueraPasaDelUmbral(p.fuera, umbralFuera)
                      ? "font-bold text-naranja-texto"
                      : undefined
                  }
                >
                  {haceCuantoFuera(p.fuera)}
                </span>
              </span>
            </span>
          ) : null}
          {(p.salidas_guardia ?? []).map((x) => (
            <span
              key={x.id}
              data-regreso=""
              className="inline-flex items-center gap-1 text-pie text-texto-secundario"
            >
              <Icono nombre="entrar" tamano={13} grosor={2.2} />
              Regresó · {queYDonde(x)} · {textoHistorialSalida(x)}
            </span>
          ))}
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        {parrafos.map((t, i) => (
          <p
            key={i}
            className={clases(
              "text-[19px] leading-[26px] tracking-[-0.02em] text-texto",
              i === 0 && "font-semibold",
            )}
          >
            {t}
          </p>
        ))}
      </div>

      <AdjuntosEntrega
        key={p.estancia_id}
        estanciaId={p.estancia_id}
        conteo={p.adjuntos}
        paciente={p.paciente.nombre}
        esJefe={esJefe}
      />
    </article>
  );
}
