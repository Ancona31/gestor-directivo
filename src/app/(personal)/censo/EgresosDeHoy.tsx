"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  EstadoVacio,
  FilaLista,
  Icono,
  Lista,
  TablaDatos,
  clases,
  type ColumnaDatos,
} from "@/componentes/ui";
import {
  camaDelEgreso,
  formatoDiagnostico,
  horaEgresoReal,
  textoEsperaCama,
  textoMedioEgreso,
  diaYHora,
  marcaEgreso,
  textoTipoEgreso,
  type EgresoDeHoy,
  type EgresosDeHoy,
} from "@/lib/dominio/censo";
import { afiliacionParaCopiar } from "@/lib/dominio/censo/afiliacion";
import { paredEnZona } from "@/lib/dominio/fechas";
import { ErrorDeLectura } from "../_piso/HistorialPendientes";
import { CajaCama, CLASE_TEXTO_CAMA_AJENA, plural } from "../_piso/piezas";
import { SinToquesDePaso } from "../_piso/recien-movido";
import { TextoCama } from "@/componentes/censo/TextoCama";
import { useRegresarEgreso } from "./RegresarEgreso";

/**
 * «Egresos de hoy» del censo (decisión del dueño, 1 dic; app.egresos_de_hoy, 0221): los egresos
 * desde el último corte, las 07:00 en la hora del hospital (1376). Cama que tenía, paciente, NSS, diagnóstico, tipo de egreso (la defunción en el
 * mismo tono sobrio que las demás), hora REAL del egreso con la marca discreta «registrado
 * después», quién lo registró y «Deshacer» a quien puede regresarlo (1376). No hay ficha de
 * egresados: las filas no abren nada.
 */

const dx = (e: EgresoDeHoy) => formatoDiagnostico(e.diagnostico);
const nss = (e: EgresoDeHoy) => e.nss_completo ?? e.nss ?? "";

/** Filtra por la misma búsqueda del censo (nombre, NSS, cama o diagnóstico). */
export function egresosQueCoinciden(
  egresos: readonly EgresoDeHoy[],
  busqueda: string,
): EgresoDeHoy[] {
  const q = busqueda.trim().toLowerCase();
  if (!q) return [...egresos];
  return egresos.filter((e) =>
    `${e.nombre} ${e.nss ?? ""} ${e.cama ?? ""} ${dx(e)}`.toLowerCase().includes(q),
  );
}

function quien(e: EgresoDeHoy): string {
  return e.registrado_por?.nombre ?? "Sin nombre";
}

/**
 * El momento de la lectura y la zona de la unidad con la que la base calculó «hoy» (0280): la
 * hora y el «hoy/ayer» se pintan con esa misma zona, nunca con una fija.
 */
interface Reloj {
  ahora: Date;
  zona?: string | null;
}
const relojDe = (egresos: EgresosDeHoy): Reloj => ({
  ahora: new Date(egresos.generado_en),
  zona: egresos.zona,
});

/** Hora real: «13:40»; si no salió en la fecha de hoy, «ayer 23:10» (de madrugada, lo de anoche). */
const horaDe = (e: EgresoDeHoy, r: Reloj) => {
  const dia = diaYHora(e.egreso_en, r.ahora, r.zona);
  return dia.startsWith("hoy ") ? horaEgresoReal(e, r.zona) : dia;
};
const marcaDe = (e: EgresoDeHoy, r: Reloj) => marcaEgreso(e, r.ahora, "hoy", r.zona);

/**
 * La marca discreta: «registrado después» o, si salió un día anterior y se registró hoy,
 * «registrado hoy · salió ayer 23:10». La hora de captura, al pasar el puntero.
 */
function MarcaEgreso({
  e,
  reloj,
  className,
}: {
  e: EgresoDeHoy;
  reloj: Reloj;
  className?: string;
}) {
  const texto = marcaDe(e, reloj);
  if (!texto) return null;
  return (
    <span
      data-registrado-despues=""
      data-salio-antes={e.salio_antes ? "" : undefined}
      title={
        e.egreso_capturado_en
          ? `Se registró a las ${paredEnZona(new Date(e.egreso_capturado_en), reloj.zona).slice(11, 16)}`
          : undefined
      }
      className={clases(
        "inline-flex shrink-0 items-center gap-0.5 text-texto-secundario",
        className,
      )}
    >
      <Icono nombre="reloj" tamano={11} grosor={2.2} />
      {texto}
    </span>
  );
}

function FallaEgresos({ alReintentar }: { alReintentar: () => void }) {
  return (
    <ErrorDeLectura
      que="los egresos de hoy"
      error="Tardó demasiado o no hubo conexión."
      alReintentar={alReintentar}
    />
  );
}

function Vacio({ hayBusqueda }: { hayBusqueda: boolean }) {
  return hayBusqueda ? (
    <EstadoVacio
      icono="lupa"
      titulo="Sin resultados"
      descripcion="Ningún egreso de hoy coincide con la búsqueda."
    />
  ) : (
    <EstadoVacio
      icono="puerta"
      titulo="Sin egresos hoy"
      descripcion="Los egresos desde el último corte (07:00) aparecen aquí con su hora real."
    />
  );
}

const ANTES_DEL_CORTE = "Antes del corte de las 07:00";

/** Teléfono: lista equivalente a la tabla. */
export function ListaEgresosDeHoy({
  egresos,
  busqueda,
}: {
  egresos: EgresosDeHoy | null;
  busqueda: string;
}) {
  const router = useRouter();
  const { boton, hoja, lugar, propio } = useRegresarEgreso(egresos?.zona);
  if (!egresos) return <FallaEgresos alReintentar={() => router.refresh()} />;
  const filas = egresosQueCoinciden(egresos.egresos, busqueda);
  // Solo al jefe: lo de la guardia anterior, que ya nada más él puede regresar. No se cuenta.
  const anteriores = egresosQueCoinciden(egresos.antes_del_corte ?? [], busqueda);
  const reloj = relojDe(egresos);
  const deHoy = filas.filter((e) => !e.salio_antes);
  const antes = filas.filter((e) => e.salio_antes);
  const fila = (e: EgresoDeHoy) => (
    <FilaLista
      key={e.estancia_id}
      id={`egreso-${e.estancia_id}`}
      etiqueta={`${e.nombre}, ${textoTipoEgreso(e)} ${horaDe(e, reloj)}${
        marcaDe(e, reloj) ? `, ${marcaDe(e, reloj)}` : ""
      }`}
      inicio={
        e.cama || e.espera ? (
          <CajaCama cama={e.cama} ajena={!!e.cama_ajena} espera={e.espera} />
        ) : (
          <span
            aria-hidden="true"
            className="esquina-continua inline-flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-relleno text-[9px] font-semibold text-texto-secundario"
          >
            Sin cama
          </span>
        )
      }
      titulo={<span className="block font-semibold break-words">{e.nombre}</span>}
      detalle={
        <span data-egreso-de-hoy="" className="flex min-w-0 flex-col gap-0.5">
          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5">
            <span className="text-texto">{textoTipoEgreso(e)}</span>
            <span aria-hidden="true">·</span>
            <span className="text-texto tabular-nums">{horaDe(e, reloj)}</span>
            <MarcaEgreso e={e} reloj={reloj} />
          </span>
          <span className="line-clamp-1">
            {nss(e)} · {dx(e)}
          </span>
          <span className="flex min-w-0 items-center justify-between gap-2">
            <span className="min-w-0 break-words">Registró: {quien(e)}</span>
            {boton(e, "h-8 after:absolute after:-inset-1.5 after:content-['']")}
          </span>
        </span>
      }
      chevron={false}
    />
  );
  // Aparte: los que se registraron hoy con hora real de un día anterior (auditoría, hallazgo 7).
  return (
    <div
      ref={lugar}
      tabIndex={-1}
      className="flex flex-col gap-6 outline-none"
      data-egresos-total={filas.length}
    >
      {filas.length ? null : <Vacio hayBusqueda={busqueda.trim() !== ""} />}
      <SinToquesDePaso datos={egresos} propio={propio}>
        {deHoy.length ? (
          <Lista titulo={`Egresos de hoy · ${deHoy.length}`}>{deHoy.map(fila)}</Lista>
        ) : null}
        {antes.length ? (
          <Lista titulo={`Registrados hoy, salieron antes · ${antes.length}`}>
            {antes.map(fila)}
          </Lista>
        ) : null}
        {anteriores.length ? (
          <Lista titulo={`${ANTES_DEL_CORTE} · ${anteriores.length}`}>{anteriores.map(fila)}</Lista>
        ) : null}
      </SinToquesDePaso>
      {hoja}
    </div>
  );
}

const columnasDe = (
  reloj: Reloj,
  boton: ((e: EgresoDeHoy, className?: string) => ReactNode) | null,
): ColumnaDatos<EgresoDeHoy>[] => [
  {
    clave: "cama",
    titulo: "Cama",
    ancho: 92,
    fija: true,
    numerica: true,
    // Sin cama: vacío, al final (como en el censo).
    valor: (e) => e.cama ?? null,
    celda: (e) =>
      e.cama_ajena ? (
        <span
          className={`inline-flex items-center gap-1 font-semibold ${CLASE_TEXTO_CAMA_AJENA}`}
          title="Cama de otro servicio"
        >
          <Icono nombre="edificio" tamano={12} grosor={2.2} />
          {e.cama ? (
            <TextoCama
              cama={e.cama}
              tamanos={{ normal: "", media: "text-pie", chica: "text-[11px]" }}
            />
          ) : (
            "Sin cama"
          )}
        </span>
      ) : (
        <span
          className={clases(
            "font-semibold",
            !e.cama && (e.espera ? "text-naranja-texto" : "text-texto-secundario"),
          )}
          title={e.espera ? textoEsperaCama(e.espera) : undefined}
        >
          <TextoCama
            cama={camaDelEgreso(e)}
            tamanos={{ normal: "", media: "text-pie", chica: "text-[11px]" }}
          />
        </span>
      ),
  },
  {
    clave: "nombre",
    titulo: "Nombre",
    ancho: 248,
    ocultable: false,
    copiable: true,
    valor: (e) => e.nombre,
    celda: (e) => <span className="truncate font-semibold">{e.nombre}</span>,
  },
  // La hora y «Deshacer», junto al nombre: así quedan a la vista sin desplazar la tabla.
  {
    clave: "hora",
    titulo: "Hora",
    ancho: 150,
    numerica: true,
    valor: (e) => e.egreso_en,
    texto: (e) => `${horaDe(e, reloj)}${marcaDe(e, reloj) ? ` (${marcaDe(e, reloj)})` : ""}`,
    celda: (e) => (
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="font-semibold tabular-nums">{horaDe(e, reloj)}</span>
        <MarcaEgreso e={e} reloj={reloj} className="text-leyenda" />
      </span>
    ),
  },
  // Solo si hay alguno que regresar.
  ...(boton
    ? [
        {
          clave: "deshacer",
          titulo: "Deshacer",
          ancho: 104,
          celda: (e: EgresoDeHoy) => boton(e, "h-7"),
          texto: () => "",
        },
      ]
    : []),
  {
    clave: "nss",
    titulo: "NSS",
    ancho: 132,
    ocultable: false,
    copiable: true,
    numerica: true,
    valor: (e) => e.nss ?? "",
    texto: (e) => afiliacionParaCopiar(nss(e)),
  },
  {
    clave: "diagnostico",
    titulo: "Diagnóstico",
    ancho: 280,
    valor: dx,
    celda: (e) => <span className="block max-w-[17rem] truncate">{dx(e)}</span>,
  },
  {
    clave: "tipo",
    titulo: "Egreso",
    ancho: 190,
    valor: (e) => textoTipoEgreso(e),
    celda: (e) => (
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate">{textoTipoEgreso(e)}</span>
        {textoMedioEgreso(e) ? (
          <span className="truncate text-leyenda text-texto-secundario">{textoMedioEgreso(e)}</span>
        ) : null}
      </span>
    ),
  },
  {
    clave: "registro",
    titulo: "Registró",
    ancho: 170,
    secundaria: true,
    valor: quien,
  },
];

const ENCABEZADO = "Cama\tNombre\tNSS\tDiagnóstico\tEgreso\tHora";
const textoFilaDe = (zona: string | null | undefined) => (e: EgresoDeHoy) =>
  [
    e.cama ?? "",
    e.nombre,
    nss(e),
    dx(e),
    textoTipoEgreso(e),
    paredEnZona(new Date(e.egreso_en), zona).slice(0, 16).replace("T", " "),
  ].join("\t");

function ConTitulo({ titulo, children }: { titulo: string | null; children: ReactNode }) {
  if (!titulo) return children;
  return (
    <section>
      <h3 className="px-4 pb-1.5 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
        {titulo}
      </h3>
      {children}
    </section>
  );
}

/** Escritorio: tabla densa de solo lectura (la cama fija al inicio, como el censo). */
export function TablaEgresosDeHoy({
  egresos,
  busqueda,
  densidad,
  alCopiar,
}: {
  egresos: EgresosDeHoy | null;
  busqueda: string;
  densidad: "compacta" | "comoda";
  alCopiar: (mensaje: string) => void;
}) {
  const router = useRouter();
  const { boton, hoja, lugar, propio } = useRegresarEgreso(egresos?.zona);
  const [seleccion, setSeleccion] = useState<Set<string>>(() => new Set());
  const filas = useMemo(
    () => (egresos ? egresosQueCoinciden(egresos.egresos, busqueda) : []),
    [egresos, busqueda],
  );
  // Solo al jefe: lo de la guardia anterior, que ya nada más él puede regresar. No se cuenta.
  const anteriores = egresosQueCoinciden(egresos?.antes_del_corte ?? [], busqueda);
  const generado = egresos?.generado_en;
  const zona = egresos?.zona;
  const columnas = columnasDe(
    { ahora: generado ? new Date(generado) : new Date(0), zona },
    filas.some((e) => e.deshacer) ? boton : null,
  );
  const textoFila = useMemo(() => textoFilaDe(zona), [zona]);
  if (!egresos) return <FallaEgresos alReintentar={() => router.refresh()} />;
  return (
    <div ref={lugar} tabIndex={-1} className="flex flex-col gap-6 outline-none">
      <SinToquesDePaso datos={egresos} propio={propio}>
        {/* Con las dos, cada una lleva su título a la vista: una es de esta guardia y la otra, de la anterior. */}
        <ConTitulo titulo={anteriores.length ? `Egresos de hoy · ${filas.length}` : null}>
          <TablaDatos
            titulo={`Egresos de hoy (datos de prueba) · ${plural(filas.length, "egreso", "egresos")}`}
            columnas={columnas}
            filas={filas}
            claveFila={(e) => e.estancia_id}
            densidad={densidad}
            seleccion={seleccion}
            alCambiarSeleccion={setSeleccion}
            textoFila={textoFila}
            encabezadoCopia={ENCABEZADO}
            alCopiar={alCopiar}
            etiquetaFila={(e) =>
              `${e.nombre}, ${textoTipoEgreso(e)} ${horaDe(e, relojDe(egresos))}`
            }
            ordenInicial={{ clave: "hora", direccion: "asc" }}
            altoMaximo="calc(100dvh - 6.75rem)"
            vacio={<Vacio hayBusqueda={busqueda.trim() !== ""} />}
          />
        </ConTitulo>
        {anteriores.length ? (
          <ConTitulo titulo={`${ANTES_DEL_CORTE} · ${anteriores.length}`}>
            <TablaDatos
              titulo={`${ANTES_DEL_CORTE} (datos de prueba) · ${plural(anteriores.length, "egreso", "egresos")}`}
              columnas={columnasDe(relojDe(egresos), boton)}
              filas={anteriores}
              claveFila={(e) => e.estancia_id}
              densidad={densidad}
              seleccion={seleccion}
              alCambiarSeleccion={setSeleccion}
              textoFila={textoFila}
              encabezadoCopia={ENCABEZADO}
              alCopiar={alCopiar}
              etiquetaFila={(e) =>
                `${e.nombre}, ${textoTipoEgreso(e)} ${horaDe(e, relojDe(egresos))}`
              }
              ordenInicial={{ clave: "hora", direccion: "asc" }}
              altoMaximo="50dvh"
            />
          </ConTitulo>
        ) : null}
      </SinToquesDePaso>
      {hoja}
    </div>
  );
}
