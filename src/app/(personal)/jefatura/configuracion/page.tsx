import type { Metadata } from "next";
import { Suspense } from "react";
import {
  clases,
  EnlaceTransicion,
  Icono,
  PildoraDelMarco,
  type DestinoNavegacion,
} from "@/componentes/ui";
import { RUTA_MI_PIN, RUTA_TEMA } from "@/lib/acceso/rutas-acceso";
import { RUTA_COLEGIADA } from "@/lib/acceso/colegiada";
import { contextoAcceso } from "@/lib/datos/acceso";
import { leerPinCuentaConMotivo } from "@/lib/servidor/pin-cuenta-lectura";
import { textoSinPin } from "@/lib/acceso/pin-jefe";
import { describirTurnos, leerConfigTurnos } from "@/lib/dominio/turnos";
import { DESTINOS_CONFIGURACION } from "@/lib/navegacion/bloques";
import { leerTipoHospital } from "@/lib/datos/tipo-hospital";
import { TIPO_HOSPITAL } from "@/lib/dominio/tipo-hospital";
import { contarClaves } from "@/lib/material/claves";
import { RUTA_MATERIAL } from "@/lib/material/rutas";
import { plural } from "../../_piso/formato";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { leerResumenCatalogo } from "../material/datos";
import { Mosaico } from "../_componentes/piezas-tablero";
import { Salir } from "../_componentes/Salir";
import {
  jefeDeLaPeticion,
  leerAvisosAcceso,
  leerConfiguracion,
  leerDispositivos,
  leerGuardias,
  leerPlantilla,
  leerRol,
} from "../datos";

export const metadata: Metadata = { title: "Configuración" };

/**
 * Configuración (el engrane al fondo de la barra): lo que se ajusta de vez en cuando. Médicos de
 * base, Residentes y Guardias (separados desde el 30 nov), Rol, Turnos, Servicio, Accesos y Dispositivos son las mismas pantallas de antes; solo cambiaron
 * de lugar y de marco (maqueta navegacion-bloques.html, escena 4).
 */
export default function PaginaConfiguracion() {
  return (
    <MarcoJefatura activo="/jefatura/configuracion">
      <Suspense fallback={<CargandoPantalla titulo="Configuración" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

interface Opcion {
  href: string;
  valor: string;
  /** Pide atención (naranja): PIN bloqueado, dispositivo nuevo. */
  atencion?: boolean;
  /** Va como segunda línea en lugar de a la derecha (Servicio). */
  comoDetalle?: boolean;
  /** Fila que no es de la jefatura (Tema): su propio destino, fuera de la barra. */
  destino?: DestinoNavegacion;
}

const destino = (href: string) => DESTINOS_CONFIGURACION.find((d) => d.href === href)!;

function Fila({ o }: { o: Opcion }) {
  const d = o.destino ?? destino(o.href);
  return (
    <li className="renglon-tablero relative [--sangria:51px]">
      <EnlaceTransicion
        href={d.href}
        transicion="avanzar"
        className="flex min-h-[52px] w-full items-center gap-[11px] px-3.5 py-2 text-[0.9375rem] text-texto transition-colors active:bg-relleno [@media(hover:hover)]:hover:bg-relleno-suave max-md:min-h-11"
      >
        <span className="max-md:hidden">
          <Mosaico icono={d.icono} color={d.color ?? "gris"} grande />
        </span>
        <span className="md:hidden">
          <Mosaico icono={d.icono} color={d.color ?? "gris"} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block">{d.etiqueta}</span>
          {o.comoDetalle || o.atencion ? (
            <small
              className={clases(
                "block text-[0.78125rem]",
                o.atencion ? "font-semibold text-naranja-texto" : "text-texto-secundario",
                !o.comoDetalle && "md:hidden",
              )}
            >
              {o.valor}
            </small>
          ) : null}
        </span>
        {o.comoDetalle ? null : (
          <span
            className={clases(
              "text-right text-[0.84375rem] max-md:hidden",
              o.atencion ? "font-semibold text-naranja-texto" : "text-texto-secundario",
            )}
          >
            {o.valor}
          </span>
        )}
        <Icono nombre="chevron-derecha" tamano={15} className="text-texto-cuaternario" />
      </EnlaceTransicion>
    </li>
  );
}

function Grupo({ titulo, opciones }: { titulo: string; opciones: Opcion[] }) {
  return (
    <section aria-label={titulo} className="flex flex-col">
      <h2 className="mx-1.5 mb-1.5 text-[0.75rem] font-semibold tracking-[0.04em] text-texto-secundario uppercase">
        {titulo}
      </h2>
      <ul
        role="list"
        className="esquina-continua list-none overflow-hidden rounded-[18px] bg-superficie pl-0 shadow-tarjeta"
      >
        {opciones.map((o) => (
          <Fila key={o.href} o={o} />
        ))}
      </ul>
    </section>
  );
}

async function Contenido() {
  const { cliente, jefe } = await jefeDeLaPeticion();
  const [{ personas }, rol, config, dispositivos, accesos, guardias, tipo, pin, acceso, material] =
    await Promise.all([
      leerPlantilla(),
      leerRol(),
      leerConfiguracion(),
      leerDispositivos(),
      leerAvisosAcceso(),
      leerGuardias(1),
      leerTipoHospital(cliente, jefe.servicioId).catch(() => null),
      leerPinCuentaConMotivo(),
      contextoAcceso(cliente).catch(() => null),
      leerResumenCatalogo().catch(() => null),
    ]);
  const activos = personas.filter((p) => p.activo && p.tipo !== "jefe");
  const medicos = activos.filter((p) => p.tipo === "medico_base").length;
  const residentes = activos.filter((p) => p.tipo === "residente").length;
  const sigue = rol.find((r) => r.siguiente);
  const turnos = leerConfigTurnos(config?.turnos_atencion);

  const sinGuardia = activos.filter((p) => p.tipo === "residente" && !p.guardia).length;
  const guardiaHoy = guardias.calendario[0]?.guardia?.nombre;
  const personasYTurnos: Opcion[] = [
    {
      href: "/jefatura/plantilla",
      valor: medicos ? plural(medicos, "activo", "activos") : "Ninguno dado de alta",
    },
    {
      href: "/jefatura/residentes",
      valor: sinGuardia
        ? `${plural(sinGuardia, "residente", "residentes")} sin guardia`
        : residentes
          ? plural(residentes, "activo", "activos")
          : "Ninguno dado de alta",
      atencion: sinGuardia > 0,
    },
    {
      href: "/jefatura/guardias",
      valor: guardiaHoy
        ? `Hoy: Guardia ${guardiaHoy}`
        : guardias.catalogo.length
          ? "Sin rotación"
          : "Sin configurar",
    },
    {
      href: "/jefatura/rol",
      valor: sigue ? `Sigue: ${sigue.nombre}` : "Nadie disponible en el rol",
    },
    { href: "/jefatura/turnos", valor: turnos ? describirTurnos(turnos) : "Apagados" },
    // Colegiada (0810): el jefe titular la estrena o, si la modera, la administra.
    ...(acceso?.grupo === "jefe" || acceso?.esModerador
      ? [
          {
            href: RUTA_COLEGIADA,
            valor: acceso.esModerador
              ? "Médicos y asistentes de otros servicios del hospital"
              : "Estrénala para los otros servicios del hospital",
            comoDetalle: true,
            destino: {
              href: RUTA_COLEGIADA,
              etiqueta: "Colegiada",
              icono: "personas" as const,
              color: "indigo" as const,
            },
          },
        ]
      : []),
  ];
  const servicio: Opcion[] = [
    {
      href: "/jefatura/servicio",
      // Sin tipo de hospital, una invitación sobria a elegirlo (de él salen nivel e indicadores).
      valor:
        tipo && !tipo.tipo
          ? "Falta elegir el tipo de hospital"
          : `${tipo?.tipo ? `${TIPO_HOSPITAL[tipo.tipo].sigla} · ` : ""}Camas, umbrales, quirófano y opciones del servicio`,
      comoDetalle: true,
      atencion: Boolean(tipo && !tipo.tipo),
    },
    {
      href: "/jefatura/identidad",
      valor: "Logo, institución y unidad del censo impreso y los formatos",
      comoDetalle: true,
    },
    {
      href: RUTA_MATERIAL,
      valor: material
        ? `Catálogo de claves (${contarClaves(material.total)}), proveedores y sistemas`
        : "Catálogo de claves, proveedores y sistemas",
      comoDetalle: true,
    },
  ];
  const seguridad: Opcion[] = [
    {
      href: "/jefatura/accesos",
      valor: accesos.pinesBloqueados
        ? plural(accesos.pinesBloqueados, "PIN bloqueado", "PIN bloqueados")
        : "Sin PIN bloqueados",
      atencion: accesos.pinesBloqueados > 0,
    },
    {
      href: "/jefatura/dispositivos",
      valor: accesos.dispositivosNuevos
        ? `${plural(accesos.dispositivosNuevos, "dispositivo nuevo", "dispositivos nuevos")} por revisar`
        : plural(dispositivos.length, "con acceso", "con acceso"),
      atencion: accesos.dispositivosNuevos > 0,
    },
  ];

  // Apariencia del propio jefe (0130): su tema, no el del servicio. Y su PIN de la computadora
  // (0597): siempre a la vista (0603); si en esta sesión no se puede usar, dice qué falta.
  const estadoPin = "estado" in pin ? pin.estado : null;
  const cuenta: Opcion[] = [
    {
      href: RUTA_MI_PIN,
      valor: !estadoPin
        ? textoSinPin("motivo" in pin ? pin.motivo : "fallo")
        : estadoPin.bloqueoTotal
          ? "Apagado por intentos fallidos"
          : estadoPin.tienePin
            ? "Entra en la computadora sin sacar el teléfono"
            : "Sin crear · para entrar sin sacar el teléfono",
      comoDetalle: true,
      atencion: Boolean(estadoPin?.bloqueoTotal),
      destino: {
        href: RUTA_MI_PIN,
        etiqueta: "PIN de la computadora",
        icono: "candado",
        color: "verde",
      },
    },
    {
      href: RUTA_TEMA,
      valor: "Color del modo claro, intensidad y claro u oscuro",
      comoDetalle: true,
      destino: { href: RUTA_TEMA, etiqueta: "Tema", icono: "luna", color: "indigo" },
    },
  ];

  return (
    <div className="px-4 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-6 md:px-3 md:pt-1.5 md:pr-[18px]">
      <div className="mb-1 flex min-h-9 items-center md:hidden">
        <PildoraDelMarco />
      </div>
      <header className="px-0.5 pb-3 md:px-1.5 md:pt-1.5">
        <p className="mb-0.5 text-[0.75rem] font-semibold text-texto-secundario md:text-[0.78125rem]">
          Jefatura
        </p>
        <h1 className="text-[1.75rem]/[2.0625rem] font-bold tracking-[-0.03em] text-texto md:text-[1.625rem]/[1.9375rem]">
          Configuración
        </h1>
        <p className="mt-0.5 text-[0.84375rem] text-texto-secundario max-md:hidden">
          Lo que se ajusta de vez en cuando. No es trabajo diario.
        </p>
      </header>
      <div className="grid grid-cols-1 items-start gap-3.5 md:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Grupo titulo="Personas y turnos" opciones={personasYTurnos} />
          <Grupo titulo="Servicio" opciones={servicio} />
        </div>
        <div className="flex flex-col gap-4">
          <Grupo titulo="Seguridad" opciones={seguridad} />
          <Grupo titulo="Tu cuenta" opciones={cuenta} />
          <Salir />
        </div>
      </div>
    </div>
  );
}
