import type { ReactNode } from "react";
import { RUTA_GUARDIAS } from "@/lib/navegacion/configuracion";
import {
  clases,
  EnlaceTransicion,
  Icono,
  IconoRecuadro,
  HuecoDePildora,
  type ColorSistema,
  type NombreIcono,
} from "@/componentes/ui";
import type { EstadoEntrega, GuardiaEn } from "@/lib/datos/guardias";
import { cuadroDeLaGuardia, textoDiaDeGuardia } from "@/lib/dominio/corte-guardia";
import { GuardiaSinEntregar } from "../_piso/GuardiaSinEntregar";
import { SeriesDelTablero } from "../_piso/Series";
import { IngresosNuevos } from "../hoy/IngresosNuevos";
import { desgloseEspera } from "@/lib/dominio/censo";
import { textoAusencia } from "@/lib/dominio/plantilla";
import {
  cuandoCorto,
  estadoDeLaEntrega,
  textoEntregasNoHechas,
  type EntregasNoHechasMes,
  type Tablero as DatosDelTablero,
} from "@/lib/dominio/tablero";
import { RUTA_RESUMEN_PISO } from "@/lib/navegacion/bloques";
import { RUTA_CENSOS_ANTERIORES } from "@/lib/dominio/historial-censos";
import { AvisoDatosPrueba } from "../_piso/AvisoDatosPrueba";
import { fechaLarga, hora, plural } from "../_piso/formato";
import type { AvisosAcceso as DatosAvisos } from "./datos";
import type { FallasTablero, ValoracionesTablero } from "./datos-tablero";
import { duracionCorta } from "@/lib/dominio/censo";
import { FallaLectura } from "./_componentes/FallaLectura";
import { ImprimirReporteDelPiso } from "./_componentes/ImprimirReporteDelPiso";
import { ZonaJefe } from "./_componentes/ZonaJefe";
import type { LecturaPrioritarios } from "@/lib/dominio/prioritarios";

const RUTA_SERVICIO = "/jefatura/servicio";
const RUTA_INGRESAR = "/censo/ingresar";
/** Médicos tratantes que se listan; el resto se cuenta (el detalle sigue en el censo). */
const TRATANTES_A_LA_VISTA = 6;

interface Props {
  servicio: string;
  generadoEn: string;
  tablero: DatosDelTablero;
  /** null: los avisos no se pudieron leer (la franja lo dice). */
  accesos: DatosAvisos | null;
  /** Guardia de hoy (rol de guardias, 0174); null si no hay rotación. */
  guardia?: GuardiaEn | null;
  /** La entrega del relevo de ahora, también sin rotación (0581). */
  estadoEntrega?: EstadoEntrega | null;
  fallas?: FallasTablero;
  /** Entregas «No se entregó» del mes por guardia (0222); null o sin ninguna: no se muestra. */
  noHechas?: EntregasNoHechasMes | null;
  /** «Mis prioritarios» (0380); null si no se pudo leer. */
  prioritarios?: LecturaPrioritarios | null;
  /** Decisiones de cirugía y valoraciones detenidas (entregas 5 y 6); null si no se leyó. */
  valoraciones?: ValoracionesTablero | null;
}

const SIN_FALLAS: FallasTablero = { censo: false, hoy: false, entregas: false };

const TARJETA =
  "esquina-continua min-w-0 overflow-hidden rounded-[18px] bg-superficie shadow-tarjeta md:rounded-[14px]";

/**
 * Tablero del servicio: inicio del jefe y visión global del servicio (entrevista del 2 dic, puntos
 * 28–31; maqueta tablero-del-servicio.html v2 aprobada, acomodo 1 «Cuatro bloques», estado «Hoy:
 * solo Piso»). Arriba, «Solo tú lo resuelves»; luego un bloque por módulo del servicio, cada uno con
 * pocas cifras y una sola puerta: Piso (el único con datos, a todo lo ancho), y en una fila sobria
 * Quirófano, Administrativo e Indicadores. Lo que aún no existe va punteado, «En construcción», sin
 * cifras. Nada de listas de pacientes ni pendientes: eso vive en Resumen de piso. Cada bloque falla
 * solo («No se pudo leer» con «Reintentar»). El teléfono, en una columna con el orden de la maqueta.
 */
export function Tablero({
  servicio,
  generadoEn,
  tablero: t,
  accesos,
  guardia = null,
  estadoEntrega = null,
  fallas = SIN_FALLAS,
  noHechas,
  prioritarios = null,
  valoraciones = null,
}: Props) {
  const ahora = new Date(generadoEn);
  const deHoy = estadoDeLaEntrega(guardia?.entrega, ahora);
  const cuentaMes = textoEntregasNoHechas(noHechas);
  // La guardia pasada que no se ha entregado (0581, 0592): el jefe la ve aquí, todo el tramo, y la
  // cierra o la pide.
  const entregaAhora = guardia?.entrega ?? estadoEntrega;
  const cuadro = cuadroDeLaGuardia(entregaAhora, generadoEn);
  const nuevos = t.ingresosNuevos ?? null;
  return (
    <div className="flex flex-col gap-4 px-4 pt-[calc(var(--zona-superior)+0.75rem)] pb-8 md:gap-3 md:px-3 md:pt-1.5 md:pr-[18px] md:pb-6">
      <Encabezado servicio={servicio} generadoEn={generadoEn} />
      <ZonaJefe
        accesos={accesos}
        cuando={accesos ? cuandos(accesos, ahora) : {}}
        fallaEntregas={fallas.entregas}
        prioritarios={prioritarios}
        decisiones={valoraciones?.decisiones ?? []}
        ahora={generadoEn}
        entrega={{
          sinEntregar:
            cuadro.muestra === "pasada" ? (
              <GuardiaSinEntregar
                nota={cuadro.nota}
                guardia={cuadro.guardia}
                tarde={cuadro.tarde}
                puedoCerrar={false}
                esJefe
                puedoDarPorEntregada={!!entregaAhora?.puedo_dar_por_entregada}
                pedida={prioritarios?.entregaPedida?.nota ?? null}
                className="px-0! py-1!"
              />
            ) : null,
          sinEntregarRoja: cuadro.muestra === "pasada" && cuadro.nota === "sin_entregar",
          noSeEntregoHoy: deHoy?.noSeEntrego ? deHoy.texto : null,
          cuentaMes,
          totalMes: noHechas?.total ?? 0,
          ultimas: t.entregas,
          cuando: t.entregas.map((e) => cuandoCorto(e.en, ahora)),
        }}
      />
      {/* «Ingresos nuevos» (Ángel, 4 dic): arriba, sin desplegar; las listas, en Resumen de piso. */}
      {nuevos ? (
        <IngresosNuevos
          dia={textoDiaDeGuardia(nuevos.fecha)}
          guardia={null}
          ingresos={nuevos.total}
          conPendientes={nuevos.conPendientes}
          sinCama={nuevos.sinCama}
          deAlta={nuevos.deAlta}
          noSeHanIdo={nuevos.noSeHanIdo}
          enlace={RUTA_RESUMEN_PISO}
          className="shadow-tarjeta"
        />
      ) : null}
      <BloquePiso t={t} fallas={fallas} valoraciones={valoraciones} ahora={ahora} />
      <div className="grid grid-cols-1 gap-4 md:gap-3 lg:grid-cols-3 lg:items-stretch">
        <div className="order-2 flex min-w-0 flex-col lg:order-1">
          <EnConstruccion
            nombre="Quirofano"
            etiqueta="Quirófano"
            icono="bisturi"
            trae={[
              "Cirugías de hoy",
              "Semana y huecos libres",
              "Cola de espera",
              "Suspendidas por reprogramar",
              "Sin cierre",
            ]}
            nota="Planeado, sin construir. Qué tarjetas lleva tu tablero se decide en su cuaderno."
          />
        </div>
        <div className="order-1 flex min-w-0 flex-col lg:order-2">
          <BloqueAdministrativo guardia={guardia} falla={Boolean(fallas.guardia)} />
        </div>
        <div className="order-3 flex min-w-0 flex-col">
          <EnConstruccion
            nombre="Indicadores"
            etiqueta="Indicadores"
            icono="grafica"
            trae={[
              "Ocupación",
              "Días estancia",
              "Espera de cama",
              "Uso de quirófano",
              "Oportunidad quirúrgica",
            ]}
            nota="Los tres primeros saldrán del censo y ya tienen especificación. Los dos últimos llegan con Quirófano."
          />
        </div>
      </div>
    </div>
  );
}

function Encabezado({ servicio, generadoEn }: { servicio: string; generadoEn: string }) {
  return (
    <header className="flex flex-col">
      {/* Teléfono: la píldora del bloque y el aviso de datos de prueba (en escritorio, en la barra). */}
      <div className="mb-1 flex min-h-9 items-center justify-between gap-2 md:hidden">
        <HuecoDePildora />
        <AvisoDatosPrueba />
      </div>
      <div className="flex flex-col md:flex-row md:flex-wrap md:items-baseline md:gap-x-3 md:px-1 md:pt-1.5">
        <h1 className="text-[1.875rem]/[2.25rem] font-bold tracking-[-0.035em] text-texto md:text-[1.625rem]/[1.9375rem] md:tracking-[-0.03em]">
          Tablero del servicio
        </h1>
        <p className="mt-1 text-[0.8125rem] font-semibold text-texto-secundario md:mt-0 md:text-[0.84375rem]">
          {servicio}
        </p>
        <p className="text-[0.875rem] text-texto-secundario md:text-[0.84375rem]">
          {fechaLarga(generadoEn)}
        </p>
      </div>
    </header>
  );
}

/** Encabezado de un bloque: mosaico, nombre y su única puerta (tintada, no rellena). */
function CabezaBloque({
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
    <div className="flex items-center gap-2.5 px-3.5 pt-3 pb-2 md:pt-2.5 md:pb-1.5">
      <IconoRecuadro
        icono={icono}
        color={color}
        className="size-[30px]! rounded-[8px]! [&_svg]:size-[17px] md:size-[26px]! md:rounded-[7px]! md:[&_svg]:size-[15px]"
      />
      <h2 className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-[1.1875rem] font-bold tracking-[-0.025em] text-texto md:text-[1.0625rem]">
        {nombre}
        {extra}
      </h2>
      {puerta ? (
        <EnlaceTransicion
          href={puerta.href}
          transicion="pestana"
          data-puerta-bloque=""
          className="boton-resorte inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-acento-suave px-3.5 text-[0.90625rem] font-semibold whitespace-nowrap text-acento md:min-h-[30px] md:px-3 md:text-[0.8125rem]"
        >
          {puerta.texto}
          <Icono nombre="chevron-derecha" tamano={13} grosor={2.6} />
        </EnlaceTransicion>
      ) : null}
    </div>
  );
}

/** Una cifra del bloque (.kv): rótulo, valor y detalle. Un cero no se pinta como número. */
function Cifra({
  clave,
  rotulo,
  valor,
  sobre,
  detalle,
  tono,
  falla,
  ancha = false,
}: {
  /** Ocupa el renglón entero (la quinta cifra, sola). */
  ancha?: boolean;
  clave: string;
  rotulo: string;
  /** null: no hay cifra que pintar (cero): se dice con palabras, en gris. */
  valor: number | null;
  /** «/30», «de 23». */
  sobre?: string;
  detalle?: ReactNode;
  /** Solo si algo pide acción: rojo (graves) o naranja (pasó de su límite, en el detalle). */
  tono?: "rojo" | "naranja";
  /** Texto cuando el valor es cero. */
  falla?: ReactNode;
}) {
  return (
    <div
      data-cifra={clave}
      className={clases("min-w-0 px-4 py-2.5 md:px-3.5 md:py-2", ancha && "col-span-2")}
    >
      <dt className="text-[0.78125rem]/[1.2] text-texto-secundario md:text-[0.75rem]">{rotulo}</dt>
      {falla ? (
        <dd className="mt-1">{falla}</dd>
      ) : valor === null ? (
        <dd className="mt-0.5 text-[1rem] font-semibold text-texto-secundario md:text-[0.9375rem]">
          {detalle}
        </dd>
      ) : (
        <>
          <dd
            className={clases(
              "mt-0.5 text-[1.3125rem]/[1.15] font-bold tracking-[-0.03em] tabular-nums md:text-[1.1875rem]",
              tono === "rojo" ? "text-rojo-texto" : "text-texto",
            )}
          >
            {valor}
            {sobre ? (
              <small className="ml-0.5 text-[0.8125rem] font-semibold tracking-normal text-texto-secundario">
                {sobre}
              </small>
            ) : null}
          </dd>
          {detalle ? (
            <dd
              className={clases(
                "mt-px line-clamp-2 text-[0.78125rem]/[1.25] md:text-[0.75rem]",
                tono === "naranja" ? "font-semibold text-naranja-texto" : "text-texto-secundario",
              )}
            >
              {detalle}
            </dd>
          ) : null}
        </>
      )}
    </div>
  );
}

function BloquePiso({
  t,
  fallas,
  valoraciones,
  ahora,
}: {
  t: DatosDelTablero;
  fallas: FallasTablero;
  valoraciones: ValoracionesTablero | null;
  ahora: Date;
}) {
  const detenidas = valoraciones?.detenidas ?? null;
  const c = t.cargaReal;
  const censables = c.camasPropias.censables;
  const barra = [
    { n: c.enPiso, color: "var(--color-sistema-azul)", texto: "en piso" },
    { n: c.prestadas, color: "var(--color-sistema-morado)", texto: "en cama prestada" },
    { n: c.enUrgencias, color: "var(--color-sistema-naranja)", texto: "en urgencias" },
    // 0410: espera cama fuera de urgencias, aparte (cuenta en la carga).
    { n: c.enRecuperacion, color: "var(--color-sistema-amarillo)", texto: "en recuperación" },
    {
      n: c.enOtroLugar,
      color: "var(--color-sistema-amarillo)",
      texto: "esperan cama en otro lugar",
    },
  ].filter((b) => b.n > 0);
  const desglose = desgloseEspera(t.espera.porLugar);
  const graves = t.graves;
  const camasGraves = graves.map((g) => g.cama ?? "espera cama");
  const porProgramar = t.porProgramar.listos + t.porProgramar.lesFalta;
  const maxCarga = Math.max(1, ...t.carga.map((x) => x.pacientes));

  const lead = fallas.censo ? (
    <FallaLectura que="la ocupación" />
  ) : c.porcentaje !== null ? (
    <>
      <p
        data-cifra="carga-real"
        className="flex flex-wrap items-baseline gap-x-1.5 text-[1.875rem]/[1] font-bold tracking-[-0.04em] text-texto tabular-nums md:text-[1.6875rem]"
      >
        {c.porcentaje} %
        <small className="text-[0.90625rem] font-semibold tracking-[-0.01em] text-texto-secundario md:text-[0.84375rem]">
          carga real
        </small>
      </p>
      {barra.length ? (
        <div
          role="img"
          aria-label={barra.map((b) => `${b.n} ${b.texto}`).join(", ")}
          className="mt-2.5 flex h-2.5 gap-0.5 overflow-hidden rounded-full md:mt-2 md:h-2"
        >
          {barra.map((b) => (
            <i
              key={b.texto}
              className="block min-w-[3px] rounded-[3px]"
              style={{ flex: b.n, background: b.color }}
            />
          ))}
        </div>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1 text-[0.8125rem] text-texto-secundario md:mt-1.5 md:text-[0.78125rem]">
        {barra.map((b) => (
          <span key={b.texto} className="inline-flex items-center gap-1.5">
            <i className="block size-[9px] rounded-[3px]" style={{ background: b.color }} />
            <b className="font-semibold text-texto tabular-nums">{b.n}</b> {b.texto}
          </span>
        ))}
      </div>
      {c.fueraSinCama ? (
        <p className="mt-1 text-[0.75rem] text-texto-secundario">
          {c.fueraSinCama} fuera de la unidad sin cama (no cuentan en la carga)
        </p>
      ) : null}
    </>
  ) : (
    <>
      <p className="text-[1.875rem]/[1] font-bold tracking-[-0.04em] text-texto tabular-nums md:text-[1.6875rem]">
        {t.ocupacion.total}
        <small className="ml-1.5 text-[0.90625rem] font-semibold tracking-[-0.01em] text-texto-secundario">
          {t.ocupacion.total === 1 ? "paciente" : "pacientes"}
        </small>
      </p>
      <p className="mt-2 text-[0.8125rem] text-texto-secundario">
        Aún no hay camas censables: la carga se calcula cuando las registres.{" "}
        <EnlaceTransicion href={RUTA_SERVICIO} className="font-semibold text-acento">
          Registrar camas
        </EnlaceTransicion>
        {t.ocupacion.total === 0 ? (
          <>
            {" · "}
            <EnlaceTransicion
              href={RUTA_INGRESAR}
              transicion="presentar"
              className="font-semibold text-acento"
            >
              Ingresar paciente
            </EnlaceTransicion>
          </>
        ) : null}
      </p>
    </>
  );

  const cifras = (
    <dl className="grid h-full grid-cols-2 shadow-[inset_0_0.5px_0_var(--color-separador)] lg:shadow-none [&>div:nth-child(even)]:shadow-[inset_0.5px_0_0_var(--color-separador)] [&>div:nth-child(n+3)]:border-t [&>div:nth-child(n+3)]:border-separador">
      {fallas.censo ? (
        <>
          <Cifra clave="camas-propias" rotulo="Camas propias" valor={null} detalle="—" />
          <Cifra clave="espera-cama" rotulo="Esperan cama" valor={null} detalle="—" />
        </>
      ) : (
        <>
          <Cifra
            clave="camas-propias"
            rotulo="Camas propias"
            valor={censables !== null ? c.camasPropias.ocupadas : null}
            sobre={censables !== null ? `/${censables}` : undefined}
            detalle={
              censables !== null && c.camasPropias.porcentaje !== null
                ? `${c.camasPropias.porcentaje} % ocupadas`
                : "Sin camas registradas"
            }
          />
          <Cifra
            clave="espera-cama"
            rotulo="Esperan cama"
            valor={t.espera.total || null}
            tono={t.espera.mucho ? "naranja" : undefined}
            detalle={
              !t.espera.total
                ? "Nadie"
                : [
                    desglose,
                    t.espera.mucho
                      ? `${t.espera.mucho} ${t.espera.mucho === 1 ? "pasa" : "pasan"} de ${t.espera.umbralHoras} h`
                      : `ninguno pasa de ${t.espera.umbralHoras} h`,
                  ]
                    .filter(Boolean)
                    .join(" · ")
            }
          />
        </>
      )}
      <Cifra
        clave="graves"
        rotulo="Graves"
        valor={graves.length || null}
        tono={graves.length ? "rojo" : undefined}
        falla={fallas.hoy ? <FallaLectura que="los graves" /> : undefined}
        detalle={
          graves.length
            ? `${camasGraves.length === 1 ? "cama" : "camas"} ${
                camasGraves.length > 2
                  ? `${camasGraves.slice(0, 2).join(", ")} y ${camasGraves.length - 2} más`
                  : unir(camasGraves)
              }`
            : "Ninguno"
        }
      />
      {fallas.censo ? (
        <Cifra clave="por-programar" rotulo="Listos para programar" valor={null} detalle="—" />
      ) : (
        <Cifra
          clave="por-programar"
          rotulo="Listos para programar"
          valor={porProgramar ? t.porProgramar.listos : null}
          sobre={porProgramar ? ` de ${porProgramar}` : undefined}
          detalle={
            porProgramar
              ? (t.porProgramar.lesFalta
                  ? `${t.porProgramar.lesFalta} ${t.porProgramar.lesFalta === 1 ? "le falta" : "les falta"} algo`
                  : "todos listos") +
                (t.porProgramar.conRecomendaciones
                  ? ` · ${t.porProgramar.conRecomendaciones} con recomendaciones`
                  : "")
              : "Nadie por programar"
          }
        />
      )}
      {/* Entrega 6: la pelota a la vista también en cifras (sin listas: eso vive en Resumen). */}
      {detenidas ? (
        <Cifra
          ancha
          clave="valoraciones-detenidas"
          rotulo="Valoraciones detenidas"
          valor={detenidas.n || null}
          detalle={
            detenidas.n
              ? detenidas.masAntiguaDesde
                ? `la más antigua ${duracionCorta(detenidas.masAntiguaDesde, ahora)}`
                : undefined
              : "Ninguna"
          }
        />
      ) : null}
    </dl>
  );

  const tratantes = fallas.censo ? (
    <FallaLectura que="la carga por tratante" className="px-4 py-2 md:px-3.5" />
  ) : (
    <>
      <p className="flex items-baseline gap-2 px-4 pt-2.5 pb-0.5 text-[0.78125rem] font-semibold text-texto-secundario md:px-3.5 md:pt-2 md:text-[0.75rem]">
        Carga por médico tratante
        {t.sinTratante ? (
          <span data-sin-tratante="" className="ml-auto font-medium">
            {t.sinTratante} sin tratante
          </span>
        ) : null}
      </p>
      {t.carga.length ? (
        <ul role="list" className="list-none px-4 pt-0.5 pb-3 pl-4 md:px-3.5 md:pb-2.5">
          {t.carga.slice(0, TRATANTES_A_LA_VISTA).map((x) => (
            <li
              key={x.id}
              className="grid grid-cols-[minmax(0,1fr)_44px_22px] items-center gap-2 py-[3px] text-[0.84375rem] md:py-0.5 md:text-[0.78125rem]"
            >
              <span className="truncate font-semibold text-texto">{x.nombre}</span>
              <span
                role="img"
                aria-label={plural(x.pacientes, "paciente", "pacientes")}
                className="h-1.5 overflow-hidden rounded-full bg-relleno"
              >
                <i
                  className="block h-full rounded-full bg-[var(--color-sistema-gris)]"
                  style={{ width: `${(x.pacientes / maxCarga) * 100}%` }}
                />
              </span>
              <span className="text-right font-bold text-texto tabular-nums">{x.pacientes}</span>
            </li>
          ))}
          {t.carga.length > TRATANTES_A_LA_VISTA ? (
            <li className="pt-0.5 text-[0.75rem] text-texto-secundario">
              y {t.carga.length - TRATANTES_A_LA_VISTA} más en el censo
            </li>
          ) : null}
        </ul>
      ) : (
        <p className="px-4 pb-3 text-[0.8125rem] text-texto-secundario md:px-3.5">
          Sin pacientes con médico tratante asignado.
        </p>
      )}
    </>
  );

  return (
    <section aria-label="Piso" data-bloque="piso" className={TARJETA}>
      <CabezaBloque
        icono="cama"
        color="azul"
        nombre="Piso"
        puerta={{ href: RUTA_RESUMEN_PISO, texto: "Resumen de piso" }}
      />
      {fallas.censo ? null : (
        <p className="-mt-1 px-3.5 pb-2 text-[0.8125rem] text-texto-secundario md:pb-1.5 md:text-[0.78125rem]">
          {plural(c.aCargo || t.ocupacion.total, "paciente a cargo", "pacientes a cargo")}
          {censables !== null ? ` · ${plural(censables, "cama censable", "camas censables")}` : ""}
        </p>
      )}
      <div className="grid grid-cols-1 shadow-[inset_0_0.5px_0_var(--color-separador)] lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)_minmax(0,0.95fr)]">
        <div className="min-w-0 px-4 pt-3 pb-3 md:px-3.5">{lead}</div>
        <div className="min-w-0 lg:shadow-[inset_0.5px_0_0_var(--color-separador)]">{cifras}</div>
        <div className="min-w-0 shadow-[inset_0_0.5px_0_var(--color-separador)] lg:shadow-[inset_0.5px_0_0_var(--color-separador)]">
          {tratantes}
        </div>
      </div>
      {/* Pendientes que se repiten (0599): cuántos no se hicieron y en qué camas. */}
      <SeriesDelTablero />
      {/* Reporte del piso (Ángel, 5 dic): la hoja para la gestión de camas y las juntas. Y los
          censos anteriores (Ángel, 6 dic; 0680): el historial del censo por año, mes y día. */}
      <div className="flex flex-col gap-2 px-4 pt-2.5 pb-3 shadow-[inset_0_0.5px_0_var(--color-separador)] md:flex-row md:justify-end md:px-3.5 md:pt-2 md:pb-2.5">
        <EnlaceTransicion
          href={RUTA_CENSOS_ANTERIORES}
          data-censos-anteriores=""
          className="boton-resorte inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full bg-relleno px-4 text-[0.9375rem] font-semibold whitespace-nowrap text-acento md:min-h-[30px] md:w-auto md:px-3 md:text-[0.8125rem]"
        >
          <Icono nombre="calendario" tamano={15} grosor={2.2} />
          Censos anteriores
        </EnlaceTransicion>
        <ImprimirReporteDelPiso />
      </div>
    </section>
  );
}

function BloqueAdministrativo({ guardia, falla }: { guardia: GuardiaEn | null; falla: boolean }) {
  const g = guardia?.actual;
  return (
    <section
      aria-label="Administrativo"
      data-bloque="administrativo"
      className={clases(TARJETA, "flex flex-1 flex-col")}
    >
      <CabezaBloque
        icono="personas"
        color="turquesa"
        nombre="Administrativo"
        puerta={{ href: RUTA_GUARDIAS, texto: "Guardias" }}
      />
      <div className="px-4 pt-1 pb-3 md:px-3.5 md:pb-2.5">
        {falla ? (
          <FallaLectura que="la guardia de hoy" />
        ) : g?.guardia ? (
          <div data-guardia-hoy={g.guardia.nombre} className="flex items-start gap-2.5">
            <span className="inline-flex size-[30px] shrink-0 items-center justify-center rounded-[9px] bg-[var(--color-sistema-indigo)] text-[0.9375rem] font-bold text-white md:size-7">
              {g.guardia.nombre.slice(0, 2)}
            </span>
            <span className="flex min-w-0 flex-col gap-0.5 text-[0.84375rem] text-texto-secundario md:text-[0.78125rem]">
              <b className="text-[0.90625rem] font-semibold text-texto md:text-[0.84375rem]">
                Guardia de hoy
              </b>
              <span>
                {g.cubren.length
                  ? g.cubren
                      .map((c) => (c.grado ? `${c.nombre} (${c.grado})` : c.nombre))
                      .join(", ")
                  : "Nadie la cubre"}
              </span>
              {g.faltan.length ? (
                <span data-faltan-guardia="">
                  <b className="font-semibold text-texto">
                    Falta{g.faltan.length === 1 ? "" : "n"}:
                  </b>{" "}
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
          <p className="text-[0.84375rem] text-texto-secundario md:text-[0.78125rem]">
            Sin rol de guardias: la guardia de hoy se ve cuando lo configures.
          </p>
        )}
      </div>
      <p className="mx-0 border-t-[1.5px] border-dashed border-texto-terciario px-4 pt-2 pb-1 text-[0.75rem] font-semibold tracking-[0.05em] text-texto-terciario uppercase md:px-3.5 md:text-[0.6875rem]">
        En construcción
      </p>
      <Renglones
        trae={[
          "Salen la próxima quincena",
          "Guardias bajo el mínimo",
          "Incapacidades prolongadas",
          "Contratos y devengo",
        ]}
      />
    </section>
  );
}

/** Renglones de lo que traerá un bloque: solo el nombre, sin cifras (una raya sobria a la derecha). */
function Renglones({ trae }: { trae: string[] }) {
  return (
    <ul role="list" className="flex list-none flex-col px-4 pb-3 pl-4 md:px-3.5 md:pb-2.5">
      {trae.map((x) => (
        <li
          key={x}
          className="flex items-center gap-2.5 border-separador py-1.5 text-[0.84375rem] text-texto-secundario not-first:border-t md:py-[5px] md:text-[0.78125rem]"
        >
          <span className="min-w-0 flex-1">{x}</span>
          <i aria-hidden="true" className="block h-2 w-[34px] shrink-0 rounded-full bg-relleno" />
        </li>
      ))}
    </ul>
  );
}

/** Bloque que aún no existe: punteado, «En construcción», con lo que traerá y sin una sola cifra. */
function EnConstruccion({
  nombre,
  etiqueta,
  icono,
  trae,
  nota,
}: {
  nombre: string;
  etiqueta: string;
  icono: NombreIcono;
  trae: string[];
  nota: string;
}) {
  return (
    <section
      aria-label={`${etiqueta}: en construcción`}
      data-bloque={nombre.toLowerCase()}
      data-en-construccion=""
      className="esquina-continua flex min-w-0 flex-1 flex-col rounded-[18px] border-[1.5px] border-dashed border-texto-terciario md:rounded-[14px]"
    >
      <div className="flex items-center gap-2.5 px-3.5 pt-3 pb-2 md:pt-2.5 md:pb-1.5">
        <IconoRecuadro
          icono={icono}
          color="gris"
          className="size-[30px]! rounded-[8px]! [&_svg]:size-[17px] md:size-[26px]! md:rounded-[7px]! md:[&_svg]:size-[15px]"
        />
        <h2 className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-[1.1875rem] font-bold tracking-[-0.025em] text-texto-secundario md:text-[1.0625rem]">
          {etiqueta}
          <span className="rounded-full bg-relleno-suave px-2 py-0.5 text-[0.75rem] font-semibold tracking-normal text-texto-secundario md:text-[0.6875rem]">
            En construcción
          </span>
        </h2>
      </div>
      <Renglones trae={trae} />
      <p className="mt-auto px-4 pb-3 text-[0.78125rem] text-texto-secundario md:px-3.5 md:pb-2.5 md:text-[0.75rem]">
        {nota}
      </p>
    </section>
  );
}

function cuandos(accesos: DatosAvisos, ahora: Date): Record<string, string> {
  const r: Record<string, string> = {};
  for (const a of [...accesos.avisos, ...accesos.completas, ...accesos.otros])
    r[a.id] = cuandoCorto(a.creado, ahora);
  for (const p of accesos.pinesSinAviso) r[`pin-${p.personaId}`] = `hasta las ${hora(p.hasta)}`;
  return r;
}

function unir(xs: string[]): string {
  return xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`;
}
