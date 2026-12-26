"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import {
  Alerta,
  Avatar,
  Aviso,
  Boton,
  FilaLista,
  Interruptor,
  Lista,
  Pantalla,
} from "@/componentes/ui";
import type { MiEquipo } from "@/lib/acceso/mis-equipos";
import { passkeyDisponible, registrarPasskey, usarPasskey } from "@/lib/acceso/passkey-cliente";
import { esPinValido } from "@/lib/acceso/pin";
import { RUTA_DESBLOQUEAR, RUTA_ENTRADA, RUTA_TEMA } from "@/lib/acceso/rutas-acceso";
import { iniciales } from "@/lib/dominio/plantilla";
import { bloquearAhora, definirPin, olvideConPasskey } from "@/lib/servidor/acceso-personal";
import { quitarLaMia } from "@/lib/servidor/acciones-foto";
import {
  cambiarPinConActual,
  cerrarMiEquipo,
  cerrarTodosMisAccesos,
  quitarHuellaAqui,
  recordarEsteEquipo,
} from "@/lib/servidor/mi-acceso";
import {
  opcionesOlvido,
  opcionesRegistroDispositivo,
  verificarOlvido,
  verificarRegistroDispositivo,
} from "@/lib/servidor/passkeys";
import { CasillasPin } from "../_acceso/CasillasPin";
import { FlujoCrearPin } from "../_acceso/FlujoCrearPin";
import { PasoFoto } from "../_acceso/PasoFoto";
import { salirConCuidado } from "@/lib/navegacion/antes-de-salir";
import { noHuboRespuesta, guardarAccion, noSabemos } from "@/lib/navegacion/acciones";
import { dejarPestana } from "@/lib/navegacion/pestana";

/**
 * Vistas de «Mi acceso» (maqueta H1): la lista de ajustes y, empujadas encima como en Ajustes, «Cambiar
 * foto» (con su encuadre), «Cambiar mi PIN» (huella o cara; sin ella, el PIN actual) y «PIN nuevo».
 */
type Vista =
  | { v: "base" }
  | { v: "foto" }
  | { v: "pin"; error?: string | null }
  | { v: "pin_actual"; error?: string | null }
  | { v: "pin_nuevo"; con: "huella" | "actual" | "primero"; actual?: string };

export interface PropsMiAcceso {
  nombre: string;
  personaId: string | null;
  /** «Médico de base · Cirugía General». */
  detalle: string | null;
  /** Foto propia (URL firmada) y si es obligatoria; null si a esta persona no le toca foto. */
  foto: { url: string | null; obligatoria: boolean } | null;
  /** Tiene PIN de 6 (si no, «Crear mi PIN»). */
  tienePin6: boolean;
  /** Este equipo tiene su huella o cara (para confirmar el cambio de PIN). */
  huellaEnEsteEquipo: boolean;
  equipos: MiEquipo[];
  /** Equipos recordados que admite su servicio (`dispositivos_por_persona`; 2 de fábrica). */
  maximoEquipos: number;
  /** A dónde vuelve «‹» (el proveedor, 0819: a /proveedor; los demás, al resumen del piso). */
  volver?: { href: string; etiqueta: string };
  /** Muestra «Apariencia › Tema» (no el proveedor: no abre /tema). */
  conTema?: boolean;
  /**
   * La colegiada o un proveedor (no usan Piso): su PIN no es «también para la computadora del
   * piso». Los mismos textos que la bienvenida (Bienvenida.tsx, `sinPiso`).
   */
  sinPiso?: boolean;
  /** Título grande (Configuración › «Mi cuenta» la monta con el suyo). Por omisión, «Mi acceso». */
  titulo?: string;
}

export function MiAcceso({
  nombre,
  personaId,
  detalle,
  foto,
  tienePin6,
  huellaEnEsteEquipo,
  equipos,
  maximoEquipos,
  volver = { href: "/hoy", etiqueta: "Resumen" },
  conTema = true,
  sinPiso = false,
  titulo = "Mi acceso",
}: PropsMiAcceso) {
  const router = useRouter();
  const [vista, setVista] = useState<Vista>({ v: "base" });
  const [atras, setAtras] = useState(false);
  const [hecho, setHecho] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cerrar, setCerrar] = useState<MiEquipo | null>(null);
  const [cerrarTodo, setCerrarTodo] = useState(false);
  const [puedeHuella, setPuedeHuella] = useState<boolean | null>(null);
  const [ocupado, iniciar] = useTransition();
  const este = equipos.find((e) => e.esEste) ?? null;
  const [huellaAqui, setHuellaAqui] = useState(Boolean(este?.huella));
  const recordados = equipos.filter((e) => e.recordado).length;

  useEffect(() => {
    void passkeyDisponible().then(setPuedeHuella);
  }, []);

  function ir(siguiente: Vista, haciaAtras = false) {
    setAtras(haciaAtras);
    setError(null);
    setVista(siguiente);
    window.scrollTo({ top: 0 });
  }
  const aLaLista = (aviso?: string) => {
    if (aviso) setHecho(aviso);
    ir({ v: "base" }, true);
    router.refresh();
  };

  function cambiarHuella(encender: boolean) {
    setError(null);
    setHecho(null);
    iniciar(async () => {
      if (encender) {
        const e = await registrarPasskey(opcionesRegistroDispositivo, verificarRegistroDispositivo);
        if (e) return setError(e);
        setHuellaAqui(true);
      } else {
        const r = await quitarHuellaAqui().catch(noSabemos);
        if (!r.ok) return setError(r.error);
        setHuellaAqui(false);
      }
      router.refresh();
    });
  }

  function confirmarConHuella() {
    setError(null);
    iniciar(async () => {
      const e = await usarPasskey(opcionesOlvido, verificarOlvido);
      if (e) setVista({ v: "pin", error: e });
      else ir({ v: "pin_nuevo", con: "huella" });
    });
  }

  const animacion = atras ? "animate-paso-atras" : "animate-paso-adelante";
  const regreso = (
    <div>
      <Boton
        variante="plano"
        tamano="compacto"
        icono="flecha-izquierda"
        onClick={() => ir({ v: "base" }, true)}
      >
        Mi acceso
      </Boton>
    </div>
  );

  let contenido: ReactNode;
  switch (vista.v) {
    case "foto":
      contenido = (
        <PasoFoto
          nombre={nombre}
          semilla={personaId ?? undefined}
          obligatoria={Boolean(foto?.obligatoria)}
          variante="cambiar"
          fotoActual={foto?.url ?? null}
          volverEtiqueta="Mi acceso"
          alCancelar={() => ir({ v: "base" }, true)}
          alTerminar={() => aLaLista("Foto actualizada.")}
          alQuitar={() =>
            guardarAccion(
              iniciar,
              { nombre: "Quitar tu foto", accion: quitarLaMia, args: () => [], repetible: false },
              (r) => {
                if (!r.ok) return setError(r.error);
                aLaLista("Foto quitada.");
              },
            )
          }
        />
      );
      break;

    case "pin":
      contenido = (
        <>
          {regreso}
          <Encabezado titulo="Cambiar mi PIN" texto="Primero confirma con tu huella o cara." />
          {vista.error ? (
            <Aviso tono="error" anunciar="urgente">
              {vista.error}
            </Aviso>
          ) : null}
          <Boton
            tamano="grande"
            ancho="completo"
            icono="huella"
            cargando={ocupado}
            onClick={confirmarConHuella}
          >
            Confirmar con huella o cara
          </Boton>
          <p className="-mt-2 text-center text-pie text-texto-secundario">
            ¿Sin huella en este equipo? Te pediremos tu PIN actual.
          </p>
          {vista.error ? (
            <Boton variante="plano" ancho="completo" onClick={() => ir({ v: "pin_actual" })}>
              Usar mi PIN actual
            </Boton>
          ) : null}
        </>
      );
      break;

    case "pin_actual":
      contenido = (
        <PinActual
          regreso={regreso}
          errorInicial={vista.error ?? null}
          alCompletar={(actual) => ir({ v: "pin_nuevo", con: "actual", actual })}
        />
      );
      break;

    case "pin_nuevo":
      contenido = (
        <>
          {regreso}
          <Encabezado
            titulo={vista.con === "primero" ? "Crea tu PIN" : "PIN nuevo"}
            texto={
              vista.con === "primero"
                ? sinPiso
                  ? "6 números. Con él entras en un equipo nuevo."
                  : "6 números. Con él entras en un equipo nuevo y en la computadora del piso."
                : "6 números. El anterior deja de servir."
            }
          />
          <FlujoCrearPin
            alGuardar={async (pin) => {
              if (vista.con === "actual") {
                const r = await cambiarPinConActual(vista.actual ?? "", pin).catch(noHuboRespuesta);
                if (!r.ok) {
                  // El actual no era: se vuelve a pedir (el nuevo no se perdió de vista).
                  if (r.error === "PIN incorrecto." || r.error.startsWith("Demasiados")) {
                    ir({ v: "pin_actual", error: r.error }, true);
                    return null;
                  }
                  return r.error;
                }
              } else {
                const r =
                  vista.con === "huella"
                    ? await olvideConPasskey(pin).catch(noHuboRespuesta)
                    : await definirPin(pin).catch(noHuboRespuesta);
                if (!r.ok) return r.error;
              }
              aLaLista(vista.con === "primero" ? "PIN creado." : "PIN cambiado.");
              return null;
            }}
          />
        </>
      );
      break;

    default:
      contenido = (
        <div className="flex flex-col gap-8 pb-8">
          {hecho ? (
            <Aviso tono="exito" anunciar="cortes">
              {hecho}
            </Aviso>
          ) : null}
          {error ? (
            <Aviso tono="error" anunciar="urgente">
              {error}
            </Aviso>
          ) : null}

          <div className="flex flex-col items-center gap-1.5 text-center">
            <Avatar
              texto={iniciales(nombre)}
              semilla={personaId ?? undefined}
              tamano="grande"
              // 96 px, como el perfil de la maqueta (entre «grande» y «perfil»).
              className="size-24! text-[2.125rem]!"
              foto={foto?.url ?? null}
            />
            <p className="mt-1.5 text-titulo-3 font-semibold text-texto">{nombre}</p>
            {detalle ? <p className="text-pie text-texto-secundario">{detalle}</p> : null}
            {foto ? (
              <Boton variante="plano" tamano="compacto" onClick={() => ir({ v: "foto" })}>
                {foto.url ? "Cambiar foto" : "Agregar foto"}
              </Boton>
            ) : null}
          </div>

          {foto && !foto.url && !foto.obligatoria ? (
            <Lista>
              <FilaLista
                icono="camara"
                colorIcono="gris"
                titulo="Agrega tu foto"
                detalle="Así te reconocen en el pase y en el piso."
                onClick={() => ir({ v: "foto" })}
                chevron
              />
            </Lista>
          ) : null}

          <Lista
            titulo="Entrar"
            pie={
              sinPiso
                ? "Tu PIN son 6 números. Te sirve en un equipo nuevo."
                : "Tu PIN son 6 números. Te sirve en un equipo nuevo y en la computadora del piso."
            }
          >
            <FilaLista
              icono="llave"
              colorIcono="azul"
              titulo={tienePin6 ? "Cambiar mi PIN" : "Crear mi PIN"}
              chevron
              onClick={() =>
                ir(
                  !tienePin6
                    ? { v: "pin_nuevo", con: "primero" }
                    : huellaEnEsteEquipo
                      ? { v: "pin" }
                      : { v: "pin_actual" },
                )
              }
            />
            {huellaAqui || puedeHuella ? (
              <FilaLista
                icono="huella"
                colorIcono="verde"
                titulo="Huella o cara en este equipo"
                accesorio={
                  <Interruptor
                    etiquetaAccesible="Huella o cara en este equipo"
                    checked={huellaAqui}
                    disabled={ocupado}
                    onChange={(e) => cambiarHuella(e.currentTarget.checked)}
                  />
                }
              />
            ) : null}
          </Lista>

          <Lista
            titulo={`Mis equipos · ${recordados} de ${maximoEquipos}`}
            pie={`Puedes tener hasta ${maximoEquipos} ${maximoEquipos === 1 ? "equipo recordado" : "equipos recordados"}. Si ves uno que no reconoces, ciérralo.`}
          >
            {equipos.map((d) => (
              <FilaLista
                key={d.id}
                icono={d.tipo === "computadora" ? "computadora" : "telefono"}
                colorIcono="gris"
                titulo={d.nombre}
                detalle={d.detalle}
                accesorio={
                  d.esEste ? undefined : (
                    <Boton
                      variante="peligro-tintado"
                      tamano="compacto"
                      disabled={ocupado}
                      onClick={() => setCerrar(d)}
                    >
                      Cerrar
                    </Boton>
                  )
                }
              />
            ))}
            {este && !este.recordado ? (
              <FilaLista
                accion
                titulo="Recordar este equipo"
                onClick={() =>
                  iniciar(async () => {
                    setHecho(null);
                    const r = await recordarEsteEquipo().catch(noSabemos);
                    if (!r.ok) return setError(r.error);
                    if (!r.recordado)
                      return setError(
                        `Ya tienes ${maximoEquipos} ${maximoEquipos === 1 ? "equipo" : "equipos"}. Cierra uno para recordar este.`,
                      );
                    setError(null);
                    setHecho("Este equipo queda recordado.");
                    router.refresh();
                  })
                }
              />
            ) : null}
          </Lista>

          <Lista>
            <FilaLista
              icono="candado"
              colorIcono="azul"
              chevron={false}
              titulo={<span className="text-acento">Bloquear ahora</span>}
              onClick={() =>
                guardarAccion(
                  iniciar,
                  {
                    nombre: "Bloquear",
                    accion: bloquearAhora,
                    args: () => [],
                    repetible: true,
                    sinValor: true,
                  },
                  () => window.location.replace(RUTA_DESBLOQUEAR),
                )
              }
            />
            <FilaLista
              icono="salir"
              colorIcono="rojo"
              titulo="Cerrar todos mis accesos"
              destructiva
              onClick={() => setCerrarTodo(true)}
            />
          </Lista>

          {conTema ? (
            <Lista titulo="Apariencia" pie="Color del modo claro, intensidad y claro u oscuro.">
              <FilaLista href={RUTA_TEMA} icono="luna" colorIcono="indigo" titulo="Tema" />
            </Lista>
          ) : null}
        </div>
      );
  }

  // Empujadas encima de la lista (maqueta H1): solo «‹ Mi acceso» arriba, sin el título grande.
  if (vista.v !== "base")
    return (
      <div
        key={vista.v}
        className={`mx-auto flex w-full max-w-md flex-1 flex-col gap-6 ${animacion}`}
        data-vista={vista.v}
      >
        {contenido}
      </div>
    );

  return (
    <Pantalla titulo={titulo} volver={volver}>
      <div key={vista.v} className={`flex flex-col gap-6 ${animacion}`} data-vista={vista.v}>
        {contenido}
      </div>

      <Alerta
        abierto={cerrar !== null}
        alCerrar={() => setCerrar(null)}
        titulo="¿Cerrar ese equipo?"
        mensaje="Quien lo tenga dejará de entrar. Para volver a usarlo, entra con tu nombre y PIN."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setCerrar(null) },
          {
            etiqueta: "Cerrar",
            estilo: "destructiva",
            alElegir: () => {
              const d = cerrar;
              setCerrar(null);
              if (d)
                guardarAccion(
                  iniciar,
                  {
                    nombre: "Cerrar el equipo",
                    accion: cerrarMiEquipo,
                    args: () => [d.id],
                    repetible: false,
                  },
                  (r) => {
                    setError(r.ok ? null : r.error);
                    setHecho(r.ok ? "Equipo cerrado." : null);
                    router.refresh();
                  },
                );
            },
          },
        ]}
      />

      <Alerta
        abierto={cerrarTodo}
        alCerrar={() => setCerrarTodo(false)}
        titulo="¿Cerrar todos tus accesos?"
        mensaje="Se cierran tus equipos y se apaga tu PIN. Avisamos a la jefatura."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setCerrarTodo(false) },
          {
            etiqueta: "Cerrar todo",
            estilo: "destructiva",
            alElegir: () => {
              setCerrarTodo(false);
              salirConCuidado(() =>
                guardarAccion(
                  iniciar,
                  {
                    nombre: "Cerrar todos tus accesos",
                    accion: cerrarTodosMisAccesos,
                    args: () => [],
                    repetible: false,
                  },
                  (r) => {
                    if (!r.ok) return setError(r.error);
                    dejarPestana(RUTA_ENTRADA);
                  },
                ),
              );
            },
          },
        ]}
      />
    </Pantalla>
  );
}

function Encabezado({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="flex flex-col gap-1.5 text-center">
      <h2 className="text-titulo-2 text-balance text-texto">{titulo}</h2>
      <p className="text-subencabezado text-pretty text-texto-secundario">{texto}</p>
    </div>
  );
}

/** «Cambiar mi PIN» sin huella: el PIN actual (se comprueba al guardar el nuevo). */
function PinActual({
  regreso,
  errorInicial,
  alCompletar,
}: {
  regreso: ReactNode;
  errorInicial: string | null;
  alCompletar: (actual: string) => void;
}) {
  const [valor, setValor] = useState("");
  const [error, setError] = useState<string | null>(errorInicial);
  return (
    <>
      {regreso}
      <Encabezado titulo="Cambiar mi PIN" texto="Primero escribe tu PIN actual." />
      <CasillasPin
        etiqueta="Tu PIN actual"
        valor={valor}
        alCambiar={(v) => {
          setValor(v);
          if (v) setError(null);
        }}
        alCompletar={(v) => {
          if (!esPinValido(v)) return setError("El PIN son 6 números.");
          alCompletar(v);
        }}
        error={Boolean(error)}
        mensaje={error}
        autoFocus
      />
    </>
  );
}
