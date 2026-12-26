/**
 * Entradas al pase de visita desde Resumen de piso (propuesta §2.7, §2.8; maqueta, pantalla 3):
 * el botón de la barra, la tarjeta «Pase de visita · sin terminar · Continuar en la 305» (solo si
 * hoy empezó y le faltan; desaparece al día siguiente porque sale de los vistos de hoy) y, para el
 * jefe, la línea «Pase de hoy» en «Cómo va la guardia». Se arman en el servidor con la lectura
 * del pase; Resumen de piso solo las coloca.
 */
import { EnlaceTransicion, Icono } from "@/componentes/ui";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import {
  cifrasPaseGuardia,
  ordenPase,
  type LecturaPase,
  type ResumenPase,
} from "@/lib/dominio/pase/pase";
import { RUTA_PASE_VISITA, RUTA_PENDIENTES_DE_HOY } from "@/lib/navegacion/bloques";
import { hora, plural } from "../../_piso/formato";

/** Botón «Pase de visita» de la barra de Resumen de piso. */
export function EnlacePase() {
  return (
    <EnlaceTransicion
      data-acceso-pase=""
      href={RUTA_PASE_VISITA}
      transicion="presentar"
      className="vidrio vidrio-barra boton-resorte texto-sobre-vidrio relative inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 max-[359px]:px-2.5 text-subencabezado font-semibold text-acento after:absolute after:-inset-1 after:content-['']"
    >
      <Icono nombre="estetoscopio" tamano={16} grosor={2.2} className="max-[359px]:hidden" />
      <span className="whitespace-nowrap">
        {/* «de visita» solo con anchura de sobra: a 1280 con la barra lateral, el buscador y
            «Entrega de guardia», el nombre completo empujaría la barra fuera de la pantalla. */}
        Pase<span className="hidden 2xl:inline"> de visita</span>
      </span>
    </EnlaceTransicion>
  );
}

/**
 * «Pendientes de hoy» junto al pase en la barra de Resumen de piso: un toque a la hoja de lo que
 * salió hoy (docs/especificacion/origen/pendientes-de-hoy.md).
 */
export function EnlacePendientesDeHoy() {
  return (
    <EnlaceTransicion
      data-acceso-pendientes-de-hoy=""
      href={RUTA_PENDIENTES_DE_HOY}
      transicion="presentar"
      aria-label="Pendientes"
      title="Pendientes"
      className="vidrio vidrio-barra boton-resorte texto-sobre-vidrio relative inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-full px-2.5 text-subencabezado font-semibold text-acento after:absolute after:-inset-1 after:content-[''] 2xl:px-3.5"
    >
      <Icono nombre="lista" tamano={16} grosor={2.2} />
      {/* Solo el ícono salvo con anchura de sobra: con «Pase», la entrega y el buscador, la barra
          no cabe a 390 ni a 1280 con el nombre completo. */}
      <span className="hidden whitespace-nowrap 2xl:inline">Pendientes</span>
    </EnlaceTransicion>
  );
}

/** «Pase de visita · sin terminar»: dónde se retoma. null si no hay nada que continuar. */
export function ContinuarPase({
  resumen,
  lectura,
}: {
  resumen: ResumenPase;
  lectura: Pick<LecturaPase, "mi_inicio" | "agregados">;
}) {
  const r = resumen.retomar;
  if (!resumen.empezado || !r) return null;
  const donde = r.cama ? `la ${r.cama}` : r.nombre;
  return (
    <section
      data-continuar-pase=""
      aria-label="Pase de visita sin terminar"
      className="esquina-continua flex flex-col gap-1 rounded-[20px] bg-acento-suave px-4 py-3.5"
    >
      <span className="text-leyenda-2 font-bold tracking-[0.06em] text-acento uppercase">
        Pase de visita · sin terminar
      </span>
      <b className="text-encabezado text-texto tabular-nums">
        Vas en {donde} · {resumen.vistosPorMi} de {resumen.total}
      </b>
      <p className="text-pie text-texto-secundario">
        {lectura.mi_inicio ? `Empezaste a las ${hora(lectura.mi_inicio)}. ` : ""}
        Faltan {resumen.faltan} de ver
        {lectura.agregados
          ? `; ${plural(lectura.agregados, "pendiente agregado", "pendientes agregados")} desde que empezaste`
          : ""}
        .
      </p>
      <EnlaceTransicion
        href={`${RUTA_PASE_VISITA}?paciente=${r.estancia_id}`}
        transicion="presentar"
        className="boton-resorte mt-1.5 inline-flex h-11 items-center justify-center rounded-[13px] bg-acento-solido px-4 text-llamada font-semibold text-sobre-acento"
      >
        Continuar en {donde}
      </EnlaceTransicion>
    </section>
  );
}

/**
 * Para el jefe, en «Cómo va la guardia»: «Pase de hoy: 35 de 38 vistos · 21 pendientes nuevos» y,
 * si ayer hubo pase, «No se vieron ayer: 312, 318, Urg.». Solo en conjunto, sin nombres de quién
 * marcó (propuesta §2.11.1: si se usa para vigilar, se palomea más).
 */
export function LineaPaseGuardia({
  lectura,
  pacientes,
}: {
  lectura: LecturaPase;
  pacientes: readonly PacienteDelCenso[];
}) {
  const orden = ordenPase(pacientes);
  const c = cifrasPaseGuardia(lectura, pacientes);
  const ayer = new Set(lectura.ayer_sin_ver);
  const camasAyer = orden
    .filter((p) => ayer.has(p.estancia_id))
    .map((p) => p.cama ?? (p.espera_cama ? "Esp." : "s/c"));
  return (
    <div data-pase-guardia="" className="flex flex-col gap-1 px-4 py-3.5 lg:px-3 lg:py-2.5">
      <span className="flex items-center gap-1.5 text-pie font-semibold text-texto-secundario">
        <Icono nombre="estetoscopio" tamano={14} grosor={2.2} />
        Pase de visita
      </span>
      <p className="text-subencabezado text-texto tabular-nums">
        Pase de hoy: {c.vistos} de {c.total} vistos ·{" "}
        {plural(c.agregados, "pendiente nuevo", "pendientes nuevos")}
      </p>
      {lectura.hubo_pase_ayer && camasAyer.length ? (
        <p className="text-pie text-texto-secundario">
          No se vieron ayer en pase: {camasAyer.slice(0, 12).join(", ")}
          {camasAyer.length > 12 ? ` y ${camasAyer.length - 12} más` : ""}
        </p>
      ) : null}
    </div>
  );
}
