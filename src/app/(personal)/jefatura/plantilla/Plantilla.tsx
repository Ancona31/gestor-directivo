"use client";

import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import {
  Alerta,
  Aviso,
  Avatar,
  BarraBusqueda,
  BarraHerramientas,
  clases,
  clasesBoton,
  ControlSegmentado,
  EnlaceTransicion,
  EstadoVacio,
  FilaLista,
  Icono,
  Insignia,
  Inspector,
  Lista,
  Menu,
  Notificacion,
  Pantalla,
  PantallaEmpujada,
  TablaDatos,
  type ColumnaDatos,
} from "@/componentes/ui";
import {
  DIAS_SEMANA,
  fechaCorta,
  GRADOS,
  iniciales,
  listaDias,
  periodo,
  TIPOS_AUSENCIA,
  TIPOS_PERSONAL,
  TURNOS_LABORALES,
  type ActividadSemanal,
  type TurnoLaboral,
} from "@/lib/dominio/plantilla";
import {
  anularAusencia,
  anularSuplencia,
  asignarGuardia,
  cambiarActivo,
  cambiarRotacion,
  cerrarDispositivosDe,
  crearEnlacePersona,
  desbloquearPin,
  editarPersona,
  guardarDias,
  nombrarSuplente,
  registrarAusencia,
  restablecerPin,
  revocarEnlacePersona,
  type CampoPersona,
} from "../acciones";
import { fechaHoraMerida } from "@/lib/dominio/fechas";
import { crearInstalacionSuplente } from "@/lib/servidor/jefatura";
import type { AusenciaFicha, GuardiaCatalogo, PersonaFicha } from "../datos";
import { EnlaceNuevo } from "../_componentes/EnlaceNuevo";
import { Pregunta, type DefinicionPregunta } from "../_componentes/Pregunta";
import { useCambios } from "../_componentes/useCambios";
import { CodigosDeAcceso } from "./CodigosDeAcceso";

type Filtro = "activos" | "inactivos";
const ANCHO_INSPECTOR = 384;

/** Qué plantilla es: cada una con sus columnas, su alta y su ficha (residentes aparte, 30 nov). */
export type ClasePlantilla = "base" | "residentes";

const RUTA: Record<ClasePlantilla, string> = {
  base: "/jefatura/plantilla",
  residentes: "/jefatura/residentes",
};
const TITULO: Record<ClasePlantilla, string> = {
  base: "Médicos de base",
  residentes: "Residentes",
};

const ENCABEZADO_COPIA: Record<ClasePlantilla, string> = {
  base: "Nombre\tMatrícula\tTurno\tLugar en el rol",
  residentes: "Nombre\tGrado\tGuardia\tMatrícula\tFin de rotación",
};
function textoCopia(clase: ClasePlantilla, p: PersonaFicha): string {
  return (
    clase === "base"
      ? [p.nombre, p.matricula ?? "", p.turno ? TURNOS_LABORALES[p.turno] : "", p.ordenRol ?? ""]
      : [p.nombre, p.grado ?? "", p.guardia?.nombre ?? "", p.matricula ?? "", p.finRotacion ?? ""]
  ).join("\t");
}

function Estado({ p, anio }: { p: PersonaFicha; anio: number }) {
  if (!p.activo) return <Insignia tono="gris">Inactivo</Insignia>;
  if (p.ausenteHoy)
    return (
      <Insignia tono="naranja" icono="calendario">
        {TIPOS_AUSENCIA[p.ausenteHoy.tipo]} hasta el {fechaCorta(p.ausenteHoy.hasta, anio)}
      </Insignia>
    );
  return <Insignia tono="verde">Activo</Insignia>;
}

function rotacion(p: PersonaFicha, anio: number): string {
  if (!p.rotante) return "De planta";
  return p.finRotacion
    ? `Rotante hasta el ${fechaCorta(p.finRotacion, anio)}`
    : "Rotante sin fecha";
}

function detalleFila(p: PersonaFicha, anio: number): string {
  const partes: string[] = [];
  if (p.tipo === "residente") {
    partes.push(p.grado ?? "Sin grado");
    partes.push(p.guardia ? `Guardia ${p.guardia.nombre}` : "Sin guardia asignada");
    if (p.rotante) partes.push(rotacion(p, anio));
  } else {
    partes.push(p.matricula ? `Matrícula ${p.matricula}` : "Médico de base");
    if (p.turno) partes.push(TURNOS_LABORALES[p.turno]);
    partes.push(p.ordenRol ? `${p.ordenRol}.º del rol` : "Fuera del rol");
  }
  return partes.join(" · ");
}

const columnaNombre: ColumnaDatos<PersonaFicha> = {
  clave: "nombre",
  titulo: "Nombre",
  ancho: 250,
  fija: true,
  copiable: true,
  valor: (p) => p.nombre,
};
const columnaEstado = (anio: number): ColumnaDatos<PersonaFicha> => ({
  clave: "estado",
  titulo: "Estado",
  ancho: 210,
  valor: (p) => (!p.activo ? "Inactivo" : p.ausenteHoy ? "Ausente" : "Activo"),
  celda: (p) => <Estado p={p} anio={anio} />,
});
const columnaDispositivos: ColumnaDatos<PersonaFicha> = {
  clave: "dispositivos",
  titulo: "Dispositivos",
  ancho: 100,
  numerica: true,
  alinear: "fin",
  valor: (p) => p.dispositivos,
};
const columnaMatricula: ColumnaDatos<PersonaFicha> = {
  clave: "matricula",
  titulo: "Matrícula",
  ancho: 120,
  copiable: true,
  numerica: true,
  valor: (p) => p.matricula,
};

const columnas = (clase: ClasePlantilla, anio: number): ColumnaDatos<PersonaFicha>[] =>
  clase === "base"
    ? [
        columnaNombre,
        columnaMatricula,
        {
          clave: "turno",
          titulo: "Turno",
          ancho: 140,
          valor: (p) => (p.turno ? TURNOS_LABORALES[p.turno] : null),
          secundaria: true,
        },
        {
          clave: "rol",
          titulo: "Rol de tratante",
          ancho: 120,
          numerica: true,
          alinear: "centro",
          valor: (p) => p.ordenRol,
        },
        {
          clave: "quirofano",
          titulo: "Quirófano",
          ancho: 150,
          valor: (p) => (p.dias.quirofano.length ? listaDias(p.dias.quirofano) : null),
          secundaria: true,
        },
        {
          clave: "consulta",
          titulo: "Consulta",
          ancho: 150,
          valor: (p) => (p.dias.consulta.length ? listaDias(p.dias.consulta) : null),
          secundaria: true,
        },
        columnaEstado(anio),
        columnaDispositivos,
      ]
    : [
        columnaNombre,
        { clave: "grado", titulo: "Grado", ancho: 70, valor: (p) => p.grado },
        {
          clave: "guardia",
          titulo: "Guardia",
          ancho: 150,
          valor: (p) => (p.guardia ? `Guardia ${p.guardia.nombre}` : "Sin guardia"),
          celda: (p) =>
            p.guardia ? (
              `Guardia ${p.guardia.nombre}`
            ) : (
              <Insignia tono="naranja" icono="atencion">
                Sin guardia
              </Insignia>
            ),
        },
        {
          clave: "rotacion",
          titulo: "Rotación",
          ancho: 200,
          valor: (p) => rotacion(p, anio),
          secundaria: true,
        },
        columnaMatricula,
        columnaEstado(anio),
        columnaDispositivos,
      ];

interface EdicionAbierta {
  titulo: string;
  definicion: DefinicionPregunta;
  vaciable?: boolean;
  guardar: (valor: string | number | null | string[]) => void;
}

const OPCIONES_DIAS = DIAS_SEMANA.map((d) => ({ valor: String(d.dia), etiqueta: d.nombre }));

export function Plantilla({
  clase,
  personas,
  hoy,
  guardias = [],
}: {
  clase: ClasePlantilla;
  /** Solo las personas de esta plantilla. */
  personas: PersonaFicha[];
  hoy: string;
  /** Catálogo de guardias (residentes): para agrupar y cambiar de guardia. */
  guardias?: GuardiaCatalogo[];
}) {
  const parametros = useSearchParams();
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("activos");
  const [activa, setActiva] = useState<string | null>(() => parametros.get("persona"));
  const [seleccion, setSeleccion] = useState<Set<string>>(() => new Set());
  const [edicion, setEdicion] = useState<EdicionAbierta | null>(null);
  const [confirmar, setConfirmar] = useState<
    "baja" | "dispositivos" | "regenerar" | "revocar" | "restablecer_pin" | null
  >(null);
  const [enlaceNuevo, setEnlaceNuevo] = useState<{
    url: string;
    nombre: string;
    titulo?: string;
    descripcion?: string;
  } | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [arribaInspector, setArribaInspector] = useState(68);
  const { guardar, ocupado, avisos, error } = useCambios();
  const anio = Number(hoy.slice(0, 4));

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return personas.filter(
      (p) =>
        (filtro === "activos" ? p.activo : !p.activo) &&
        (!q || `${p.nombre} ${p.matricula ?? ""}`.toLowerCase().includes(q)),
    );
  }, [personas, busqueda, filtro]);
  const elegida = personas.find((p) => p.id === activa) ?? null;
  const titulo = TITULO[clase];
  const rutaAlta = `${RUTA[clase]}/alta`;
  /**
   * Grupos de la lista: los médicos de base en uno; los residentes por guardia (en el orden del
   * catálogo) y, al final, los que aún no tienen guardia (pendiente visible para el jefe).
   */
  const grupos: { clave: string; titulo: string; personas: PersonaFicha[]; atencion?: boolean }[] =
    clase === "base"
      ? [{ clave: "base", titulo: "Médicos de base", personas: visibles }]
      : [
          ...guardias.map((g) => ({
            clave: g.id,
            titulo: `Guardia ${g.nombre}${g.activa ? "" : " (desactivada)"}`,
            personas: visibles.filter((p) => p.guardia?.id === g.id),
          })),
          {
            clave: "sin-guardia",
            titulo: "Sin guardia asignada",
            personas: visibles.filter((p) => !p.guardia),
            atencion: true,
          },
        ].filter((g) => g.personas.length > 0);
  const sinGuardia =
    clase === "residentes" ? personas.filter((p) => p.activo && !p.guardia).length : 0;

  function abrirEnEscritorio(p: PersonaFicha) {
    const barra = document.querySelector("header.vidrio-herramientas");
    if (barra) setArribaInspector(Math.round(barra.getBoundingClientRect().bottom + 6));
    setActiva(p.id);
  }

  function editarCampo(p: PersonaFicha, campo: CampoPersona) {
    const titulos: Record<CampoPersona, string> = {
      nombre_completo: "Nombre completo",
      matricula: "Matrícula",
      grado: "Grado",
      turno: "Turno",
      telegram_usuario: "Usuario de Telegram",
    };
    const definicion: DefinicionPregunta =
      campo === "grado"
        ? {
            tipo: "opcion",
            valor: p.grado,
            opciones: GRADOS.map((g) => ({ valor: g, etiqueta: g })),
          }
        : campo === "turno"
          ? {
              tipo: "opcion",
              valor: p.turno,
              opciones: Object.entries(TURNOS_LABORALES).map(([valor, etiqueta]) => ({
                valor,
                etiqueta,
              })),
            }
          : campo === "matricula"
            ? {
                tipo: "texto",
                valor: p.matricula ?? "",
                teclado: "numeric",
                marcador: "Solo números",
              }
            : campo === "telegram_usuario"
              ? { tipo: "texto", valor: p.telegram ?? "", marcador: "@usuario o teléfono" }
              : { tipo: "texto", valor: p.nombre, autocompletar: "off" };
    setEdicion({
      titulo: titulos[campo],
      definicion,
      vaciable: campo === "telegram_usuario" || (campo === "matricula" && p.tipo !== "medico_base"),
      guardar: (valor) =>
        guardar(
          () =>
            editarPersona(
              p.id,
              // Nombre y Telegram viven en personal; matrícula, turno y grado en su tabla propia.
              campo === "nombre_completo" || campo === "telegram_usuario"
                ? p.version
                : (p.versionPropia ?? 1),
              campo,
              valor === null ? null : String(valor),
            ),
          (r) => ({
            mensaje: `${titulos[campo]} de ${p.nombre} guardado.`,
            deshacer: () => editarPersona(p.id, r.version, campo, r.anterior),
          }),
          (ok) => ok && setEdicion(null),
        ),
    });
  }

  function editarDias(p: PersonaFicha, actividad: ActividadSemanal) {
    setEdicion({
      titulo: actividad === "quirofano" ? "Días de quirófano" : "Días de consulta",
      definicion: { tipo: "varias", valor: p.dias[actividad].map(String), opciones: OPCIONES_DIAS },
      guardar: (valor) => {
        const dias = (Array.isArray(valor) ? valor : []).map(Number);
        guardar(
          () => guardarDias(p.id, actividad, dias),
          (r) => ({
            mensaje: `Días de ${actividad === "quirofano" ? "quirófano" : "consulta"}: ${listaDias(dias)}.`,
            deshacer: () => guardarDias(p.id, actividad, r.anteriores),
          }),
          (ok) => ok && setEdicion(null),
        );
      },
    });
  }

  function quitarAusencia(p: PersonaFicha, a: AusenciaFicha) {
    guardar(
      () => anularAusencia(a.id),
      () => ({
        mensaje: `Se quitó la ausencia de ${p.nombre} (${periodo(a.desde, a.hasta, anio)}).`,
        deshacer: () =>
          registrarAusencia({ personaId: p.id, tipo: a.tipo, desde: a.desde, hasta: a.hasta }),
      }),
    );
  }

  function alternarActivo(p: PersonaFicha) {
    const activo = !p.activo;
    guardar(
      () => cambiarActivo(p.id, p.version, activo),
      (r) => ({
        mensaje: activo ? `${p.nombre} vuelve a la plantilla.` : `${p.nombre} quedó inactivo.`,
        deshacer: () => cambiarActivo(p.id, r.version, !activo, r.lugarPrevio),
      }),
      () => setConfirmar(null),
    );
  }

  function cerrarDispositivos(p: PersonaFicha) {
    guardar(
      () => cerrarDispositivosDe(p.id),
      (n) => ({ mensaje: `Se cerraron ${n} dispositivo${n === 1 ? "" : "s"} de ${p.nombre}.` }),
      () => setConfirmar(null),
    );
  }

  function crearEnlace(p: PersonaFicha) {
    guardar(
      () => crearEnlacePersona(p.id),
      (r) => {
        setEnlaceNuevo({ url: r.enlace, nombre: p.nombre });
        return {
          mensaje: p.enlace
            ? `Enlace de ${p.nombre} regenerado: el anterior ya no sirve.`
            : `Enlace de ${p.nombre} creado.`,
        };
      },
      () => setConfirmar(null),
    );
  }

  function revocarEnlace(p: PersonaFicha) {
    guardar(
      () => revocarEnlacePersona(p.id),
      (n) => ({
        mensaje: `Enlace de ${p.nombre} revocado${n ? `; se cerraron ${n} dispositivo${n === 1 ? "" : "s"}` : ""}.`,
      }),
      () => setConfirmar(null),
    );
  }

  /** Rotación: de planta o rotante; si es rotante, su fecha de fin (opcional). */
  function editarRotacion(p: PersonaFicha) {
    const guardarRotacion = (rotante: boolean, fin: string | null) =>
      guardar(
        () => cambiarRotacion(p.id, rotante, fin),
        (r) => ({
          mensaje: !rotante
            ? `${p.nombre} es de planta.`
            : fin
              ? `${p.nombre} rota hasta el ${fechaCorta(fin, anio)}: ese día termina su acceso.`
              : `${p.nombre} es rotante, sin fecha de fin.`,
          deshacer: () => cambiarRotacion(p.id, r.rotante, r.fin),
        }),
        (ok) => ok && setEdicion(null),
      );
    setEdicion({
      titulo: "Rotación",
      definicion: {
        tipo: "opcion",
        valor: p.rotante ? "rotante" : "planta",
        opciones: [
          { valor: "planta", etiqueta: "De planta" },
          { valor: "rotante", etiqueta: "Rotante (con fecha de fin)" },
        ],
      },
      guardar: (valor) => {
        if (valor !== "rotante") return guardarRotacion(false, null);
        setEdicion({
          titulo: "Fin de rotación",
          definicion: { tipo: "fecha", valor: p.finRotacion ?? "", minimo: hoy },
          vaciable: true,
          guardar: (fecha) =>
            guardarRotacion(true, typeof fecha === "string" && fecha ? fecha : null),
        });
      },
    });
  }

  /** Cambia la guardia desde hoy (la anterior queda en la historia). */
  function editarGuardia(p: PersonaFicha) {
    setEdicion({
      titulo: "Guardia",
      definicion: {
        tipo: "opcion",
        valor: p.guardia?.id ?? null,
        opciones: guardias
          .filter((g) => g.activa)
          .map((g) => ({ valor: g.id, etiqueta: `Guardia ${g.nombre}` })),
      },
      guardar: (valor) => {
        if (typeof valor !== "string" || valor === p.guardia?.id) return setEdicion(null);
        const nueva = guardias.find((g) => g.id === valor);
        const anterior = p.guardia;
        guardar(
          () => asignarGuardia(p.id, valor),
          () => ({
            mensaje: `${p.nombre} pasa a la guardia ${nueva?.nombre ?? ""} desde hoy.`,
            deshacer: anterior?.activa ? () => asignarGuardia(p.id, anterior.id) : undefined,
          }),
          (ok) => ok && setEdicion(null),
        );
      },
    });
  }

  function quitarBloqueoPin(p: PersonaFicha) {
    guardar(
      () => desbloquearPin(p.id),
      () => ({ mensaje: `${p.nombre} ya puede volver a usar su PIN.` }),
    );
  }

  function borrarPin(p: PersonaFicha) {
    guardar(
      () => restablecerPin(p.id),
      () => ({ mensaje: `Se borró el PIN de ${p.nombre}: lo crea de nuevo en Mi acceso.` }),
      () => setConfirmar(null),
    );
  }

  function pedirSuplencia(p: PersonaFicha) {
    setEdicion({
      titulo: "Suplente desde",
      definicion: { tipo: "fecha", valor: hoy, minimo: hoy },
      guardar: (desde) => {
        if (typeof desde !== "string") return;
        setEdicion({
          titulo: "Suplente hasta",
          definicion: { tipo: "fecha", valor: desde, minimo: desde },
          guardar: (hasta) => {
            if (typeof hasta !== "string") return;
            guardar(
              () => nombrarSuplente(p.id, desde, hasta),
              (r) => ({
                mensaje: `${p.nombre} es jefe suplente: ${periodo(desde, hasta, anio)}.`,
                deshacer: () => anularSuplencia(r.id),
              }),
              (ok) => ok && setEdicion(null),
            );
          },
        });
      },
    });
  }

  function quitarSuplencia(p: PersonaFicha, id: string) {
    guardar(
      () => anularSuplencia(id),
      () => ({ mensaje: `Se anuló la suplencia de ${p.nombre}.` }),
    );
  }

  function enlaceDeCuenta(p: PersonaFicha) {
    guardar(
      async () => {
        const r = await crearInstalacionSuplente(p.id);
        return r.ok ? { ok: true as const, valor: r.enlace } : r;
      },
      (url) => {
        setEnlaceNuevo({
          url,
          nombre: p.nombre,
          titulo: p.tieneCuenta ? "Enlace para contraseña nueva" : `Cuenta de ${p.nombre}`,
          descripcion:
            "Sirve una sola vez y vence en 72 horas. Entrégaselo en persona: con él pone su contraseña y registra su huella o cara.",
        });
        return null;
      },
    );
  }

  function ficha(p: PersonaFicha) {
    const esBase = p.tipo === "medico_base";
    return (
      <div className="flex flex-col gap-6 pb-6">
        <div className="flex items-center gap-3 px-1">
          <Avatar texto={iniciales(p.nombre)} semilla={p.id} tamano="grande" />
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-pie text-texto-secundario">{TIPOS_PERSONAL[p.tipo]}</span>
            <Estado p={p} anio={anio} />
          </div>
        </div>
        {avisos}

        <Lista titulo="Datos">
          <FilaLista
            titulo="Nombre"
            valor={p.nombre}
            onClick={() => editarCampo(p, "nombre_completo")}
          />
          <FilaLista
            titulo="Matrícula"
            valor={p.matricula ?? "Sin matrícula"}
            onClick={() => editarCampo(p, "matricula")}
          />
          {esBase ? (
            <>
              <FilaLista
                titulo="Turno"
                valor={p.turno ? TURNOS_LABORALES[p.turno as TurnoLaboral] : "Sin turno"}
                onClick={() => editarCampo(p, "turno")}
              />
              <FilaLista
                titulo="Telegram"
                valor={p.telegram ?? "Sin registrar"}
                onClick={() => editarCampo(p, "telegram_usuario")}
              />
            </>
          ) : (
            <FilaLista
              titulo="Grado"
              valor={p.grado ?? "Sin grado"}
              onClick={() => editarCampo(p, "grado")}
            />
          )}
        </Lista>

        {p.tipo === "residente" ? (
          <Lista
            titulo="Guardia y rotación"
            pie={
              p.activo
                ? "Todo residente pertenece a una guardia. Al cambiarla rige desde hoy; la anterior queda en su historia."
                : undefined
            }
          >
            <FilaLista
              icono={p.guardia ? "reloj-arena" : "atencion"}
              colorIcono={p.guardia ? "indigo" : "naranja"}
              titulo="Guardia"
              valor={
                p.guardia ? (
                  `Guardia ${p.guardia.nombre}`
                ) : (
                  <span className="font-semibold text-naranja-texto">Sin guardia asignada</span>
                )
              }
              onClick={p.activo ? () => editarGuardia(p) : undefined}
            />
            <FilaLista
              icono="calendario"
              colorIcono="gris"
              titulo="Rotación"
              valor={rotacion(p, anio)}
              onClick={p.activo ? () => editarRotacion(p) : undefined}
            />
          </Lista>
        ) : null}

        {esBase ? (
          <Lista titulo="Días asignados" pie="Los días en que opera y da consulta cada semana.">
            <FilaLista
              icono="bisturi"
              colorIcono="morado"
              titulo="Quirófano"
              valor={listaDias(p.dias.quirofano)}
              onClick={() => editarDias(p, "quirofano")}
            />
            <FilaLista
              icono="calendario"
              colorIcono="azul"
              titulo="Consulta"
              valor={listaDias(p.dias.consulta)}
              onClick={() => editarDias(p, "consulta")}
            />
          </Lista>
        ) : null}

        <Lista
          titulo="Ausencias"
          pie={
            esBase
              ? "Mientras dure una ausencia no recibe pacientes del rol; al volver retoma su lugar."
              : undefined
          }
        >
          {p.ausencias.map((a) => (
            <FilaLista
              key={a.id}
              icono="calendario"
              colorIcono={a.tipo === "vacaciones" ? "verde" : "naranja"}
              titulo={TIPOS_AUSENCIA[a.tipo]}
              detalle={periodo(a.desde, a.hasta, anio)}
              accesorio={
                <Menu
                  etiqueta={`Opciones de la ausencia ${periodo(a.desde, a.hasta, anio)}`}
                  claseDisparador="relative inline-flex size-9 items-center justify-center rounded-full text-acento active:bg-relleno after:absolute after:-inset-1 after:content-['']"
                  opciones={[
                    {
                      etiqueta: "Quitar ausencia",
                      icono: "basura",
                      destructiva: true,
                      alElegir: () => quitarAusencia(p, a),
                    },
                  ]}
                />
              }
            />
          ))}
          {p.activo ? (
            <FilaLista
              accion
              titulo="Registrar ausencia…"
              href={`/jefatura/plantilla/${p.id}/ausencia?volver=${clase}`}
              transicion="presentar"
            />
          ) : (
            <FilaLista titulo="Sin ausencias por venir" />
          )}
        </Lista>

        {esBase && p.activo ? (
          <Lista titulo="Rol de médico tratante">
            <FilaLista
              icono="ordenar"
              colorIcono="indigo"
              titulo="Lugar en el rol"
              valor={p.ordenRol ? `${p.ordenRol}.º` : "Fuera del rol"}
              href="/jefatura/rol"
            />
          </Lista>
        ) : null}

        <Lista
          titulo="Acceso"
          pie={
            p.activo
              ? "Su enlace es solo suyo: quien lo abre entra con su nombre. Regenerarlo o revocarlo no afecta a nadie más."
              : "Al darla de baja se revocó su enlace y se cerraron sus dispositivos."
          }
        >
          {p.activo ? (
            p.enlace ? (
              <>
                <FilaLista
                  icono="escudo"
                  colorIcono={p.enlace.agotado ? "naranja" : "gris"}
                  titulo="Enlace personal"
                  detalle={
                    p.enlace.agotado
                      ? "Llegó al máximo de dispositivos: ya no abre. Regenéralo si cambió de teléfono."
                      : `Creado el ${fechaHoraMerida(new Date(p.enlace.desde))}`
                  }
                  valor={`${p.enlace.dispositivos} disp.`}
                />
                <FilaLista
                  accion
                  titulo="Regenerar enlace…"
                  onClick={() => setConfirmar("regenerar")}
                />
                <FilaLista
                  accion
                  destructiva
                  titulo="Revocar enlace…"
                  onClick={() => setConfirmar("revocar")}
                />
              </>
            ) : (
              <FilaLista
                accion
                titulo={ocupado ? "Creando enlace…" : "Crear enlace"}
                deshabilitada={ocupado}
                onClick={() => crearEnlace(p)}
              />
            )
          ) : null}
          <FilaLista
            icono="telefono"
            colorIcono="gris"
            titulo="Dispositivos con su nombre"
            valor={String(p.dispositivos)}
          />
          {p.dispositivos > 0 ? (
            <FilaLista
              accion
              destructiva
              titulo="Cerrar sus dispositivos…"
              onClick={() => setConfirmar("dispositivos")}
            />
          ) : null}
          {p.activo && p.finRotacion ? (
            <FilaLista
              icono="calendario"
              colorIcono="gris"
              titulo="Acceso hasta"
              valor={fechaCorta(p.finRotacion, anio)}
              onClick={() => editarRotacion(p)}
            />
          ) : null}
        </Lista>

        {p.activo && (p.tipo === "medico_base" || p.tipo === "residente") ? (
          <CodigosDeAcceso key={p.id} personaId={p.id} nombre={p.nombre} />
        ) : null}

        {p.activo ? (
          <Lista
            titulo="PIN"
            pie="Lo crea cada quien en Mi acceso; sirve para la computadora del piso. Nadie más lo ve."
          >
            {p.pinBloqueadoHasta ? (
              <>
                <FilaLista
                  icono="candado"
                  colorIcono="rojo"
                  titulo="PIN bloqueado"
                  detalle={`Cinco intentos fallidos. Se libera solo a las ${fechaHoraMerida(new Date(p.pinBloqueadoHasta))}.`}
                />
                <FilaLista
                  accion
                  titulo={ocupado ? "Desbloqueando…" : "Desbloquear PIN"}
                  deshabilitada={ocupado}
                  onClick={() => quitarBloqueoPin(p)}
                />
              </>
            ) : null}
            <FilaLista
              accion
              destructiva
              titulo="Restablecer PIN…"
              onClick={() => setConfirmar("restablecer_pin")}
            />
          </Lista>
        ) : null}

        {esBase && p.activo ? (
          <Lista
            titulo="Jefe suplente"
            pie="En esas fechas tiene los permisos de jefe con su propia cuenta; todo queda a su nombre."
          >
            {p.suplencias.map((x) => (
              <FilaLista
                key={x.id}
                icono="persona"
                colorIcono="indigo"
                titulo="Suplencia"
                detalle={periodo(x.desde, x.hasta, anio)}
                accesorio={
                  <Menu
                    etiqueta={`Opciones de la suplencia ${periodo(x.desde, x.hasta, anio)}`}
                    claseDisparador="relative inline-flex size-9 items-center justify-center rounded-full text-acento active:bg-relleno after:absolute after:-inset-1 after:content-['']"
                    opciones={[
                      {
                        etiqueta: "Anular suplencia",
                        icono: "basura",
                        destructiva: true,
                        alElegir: () => quitarSuplencia(p, x.id),
                      },
                    ]}
                  />
                }
              />
            ))}
            <FilaLista accion titulo="Nombrar suplente…" onClick={() => pedirSuplencia(p)} />
            {p.suplencias.length > 0 || p.tieneCuenta ? (
              <FilaLista
                accion
                titulo={p.tieneCuenta ? "Enlace para contraseña nueva" : "Crear su cuenta"}
                deshabilitada={ocupado}
                onClick={() => enlaceDeCuenta(p)}
              />
            ) : null}
          </Lista>
        ) : null}

        <Lista>
          {p.activo ? (
            <FilaLista
              accion
              destructiva
              titulo="Dar de baja…"
              onClick={() => setConfirmar("baja")}
            />
          ) : (
            <FilaLista accion titulo="Reactivar" onClick={() => alternarActivo(p)} />
          )}
        </Lista>
      </div>
    );
  }

  const filtros = (
    <ControlSegmentado
      etiqueta="Mostrar"
      valor={filtro}
      alCambiar={(v) => setFiltro(v as Filtro)}
      opciones={[
        { valor: "activos", etiqueta: "Activos" },
        { valor: "inactivos", etiqueta: "Inactivos" },
      ]}
    />
  );
  const vacio = (
    <EstadoVacio
      icono={busqueda ? "lupa" : clase === "base" ? "estetoscopio" : "personas"}
      titulo={
        busqueda
          ? "Sin resultados"
          : filtro === "activos"
            ? clase === "base"
              ? "Aún no hay médicos de base"
              : "Aún no hay residentes"
            : "Nadie inactivo"
      }
      descripcion={
        busqueda
          ? "Nadie coincide con la búsqueda."
          : filtro === "activos"
            ? clase === "base"
              ? "Da de alta a los médicos de base del servicio: matrícula, turno y si reciben pacientes por rol."
              : "Da de alta a los residentes con su grado y su guardia."
            : "Quien des de baja aparece aquí y se puede reactivar."
      }
      accion={
        !busqueda && filtro === "activos" ? (
          <EnlaceTransicion
            href={rutaAlta}
            transicion="presentar"
            className={clasesBoton({ variante: "gris" })}
          >
            {clase === "base" ? "Dar de alta a un médico" : "Dar de alta a un residente"}
          </EnlaceTransicion>
        ) : undefined
      }
    />
  );
  const avisoSinGuardia =
    sinGuardia > 0 && filtro === "activos" ? (
      <Aviso tono="atencion" titulo="Residentes sin guardia asignada">
        {sinGuardia === 1
          ? "Un residente aún no tiene guardia: ábrelo y elige la suya. Mientras tanto no aparece en el rol de guardias."
          : `${sinGuardia} residentes aún no tienen guardia: abre a cada uno y elige la suya. Mientras tanto no aparecen en el rol de guardias.`}
      </Aviso>
    ) : null;
  const activos = personas.filter((p) => p.activo).length;

  return (
    <>
      {/* ───────── Teléfono: lista agrupada; la ficha entra empujando ───────── */}
      <div className="lg:hidden">
        <Pantalla
          titulo={titulo}
          subtitulo={`${activos} ${activos === 1 ? "activo" : "activos"}`}
          acciones={
            <EnlaceTransicion
              href={rutaAlta}
              transicion="presentar"
              aria-label={
                clase === "base" ? "Dar de alta a un médico" : "Dar de alta a un residente"
              }
              className="vidrio vidrio-barra boton-resorte texto-sobre-vidrio relative inline-flex size-10 items-center justify-center rounded-full text-acento after:absolute after:-inset-0.5 after:content-['']"
            >
              <Icono nombre="mas" tamano={20} grosor={2.4} />
            </EnlaceTransicion>
          }
          encabezado={
            <div className="flex flex-col gap-3">
              <BarraBusqueda
                valor={busqueda}
                alCambiar={setBusqueda}
                marcador="Buscar nombre o matrícula"
              />
              <div className="[&>div]:w-full">{filtros}</div>
            </div>
          }
        >
          <div className="flex flex-col gap-6 pb-8">
            {elegida ? null : avisos}
            {avisoSinGuardia}
            {visibles.length === 0
              ? vacio
              : grupos.map((g) => (
                  <Lista key={g.clave} titulo={`${g.titulo} · ${g.personas.length}`}>
                    {g.personas.map((p) => (
                      <FilaLista
                        key={p.id}
                        onClick={() => setActiva(p.id)}
                        inicio={<Avatar texto={iniciales(p.nombre)} semilla={p.id} />}
                        titulo={
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold">{p.nombre}</span>
                            {p.ausenteHoy ? (
                              <Insignia tono="naranja" icono="calendario">
                                {TIPOS_AUSENCIA[p.ausenteHoy.tipo]}
                              </Insignia>
                            ) : null}
                          </span>
                        }
                        detalle={detalleFila(p, anio)}
                      />
                    ))}
                  </Lista>
                ))}
          </div>
        </Pantalla>
      </div>

      <PantallaEmpujada
        abierto={elegida !== null}
        alVolver={() => setActiva(null)}
        titulo={elegida?.nombre ?? ""}
        volverEtiqueta={titulo}
      >
        {elegida ? (
          <div className="mx-auto max-w-2xl px-4">
            <h2 className="pb-4 text-titulo-1 text-texto">{elegida.nombre}</h2>
            {ficha(elegida)}
          </div>
        ) : null}
      </PantallaEmpujada>

      {/* ───────── Escritorio: barra de herramientas + tabla densa + inspector ───────── */}
      <div className="hidden min-h-dvh flex-col gap-2 py-2 pr-2 lg:flex">
        <BarraHerramientas
          titulo={titulo}
          subtitulo={`${activos} activos · ${personas.filter((p) => !p.activo).length} inactivos`}
          acciones={
            <EnlaceTransicion
              href={rutaAlta}
              transicion="presentar"
              className="boton-resorte ml-1 inline-flex h-8 items-center gap-1.5 rounded-[0.5rem] bg-acento-solido px-3 text-pie font-semibold text-sobre-acento"
            >
              <Icono nombre="persona-mas" tamano={15} grosor={2.4} />
              Alta
            </EnlaceTransicion>
          }
        >
          <label className="relative flex h-8 w-[clamp(11rem,17vw,20rem)] items-center rounded-[0.5rem] bg-relleno">
            <span className="sr-only">Buscar en {titulo.toLowerCase()}</span>
            <Icono nombre="lupa" tamano={14} className="absolute left-2 text-texto-secundario" />
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar nombre o matrícula"
              className="h-full w-full bg-transparent pr-2 pl-7 text-pie text-texto outline-none placeholder:text-texto-secundario"
            />
          </label>
          {filtros}
        </BarraHerramientas>

        <div
          className="flex min-w-0 flex-col gap-2"
          data-reserva-inspector={elegida ? "si" : "no"}
          style={{ paddingRight: elegida ? ANCHO_INSPECTOR + 8 : undefined }}
        >
          {elegida ? null : avisos}
          {avisoSinGuardia}
          {clase === "base" || visibles.length === 0 ? (
            <TablaDatos
              titulo={`${titulo} del servicio (datos de prueba)`}
              columnas={columnas(clase, anio)}
              filas={visibles}
              claveFila={(p) => p.id}
              seleccion={seleccion}
              alCambiarSeleccion={setSeleccion}
              activa={activa}
              alActivar={abrirEnEscritorio}
              textoFila={(p) => textoCopia(clase, p)}
              encabezadoCopia={ENCABEZADO_COPIA[clase]}
              alCopiar={setCopiado}
              etiquetaFila={(p) => `${p.nombre}, ${detalleFila(p, anio)}`}
              ordenInicial={{ clave: "nombre", direccion: "asc" }}
              altoMaximo="calc(100dvh - 6.75rem)"
              vacio={vacio}
            />
          ) : (
            // Residentes agrupados por guardia: una tabla por guardia, en el orden del catálogo.
            grupos.map((g) => (
              <section key={g.clave} aria-label={g.titulo} className="flex flex-col gap-1.5">
                <h2
                  className={clases(
                    "mx-1.5 mt-2 text-[0.75rem] font-semibold tracking-[0.04em] uppercase",
                    g.atencion ? "text-naranja-texto" : "text-texto-secundario",
                  )}
                >
                  {g.titulo} · {g.personas.length}
                </h2>
                <TablaDatos
                  titulo={`${g.titulo} (datos de prueba)`}
                  columnas={columnas(clase, anio)}
                  filas={g.personas}
                  claveFila={(p) => p.id}
                  seleccion={seleccion}
                  alCambiarSeleccion={setSeleccion}
                  activa={activa}
                  alActivar={abrirEnEscritorio}
                  textoFila={(p) => textoCopia(clase, p)}
                  encabezadoCopia={ENCABEZADO_COPIA[clase]}
                  alCopiar={setCopiado}
                  etiquetaFila={(p) => `${p.nombre}, ${detalleFila(p, anio)}`}
                  ordenInicial={{ clave: "grado", direccion: "desc" }}
                  altoMaximo="none"
                  vacio={vacio}
                />
              </section>
            ))
          )}
        </div>
      </div>

      <Inspector
        abierto={elegida !== null}
        alCerrar={() => setActiva(null)}
        ancho={ANCHO_INSPECTOR}
        arriba={arribaInspector}
        titulo={elegida?.nombre ?? ""}
        subtitulo={elegida ? detalleFila(elegida, anio) : ""}
      >
        {elegida ? ficha(elegida) : null}
      </Inspector>

      <Pregunta
        abierta={edicion !== null}
        titulo={edicion?.titulo ?? ""}
        descripcion={elegida?.nombre}
        definicion={edicion?.definicion ?? null}
        vaciable={edicion?.vaciable}
        alCerrar={() => setEdicion(null)}
        alGuardar={(v) => edicion?.guardar(v)}
        guardando={ocupado}
        error={error}
      />

      <Alerta
        abierto={confirmar === "baja" && elegida !== null}
        alCerrar={() => setConfirmar(null)}
        icono="persona"
        tonoIcono="rojo"
        titulo={`¿Dar de baja a ${elegida?.nombre ?? ""}?`}
        mensaje={
          elegida?.tipo === "medico_base"
            ? "Sale de la lista de nombres y del rol de médico tratante. No se borra nada: lo puedes reactivar."
            : "Sale de la lista de nombres. No se borra nada: lo puedes reactivar."
        }
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmar(null) },
          {
            etiqueta: "Dar de baja",
            estilo: "destructiva",
            alElegir: () => elegida && alternarActivo(elegida),
          },
        ]}
      />

      <Alerta
        abierto={confirmar === "dispositivos" && elegida !== null}
        alCerrar={() => setConfirmar(null)}
        icono="telefono"
        tonoIcono="rojo"
        titulo={`¿Cerrar los dispositivos de ${elegida?.nombre ?? ""}?`}
        mensaje="Su enlace sigue sirviendo: tendrá que abrirlo otra vez para entrar."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmar(null) },
          {
            etiqueta: "Cerrar",
            estilo: "destructiva",
            alElegir: () => elegida && cerrarDispositivos(elegida),
          },
        ]}
      />

      <Alerta
        abierto={confirmar === "regenerar" && elegida !== null}
        alCerrar={() => setConfirmar(null)}
        icono="escudo"
        tonoIcono="naranja"
        titulo={`¿Regenerar el enlace de ${elegida?.nombre ?? ""}?`}
        mensaje="El enlace anterior deja de servir y sus dispositivos quedan fuera. Nadie más se ve afectado."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmar(null) },
          { etiqueta: "Regenerar", alElegir: () => elegida && crearEnlace(elegida) },
        ]}
      />

      <Alerta
        abierto={confirmar === "revocar" && elegida !== null}
        alCerrar={() => setConfirmar(null)}
        icono="escudo"
        tonoIcono="rojo"
        titulo={`¿Revocar el enlace de ${elegida?.nombre ?? ""}?`}
        mensaje="Deja de servir y sus dispositivos quedan fuera hasta que le crees otro."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmar(null) },
          {
            etiqueta: "Revocar",
            estilo: "destructiva",
            alElegir: () => elegida && revocarEnlace(elegida),
          },
        ]}
      />

      <Alerta
        abierto={confirmar === "restablecer_pin" && elegida !== null}
        alCerrar={() => setConfirmar(null)}
        icono="candado"
        tonoIcono="rojo"
        titulo={`¿Restablecer el PIN de ${elegida?.nombre ?? ""}?`}
        mensaje="Se borra su PIN. Hasta que cree otro en Mi acceso no podrá capturar en la computadora del piso."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmar(null) },
          {
            etiqueta: "Restablecer",
            estilo: "destructiva",
            alElegir: () => elegida && borrarPin(elegida),
          },
        ]}
      />

      <EnlaceNuevo
        enlace={enlaceNuevo?.url ?? null}
        nombre={enlaceNuevo?.nombre ?? ""}
        titulo={enlaceNuevo?.titulo}
        descripcion={enlaceNuevo?.descripcion}
        alCerrar={() => setEnlaceNuevo(null)}
      />

      <Notificacion
        visible={copiado !== null}
        alCerrar={() => setCopiado(null)}
        titulo={copiado ?? ""}
        icono="copiar"
        tono="verde"
        duracion={2600}
      />
    </>
  );
}
