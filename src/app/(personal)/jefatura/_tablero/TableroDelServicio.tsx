import type { ReactNode } from "react";
import {
  clases,
  EnlaceTransicion,
  Icono,
  IconoRecuadro,
  HuecoDePildora,
  type ColorSistema,
  type NombreIcono,
} from "@/componentes/ui";
import { RUTA_CENSOS_ANTERIORES } from "@/lib/dominio/historial-censos";
import { textoAusencia } from "@/lib/dominio/plantilla";
import { duracionCorta } from "@/lib/dominio/censo";
import {
  rutaDiaQuirofano,
  RUTA_GUARDIAS_JEFE,
  RUTA_PERSONAS,
} from "@/lib/dominio/calendario-servicio/fuentes";
import { DIAS_AVISO_FIN_ROTACION } from "@/lib/dominio/calendario-servicio/evento";
import { tipoCirugiaPorEgreso } from "@/lib/dominio/calendario-servicio/decision";
import { RUTA_QUIROFANO, RUTA_RESUMEN_PISO } from "@/lib/navegacion/bloques";
import { AvisoDatosPrueba } from "../../_piso/AvisoDatosPrueba";
import { fechaLarga, hora, plural } from "../../_piso/formato";
import { GuardiaSinEntregar } from "../../_piso/GuardiaSinEntregar";
import { SeriesDelTablero } from "../../_piso/Series";
import { AvisosAcceso } from "../_componentes/AvisosAcceso";
import { FallaLectura } from "../_componentes/FallaLectura";
import { ImprimirReporteDelPiso } from "../_componentes/ImprimirReporteDelPiso";
import { MisPrioritarios } from "../_componentes/MisPrioritarios";
import { resumenMisPrioritarios } from "@/lib/dominio/prioritarios";
import { cuandoCorto } from "@/lib/dominio/tablero";
import type { DatosTableroServicio } from "../datos-tablero-servicio";
import { Calendario } from "./Calendario";
import { IngresosDeLaGuardia } from "./IngresosDeLaGuardia";
import { PideTuDecision } from "./PideTuDecision";

const TARJETA =
  "esquina-continua @container min-w-0 overflow-hidden rounded-[18px] bg-superficie shadow-tarjeta md:rounded-[14px]";

/**
 * Tablero del servicio, acomodo «Híbrido» (maqueta aprobada por el jefe, 17 dic): arriba cuatro
 * cifras (la cuarta, los ingresos de la guardia previa y de la actual); luego el Calendario del servicio (hoy por hora y los próximos 14 días, todo como
 * «eventos»); debajo, a la izquierda «Pide tu decisión» y Mis prioritarios, y a la derecha Piso,
 * Administrativo e Indicadores (en construcción). En el teléfono, una sola columna en ese orden.
 * Sin datos, cada parte dice poco y en gris.
 */
export function TableroDelServicio({ d }: { d: Omit<DatosTableroServicio, "huellaEnVivo"> }) {
  const ahora = new Date(d.generadoEn);
  const cuandos: Record<string, string> = {};
  if (d.accesos) {
    for (const a of [...d.accesos.avisos, ...d.accesos.otros, ...d.accesos.cirugias])
      cuandos[a.id] = cuandoCorto(a.creado, ahora);
    for (const p of d.accesos.pinesSinAviso)
      cuandos[`pin-${p.personaId}`] = `hasta las ${hora(p.hasta)}`;
  }
  const paneles: Record<string, ReactNode> = {};
  if (d.entrega)
    paneles.entrega = (
      <GuardiaSinEntregar
        nota={d.entrega.nota}
        guardia={d.entrega.guardia}
        tarde={d.entrega.tarde}
        puedoCerrar={false}
        esJefe
        puedoDarPorEntregada={d.entrega.puedoDarPorEntregada}
        pedida={d.entrega.pedida}
        className="px-0! py-1!"
      />
    );
  if (d.accesos) {
    paneles.accesos = (
      <AvisosAcceso avisos={d.accesos.avisos} pines={d.accesos.pinesSinAviso} cuando={cuandos} />
    );
    paneles.altas = <AvisosAcceso avisos={d.accesos.otros} pines={[]} cuando={cuandos} />;
    for (const a of d.accesos.cirugias)
      paneles[tipoCirugiaPorEgreso(a.id)] = (
        <AvisosAcceso avisos={[a]} pines={[]} cuando={cuandos} />
      );
  }

  return (
    <div className="flex flex-col gap-3 px-4 pt-[calc(var(--zona-superior)+0.75rem)] pb-8 md:px-3 md:pt-1.5 md:pr-[18px] md:pb-6">
      <Encabezado servicio={d.servicio} generadoEn={d.generadoEn} />
      <Cifras d={d} />
      <Calendario
        eventos={d.calendario.eventos}
        hoy={d.hoy}
        ahoraMin={d.ahoraMin}
        salas={d.calendario.salas}
        guardias={d.calendario.guardias}
        resumenHoy={d.calendario.resumenHoy}
      />
      <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3">
          <PideTuDecision items={d.decisiones} paneles={paneles} />
          <Prioritarios d={d} />
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <Piso d={d} ahora={ahora} />
          <Administrativo d={d} />
          <Indicadores />
        </div>
      </div>
    </div>
  );
}

function Encabezado({ servicio, generadoEn }: { servicio: string; generadoEn: string }) {
  return (
    <header className="flex flex-col">
      <div className="mb-1 flex min-h-9 items-center justify-between gap-2 md:hidden">
        <HuecoDePildora />
        <AvisoDatosPrueba />
      </div>
      <div className="flex flex-col md:flex-row md:flex-wrap md:items-baseline md:gap-x-3 md:px-1 md:pt-1.5">
        <h1 className="text-[1.875rem]/[2.25rem] font-bold tracking-[-0.035em] text-texto md:text-[1.625rem]/[1.9375rem] md:tracking-[-0.03em]">
          Tablero del servicio
        </h1>
        <p className="mt-1 text-[0.84375rem] text-texto-secundario md:mt-0">
          <b className="font-semibold">{servicio}</b> · {fechaLarga(generadoEn)} ·{" "}
          {hora(generadoEn)}
        </p>
      </div>
    </header>
  );
}

// ── Cifras de arriba ─────────────────────────────────────────────────────────────────────────────

function Cifras({ d }: { d: Omit<DatosTableroServicio, "huellaEnVivo"> }) {
  const c = d.cifras;
  const cx = c.cirugiasHoy;
  const pp = c.porProgramar;
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4" data-cifras-tablero="">
      <Mosaico
        clave="decision"
        href="#pide-tu-decision"
        rotulo="Pide tu decisión"
        color="var(--color-sistema-rojo)"
        valor={c.decision.total}
        rojo={c.decision.vencidas > 0}
        detalle={
          c.decision.vencidas
            ? plural(c.decision.vencidas, "vencida", "vencidas")
            : c.decision.total
              ? "ninguna vencida"
              : "nada pendiente"
        }
      />
      <Mosaico
        clave="cirugias-hoy"
        href={rutaDiaQuirofano(d.hoy)}
        rotulo="Cirugías hoy"
        color="var(--color-sistema-rosa)"
        valor={cx?.total ?? null}
        naranja={Boolean(cx?.suspendidas)}
        detalle={
          !cx
            ? "No se pudo leer"
            : cx.total || cx.suspendidas
              ? [
                  cx.realizadas
                    ? plural(cx.realizadas, "realizada", "realizadas")
                    : "ninguna realizada",
                  cx.porOperar ? `${cx.porOperar} por operar` : null,
                  cx.suspendidas ? plural(cx.suspendidas, "suspendida", "suspendidas") : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "ninguna"
        }
      />
      <Mosaico
        clave="por-programar"
        href={RUTA_QUIROFANO}
        rotulo="Por programar"
        color="var(--color-sistema-rosa)"
        valor={pp ? pp.piso + pp.externa + pp.suspendidas : null}
        detalle={
          pp
            ? `Piso ${pp.piso} · Externa ${pp.externa} · Susp. ${pp.suspendidas}`
            : "No se pudo leer"
        }
      />
      {/* «Urgencias de la guardia» salió del tablero (Ángel, 18 dic): importan los ingresos. */}
      <IngresosDeLaGuardia ingresos={c.ingresos} />
    </div>
  );
}

function Mosaico({
  clave,
  href,
  rotulo,
  color,
  valor,
  detalle,
  rojo = false,
  naranja = false,
}: {
  clave: string;
  href: string;
  rotulo: string;
  color: string;
  valor: number | null;
  detalle: string;
  rojo?: boolean;
  naranja?: boolean;
}) {
  return (
    <EnlaceTransicion
      href={href}
      transicion="avanzar"
      data-kpi={clave}
      className="esquina-continua flex min-w-0 flex-col gap-px rounded-[13px] bg-superficie px-[11px] py-1.5 shadow-tarjeta transition-transform duration-100 active:scale-[0.985] motion-reduce:transition-none"
    >
      <span className="flex items-center gap-[5px] text-[0.71875rem]/[1.2] text-texto-secundario">
        <i
          aria-hidden="true"
          className="inline-block size-[7px] shrink-0 rounded-[2px]"
          style={{ background: color }}
        />
        {rotulo}
      </span>
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
        <span
          className={clases(
            "text-[1.3125rem]/[1.15] font-bold tracking-[-0.035em] tabular-nums",
            rojo ? "text-rojo-texto" : valor === null ? "text-texto-terciario" : "text-texto",
          )}
        >
          {valor ?? "—"}
        </span>
        <span
          className={clases(
            "text-[0.71875rem]/[1.25]",
            naranja ? "font-semibold text-naranja-texto" : "text-texto-secundario",
          )}
        >
          {detalle}
        </span>
      </span>
    </EnlaceTransicion>
  );
}

// ── Tarjetas de la derecha ───────────────────────────────────────────────────────────────────────

function Cabeza({
  icono,
  color,
  nombre,
  puerta,
  extra,
}: {
  icono: NombreIcono;
  color: ColorSistema;
  nombre: string;
  puerta?: { href: string; texto: string };
  extra?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5 px-3.5 pt-3 pb-2">
      <IconoRecuadro
        icono={icono}
        color={color}
        className="size-[26px]! rounded-[8px]! [&_svg]:size-[15px]"
      />
      <h2 className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-[1rem] font-bold tracking-[-0.025em] text-texto">
        {nombre}
      </h2>
      {extra}
      {puerta ? (
        <EnlaceTransicion
          href={puerta.href}
          transicion="pestana"
          data-puerta-bloque=""
          className="boton-resorte inline-flex min-h-[30px] shrink-0 items-center gap-0.5 rounded-full bg-acento-suave pr-2 pl-3 text-[0.8125rem] font-semibold whitespace-nowrap text-acento"
        >
          {puerta.texto}
          <Icono nombre="chevron-derecha" tamano={12} grosor={2.6} />
        </EnlaceTransicion>
      ) : null}
    </div>
  );
}

/** Una cifra (rótulo, valor y detalle). Sin valor, el detalle en gris. */
function Cifra({
  clave,
  rotulo,
  valor,
  sobre,
  detalle,
  tono,
}: {
  clave: string;
  rotulo: string;
  valor: ReactNode | null;
  sobre?: string;
  detalle?: ReactNode;
  tono?: "rojo" | "naranja";
}) {
  return (
    <div data-cifra={clave} className="flex min-w-0 flex-col gap-px px-3.5 py-2">
      <dt className="text-[0.78125rem]/[1.25] text-texto-secundario">{rotulo}</dt>
      <dd
        className={clases(
          "text-[1.25rem]/[1.15] font-bold tracking-[-0.03em] tabular-nums",
          tono === "rojo"
            ? "text-rojo-texto"
            : valor === null
              ? "text-texto-terciario"
              : "text-texto",
        )}
      >
        {valor ?? "—"}
        {sobre ? (
          <small className="ml-0.5 text-[0.8125rem] font-semibold tracking-normal text-texto-secundario">
            {sobre}
          </small>
        ) : null}
      </dd>
      {detalle ? (
        <dd
          className={clases(
            "text-[0.75rem]/[1.3]",
            tono === "naranja" ? "font-semibold text-naranja-texto" : "text-texto-secundario",
          )}
        >
          {detalle}
        </dd>
      ) : null}
    </div>
  );
}

const CUATRO =
  "grid grid-cols-2 border-t border-separador @min-[520px]:grid-cols-4 [&>div:nth-child(even)]:shadow-[inset_0.5px_0_0_var(--color-separador)] [&>div:nth-child(n+3)]:border-t [&>div:nth-child(n+3)]:border-separador @min-[520px]:[&>div:nth-child(n+2)]:shadow-[inset_0.5px_0_0_var(--color-separador)] @min-[520px]:[&>div:nth-child(n+3)]:border-t-0";

function Piso({ d, ahora }: { d: Omit<DatosTableroServicio, "huellaEnVivo">; ahora: Date }) {
  const p = d.piso;
  const t = p.tablero;
  const c = t?.cargaReal;
  const graves = p.graves;
  const camas = (graves ?? []).map((g) => g.cama ?? "espera cama");
  return (
    <section aria-label="Piso" data-bloque="piso" className={TARJETA}>
      <Cabeza
        icono="cama"
        color="azul"
        nombre="Piso"
        puerta={{ href: RUTA_RESUMEN_PISO, texto: "Resumen de piso" }}
      />
      <dl className={CUATRO}>
        {!t || !c ? (
          <Cifra
            clave="carga-real"
            rotulo="Carga real"
            valor={null}
            detalle={<FallaLectura que="la ocupación" />}
          />
        ) : (
          <Cifra
            clave="carga-real"
            rotulo="Carga real"
            valor={c.porcentaje ?? t.ocupacion.total}
            sobre={c.porcentaje !== null ? "%" : undefined}
            detalle={`${plural(c.aCargo || t.ocupacion.total, "paciente a cargo", "pacientes a cargo")} · ${
              t.ocupacion.censables !== null
                ? plural(t.ocupacion.censables, "cama censable", "camas censables")
                : "sin camas censables"
            }`}
          />
        )}
        <Cifra
          clave="graves"
          rotulo="Graves"
          valor={graves ? graves.length || null : null}
          tono={graves?.length ? "rojo" : undefined}
          detalle={
            !graves ? (
              <FallaLectura que="los graves" />
            ) : graves.length ? (
              `${camas.length === 1 ? "cama" : "camas"} ${camas.length > 2 ? `${camas.slice(0, 2).join(", ")} y ${camas.length - 2} más` : camas.join(" y ")}`
            ) : (
              "Ninguno"
            )
          }
        />
        <Cifra
          clave="espera-cama"
          rotulo="Esperan cama"
          valor={t ? t.espera.total || null : null}
          tono={t?.espera.mucho ? "naranja" : undefined}
          detalle={
            !t
              ? "—"
              : !t.espera.total
                ? "Nadie"
                : t.espera.mucho
                  ? `${t.espera.mucho} ${t.espera.mucho === 1 ? "pasa" : "pasan"} de ${t.espera.umbralHoras} h`
                  : `ninguno pasa de ${t.espera.umbralHoras} h`
          }
        />
        <Cifra
          clave="salen-hoy"
          rotulo="Salen hoy"
          valor={p.salen ? p.salen.altas || null : null}
          detalle={
            !p.salen
              ? "—"
              : [
                  p.salen.altas ? null : "Ninguna alta",
                  p.salen.prealtas ? `+ ${plural(p.salen.prealtas, "prealta", "prealtas")}` : null,
                  p.salen.detenidas
                    ? `${plural(p.salen.detenidas, "detenida", "detenidas")}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "sin prealtas"
          }
        />
      </dl>
      {p.reloj ? (
        <EnlaceTransicion
          href={`${RUTA_QUIROFANO}?programar=${p.reloj.estanciaId}`}
          data-excepcion-piso="reloj"
          className={clases(
            "mx-3 mt-2.5 mb-1 flex items-start gap-2.5 rounded-[11px] px-2.5 py-2 text-left active:scale-[0.99]",
            p.reloj.rojo ? "bg-rojo-suave" : "bg-superficie-hundida",
          )}
        >
          <Icono
            nombre="reloj"
            tamano={16}
            grosor={2.4}
            className={clases(
              "mt-px shrink-0",
              p.reloj.rojo ? "text-rojo-texto" : "text-naranja-texto",
            )}
          />
          <span className="min-w-0 text-[0.8125rem]/[1.38] text-texto">
            <b
              className={clases(
                "font-semibold",
                p.reloj.rojo ? "text-rojo-texto" : "text-naranja-texto",
              )}
            >
              {p.reloj.nombre.charAt(0).toUpperCase() + p.reloj.nombre.slice(1)} esperando cirugía ·{" "}
              {Math.round(p.reloj.horas)} h
            </b>
            <span className="block text-texto-secundario">
              {[p.reloj.cama ? `Cama ${p.reloj.cama}` : null, p.reloj.paciente, "sin fecha"]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </span>
        </EnlaceTransicion>
      ) : null}
      {p.detenidas?.n ? (
        <p
          data-cifra="valoraciones-detenidas"
          className="px-3.5 pt-1.5 text-[0.78125rem] text-texto-secundario"
        >
          <b className="font-semibold text-texto">
            {plural(p.detenidas.n, "valoración detenida", "valoraciones detenidas")}
          </b>
          {p.detenidas.masAntiguaDesde
            ? ` · la más antigua ${duracionCorta(p.detenidas.masAntiguaDesde, ahora)}`
            : ""}
        </p>
      ) : null}
      {/* Pendientes que se repiten (0599): solo aparece si hay series en el piso. */}
      <SeriesDelTablero />
      {/* Reporte del piso (5 dic) y censos anteriores (6 dic): siguen a un toque desde el inicio. */}
      <div className="flex flex-wrap items-center justify-end gap-2 px-3.5 pt-2 pb-2.5">
        <EnlaceTransicion
          href={RUTA_CENSOS_ANTERIORES}
          data-censos-anteriores=""
          className="boton-resorte inline-flex min-h-[30px] items-center gap-1.5 rounded-full bg-relleno px-3 text-[0.8125rem] font-semibold whitespace-nowrap text-acento"
        >
          <Icono nombre="calendario" tamano={14} grosor={2.2} />
          Censos anteriores
        </EnlaceTransicion>
        <ImprimirReporteDelPiso />
      </div>
    </section>
  );
}

function Administrativo({ d }: { d: Omit<DatosTableroServicio, "huellaEnVivo"> }) {
  const a = d.administrativo;
  const g = a.guardia;
  return (
    <section aria-label="Administrativo" data-bloque="administrativo" className={TARJETA}>
      <Cabeza
        icono="personas"
        color="turquesa"
        nombre="Administrativo"
        puerta={{ href: RUTA_PERSONAS, texto: "Plantilla" }}
      />
      <div className="px-3.5 pb-2.5">
        {d.fallas.guardia ? (
          <FallaLectura que="la guardia de hoy" />
        ) : g ? (
          <div data-guardia-hoy={g.nombre} className="flex items-start gap-2.5">
            <EnlaceTransicion
              href={RUTA_GUARDIAS_JEFE}
              aria-label={`Guardia ${g.nombre}: abrir Guardias`}
              className="inline-flex size-[30px] shrink-0 items-center justify-center rounded-[9px] bg-[var(--color-sistema-indigo)] text-[0.9375rem] font-extrabold text-white"
            >
              {g.nombre.slice(0, 2)}
            </EnlaceTransicion>
            <span className="min-w-0 text-[0.8125rem]/[1.4] text-texto-secundario">
              <b className="font-semibold text-texto">
                Guardia {g.nombre} · {g.cubren} de {g.total}
              </b>{" "}
              · entrega mañana 07:00
              {g.faltan.length ? (
                <span data-faltan-guardia="" className="block text-naranja-texto">
                  <b className="font-semibold">{g.faltan.length === 1 ? "Falta:" : "Faltan:"}</b>{" "}
                  {g.faltan
                    .map(
                      (f) =>
                        `${f.grado ? `${f.nombre} (${f.grado})` : f.nombre} · ${textoAusencia(f.motivo).toLowerCase()}`,
                    )
                    .join("; ")}
                </span>
              ) : null}
            </span>
          </div>
        ) : (
          <p className="text-[0.8125rem] text-texto-secundario">
            Sin rol de guardias: la guardia de hoy se ve cuando lo configures.
          </p>
        )}
      </div>
      <dl className={CUATRO}>
        <Cifra
          clave="ausentes-hoy"
          rotulo="Ausentes hoy"
          valor={a.ausentesHoy ? a.ausentesHoy.n || null : null}
          detalle={
            a.ausentesHoy
              ? a.ausentesHoy.n
                ? `de base · ${a.ausentesHoy.detalle}`
                : "Nadie de base"
              : "—"
          }
        />
        <Cifra
          clave="turnos"
          rotulo="Turnos de atención"
          valor={a.turnos ? a.turnos.total || null : null}
          detalle={
            !a.turnos
              ? "—"
              : a.turnos.total
                ? `${a.turnos.atendidos} ${a.turnos.atendidos === 1 ? "atendido" : "atendidos"}`
                : "Ninguno hoy"
          }
        />
        <Cifra
          clave="accesos"
          rotulo="Accesos por autorizar"
          valor={a.accesosPorAutorizar || null}
          detalle={
            a.accesosPorAutorizar
              ? "registro con enlace"
              : a.accesosPorAutorizar === null
                ? "—"
                : "Nadie espera"
          }
        />
        <Cifra
          clave="fin-rotacion"
          rotulo="Terminan rotación"
          valor={a.terminanRotacion || null}
          detalle={
            a.terminanRotacion === null
              ? "—"
              : a.terminanRotacion
                ? `en los próximos ${DIAS_AVISO_FIN_ROTACION} días`
                : `Nadie en ${DIAS_AVISO_FIN_ROTACION} días`
          }
        />
      </dl>
    </section>
  );
}

function Prioritarios({ d }: { d: Omit<DatosTableroServicio, "huellaEnVivo"> }) {
  const l = d.prioritarios;
  const r = l ? resumenMisPrioritarios(l, d.generadoEn) : null;
  return (
    <section aria-label="Mis prioritarios" data-prioritarios-tablero="" className={TARJETA}>
      {/* La cabeza dice el resumen («1 prioritario abierto» · «1 no se pudo · 1 hecho hoy»). */}
      <Cabeza
        icono="bandera"
        color="naranja"
        nombre="Mis prioritarios"
        extra={
          r ? (
            <span
              data-resumen-prioritarios=""
              className={clases(
                "min-w-0 text-right text-[0.78125rem]/[1.3] font-medium",
                r.atencion ? "text-naranja-texto" : "text-texto-terciario",
              )}
            >
              {r.titulo.replace("Mis prioritarios · ", "")}
              {r.hay ? ` · ${r.detalle}` : ""}
            </span>
          ) : null
        }
      />
      {l ? (
        <div className="border-t border-separador pt-1.5">
          <MisPrioritarios lectura={l} ahora={d.generadoEn} />
        </div>
      ) : (
        <FallaLectura que="tus prioritarios" className="px-3.5 pb-3" />
      )}
    </section>
  );
}

const HUECOS = ["Ocupación", "Días estancia", "Espera de cama", "Uso de quirófano"];

/** Indicadores: aún no existe. Huecos sin una sola cifra. */
function Indicadores() {
  return (
    <section
      aria-label="Indicadores: en construcción"
      data-bloque="indicadores"
      data-en-construccion=""
      className="esquina-continua @container min-w-0 rounded-[18px] border-[1.5px] border-dashed border-texto-cuaternario md:rounded-[14px]"
    >
      <Cabeza
        icono="grafica"
        color="gris"
        nombre="Indicadores"
        extra={
          <span className="rounded-full bg-relleno px-2 py-0.5 text-[0.6875rem] font-semibold text-texto-secundario">
            En construcción
          </span>
        }
      />
      <div className="grid grid-cols-2 gap-2 px-3 pb-3 @min-[520px]:grid-cols-4">
        {HUECOS.map((n) => (
          <div
            key={n}
            className="flex min-w-0 flex-col gap-1.5 rounded-[12px] border-[1.5px] border-dashed border-texto-cuaternario px-2.5 py-2"
          >
            <span className="text-[0.75rem]/[1.2] font-semibold text-texto-secundario">{n}</span>
            <i aria-hidden="true" className="block h-[18px] w-[58%] rounded-[5px] bg-relleno" />
            <svg
              viewBox="0 0 100 22"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="block h-[22px] w-full text-texto-cuaternario"
            >
              <path
                d="M0 16 L20 12 L40 14 L60 8 L80 10 L100 5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeDasharray="3 3"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          </div>
        ))}
      </div>
    </section>
  );
}
