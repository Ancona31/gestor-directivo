"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import {
  Alerta,
  Aviso,
  Avatar,
  BarraBusqueda,
  Boton,
  ControlSegmentado,
  EstadoVacio,
  FilaLista,
  Hoja,
  Insignia,
  Lista,
  Menu,
  Notificacion,
  Pantalla,
  clasesControl,
  type OpcionMenu,
  useZona,
} from "@/componentes/ui";
import {
  accionesDe,
  coincideBusqueda,
  etiquetaAccion,
  insigniasDe,
  nombreTres,
  textoEnvio,
  textoGrupo,
  textoUltimoIngreso,
  type AccionAcceso,
  type PersonaAcceso,
} from "@/lib/acceso/accesos-jefatura";
import { TEXTO_FALTA } from "@/lib/acceso/configuracion-acceso";
import { fechaEn } from "@/lib/dominio/fechas";
import { fechaCorta, iniciales } from "@/lib/dominio/plantilla";
import { etiquetaProveedor } from "@/lib/acceso/proveedor";
import { quitarFotoDePersona } from "@/lib/servidor/acciones-foto";
import { anularCodigos } from "@/lib/servidor/codigos-jefatura";
import { entregarCodigosFaltantes } from "@/lib/servidor/envio-codigos";
import { bajaProveedor } from "@/lib/servidor/proveedores";
import { EntregarCodigos } from "../../_acceso/AgregarYEnviar";
import { ImprimirHojaCodigos, type TiraCodigo } from "../../_acceso/HojaCodigos";
import { cambiarRotacion, cerrarDispositivosDe, darDeBajaOReactivar } from "../acciones";
import { cambiarDireccionHospital } from "./acciones";
import { AgregarPersonas } from "./AgregarPersonas";
import { useTarjetaDeChoque } from "../_componentes/useTarjetaDeChoque";
import { BandejaSolicitudes } from "./BandejaSolicitudes";
import { InvitarConEnlace } from "./InvitarConEnlace";
import { AgregarProveedores } from "./AgregarProveedores";
import { FichaAcceso, type PedidoFicha, type VistaFicha } from "./FichaAcceso";
import type { LecturaAccesos } from "./datos";
import { TONO_INSIGNIA } from "./tonos";
import { congelar, vistoTrasChoque, type Visto } from "@/lib/dominio/guardado";
import {
  escribirRotacion,
  textoRotacion,
  type RotacionVista,
} from "@/lib/dominio/guardado-personas";
import { guardarAccion, noSabemos } from "@/lib/navegacion/acciones";

type Filtro = "" | "medico_base" | "residente" | "colegiada";

const GRUPO_TIRA = {
  medico_base: "Médico de base",
  residente: "Residente",
  colegiada: "Colegiada",
  proveedor: "Proveedor",
};

/** Mensajes de la maqueta J tras cada acción del «⋯». */
const AVISO: Partial<Record<AccionAcceso, string>> = {
  cerrar_equipos: "Sus equipos se cerraron. Su PIN sigue sirviendo.",
  anular_codigo: "Código anulado. Ya no sirve.",
};

const COLUMNAS =
  "grid-cols-[minmax(0,1fr)_44px] @[680px]:grid-cols-[minmax(0,2.3fr)_minmax(0,1.3fr)_minmax(0,1.6fr)_minmax(0,1.2fr)_44px]";

/**
 * Jefatura › Accesos (maqueta J; docs/especificacion/acceso.md §7): quién ya entra, a quién le
 * falta y qué hacer. Lista con estado por persona, filtro por grupo y búsqueda, el contador de la
 * transición (con «Entregar códigos a los N que faltan»), «Agregar personas» con su hoja de
 * códigos y, en el «⋯» de cada renglón, las acciones. Tocar el nombre abre su ficha (equipos,
 * registro y el código de 10 minutos). Debajo, los proveedores de material en su propia lista
 * (maqueta acceso-telegram.html, 9A): no cuentan en «N de M» ni entran en los filtros del personal;
 * mismo menú y misma ficha (más «Cambiar datos»), y su «Agregar proveedores».
 */
export function Accesos({
  lectura,
  arriba,
  abajo,
  vista = "todo",
}: {
  lectura: LecturaAccesos;
  /** Avisos de acceso sin leer (los arma el servidor). */
  arriba?: ReactNode;
  /** Camino a Dispositivos. */
  abajo?: ReactNode;
  /**
   * «proveedores»: solo la lista de proveedores con su «⋯», su ficha y «Agregar proveedores», sin
   * Pantalla propia (Configuración › Personas y acceso › Proveedores, entrega 2A). Por omisión,
   * la pantalla completa de siempre.
   */
  vista?: "todo" | "proveedores";
}) {
  const todo = vista === "todo";
  const router = useRouter();
  const parametros = useSearchParams();
  const {
    personas,
    colegiada,
    proveedores,
    empresas,
    resumen,
    direccion,
    fotos,
    origen,
    telegram,
    faltan: faltasDelAcceso,
    titular,
    invitacion,
    solicitudes,
  } = lectura;
  const [cambiarDireccion, setCambiarDireccion] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>("");
  const [busqueda, setBusqueda] = useState("");
  const [ficha, setFicha] = useState<{ id: string; vista: VistaFicha } | null>(() => {
    const id = parametros.get("persona");
    return id ? { id, vista: "ficha" } : null;
  });
  const [agregar, setAgregar] = useState(false);
  const [agregarProveedores, setAgregarProveedores] = useState(false);
  const [entregar, setEntregar] = useState(false);
  const [pendientes, setPendientes] = useState<TiraCodigo[]>([]);
  const [hojaAbierta, setHojaAbierta] = useState(false);
  const [quitarFoto, setQuitarFoto] = useState<PersonaAcceso | null>(null);
  const [baja, setBaja] = useState<PersonaAcceso | null>(null);
  const [fechaFin, setFechaFin] = useState<{
    p: PersonaAcceso;
    valor: string;
    /** Lo que decía al abrir: esta pantalla solo enseña la fecha. */
    visto: Visto<RotacionVista>;
    clave: string;
  } | null>(null);
  const { abrir: abrirChoque, tarjeta: tarjetaDeChoque } = useTarjetaDeChoque();
  const [faltantes, setFaltantes] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const ahora = useMemo(() => new Date(lectura.generadoEn), [lectura.generadoEn]);
  const zona = useZona();
  const hoy = fechaEn(ahora, zona);
  const anio = Number(hoy.slice(0, 4));

  const todas = useMemo(() => [...personas, ...(colegiada ?? [])], [personas, colegiada]);
  const visibles = useMemo(
    () =>
      (filtro === "colegiada"
        ? (colegiada ?? [])
        : filtro
          ? personas.filter((p) => p.grupo === filtro)
          : todas
      ).filter((p) => coincideBusqueda(p, busqueda)),
    [filtro, busqueda, personas, colegiada, todas],
  );
  const faltan = personas.filter(
    (p) =>
      p.estado === "falta_pin" || p.estado === "codigo_vencido" || p.estado === "codigo_anulado",
  );
  const elegida = ficha
    ? (todas.find((p) => p.id === ficha.id) ?? proveedores.find((p) => p.id === ficha.id) ?? null)
    : null;

  // Códigos impresos pendientes: avisar antes de salir de la página (se perderían).
  useEffect(() => {
    if (!pendientes.length) return;
    const antes = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", antes);
    return () => window.removeEventListener("beforeunload", antes);
  }, [pendientes.length]);

  function avisar(texto: string) {
    setError(null);
    setAviso(texto);
  }

  function guardarFin(
    p: PersonaAcceso,
    fin: string | null,
    visto: Visto<RotacionVista>,
    clave: string,
  ) {
    iniciar(async () => {
      const r = await cambiarRotacion(p.id, true, fin, { visto, clave }).catch(noSabemos);
      if (!r.ok) {
        const choque = "choque" in r ? r.choque : undefined;
        if (!choque) return setError(r.error);
        return abrirChoque(choque, {
          modo: "elegir",
          titulo: "La rotación ya cambió",
          descripcion: nombreTres(p.nombre),
          escribir: (_, valor) => escribirRotacion(valor, anio),
          tuyo: textoRotacion({ fin }, anio),
          alAbrir: `Al abrir decía «${textoRotacion({ fin: p.fin }, anio)}»`,
          textoDejar: "Dejar lo de ahora",
          textoPoner: "Poner lo mío",
          alPoner: () => guardarFin(p, fin, vistoTrasChoque(visto, choque), crypto.randomUUID()),
          alDejar: () => setFechaFin(null),
        });
      }
      setFechaFin(null);
      avisar(
        fin
          ? `${nombreTres(p.nombre)} rota hasta el ${fechaCorta(fin, anio)}: ese día termina su acceso.`
          : `${nombreTres(p.nombre)} es rotante, sin fecha de fin.`,
      );
    });
  }

  function aLaHoja(p: PersonaAcceso, codigo: string, venceEn: string) {
    setPendientes((ts) => [
      ...ts.filter((t) => t.persona !== p.id),
      {
        persona: p.id,
        nombre: p.nombre,
        grupo: GRUPO_TIRA[p.grupo],
        codigo,
        venceEn,
        fin: p.fin,
        ...(p.grupo === "proveedor" ? { linea: etiquetaProveedor(p.detalle) } : {}),
      },
    ]);
  }

  function pedir(pedido: PedidoFicha, p: PersonaAcceso) {
    setError(null);
    switch (pedido) {
      case "codigo_alta":
      case "codigo_pin":
        return setFicha({ id: p.id, vista: "codigo" });
      case "telefono":
        return setFicha({ id: p.id, vista: "telefono" });
      case "cambiar_datos":
        return setFicha({ id: p.id, vista: "datos" });
      case "ver_equipos":
        return setFicha({ id: p.id, vista: "ficha" });
      case "cerrar_equipos":
        return guardarAccion(
          iniciar,
          {
            nombre: "Cerrar sus equipos",
            accion: cerrarDispositivosDe,
            args: () => [p.id],
            repetible: false,
          },
          (r) => {
            if (!r.ok) return setError(r.error);
            avisar(AVISO.cerrar_equipos!);
          },
        );
      case "anular_codigo":
        return guardarAccion(
          iniciar,
          {
            nombre: "Anular sus códigos",
            accion: anularCodigos,
            args: () => [p.id],
            repetible: false,
          },
          (r) => {
            if (!r.ok) return setError("No se pudo anular. Vuelve a intentarlo.");
            avisar(AVISO.anular_codigo!);
          },
        );
      case "fecha_fin":
        setFicha(null);
        return setFechaFin({
          p,
          valor: p.fin ?? "",
          visto: congelar({ rotacion: { fin: p.fin } }),
          clave: crypto.randomUUID(),
        });
      case "quitar_foto":
        setFicha(null);
        return setQuitarFoto(p);
      case "baja":
        setFicha(null);
        return setBaja(p);
    }
  }

  function opciones(p: PersonaAcceso): OpcionMenu[] {
    const lista: OpcionMenu[] = accionesDe(p).map((a) => ({
      etiqueta: etiquetaAccion(a, p),
      alElegir: () => pedir(a, p),
    }));
    if (fotos[p.id])
      lista.push({ etiqueta: "Quitar foto", alElegir: () => pedir("quitar_foto", p) });
    lista.push({ etiqueta: "Dar de baja", destructiva: true, alElegir: () => pedir("baja", p) });
    return lista;
  }

  const porcentaje = resumen.total ? Math.round((resumen.conPin / resumen.total) * 100) : 0;
  const sinPin = Math.max(0, resumen.total - resumen.conPin);
  const plazo = textoDelPlazo(resumen, sinPin, anio);
  // La dirección sin «https://», como la escribe la gente («entrar.ejemplo.mx/h/…»).
  const hostVisible = origen.replace(/^https?:\/\//, "");
  const subtitulo = [direccion.servicio, direccion.hospital].filter(Boolean).join(" · ");

  const envolver = (contenido: ReactNode) =>
    todo ? (
      <Pantalla
        titulo="Accesos"
        subtitulo={subtitulo}
        ancho="amplio"
        compactoEscritorio
        aLaDerecha={
          <Boton icono="mas" onClick={() => setAgregar(true)} data-agregar-personas="">
            Agregar personas
          </Boton>
        }
      >
        {contenido}
      </Pantalla>
    ) : (
      contenido
    );

  return envolver(
    <>
      <div className="flex flex-col gap-6 pb-8">
        {todo && faltasDelAcceso.length ? (
          <Aviso tono="error" titulo="Falta configurar el acceso" className="text-pretty">
            <ul className="flex list-none flex-col gap-1.5 pl-0" data-faltas-del-acceso="">
              {faltasDelAcceso.map((f) => (
                <li key={f} data-falta={f}>
                  {TEXTO_FALTA[f]}
                </li>
              ))}
              {/* El plazo de los enlaces no se pausa en silencio: si ya corre y la clave falta, se
                  dice que la fecha sigue y que hoy nadie puede crear su PIN. */}
              {resumen.enlacesHasta &&
              resumen.conEnlace > 0 &&
              faltasDelAcceso.some((f) => f.startsWith("pimienta_")) ? (
                <li data-falta="plazo_corre">
                  Los enlaces anteriores se apagan el {fechaCorta(resumen.enlacesHasta, anio)} y hoy
                  nadie puede crear su PIN.
                </li>
              ) : null}
            </ul>
          </Aviso>
        ) : null}
        {todo ? arriba : null}

        {todo && invitacion ? (
          <InvitarConEnlace
            codigo={invitacion.codigo}
            recibe={invitacion.recibe}
            esperan={solicitudes.filter((x) => x.estado === "pendiente").length}
            origen={origen}
            servicio={direccion.servicio}
            hospital={direccion.hospital}
            titular={titular}
            alAviso={avisar}
            alError={(e) => {
              setAviso(null);
              setError(e);
            }}
          />
        ) : null}

        {todo ? (
          <>
            <section
              aria-label="Cambio a PIN"
              className="esquina-continua flex flex-col gap-2 rounded-grupo bg-superficie px-4 py-3"
            >
              <span className="text-cuerpo text-texto">
                <b className="font-redondeada text-titulo-3 tabular-nums">
                  {resumen.conPin} de {resumen.total}
                </b>{" "}
                ya crearon su PIN
              </span>
              <span
                className="h-2 overflow-hidden rounded-full bg-relleno-fuerte"
                role="progressbar"
                aria-valuenow={porcentaje}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Ya crearon su PIN"
              >
                <span
                  className="block h-full rounded-full bg-verde transition-[width] duration-(--duracion-media) motion-reduce:transition-none"
                  style={{ width: `${porcentaje}%` }}
                />
              </span>
              {plazo ? (
                <small className="text-pie text-pretty text-texto-secundario" data-plazo-enlaces="">
                  {plazo}
                </small>
              ) : null}
              {faltan.length ? (
                <div className="pt-1">
                  <Boton
                    variante="tintado"
                    tamano="compacto"
                    icono="enviar"
                    onClick={() => setFaltantes(true)}
                    data-entregar-faltantes=""
                    className="h-auto min-h-9 py-1.5 text-left whitespace-normal"
                  >
                    {faltan.length === 1
                      ? "Entregar código a la persona que falta"
                      : `Entregar códigos a los ${faltan.length} que faltan`}
                  </Boton>
                </div>
              ) : null}
            </section>

            <Lista
              titulo="Dirección para entrar"
              pie={
                titular
                  ? "Cada quien la abre una vez en su teléfono (o escanea el QR de su hoja). Si se filtra, cámbiala."
                  : "Cada quien la abre una vez en su teléfono (o escanea el QR de su hoja)."
              }
            >
              <FilaLista
                icono="edificio"
                colorIcono="azul"
                titulo={
                  direccion.codigo ? (
                    // Se parte solo después de una «/» (o dentro de un dominio muy largo); el código
                    // nunca se parte.
                    <span className="select-all" data-direccion="">
                      <span className="[overflow-wrap:anywhere]">{hostVisible}/</span>
                      <wbr />
                      h/
                      <wbr />
                      <span className="whitespace-nowrap">{direccion.codigo}</span>
                    </span>
                  ) : (
                    "Sin dirección"
                  )
                }
                detalle={direccion.hospital || undefined}
              />
              {titular ? (
                <FilaLista
                  titulo="Cambiar dirección…"
                  accion
                  onClick={() => setCambiarDireccion(true)}
                  deshabilitada={ocupado}
                />
              ) : null}
            </Lista>
          </>
        ) : null}

        {pendientes.length && !hojaAbierta ? (
          <Aviso
            tono="info"
            accion={
              <Boton variante="tintado" tamano="compacto" onClick={() => setHojaAbierta(true)}>
                Ver hoja
              </Boton>
            }
          >
            {pendientes.length === 1
              ? "1 código listo para imprimir."
              : `${pendientes.length} códigos listos para imprimir.`}
          </Aviso>
        ) : null}
        {error ? (
          <Aviso tono="error" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}

        {todo && solicitudes.length ? (
          <BandejaSolicitudes
            solicitudes={solicitudes}
            guardias={lectura.guardias}
            servicio={direccion.servicio}
            generadoEn={lectura.generadoEn}
            alError={(e) => {
              setAviso(null);
              setError(e);
            }}
          />
        ) : null}

        {todo ? (
          <div className="flex flex-col gap-3 @container">
            <h2 className="-mb-1.5 px-4 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
              Personal
            </h2>
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <ControlSegmentado
                etiqueta="Grupo"
                opciones={[
                  { valor: "", etiqueta: "Todos" },
                  {
                    valor: "medico_base",
                    // En el teléfono los segmentos miden lo mismo: «De base» cabe entero.
                    etiqueta: (
                      <>
                        <span className="sm:hidden">De base</span>
                        <span className="hidden sm:inline">Médicos de base</span>
                      </>
                    ),
                    etiquetaAccesible: "Médicos de base",
                  },
                  { valor: "residente", etiqueta: "Residentes" },
                  ...(colegiada ? [{ valor: "colegiada", etiqueta: "Colegiada" }] : []),
                ]}
                valor={filtro}
                alCambiar={(v) => setFiltro(v as Filtro)}
                className="max-w-full overflow-x-auto"
              />
              <BarraBusqueda
                valor={busqueda}
                alCambiar={setBusqueda}
                marcador="Buscar por nombre"
                etiqueta="Buscar por nombre"
                className="md:max-w-xs"
              />
            </div>

            <div className="esquina-continua @container overflow-visible rounded-grupo bg-superficie">
              <Encabezados segunda="Grupo" />
              {visibles.length === 0 ? (
                <div className="px-4 py-8">
                  <EstadoVacio
                    icono="personas"
                    titulo={busqueda ? "Nadie con ese nombre" : "Nadie en este grupo"}
                    descripcion={
                      busqueda
                        ? "Revisa cómo lo escribiste."
                        : "Agrega personas pegando la lista de nombres."
                    }
                  />
                </div>
              ) : (
                <ul aria-label="Personas" className="divide-y divide-separador">
                  {visibles.map((p) => (
                    <Renglon
                      key={p.id}
                      p={p}
                      foto={fotos[p.id] ?? null}
                      anio={anio}
                      ahora={ahora}
                      opciones={p.grupo === "colegiada" ? null : opciones(p)}
                      alAbrir={() => setFicha({ id: p.id, vista: "ficha" })}
                    />
                  ))}
                </ul>
              )}
            </div>
            <p className="px-4 text-pie text-texto-secundario">
              Los PIN olvidados los resuelve cada quien con su huella. Solo si alguien no trae su
              teléfono, le mandas un código desde «⋯».
            </p>
          </div>
        ) : null}

        <section
          aria-labelledby="titulo-proveedores"
          className="flex flex-col gap-1.5 @container"
          data-proveedores=""
        >
          <h2
            id="titulo-proveedores"
            className="px-4 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase"
          >
            Proveedores
          </h2>
          <div className="esquina-continua @container overflow-visible rounded-grupo bg-superficie">
            {proveedores.length ? (
              <>
                <Encabezados segunda="Empresa" />
                <ul aria-label="Proveedores" className="divide-y divide-separador">
                  {proveedores.map((p) => (
                    <Renglon
                      key={p.id}
                      p={p}
                      foto={null}
                      anio={anio}
                      ahora={ahora}
                      opciones={opciones(p)}
                      alAbrir={() => setFicha({ id: p.id, vista: "ficha" })}
                    />
                  ))}
                </ul>
              </>
            ) : (
              <p className="px-4 py-3 text-cuerpo text-texto-secundario">
                Aún no hay proveedores con acceso.
              </p>
            )}
          </div>
          <p className="px-4 text-pie text-texto-secundario">
            Solo ven su página de solicitudes de material. No ven Piso ni la colegiada.
          </p>
          <div className="pt-1.5 md:max-w-xs">
            <Boton
              ancho="completo"
              variante="secundario"
              icono="mas"
              onClick={() => setAgregarProveedores(true)}
              data-agregar-proveedores=""
            >
              Agregar proveedores
            </Boton>
          </div>
        </section>

        {todo ? abajo : null}
      </div>

      <FichaAcceso
        persona={elegida}
        foto={elegida ? (fotos[elegida.id] ?? null) : null}
        vistaInicial={ficha?.vista ?? "ficha"}
        telegram={telegram}
        empresas={empresas}
        alImprimir={(p, codigo, venceEn) => {
          aLaHoja(p, codigo, venceEn);
          setHojaAbierta(true);
        }}
        alCerrar={() => {
          setFicha(null);
          if (parametros.get("persona")) router.replace("/jefatura/accesos", { scroll: false });
        }}
        alPedir={pedir}
        alAviso={avisar}
      />

      <AgregarPersonas
        abierta={agregar}
        alCerrar={() => setAgregar(false)}
        existentes={personas.map((p) => p.nombre)}
        telegram={telegram}
        datosHoja={{
          hospital: direccion.hospital,
          servicio: direccion.servicio,
          codigoHospital: direccion.codigo,
          origen,
        }}
      />

      <AgregarProveedores
        abierta={agregarProveedores}
        alCerrar={() => setAgregarProveedores(false)}
        existentes={proveedores.map((p) => p.nombre)}
        empresas={empresas}
        telegram={telegram}
        datosHoja={{
          hospital: direccion.hospital,
          servicio: direccion.servicio,
          codigoHospital: direccion.codigo,
          origen,
        }}
      />

      <EntregarCodigos
        abierta={entregar}
        alCerrar={() => setEntregar(false)}
        telegram={telegram}
        cuantas={faltan.length}
        entregar={(porTelegram) => entregarCodigosFaltantes(porTelegram).catch(noSabemos)}
        tiraDe={(c) => {
          const p = personas.find((x) => x.id === c.personaId);
          return {
            persona: c.personaId,
            nombre: c.nombre,
            grupo: p ? GRUPO_TIRA[p.grupo] : "Personal",
            codigo: c.codigo ?? "",
            venceEn: c.venceEn ?? "",
            fin: p?.fin ?? null,
          };
        }}
        datosHoja={{
          hospital: direccion.hospital,
          servicio: direccion.servicio,
          codigoHospital: direccion.codigo,
          origen,
        }}
      />

      <ImprimirHojaCodigos
        abierta={hojaAbierta && pendientes.length > 0}
        tiras={pendientes}
        datos={{
          hospital: direccion.hospital,
          servicio: direccion.servicio,
          codigoHospital: direccion.codigo,
          origen,
        }}
        alCerrar={() => setHojaAbierta(false)}
        alTerminar={() => {
          setHojaAbierta(false);
          setPendientes([]);
        }}
      />

      <Alerta
        abierto={faltantes}
        alCerrar={() => setFaltantes(false)}
        icono="enviar"
        titulo={faltan.length === 1 ? "¿Entregar un código nuevo?" : "¿Entregar códigos nuevos?"}
        mensaje={
          telegram
            ? `Se mandará un código nuevo a ${faltan.length === 1 ? "1 persona" : `${faltan.length} personas`}; su código anterior deja de servir.`
            : `Se hará un código nuevo para ${faltan.length === 1 ? "1 persona" : `${faltan.length} personas`}; su código anterior deja de servir. Telegram no está configurado: se lo compartes tú o imprimes su hoja.`
        }
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setFaltantes(false) },
          {
            etiqueta: "Entregar",
            alElegir: () => {
              setFaltantes(false);
              setEntregar(true);
            },
          },
        ]}
      />

      <Alerta
        abierto={quitarFoto !== null}
        alCerrar={() => setQuitarFoto(null)}
        titulo="¿Quitar la foto?"
        mensaje={`Se quitará la foto de ${quitarFoto?.nombre ?? ""}. Si es residente, tendrá que subir otra al volver a entrar.`}
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setQuitarFoto(null) },
          {
            etiqueta: "Quitar",
            estilo: "destructiva",
            alElegir: () => {
              const p = quitarFoto;
              setQuitarFoto(null);
              if (!p) return;
              guardarAccion(
                iniciar,
                {
                  nombre: "Quitar su foto",
                  accion: quitarFotoDePersona,
                  args: () => [p.id],
                  repetible: false,
                },
                (r) => {
                  if (!r.ok) return setError(r.error);
                  avisar("Foto quitada.");
                  router.refresh();
                },
              );
            },
          },
        ]}
      />

      <Alerta
        abierto={baja !== null}
        alCerrar={() => setBaja(null)}
        titulo={`¿Dar de baja a ${baja?.grupo === "proveedor" ? nombreTres(baja.nombre) : (baja?.nombre ?? "")}?`}
        mensaje={
          baja?.grupo === "proveedor"
            ? "Deja de entrar desde este momento, en todos sus equipos. Lo que confirmó se conserva."
            : "Deja de entrar desde este momento, en todos sus equipos. Lo que capturó se conserva."
        }
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setBaja(null) },
          {
            etiqueta: "Dar de baja",
            estilo: "destructiva",
            alElegir: () => {
              const p = baja;
              setBaja(null);
              if (!p) return;
              iniciar(async () => {
                if (p.grupo === "proveedor") {
                  const r = await bajaProveedor(p.id).catch(noSabemos);
                  if (!r.ok) return setError(r.error);
                  return avisar("Dado de baja.");
                }
                const r = await darDeBajaOReactivar(p.id, false, crypto.randomUUID()).catch(
                  noSabemos,
                );
                if (!r.ok) return setError(r.error);
                avisar(`${nombreTres(p.nombre)} ya no puede entrar.`);
              });
            },
          },
        ]}
      />

      <Hoja
        abierto={fechaFin !== null}
        alCerrar={() => setFechaFin(null)}
        titulo="Fin de rotación"
        tamano="chico"
        accionIzquierda={
          <Boton variante="plano" onClick={() => setFechaFin(null)}>
            Cancelar
          </Boton>
        }
        accionDerecha={
          <Boton
            variante="plano"
            cargando={ocupado}
            onClick={() => {
              if (fechaFin)
                guardarFin(fechaFin.p, fechaFin.valor || null, fechaFin.visto, fechaFin.clave);
            }}
          >
            Guardar
          </Boton>
        }
      >
        <div className="flex flex-col gap-2 pb-4">
          <label className="px-4 text-pie text-texto-secundario" htmlFor="fin-de-rotacion">
            Termina el
          </label>
          <input
            id="fin-de-rotacion"
            type="date"
            min={hoy}
            value={fechaFin?.valor ?? ""}
            onChange={(e) =>
              setFechaFin((f) =>
                f ? { ...f, valor: e.target.value, clave: crypto.randomUUID() } : f,
              )
            }
            className={clasesControl}
          />
          <p className="px-4 text-pie text-texto-secundario">Ese día su acceso se apaga solo.</p>
        </div>
      </Hoja>
      {tarjetaDeChoque}

      <Alerta
        abierto={cambiarDireccion}
        alCerrar={() => setCambiarDireccion(false)}
        icono="atencion"
        tonoIcono="naranja"
        titulo="¿Cambiar la dirección del hospital?"
        mensaje="La dirección anterior deja de servir; hay que volver a compartir la nueva. Quien ya tiene su sesión abierta sigue entrando."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setCambiarDireccion(false) },
          {
            etiqueta: "Cambiar",
            estilo: "destructiva",
            alElegir: () => {
              setCambiarDireccion(false);
              guardarAccion(
                iniciar,
                {
                  nombre: "Cambiar la dirección del hospital",
                  accion: cambiarDireccionHospital,
                  args: () => [],
                  repetible: false,
                },
                (r) => {
                  if (!r.ok) return setError(r.error);
                  avisar("Dirección cambiada. Compártela de nuevo.");
                  router.refresh();
                },
              );
            },
          },
        ]}
      />

      <Notificacion
        visible={aviso !== null}
        alCerrar={() => setAviso(null)}
        titulo={aviso ?? ""}
        icono="cheque"
        tono="verde"
        duracion={2600}
      />
    </>,
  );
}

/** Encabezados de columna en pantalla ancha (la segunda: «Grupo» o «Empresa»). */
function Encabezados({ segunda }: { segunda: string }) {
  return (
    <div
      aria-hidden="true"
      className={`hidden min-h-9 items-center gap-x-3 rounded-t-grupo bg-superficie-hundida py-1.5 pr-1.5 pl-4 text-leyenda font-semibold text-texto-secundario @[680px]:grid ${COLUMNAS}`}
    >
      <span>Nombre</span>
      <span>{segunda}</span>
      <span>Estado</span>
      <span>Último ingreso</span>
      <span />
    </div>
  );
}

function Renglon({
  p,
  foto,
  anio,
  ahora,
  opciones,
  alAbrir,
}: {
  p: PersonaAcceso;
  foto: string | null;
  anio: number;
  ahora: Date;
  opciones: OpcionMenu[] | null;
  alAbrir: () => void;
}) {
  const zona = useZona();
  // El proveedor: su empresa bajo el nombre (maqueta 9A); los demás, su grupo.
  const grupo = p.grupo === "proveedor" ? (p.detalle ?? etiquetaProveedor(null)) : textoGrupo(p);
  // En el teléfono no hay columna de último ingreso: cómo va la entrega de su código, debajo.
  const envio = p.ultimoIngreso ? null : textoEnvio(p, ahora, zona);
  const insignias = insigniasDe(p, anio).map((i) => (
    <Insignia key={i.texto} tono={TONO_INSIGNIA[i.tono]}>
      {i.texto}
    </Insignia>
  ));
  return (
    <li
      data-persona={p.id}
      className={`relative grid items-center gap-x-3 gap-y-1 py-2 pr-1.5 pl-4 ${COLUMNAS} min-h-[54px] [grid-template-areas:'nom_men'_'est_men'] @[680px]:[grid-template-areas:'nom_gru_est_ult_men']`}
    >
      <button
        type="button"
        onClick={alAbrir}
        className="flex min-w-0 items-center gap-2.5 rounded-md text-left [grid-area:nom] active:opacity-70"
      >
        <Avatar texto={iniciales(p.nombre)} semilla={p.id} tamano="chico" foto={foto} />
        <span className="flex min-w-0 flex-col">
          <span className="text-cuerpo font-medium text-texto [overflow-wrap:break-word]">
            {p.nombre}
          </span>
          <small className="text-pie text-texto-secundario @[680px]:hidden">{grupo}</small>
        </span>
      </button>
      <span className="hidden min-w-0 text-subencabezado text-texto-secundario [overflow-wrap:break-word] [grid-area:gru] @[680px]:block">
        {grupo}
      </span>
      <span className="flex flex-col items-start gap-1 pl-[42px] [grid-area:est] @[680px]:pl-0">
        <span className="flex flex-wrap gap-1">{insignias}</span>
        {envio ? (
          <small data-envio="" className="text-pie text-texto-secundario @[680px]:hidden">
            {envio}
          </small>
        ) : null}
      </span>
      <span className="hidden text-pie text-texto-secundario [grid-area:ult] @[680px]:block">
        {textoUltimoIngreso(p, ahora, zona)}
      </span>
      <span className="[grid-area:men]">
        {opciones ? (
          <Menu
            etiqueta={`Acciones para ${p.nombre}`}
            opciones={opciones}
            claseDisparador="relative inline-flex size-11 items-center justify-center rounded-full text-texto-secundario active:bg-relleno [@media(hover:hover)]:hover:bg-relleno"
          />
        ) : null}
      </span>
    </li>
  );
}

const UN_DIA = 24 * 60 * 60 * 1000;

/**
 * El renglón del plazo de los enlaces bajo el contador (0823): cuándo se apagan y cuántos días
 * faltan; con 7 días o menos, también cuántas personas no han creado su PIN. Si el plazo aún no
 * empieza y hay enlaces vivos, cuándo empezará. Nada si no hay enlaces de qué hablar.
 */
function textoDelPlazo(
  resumen: LecturaAccesos["resumen"],
  sinPin: number,
  anio: number,
): string | null {
  if (!resumen.enlacesHasta) {
    return resumen.conEnlace > 0
      ? "Los enlaces anteriores siguen activos hasta que alguien entre con su PIN nuevo; desde entonces sirven 30 días más."
      : null;
  }
  const fecha = fechaCorta(resumen.enlacesHasta, anio);
  const dias = resumen.hoy
    ? Math.round((Date.parse(resumen.enlacesHasta) - Date.parse(resumen.hoy)) / UN_DIA)
    : null;
  if (dias === null || dias < 0) return `Los enlaces anteriores se apagan el ${fecha}.`;
  if (dias === 0) return `Los enlaces anteriores se apagaron hoy (${fecha}).`;
  const cuantos = dias === 1 ? "falta 1 día" : `faltan ${dias} días`;
  if (dias <= 7 && sinPin > 0)
    return `Los enlaces anteriores se apagan el ${fecha}: ${cuantos} y ${
      sinPin === 1 ? "1 persona no ha creado su PIN" : `${sinPin} personas no han creado su PIN`
    }.`;
  return `Los enlaces anteriores se apagan el ${fecha} (${cuantos}).`;
}
