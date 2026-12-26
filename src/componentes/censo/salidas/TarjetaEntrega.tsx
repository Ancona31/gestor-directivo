"use client";

import type { CSSProperties, ReactNode } from "react";
import { useReloj } from "@/componentes/censo/RelojDelHospital";
import { AlertaEnLinea, clases, Icono, type NombreIcono } from "@/componentes/ui";
import {
  camaAjena,
  faltanDelIngreso,
  textoPorCompletar,
  TRATANTE_POR_ELEGIR,
  esperaPasaDelUmbral,
  estadoDelPaciente,
  estanciaProlongada,
  fueraPasaDelUmbral,
  fueraSinCama,
  haceCuantoFuera,
  abreviaturaEspera,
  textoEsperaCama,
  queYDonde,
  estadoProgramar,
  recomendacionesDeFila,
  textoFuera,
  textoHistorialSalida,
  tiempoEsperaDe,
  type EntregaDeGuardiaCrudo,
} from "@/lib/dominio/censo";
import { CLASE_TEXTO_CAMA_AJENA } from "@/app/(personal)/_piso/piezas";
import { ChipEstado, ESTILO_ESTADO } from "../ChipEstado";
import { TextoCama } from "../TextoCama";
import { Recomendaciones } from "../Recomendaciones";
import { AdjuntosEntrega } from "./AdjuntosEntrega";

type Paciente = EntregaDeGuardiaCrudo["secciones"][number]["pacientes"][number];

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
  etiqueta,
  children,
}: {
  p: Paciente;
  /**
   * La sección a la que pertenece, discreta en la esquina («Ingresos · 2 de 6»): la entrega ya no
   * tiene portadas (entrevista del 2 dic, punto 10).
   */
  etiqueta?: { texto: string; color: string } | null;
  /** Lo que va antes del texto que se lee: «Qué vigilar» (0330). */
  children?: ReactNode;
  parrafos: readonly string[];
  /** Instante de la lectura (no el reloj del navegador: servidor y cliente coinciden). */
  ahora: Date;
  umbralFuera: number;
  esJefe?: boolean;
}) {
  // Como en el censo («Completar protocolo» pasadas 12 h; la entrega no trae la configuración del
  // servicio: usa las horas de fábrica).
  const reloj = useReloj();
  const estado = estadoDelPaciente(p, ahora);
  const color = p.grave ? "var(--color-sistema-rojo)" : ESTILO_ESTADO[estado].color;
  const pendientes = p.pendientes.length;
  const faltan = faltanDelIngreso(p);
  const dias = p.dias_estancia;
  const largo = estanciaProlongada(dias);
  const alertas =
    p.paciente.alergias.length ||
    p.anticoagulante ||
    p.grave_motivo ||
    p.fuera ||
    p.espera_cama ||
    p.salidas_guardia?.length;
  // Listo para programar o ya con fecha: sus recomendaciones van escritas, como «qué vigilar».
  const recomendaciones =
    p.cirugia?.estado === "programada" ||
    (p.programar && estadoProgramar(p.programar).condicion === "listo")
      ? recomendacionesDeFila(p)
      : [];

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
            "grid h-12 max-w-[5.75rem] min-w-12 shrink-0 place-items-center rounded-[14px] px-1 text-[15px] font-bold tabular-nums",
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
          ) : p.cama ? (
            // Hasta 8 caracteres (0500): la letra baja con las anchas y el recuadro se ensancha.
            <TextoCama
              cama={p.cama}
              tamanos={{ normal: "text-[15px]", media: "text-[12px]", chica: "text-[10.5px]" }}
            />
          ) : p.espera_cama ? (
            // Espera cama (0410): «URG», «REC».
            <span className="max-w-11 truncate text-[12px]" title={textoEsperaCama(p.espera_cama)}>
              {abreviaturaEspera(p.espera_cama)}
            </span>
          ) : (
            "—"
          )}
        </span>
        <div className="min-w-0 flex-1">
          <b className="block text-[19px] leading-6 font-bold tracking-[-0.025em] text-texto">
            {p.paciente.nombre}
          </b>
          {p.medico_tratante?.nombre ? (
            <span className="text-pie text-texto-secundario">{p.medico_tratante.nombre}</span>
          ) : faltan.includes("tratante") ? (
            <span className="text-pie font-semibold text-naranja-texto">{TRATANTE_POR_ELEGIR}</span>
          ) : null}
        </div>
        {etiqueta ? (
          <span
            data-etiqueta-seccion=""
            style={{ "--c": etiqueta.color } as CSSProperties}
            className="max-w-[9.5rem] shrink-0 self-start truncate rounded-full bg-[color-mix(in_srgb,var(--c)_10%,transparent)] px-2 py-0.5 text-[12px] leading-[18px] font-semibold text-[color-mix(in_srgb,var(--c)_62%,var(--color-texto-secundario))] tabular-nums"
          >
            {etiqueta.texto}
          </span>
        ) : null}
      </header>

      <div data-chips-paciente="" className="flex flex-wrap gap-1.5">
        {p.grave ? (
          <Chip data-chip="grave" color="var(--color-sistema-rojo)" icono="atencion" solido>
            Grave
          </Chip>
        ) : null}
        <ChipEstado
          data-chip="estado"
          estado={estado}
          tamano="tarjeta"
          corto
          cirugia={{ fecha: p.cirugia?.fecha_programada, ahora, zona: reloj.zona }}
        />
        <Chip
          data-chip="dias"
          color={largo ? "var(--color-sistema-naranja)" : "var(--color-sistema-gris)"}
          icono="cama"
        >
          {dias} {dias === 1 ? "día" : "días"}
        </Chip>
        {faltan.length ? (
          <Chip data-chip="por-completar" color="var(--color-sistema-naranja)" icono="lista">
            {textoPorCompletar(faltan)}
          </Chip>
        ) : null}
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
            // Espera cama (0193, 0410): «Espera cama · Urgencias · Camilla 4 · 19 h»; pasado el
            // umbral, tono de atención.
            <span
              data-espera-cama=""
              className="inline-flex items-center gap-1 text-pie text-texto-secundario"
            >
              <Icono nombre="reloj-arena" tamano={13} grosor={2.2} />
              <span suppressHydrationWarning>
                {textoEsperaCama(p.espera_cama)} ·{" "}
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
                {textoFuera(p.fuera, reloj.ahora(), fueraSinCama(p), reloj.zona)} ·{" "}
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
              Regresó · {queYDonde(x)} · {textoHistorialSalida(x, reloj.ahora(), reloj.zona)}
            </span>
          ))}
        </div>
      ) : null}

      {/* «Qué vigilar» arriba del texto: es lo primero que necesita quien recibe (0330). */}
      {children}
      <Recomendaciones
        recomendaciones={recomendaciones}
        compacta
        titulo={p.cirugia?.estado === "programada" ? "Se opera con recomendaciones" : undefined}
      />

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
