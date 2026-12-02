import { clases, EnlaceTransicion, Icono, IconoRecuadro, PildoraDelMarco } from "@/componentes/ui";
import { ETIQUETA_GRUPO, tiempoEsperaDe } from "@/lib/dominio/censo";
import {
  cuandoCorto,
  estadoDeLaEntrega,
  textoEntregasNoHechas,
  type EntregasNoHechasMes,
  type Tablero as DatosDelTablero,
} from "@/lib/dominio/tablero";
import { fechaLarga, hora, ICONO_GRUPO, plural } from "../_piso/formato";
import { AvisosAcceso } from "./_componentes/AvisosAcceso";
import {
  RenglonTelefonoAntiguos,
  TarjetaPendientesAntiguos,
} from "./_componentes/PendientesAntiguos";
import { Cifra, Ir, Mosaico, Renglon, TarjetaTablero } from "./_componentes/piezas-tablero";
import { ProgramacionTelefono, TarjetaProgramacion } from "./_componentes/Programacion";
import type { PendientesAntiguos, Programacion } from "@/lib/dominio/censo";
import type { AvisosAcceso as DatosAvisos } from "./datos";
import type { GuardiaEn } from "@/lib/datos/guardias";
import type { FallasTablero } from "./datos-tablero";
import { FallaLectura } from "./_componentes/FallaLectura";
import { LineaEntrega } from "../_piso/LineaEntrega";
import { LineaGuardia } from "../_piso/LineaGuardia";
import { SoloEnVentanaEntrega } from "@/componentes/navegacion/SoloEnVentanaEntrega";
import { ventanaDeEntrega, type VentanaEntrega } from "@/lib/dominio/entrega";

/**
 * La ventana del acceso a la entrega (05:00 a la hora de corte, ronda del 2 dic, punto 3) con la
 * guardia ya leída; sin rotación, `undefined`: el acceso la pide. El historial de la tarjeta
 * (última, anterior, «No se entregó» del mes) se ve siempre; solo el enlace depende de la hora.
 */
const ventanaDe = (g: GuardiaEn | null | undefined): VentanaEntrega | null | undefined =>
  g ? ventanaDeEntrega(g.relevo.corte, g.entrega?.limite, g.entrega?.inicio) : undefined;

const RUTA_HOY = "/hoy";
const RUTA_CENSO = "/censo";
const RUTA_ENTREGA = "/hoy/entrega";
const RUTA_INGRESAR = "/censo/ingresar";
const RUTA_ACCESOS = "/jefatura/accesos";
const RUTA_SERVICIO = "/jefatura/servicio";

interface Props {
  servicio: string;
  generadoEn: string;
  tablero: DatosDelTablero;
  accesos: DatosAvisos;
  /** Pendientes más antiguos del servicio (0142); null si no se pudieron leer. */
  antiguos: PendientesAntiguos | null;
  /** Listos para programar y programación condicionada (0156); null si no se pudo leer. */
  programacion: Programacion | null;
  /** Guardia de hoy (rol de guardias, 0174); null si no hay rotación. */
  guardia?: GuardiaEn | null;
  /** Lecturas que fallaron: su tarjeta dice «No se pudo leer» con «Reintentar». */
  fallas?: FallasTablero;
  /** Entregas «No se entregó» del mes por guardia (0222); null o sin ninguna: no se muestra. */
  noHechas?: EntregasNoHechasMes | null;
}

const SIN_FALLAS: FallasTablero = { censo: false, hoy: false, entregas: false };

/**
 * Tablero del servicio: inicio del jefe (maqueta navegacion-bloques.html, escena 1). Protagonista,
 * ocupación y graves; luego pendientes del piso, la programación (listos para programar y
 * programación condicionada, 0156, arriba de la columna central: el lugar de "Cirugías de hoy"),
 * última entrega de guardia, pendientes más antiguos
 * (en el lugar de "Cirugías de hoy", oculta), carga por tratante y avisos de acceso. Cada tarjeta lleva a su destino. "Cirugías de hoy" se oculta hasta que exista
 * el bloque de Quirófano. En el teléfono, la versión compacta de la maqueta.
 */
export function Tablero(props: Props) {
  return (
    <>
      <div className="hidden md:block">
        <Escritorio {...props} />
      </div>
      <div className="md:hidden">
        <Telefono {...props} />
      </div>
    </>
  );
}

function textoOcupacion(t: DatosDelTablero) {
  const o = t.ocupacion;
  return o.censables === null
    ? null
    : Math.min(100, Math.round((o.ocupadas / Math.max(1, o.censables)) * 100));
}

function Sobreocupacion({ t }: { t: DatosDelTablero }) {
  const s = t.ocupacion.sobreocupacion;
  return s > 0 ? (
    <span data-aviso="sobreocupacion">
      Sobreocupación: <b className="font-bold text-naranja-texto tabular-nums">+{s} %</b>
    </span>
  ) : (
    <span>
      Sobreocupación: <b className="font-bold text-texto">ninguna</b>
    </span>
  );
}

function Hechos({ t, compacto = false }: { t: DatosDelTablero; compacto?: boolean }) {
  const o = t.ocupacion;
  return (
    <div
      className={clases(
        "flex flex-wrap gap-x-[18px] gap-y-1 text-texto-secundario",
        compacto ? "text-[0.8125rem]" : "text-[0.875rem]",
      )}
    >
      {o.censables !== null && !compacto ? <Sobreocupacion t={t} /> : null}
      <span data-aviso="espera-cama">
        <b className="font-bold text-texto tabular-nums">{o.enEspera}</b> en espera
        {compacto ? "" : " de cama"}
        {/* 0193: cuántos pasan del umbral del jefe y el más antiguo (dónde y cuánto lleva). */}
        {t.espera.mucho > 0 ? (
          <span className="font-semibold text-naranja-texto">
            {" "}
            · {t.espera.mucho} más de {t.espera.umbralHoras} h
          </span>
        ) : null}
        {t.espera.masAntiguo && !compacto ? (
          <span suppressHydrationWarning>
            {" "}
            · el más antiguo {/* Enlaza a su ficha (decisión del dueño, 1 dic). */}
            <EnlaceTransicion
              href={`/censo?paciente=${t.espera.masAntiguo.estanciaId}`}
              transicion="avanzar"
              data-espera-mas-antiguo=""
              className="font-medium text-acento [@media(hover:hover)]:hover:underline"
            >
              {t.espera.masAntiguo.nombre}
            </EnlaceTransicion>{" "}
            ({t.espera.masAntiguo.lugar}, {tiempoEsperaDe(t.espera.masAntiguo)})
          </span>
        ) : null}
      </span>
      <span>
        <b className="font-bold text-texto tabular-nums">{o.enOtroServicio}</b> en otro servicio
      </span>
      {t.relojCadera.corriendo > 0 ? (
        // Reloj de cadera (decisión del dueño, 1 dic): cuántos lo tienen corriendo y cuántos
        // pasaron de la meta (48 h de fábrica).
        <span data-aviso="reloj-cadera">
          <b className="font-bold text-texto tabular-nums">{t.relojCadera.corriendo}</b>{" "}
          {t.relojCadera.corriendo === 1 ? "cadera con reloj" : "caderas con reloj"}
          {t.relojCadera.pasados > 0 ? (
            <span className="font-semibold text-naranja-texto">
              {" "}
              · {t.relojCadera.pasados} {t.relojCadera.pasados === 1 ? "pasada" : "pasadas"} de{" "}
              {t.relojCadera.horasRojo ?? 48} h
            </span>
          ) : null}
        </span>
      ) : null}
      {t.fuera.total > 0 ? (
        // Solo cuántos (y cuántos sin cama: su cama se liberó) y, si alguno pasa del umbral, cuál.
        <span data-aviso="fuera">
          <b className="font-bold text-texto tabular-nums">{t.fuera.total}</b> fuera de la unidad
          {t.fuera.sinCama > 0 ? (
            <span data-fuera-sin-cama="">
              {" · "}
              <b className="font-bold text-texto tabular-nums">{t.fuera.sinCama}</b> sin cama
            </span>
          ) : null}
          {t.fuera.mucho.length ? (
            <span className="font-semibold text-naranja-texto">
              {" "}
              · {t.fuera.mucho.length} más de {t.fuera.umbralHoras} h (
              {t.fuera.mucho.map((m) => m.cama ?? m.nombre).join(", ")})
            </span>
          ) : null}
        </span>
      ) : null}
      {t.cargaReal.porcentaje !== null ? (
        // Carga real: a cargo ÷ camas censables (puede pasar de 100 %), con su desglose sobrio
        // (en el teléfono, solo la cifra: los dos números caben en una línea).
        <span data-carga-real="">
          Carga real{compacto ? " " : ": "}
          <b
            className={clases(
              "font-bold tabular-nums",
              t.cargaReal.porcentaje > 100 ? "text-naranja-texto" : "text-texto",
            )}
          >
            {t.cargaReal.porcentaje} %
          </b>
          {compacto ? null : (
            <>
              {" "}
              · {t.cargaReal.enPiso} en piso · {t.cargaReal.prestadas} prestadas ·{" "}
              {t.cargaReal.enUrgencias} en urgencias
              {t.cargaReal.fueraSinCama
                ? ` · ${t.cargaReal.fueraSinCama} fuera sin cama (no cuenta)`
                : ""}
            </>
          )}
        </span>
      ) : null}
      {t.cargaReal.camasPropias.porcentaje !== null ? (
        <span data-camas-propias="">
          {compacto ? "Camas propias " : "Camas propias ocupadas: "}
          <b className="font-bold text-texto tabular-nums">
            {t.cargaReal.camasPropias.porcentaje} %
          </b>
          {compacto
            ? null
            : ` (${t.cargaReal.camasPropias.ocupadas} de ${t.cargaReal.camasPropias.censables})`}
        </span>
      ) : null}
      {o.censables !== null && compacto ? (
        o.sobreocupacion > 0 ? (
          <span data-aviso="sobreocupacion" className="font-semibold text-naranja-texto">
            Sobreocupación +{o.sobreocupacion} %
          </span>
        ) : (
          <span>sin sobreocupación</span>
        )
      ) : null}
    </div>
  );
}

function CifraGrande({
  n,
  sufijo,
  rojo = false,
  compacta = false,
  hidden,
}: {
  n: number;
  sufijo?: string;
  rojo?: boolean;
  compacta?: boolean;
  hidden?: boolean;
}) {
  return (
    <p
      hidden={hidden}
      className={clases(
        "mt-1 font-bold tracking-[-0.04em] tabular-nums",
        compacta ? "text-[2.375rem]/[2.625rem]" : "text-[2.875rem]/[3.125rem]",
        rojo ? "text-rojo-texto" : "text-texto",
      )}
    >
      {n}
      {sufijo ? (
        <small className="ml-1 text-[1.0625rem] font-semibold tracking-[-0.015em] text-texto-secundario">
          {sufijo}
        </small>
      ) : null}
    </p>
  );
}

function Rotulo({ icono, children }: { icono: "cama" | "atencion"; children: string }) {
  return (
    <span className="flex items-center gap-1.5 text-[0.78125rem] font-semibold text-texto-secundario">
      <Icono nombre={icono} tamano={15} />
      {children}
    </span>
  );
}

function Escritorio({
  servicio,
  generadoEn,
  tablero: t,
  accesos,
  antiguos,
  programacion,
  guardia,
  fallas = SIN_FALLAS,
  noHechas,
}: Props) {
  const pct = textoOcupacion(t);
  const cuentaMes = textoEntregasNoHechas(noHechas);
  const ahora = new Date(generadoEn);
  const maxCarga = Math.max(1, ...t.carga.map((c) => c.pacientes));
  const cuando = cuandos(accesos, ahora);
  const [ultima, anterior] = t.entregas;
  return (
    <div className="px-3 pt-1.5 pr-[18px] pb-6">
      {/* Encabezado de vista (.vh) */}
      <header className="px-1.5 pt-1.5 pb-3">
        <p className="mb-0.5 text-[0.78125rem] font-semibold text-texto-secundario">{servicio}</p>
        <h1 className="text-[1.625rem]/[1.9375rem] font-bold tracking-[-0.03em] text-texto">
          Tablero del servicio
        </h1>
        <p className="mt-0.5 text-[0.84375rem] text-texto-secundario">
          {fechaLarga(generadoEn)}
          {fallas.censo
            ? ""
            : ` · ${plural(t.ocupacion.total, "paciente", "pacientes")} en el servicio`}
        </p>
        <LineaGuardia guardia={guardia ?? null} className="mt-1.5" />
        <LineaEntrega guardia={guardia ?? null} ahora={generadoEn} className="mt-1" />
      </header>

      {/* Protagonista: ocupación y graves (.hero) */}
      <section
        aria-label="Ocupación y graves"
        className="esquina-continua grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] rounded-[22px] bg-superficie shadow-[0_0_0_0.5px_var(--linea-tarjeta),0_8px_24px_-14px_rgb(0_0_0/0.14)] dark:shadow-[0_0_0_0.5px_var(--linea-tarjeta),0_8px_24px_-14px_rgb(0_0_0/0.55)]"
      >
        <div className="min-w-0 px-[18px] pt-4 pb-3.5" data-tarjeta="ocupacion">
          <Rotulo icono="cama">Ocupación</Rotulo>
          {fallas.censo ? (
            <FallaLectura que="la ocupación" className="mt-2" />
          ) : t.ocupacion.censables !== null ? (
            <>
              <CifraGrande
                n={t.ocupacion.ocupadas}
                sufijo={`/ ${t.ocupacion.censables} camas censables`}
              />
              <div
                role="img"
                aria-label={`${t.ocupacion.porcentaje !== null ? Math.round(t.ocupacion.porcentaje) : pct} % de camas censables ocupadas`}
                className="mt-2 mb-2.5 h-1.5 max-w-[420px] overflow-hidden rounded-[9px] bg-relleno"
              >
                <i
                  className={clases(
                    "block h-full rounded-[9px]",
                    t.ocupacion.sobreocupacion > 0 ? "bg-sistema-naranja" : "bg-sistema-verde",
                  )}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <Hechos t={t} />
            </>
          ) : (
            <>
              <CifraGrande
                n={t.ocupacion.ocupadas}
                sufijo={t.ocupacion.ocupadas === 1 ? "paciente" : "pacientes"}
              />
              <p className="mt-2 mb-2.5 text-[0.875rem] text-texto-secundario">
                Aún no hay camas censables: la ocupación se calcula cuando las registres.
              </p>
              <div className="flex flex-wrap items-center gap-x-[18px] gap-y-1">
                <Ir href={RUTA_SERVICIO}>Registrar camas</Ir>
                {t.ocupacion.total === 0 ? (
                  <Ir href={RUTA_INGRESAR} transicion="presentar">
                    Ingresar paciente
                  </Ir>
                ) : null}
              </div>
            </>
          )}
        </div>
        <div
          className="min-w-0 px-[18px] pt-4 pb-3.5 shadow-[inset_0.5px_0_0_var(--color-separador)]"
          data-tarjeta="graves"
        >
          <Rotulo icono="atencion">Graves</Rotulo>
          {fallas.hoy ? null : <CifraGrande n={t.graves.length} rojo={t.graves.length > 0} />}
          {fallas.hoy ? (
            <FallaLectura que="los graves" className="mt-2" />
          ) : t.graves.length ? (
            <ul className="mt-1.5 flex list-none flex-col gap-[3px] pl-0 text-[0.875rem]">
              {t.graves.slice(0, 5).map((g) => (
                <li key={g.estanciaId} className="truncate">
                  <span className="mr-1.5 text-texto-secundario tabular-nums">
                    {g.cama ?? "Sin cama"}
                  </span>
                  {g.nombre}
                </li>
              ))}
              {t.graves.length > 5 ? (
                <li className="text-texto-secundario">y {t.graves.length - 5} más</li>
              ) : null}
            </ul>
          ) : (
            <p className="mt-1.5 text-[0.875rem] text-texto-secundario">Ningún paciente grave.</p>
          )}
          <div className="mt-2 flex justify-end">
            <Ir href={RUTA_HOY}>Ver en Hoy en el piso</Ir>
          </div>
        </div>
      </section>

      <div className="mt-3.5 grid grid-cols-1 items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3.5">
          <TarjetaTablero
            titulo="Pendientes del piso"
            aparte="por tipo"
            ir={
              <Ir href={RUTA_HOY} etiqueta="Pendientes en Hoy en el piso">
                Piso
              </Ir>
            }
          >
            {fallas.hoy ? (
              <FallaLectura que="los pendientes del piso" className="px-3.5 pb-2" />
            ) : null}
            <ul role="list" hidden={fallas.hoy} className="list-none pl-0">
              {t.pendientes.map((p) => {
                const ig = ICONO_GRUPO[p.grupo];
                const cero = p.conteo === 0;
                return (
                  <Renglon
                    key={p.grupo}
                    atenuado={cero}
                    inicio={<Mosaico icono={ig.icono} color={cero ? "gris" : ig.color} />}
                    titulo={ETIQUETA_GRUPO[p.grupo]}
                    fin={<Cifra n={p.conteo} atenuado={cero} />}
                  />
                );
              })}
            </ul>
          </TarjetaTablero>
        </div>

        <div className="flex min-w-0 flex-col gap-3.5">
          {/* En el lugar de "Cirugías de hoy" de la maqueta (oculta hasta que exista Quirófano). */}
          {programacion ? <TarjetaProgramacion programacion={programacion} /> : null}
          <TarjetaTablero
            titulo="Entrega de guardia"
            relleno={false}
            ir={
              <SoloEnVentanaEntrega ventana={ventanaDe(guardia)} ahora={generadoEn}>
                <Ir
                  href={RUTA_ENTREGA}
                  transicion="presentar"
                  etiqueta="Ir a la entrega de guardia"
                >
                  Piso
                </Ir>
              </SoloEnVentanaEntrega>
            }
          >
            <div className="px-3.5 pb-3 text-[0.875rem]">
              {fallas.entregas ? (
                <FallaLectura que="la entrega de guardia" />
              ) : ultima ? (
                <>
                  <span className="text-[0.78125rem] font-semibold text-texto-secundario">
                    Última · {cuandoCorto(ultima.en, ahora)}
                  </span>
                  <p
                    data-ultima-entrega=""
                    className="mt-0.5 mb-1 flex flex-wrap items-center gap-1.5 text-[0.9375rem] font-semibold text-texto"
                  >
                    {ultima.de}
                    <Icono
                      nombre="chevron-derecha"
                      tamano={15}
                      titulo="entregó a"
                      className="text-texto-secundario"
                    />
                    {ultima.a}
                  </p>
                  <p className="text-[0.8125rem] text-texto-secundario">
                    {plural(ultima.pacientes, "paciente", "pacientes")}
                    {ultima.secciones
                      ? ` en ${plural(ultima.secciones, "sección", "secciones")}`
                      : ""}{" "}
                    · cerrada{ultima.cerroQuienRecibe ? " por quien recibía" : ""}
                  </p>
                  {/* «Recibido» de la guardia que entra (0330): quién y a qué hora, o «Sin acuse». */}
                  <p
                    data-acuse-entrega={ultima.recibida ? "recibida" : "sin-acuse"}
                    className={`mt-0.5 flex items-center gap-1.5 text-[0.8125rem] ${
                      ultima.recibida ? "text-verde-texto" : "text-texto-secundario"
                    }`}
                  >
                    <Icono
                      nombre={ultima.recibida ? "cheque" : "reloj"}
                      tamano={13}
                      grosor={2.4}
                      className="shrink-0"
                    />
                    {ultima.acuse}
                  </p>
                  {anterior ? (
                    <p className="mt-1.5 pt-1.5 text-[0.8125rem] text-texto-secundario shadow-[inset_0_0.5px_0_var(--color-separador)]">
                      Anterior: {cuandoCorto(anterior.en, ahora)} · {anterior.de} → {anterior.a} ·{" "}
                      {anterior.recibida ? "recibida" : "sin acuse"}
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="text-[0.8125rem] text-texto-secundario">
                  Aún no se ha entregado ninguna guardia en este servicio.
                </p>
              )}
              {cuentaMes && !fallas.entregas ? (
                <p
                  data-entregas-no-hechas=""
                  className="mt-1.5 flex items-start gap-1.5 pt-1.5 text-[0.8125rem] text-texto-secundario shadow-[inset_0_0.5px_0_var(--color-separador)]"
                >
                  <Icono
                    nombre="atencion"
                    tamano={14}
                    grosor={2.2}
                    className="mt-0.5 shrink-0 text-naranja-texto"
                  />
                  {cuentaMes}
                </p>
              ) : null}
            </div>
          </TarjetaTablero>
          {antiguos ? <TarjetaPendientesAntiguos antiguos={antiguos} /> : null}
        </div>

        <div className="flex min-w-0 flex-col gap-3.5">
          <TarjetaTablero
            titulo="Carga por tratante"
            ir={
              <Ir href={RUTA_CENSO} etiqueta="Ver en el censo">
                Censo
              </Ir>
            }
          >
            {fallas.censo ? (
              <FallaLectura que="la carga por tratante" className="px-3.5 pb-2" />
            ) : t.carga.length ? (
              <ul role="list" className="list-none pl-0">
                {t.carga.map((c) => (
                  <li
                    key={c.id}
                    className="grid grid-cols-[118px_minmax(0,1fr)_26px] items-center gap-2.5 px-3.5 py-[5px] text-[0.84375rem]"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-texto">{c.nombre}</span>
                      <small className="block text-[0.71875rem] text-texto-secundario">
                        {c.graves ? plural(c.graves, "grave", "graves") : "sin graves"}
                      </small>
                    </span>
                    <span
                      role="img"
                      aria-label={plural(c.pacientes, "paciente", "pacientes")}
                      className="h-2 overflow-hidden rounded-[9px] bg-relleno"
                    >
                      <i
                        className="block h-full rounded-[9px] bg-barra-carga"
                        style={{ width: `${(c.pacientes / maxCarga) * 100}%` }}
                      />
                    </span>
                    <span className="text-right font-bold text-texto tabular-nums">
                      {c.pacientes}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-3.5 pb-2 text-[0.8125rem] text-texto-secundario">
                Sin pacientes con médico tratante asignado.
              </p>
            )}
            {t.sinTratante && !fallas.censo ? (
              <p className="px-3.5 pt-1 pb-1.5 text-[0.75rem] text-texto-secundario">
                {plural(t.sinTratante, "paciente", "pacientes")} sin tratante.
              </p>
            ) : null}
          </TarjetaTablero>

          <TarjetaTablero
            titulo="Avisos de acceso"
            ir={
              <Ir href={RUTA_ACCESOS} etiqueta="Accesos en Configuración">
                Configuración
              </Ir>
            }
          >
            {accesos.total ? (
              <AvisosAcceso avisos={accesos.avisos} pines={accesos.pinesSinAviso} cuando={cuando} />
            ) : (
              <p className="px-3.5 pb-2 text-[0.8125rem] text-texto-secundario">
                Sin avisos: nadie con PIN bloqueado ni dispositivos nuevos por revisar.
              </p>
            )}
          </TarjetaTablero>

          <AltasRecientes accesos={accesos} cuando={cuando} />
        </div>
      </div>
    </div>
  );
}

/**
 * Avisos de alta de un paciente (0083, pedido de Ángel el 30-nov): son del servicio, no de acceso.
 * Viven aquí, en el tablero, con su «Listo»; no en Configuración → Accesos (punto 33 del 2-dic)
 * ni en el número del engrane. Sin altas sin leer, no se pinta nada.
 */
function AltasRecientes({
  accesos,
  cuando,
}: {
  accesos: DatosAvisos;
  cuando: Record<string, string>;
}) {
  if (!accesos.otros.length) return null;
  return (
    <TarjetaTablero
      titulo="Altas recientes"
      aparte={String(accesos.otros.length)}
      ir={
        <Ir href={RUTA_CENSO} etiqueta="Ver el censo">
          Censo
        </Ir>
      }
    >
      <AvisosAcceso avisos={accesos.otros} pines={[]} cuando={cuando} />
    </TarjetaTablero>
  );
}

function cuandos(accesos: DatosAvisos, ahora: Date): Record<string, string> {
  const r: Record<string, string> = {};
  for (const a of [...accesos.avisos, ...accesos.otros]) r[a.id] = cuandoCorto(a.creado, ahora);
  for (const p of accesos.pinesSinAviso) r[`pin-${p.personaId}`] = `hasta las ${hora(p.hasta)}`;
  return r;
}

function Telefono({
  generadoEn,
  tablero: t,
  accesos,
  antiguos,
  programacion,
  guardia,
  fallas = SIN_FALLAS,
  noHechas,
}: Props) {
  const ahora = new Date(generadoEn);
  const [ultima] = t.entregas;
  const cuentaMes = textoEntregasNoHechas(noHechas);
  const deHoy = estadoDeLaEntrega(guardia?.entrega, ahora);
  // «Recibido» (0330) de la entrega que se muestra: la de hoy si ya se cerró o, sin relevo, la última.
  const acuseTelefono =
    ultima && !fallas.entregas && (deHoy ? deHoy.cerrada : true) ? (
      <small
        data-acuse-entrega={ultima.recibida ? "recibida" : "sin-acuse"}
        className="block truncate text-[0.75rem] text-texto-secundario"
      >
        {ultima.acuse}
      </small>
    ) : null;
  const resumenAvisos = [
    accesos.dispositivosNuevos
      ? plural(accesos.dispositivosNuevos, "dispositivo nuevo", "dispositivos nuevos")
      : null,
    accesos.pinesBloqueados
      ? plural(accesos.pinesBloqueados, "PIN bloqueado", "PIN bloqueados")
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const fila =
    "flex min-h-11 w-full items-center gap-2.5 px-3.5 py-[5px] text-[0.9375rem] text-texto active:bg-relleno";
  return (
    <div className="px-3.5 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-4">
      <div className="mb-1 flex min-h-9 items-center justify-between gap-2">
        <PildoraDelMarco />
      </div>
      <p className="mx-0.5 text-[0.75rem] font-semibold text-texto-secundario">
        {fechaLarga(generadoEn)}
      </p>
      <h1 className="mx-0.5 mt-1 mb-2.5 text-[1.75rem]/[2.0625rem] font-bold tracking-[-0.03em] text-texto">
        Tablero
      </h1>
      <LineaGuardia guardia={guardia ?? null} className="mx-0.5 mb-1" />
      <LineaEntrega guardia={guardia ?? null} ahora={generadoEn} className="mx-0.5 mb-2.5" />

      <section
        aria-label="Ocupación"
        className="esquina-continua mb-2.5 rounded-[18px] bg-superficie px-3.5 py-3 shadow-tarjeta"
      >
        <Rotulo icono="cama">Ocupación</Rotulo>
        {fallas.censo ? <FallaLectura que="la ocupación" className="mt-2" /> : null}
        <CifraGrande
          hidden={fallas.censo}
          compacta
          n={t.ocupacion.ocupadas}
          sufijo={
            t.ocupacion.censables !== null
              ? `/ ${t.ocupacion.censables} camas`
              : t.ocupacion.ocupadas === 1
                ? "paciente"
                : "pacientes"
          }
        />
        {fallas.censo ? null : t.ocupacion.censables !== null ? (
          <Hechos t={t} compacto />
        ) : (
          <p className="text-[0.8125rem] text-texto-secundario">Aún no hay camas censables.</p>
        )}
      </section>

      {fallas.hoy ? (
        <section
          aria-label="Graves"
          className="esquina-continua mb-2.5 rounded-[18px] bg-superficie px-3.5 py-3 shadow-tarjeta"
        >
          <Rotulo icono="atencion">Graves</Rotulo>
          <FallaLectura que="los graves ni los pendientes" className="mt-2" />
        </section>
      ) : null}
      <EnlaceTransicion
        href={RUTA_HOY}
        transicion="pestana"
        hidden={fallas.hoy}
        className="esquina-continua mb-2.5 flex w-full items-center gap-3 rounded-[18px] bg-superficie px-3.5 py-3 shadow-tarjeta active:bg-relleno"
      >
        <IconoRecuadro
          icono="atencion"
          color="rojo"
          className="size-[26px]! rounded-[7px]! [&_svg]:size-[15px]"
        />
        <span className="min-w-0 flex-1">
          <span className="block text-[0.9375rem] text-texto">Graves</span>
          <small className="block truncate text-[0.78125rem] text-texto-secundario">
            {t.graves.length
              ? t.graves.map((g) => g.cama ?? g.nombre).join(" · ")
              : "Ningún paciente grave"}
          </small>
        </span>
        <span
          className={clases(
            "text-[2rem]/[2.125rem] font-bold tabular-nums",
            t.graves.length ? "text-rojo-texto" : "text-texto",
          )}
        >
          {t.graves.length}
        </span>
      </EnlaceTransicion>

      {programacion ? <ProgramacionTelefono programacion={programacion} /> : null}

      <ul
        role="list"
        aria-label="Del servicio"
        className="esquina-continua mb-3 list-none overflow-hidden rounded-[18px] bg-superficie pl-0 shadow-tarjeta [--sangria:48px]"
      >
        <li className="renglon-tablero relative">
          <EnlaceTransicion href={RUTA_HOY} transicion="pestana" className={fila}>
            <Mosaico icono="actividad" color="azul" />
            <span className="min-w-0 flex-1">
              <span className="block">Pendientes del piso</span>
              <small className="block truncate text-[0.75rem] text-texto-secundario">
                {fallas.hoy
                  ? "No se pudo leer"
                  : t.pendientesAbiertos
                    ? `${t.pendientesAbiertos} por resolver`
                    : "Nada pendiente"}
              </small>
            </span>
            <Icono nombre="chevron-derecha" tamano={15} className="text-texto-cuaternario" />
          </EnlaceTransicion>
        </li>
        {antiguos ? <RenglonTelefonoAntiguos antiguos={antiguos} clase={fila} /> : null}
        <li className="renglon-tablero relative">
          <SoloEnVentanaEntrega
            ventana={ventanaDe(guardia)}
            ahora={generadoEn}
            fuera={
              <div data-entrega-sin-enlace="" className={fila}>
                <Mosaico icono="portapapeles" color="indigo" />
                <span className="min-w-0 flex-1">
                  <span className="block">Entrega de guardia</span>
                  <small className="block truncate text-[0.75rem] text-texto-secundario">
                    {fallas.entregas && !deHoy
                      ? "No se pudo leer"
                      : deHoy
                        ? deHoy.noSeEntrego
                          ? deHoy.texto
                          : `${deHoy.cerrada ? "Cerrada" : "Pendiente"} · ${deHoy.cerrada ? deHoy.texto : `la cierra la Guardia ${deHoy.laCierra}`}`
                        : ultima
                          ? `${cuandoCorto(ultima.en, ahora)} · ${ultima.de} → ${ultima.a}`
                          : "Aún sin entregas"}
                  </small>
                  {acuseTelefono}
                  {cuentaMes ? (
                    <small
                      data-entregas-no-hechas=""
                      className="block truncate text-[0.75rem] text-texto-secundario"
                    >
                      {cuentaMes}
                    </small>
                  ) : null}
                </span>
              </div>
            }
          >
            <EnlaceTransicion href={RUTA_ENTREGA} transicion="presentar" className={fila}>
              <Mosaico icono="portapapeles" color="indigo" />
              <span className="min-w-0 flex-1">
                <span className="block">Entrega de guardia</span>
                <small className="block truncate text-[0.75rem] text-texto-secundario">
                  {fallas.entregas && !deHoy
                    ? "No se pudo leer"
                    : deHoy
                      ? deHoy.noSeEntrego
                        ? deHoy.texto
                        : `${deHoy.cerrada ? "Cerrada" : "Pendiente"} · ${deHoy.cerrada ? deHoy.texto : `la cierra la Guardia ${deHoy.laCierra}`}`
                      : ultima
                        ? `${cuandoCorto(ultima.en, ahora)} · ${ultima.de} → ${ultima.a}`
                        : "Aún sin entregas"}
                </small>
                {acuseTelefono}
                {cuentaMes ? (
                  <small
                    data-entregas-no-hechas=""
                    className="block truncate text-[0.75rem] text-texto-secundario"
                  >
                    {cuentaMes}
                  </small>
                ) : null}
              </span>
              <Icono nombre="chevron-derecha" tamano={15} className="text-texto-cuaternario" />
            </EnlaceTransicion>
          </SoloEnVentanaEntrega>
        </li>
        <li className="renglon-tablero relative">
          <EnlaceTransicion href={RUTA_ACCESOS} transicion="avanzar" className={fila}>
            <Mosaico icono="candado" color={accesos.total ? "naranja" : "gris"} />
            <span className="min-w-0 flex-1">
              <span className="block">Avisos de acceso</span>
              <small className="block truncate text-[0.75rem] text-texto-secundario">
                {resumenAvisos ||
                  (accesos.total ? plural(accesos.total, "aviso", "avisos") : "Sin avisos")}
              </small>
            </span>
            <Icono nombre="chevron-derecha" tamano={15} className="text-texto-cuaternario" />
          </EnlaceTransicion>
        </li>
      </ul>
      <AltasRecientes accesos={accesos} cuando={cuandos(accesos, ahora)} />
    </div>
  );
}
