"use client";

import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from "react";
import {
  Avatar,
  Aviso,
  Boton,
  Campo,
  clasesBoton,
  FilaLista,
  IconoRecuadro,
  Lista,
  type ColorSistema,
  type NombreIcono,
} from "@/componentes/ui";
import {
  BuscarNombre,
  describirGrupo,
  type PersonaBuscada,
} from "@/app/(personal)/_acceso/BuscarNombre";
import { CasillasPin } from "@/app/(personal)/_acceso/CasillasPin";
import { FlujoCrearPin } from "@/app/(personal)/_acceso/FlujoCrearPin";
import {
  escribiendoCodigo,
  LARGO_CODIGO,
  leerFragmentoDelQr,
  normalizarCodigo,
} from "@/lib/acceso/codigos";
import {
  autenticarCon,
  passkeyDisponible,
  registrarPasskey,
  webauthnDisponible,
} from "@/lib/acceso/passkey-cliente";
import { RUTA_ENTRAR_JEFE } from "@/lib/acceso/rutas-acceso";
import { TEXTO_HOSPITAL_SIN_LEER } from "@/lib/acceso/sin-comprobar";
import { iniciales } from "@/lib/dominio/plantilla";
import {
  buscarNombres,
  cerrarOtroYRecordar,
  entrarConCodigoEscrito,
  entrarConNombre,
  revisarCodigoEscrito,
  type Adentro,
  type EquipoPropio,
  type RespuestaCodigo,
} from "@/lib/servidor/entrada";
import { definirPin } from "@/lib/servidor/acceso-personal";
import {
  entrarConHuella,
  opcionesEntradaConHuella,
  opcionesRegistroDispositivo,
  verificarRegistroDispositivo,
} from "@/lib/servidor/passkeys";
import { noHuboRespuesta, guardarAccion } from "@/lib/navegacion/acciones";

/** A dónde sigue el personal al entrar (el proxy lo lleva a /bienvenida si aún no crea su PIN). */
const DESTINO = "/hoy";

export type VistaInicial = "nombre" | "codigo" | "olvide";

/** Lo que el navegador sabe hacer no cambia mientras la pantalla está abierta. */
const sinSuscripcion = () => () => {};

/** Entrar a la app con las cookies nuevas: carga completa (el proxy decide el resto). */
function irALaApp() {
  window.location.replace(DESTINO);
}

function Encabezado({
  icono,
  color = "azul",
  inicio,
  titulo,
  detalle,
}: {
  icono?: NombreIcono;
  color?: ColorSistema;
  inicio?: ReactNode;
  titulo: ReactNode;
  detalle?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 pt-2 text-center">
      {inicio ??
        (icono ? (
          <IconoRecuadro icono={icono} color={color} className="size-14! rounded-[14px]!" />
        ) : null)}
      <div className="flex flex-col gap-1">
        <h1 className="text-titulo-1 text-balance text-texto">{titulo}</h1>
        {detalle ? (
          <p className="text-subencabezado text-balance text-texto-secundario">{detalle}</p>
        ) : null}
      </div>
    </div>
  );
}

function Atras({ children, alTocar }: { children: ReactNode; alTocar: () => void }) {
  return (
    <div className="-mb-2 flex">
      <Boton variante="plano" tamano="compacto" icono="flecha-izquierda" onClick={alTocar}>
        {children}
      </Boton>
    </div>
  );
}

/** Cuenta regresiva «m:ss» (B2). */
function Cuenta({ minutos }: { minutos: number }) {
  const [fin] = useState(() => Date.now() + minutos * 60_000);
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const resta = Math.max(0, Math.round((fin - ahora) / 1000));
  return (
    <p className="text-center text-[2.75rem] leading-none font-semibold text-texto tabular-nums">
      {Math.floor(resta / 60)}:{String(resta % 60).padStart(2, "0")}
    </p>
  );
}

/** La persona elegida (búsqueda de nombre) o la del QR de su hoja. */
type Persona = Pick<PersonaBuscada, "ref" | "nombre"> & { detalle: string | null };

function dePersona(p: PersonaBuscada): Persona {
  return { ref: p.ref, nombre: p.nombre, detalle: describirGrupo(p) || null };
}

type Vista =
  | { v: "nombre" }
  | { v: "pin"; persona: PersonaBuscada; autorizada?: boolean }
  | { v: "pausado"; minutos: number; tope: boolean; persona: Persona | null }
  | { v: "apagado"; persona: Persona | null }
  | { v: "terminado" }
  | { v: "listo"; adentro: Adentro }
  | { v: "tope"; adentro: Adentro }
  | { v: "tengo" }
  | { v: "codigo"; persona: Persona; para: "alta" | "pin" }
  | { v: "eres"; persona: Persona; codigo: string; delQr: boolean }
  | { v: "noyo" }
  | { v: "anulado" }
  | { v: "vencido" }
  | { v: "usado" }
  | { v: "olvide"; persona: Persona | null }
  | { v: "olvide_nombre" }
  /** `adentro`: el código ya se usó y entró, pero su PIN nuevo no se guardó; falta solo eso. */
  | { v: "hola"; persona: Persona; codigo: string; adentro?: Adentro }
  | { v: "pin_cambiado"; adentro: Adentro };

function vistaInicial(inicial: VistaInicial): Vista {
  if (inicial === "codigo") return { v: "tengo" };
  if (inicial === "olvide") return { v: "olvide", persona: null };
  return { v: "nombre" };
}

/** Avatar + nombre + su detalle, arriba de las pantallas de una persona ya elegida. */
function EncabezadoPersona({
  persona,
  titulo,
  detalle,
}: {
  persona: Persona;
  titulo?: ReactNode;
  detalle?: ReactNode;
}) {
  return (
    <Encabezado
      inicio={<Avatar texto={iniciales(persona.nombre)} semilla={persona.ref} tamano="grande" />}
      titulo={titulo ?? persona.nombre}
      detalle={detalle}
    />
  );
}

export function Entrada({
  hospital,
  hospitalSinLeer = false,
  inicial,
  autorizada,
}: {
  /** Nombre del hospital que este equipo recuerda (null: aún no abre su dirección). */
  hospital: string | null;
  /** No se pudo leer el hospital que recuerda, o el de la dirección que se acaba de abrir. */
  hospitalSinLeer?: boolean;
  inicial: VistaInicial;
  /**
   * Quien pidió acceso con el enlace de su servicio y Jefatura ya autorizó (/registro, 1003): la
   * entrada de siempre con su nombre ya elegido; solo pone el PIN que creó al pedirlo.
   */
  autorizada?: PersonaBuscada;
}) {
  const [vista, setVistaCruda] = useState<Vista>(() =>
    autorizada && hospital
      ? { v: "pin", persona: autorizada, autorizada: true }
      : vistaInicial(inicial),
  );
  const [atras, setAtras] = useState(false);
  const [pin, setPin] = useState("");
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState<string | null>(
    hospital && hospitalSinLeer ? TEXTO_HOSPITAL_SIN_LEER : null,
  );
  const [noLlego, setNoLlego] = useState(false);
  const [ocupado, iniciar] = useTransition();
  const conHuella = useSyncExternalStore(sinSuscripcion, webauthnDisponible, () => false);
  const [huellaAqui, setHuellaAqui] = useState<boolean | null>(null);
  const enviando = useRef(false);
  const leidoQr = useRef(false);

  function ir(siguiente: Vista, haciaAtras = false) {
    setAtras(haciaAtras);
    setError(null);
    setPin("");
    setCodigo("");
    setNoLlego(false);
    setVistaCruda(siguiente);
  }

  useEffect(() => {
    void passkeyDisponible().then(setHuellaAqui);
  }, []);

  /** Tras entrar: si quedó recordado, «Listo»; si ya tenía 2 equipos, cerrar uno o solo esta vez. */
  function trasEntrar(adentro: Adentro, ofrecerHuella: boolean) {
    if (!adentro.recordado) return ir({ v: "tope", adentro });
    if (!ofrecerHuella) return irALaApp();
    ir({ v: "listo", adentro });
  }

  /** Lo que sigue a revisar un código: «Hola», su pantalla propia o el mensaje en línea. */
  function trasRevisar(
    persona: Persona,
    texto: string,
    r: RespuestaCodigo | ReturnType<typeof noHuboRespuesta>,
    delQr: boolean,
    para: "alta" | "pin",
  ) {
    if (r.resultado === "error") {
      if (delQr) ir({ v: "tengo" });
      return setError(r.mensaje);
    }
    if (r.resultado === "ok") {
      const conNombre = { ...persona, nombre: r.nombre ?? persona.nombre };
      return ir(
        r.tipo === "pin"
          ? { v: "hola", persona: conNombre, codigo: texto }
          : { v: "eres", persona: conNombre, codigo: texto, delQr },
      );
    }
    if (r.resultado === "anulado") return ir({ v: "anulado" });
    if (r.resultado === "vencido") return ir({ v: "vencido" });
    if (r.resultado === "usado") return ir({ v: "usado" });
    if (delQr) {
      ir({ v: "tengo" });
      setError(
        r.resultado === "configuracion"
          ? r.mensaje
          : hospitalSinLeer
            ? TEXTO_HOSPITAL_SIN_LEER
            : "El código del QR no sirve. Escribe tu nombre y el código.",
      );
      return;
    }
    setCodigo("");
    setError(r.mensaje);
    if (vista.v !== "codigo") ir({ v: "codigo", persona, para });
  }

  // QR de la hoja (0816): la persona y su código vienen en el fragmento (#p=…&c=…), que nunca
  // llegó al servidor. Se lee una vez, se borra de la barra y se revisa: «Hola, …» sin escribir.
  useEffect(() => {
    if (leidoQr.current) return;
    leidoQr.current = true;
    const datos = leerFragmentoDelQr(window.location.hash);
    // El motivo de la falla también se quita: al recargar se vuelve a leer.
    const direccion = new URL(window.location.href);
    direccion.hash = "";
    direccion.searchParams.delete("motivo");
    if (window.location.hash || direccion.search !== window.location.search)
      window.history.replaceState(window.history.state, "", direccion.pathname + direccion.search);
    if (!datos || !hospital) return;
    const persona: Persona = { ref: datos.personaId, nombre: "", detalle: null };
    iniciar(async () => {
      const r = await revisarCodigoEscrito(datos.personaId, datos.codigo).catch(noHuboRespuesta);
      trasRevisar(persona, datos.codigo, r, true, "alta");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function entrarConPin(persona: PersonaBuscada, valor: string) {
    if (enviando.current) return;
    enviando.current = true;
    setError(null);
    iniciar(async () => {
      try {
        const r = await entrarConNombre(persona.ref, valor).catch(noHuboRespuesta);
        setPin("");
        switch (r.resultado) {
          case "ok":
            return trasEntrar(r, true);
          case "pausado":
          case "tope_hospital":
          case "demasiados":
            return ir({
              v: "pausado",
              minutos: r.minutos,
              tope: r.resultado !== "pausado",
              persona: dePersona(persona),
            });
          case "apagado":
            return ir({ v: "apagado", persona: dePersona(persona) });
          case "terminado":
            return ir({ v: "terminado" });
          default:
            setError(r.mensaje);
        }
      } finally {
        enviando.current = false;
      }
    });
  }

  function entrarConHuellaOCara() {
    setError(null);
    iniciar(async () => {
      const r = await autenticarCon(opcionesEntradaConHuella, entrarConHuella);
      if (!r.ok) return setError(r.error);
      trasEntrar(r.valor, false);
    });
  }

  function activarHuella() {
    setError(null);
    iniciar(async () => {
      const e = await registrarPasskey(opcionesRegistroDispositivo, verificarRegistroDispositivo);
      if (e) setError(e);
      else irALaApp();
    });
  }

  function revisarEscrito(persona: Persona, para: "alta" | "pin") {
    const texto = normalizarCodigo(codigo);
    if (texto.length !== LARGO_CODIGO) return setError(`El código tiene ${LARGO_CODIGO} números.`);
    setError(null);
    iniciar(async () => {
      const r = await revisarCodigoEscrito(persona.ref, texto).catch(noHuboRespuesta);
      trasRevisar(persona, texto, r, false, para);
    });
  }

  const avisoError = error ? (
    <Aviso tono="error" anunciar="urgente">
      {error}
    </Aviso>
  ) : null;

  let contenido: ReactNode;
  switch (vista.v) {
    case "nombre":
      contenido = hospital ? (
        <>
          <Encabezado
            icono="edificio"
            titulo={hospital}
            detalle="Entra con tu huella o con tu nombre y PIN."
          />
          {avisoError}
          {conHuella ? (
            <>
              <Boton
                tamano="grande"
                ancho="completo"
                icono="escudo"
                cargando={ocupado}
                onClick={entrarConHuellaOCara}
              >
                Entrar con huella o cara
              </Boton>
              <p className="-my-2 text-center text-pie text-texto-secundario" aria-hidden="true">
                o
              </p>
            </>
          ) : null}
          <BuscarNombre
            buscar={buscarNombres}
            autoFocus={false}
            alElegir={(persona) => ir({ v: "pin", persona })}
          />
          <div className="flex flex-col gap-1">
            <Boton variante="plano" ancho="completo" onClick={() => ir({ v: "tengo" })}>
              Tengo un código
            </Boton>
            <Boton
              variante="plano"
              ancho="completo"
              onClick={() => ir({ v: "olvide", persona: null })}
            >
              Olvidé mi PIN
            </Boton>
          </div>
          <Link
            href={RUTA_ENTRAR_JEFE}
            className="self-center text-pie text-texto-secundario underline-offset-2 hover:underline"
          >
            Jefatura
          </Link>
        </>
      ) : (
        <>
          <Encabezado
            icono="edificio"
            titulo={hospitalSinLeer ? TEXTO_HOSPITAL_SIN_LEER : "Abre la dirección de tu hospital"}
            detalle="Escanea el QR de tu servicio o abre la dirección que te dio la jefatura. Este equipo la recordará."
          />
          <Link
            href={RUTA_ENTRAR_JEFE}
            className={clasesBoton({ variante: "plano", ancho: "completo" })}
          >
            Jefatura
          </Link>
        </>
      );
      break;

    case "pin":
      contenido = (
        <>
          <Atras alTocar={() => ir({ v: "nombre" }, true)}>No soy yo</Atras>
          {vista.autorizada ? (
            <Encabezado
              icono="cheque"
              color="verde"
              titulo={`Ya tienes acceso, ${vista.persona.nombre.trim().split(/\s+/)[0]}`}
              detalle="Jefatura autorizó tu solicitud. Pon tu PIN para entrar en este teléfono."
            />
          ) : (
            <EncabezadoPersona
              persona={dePersona(vista.persona)}
              detalle={describirGrupo(vista.persona)}
            />
          )}
          <CasillasPin
            etiqueta="Tu PIN"
            valor={pin}
            alCambiar={(v) => {
              setPin(v);
              if (v) setError(null);
            }}
            alCompletar={(v) => entrarConPin(vista.persona, v)}
            ocupado={ocupado}
            error={Boolean(error)}
            mensaje={ocupado ? "Comprobando…" : error}
          />
          <Boton
            variante="plano"
            ancho="completo"
            onClick={() => ir({ v: "olvide", persona: dePersona(vista.persona) })}
          >
            Olvidé mi PIN
          </Boton>
        </>
      );
      break;

    case "pausado":
      contenido = (
        <>
          <Encabezado
            icono="reloj"
            color="naranja"
            titulo="Demasiados intentos"
            detalle={`Vuelve a intentar en ${vista.minutos} min.`}
          />
          <Cuenta minutos={vista.minutos} />
          <p className="-mt-2 text-center text-pie text-texto-secundario">
            {vista.tope
              ? "Mientras tanto, no se puede entrar con PIN desde un equipo nuevo."
              : "Mientras tanto, no se puede entrar con ese nombre desde aquí."}
          </p>
          <Boton
            variante="secundario"
            ancho="completo"
            onClick={() => ir({ v: "olvide", persona: vista.persona })}
          >
            Olvidé mi PIN
          </Boton>
        </>
      );
      break;

    case "apagado": {
      const persona = vista.persona;
      contenido = (
        <>
          <Encabezado
            icono="candado"
            color="rojo"
            titulo="Por seguridad apagamos este PIN"
            detalle="Hubo muchos intentos fallidos. Crea uno nuevo."
          />
          <Lista titulo="Crea uno nuevo">
            <FilaLista
              icono="telefono"
              colorIcono="azul"
              titulo="Con tu huella o cara"
              detalle="En tu teléfono de siempre"
              onClick={() => ir({ v: "olvide", persona })}
            />
            <FilaLista
              icono="sello"
              colorIcono="indigo"
              titulo="Con un código"
              detalle="Te lo manda el jefe o el suplente"
              onClick={() =>
                ir(persona ? { v: "codigo", persona, para: "pin" } : { v: "olvide_nombre" })
              }
            />
          </Lista>
        </>
      );
      break;
    }

    case "terminado":
      contenido = (
        <>
          <Encabezado icono="candado" color="gris" titulo="Hoy no tienes acceso" />
          <Aviso tono="info">
            Terminó tu periodo o todavía no empieza. Si es un error, habla con la jefatura.
          </Aviso>
          <Boton variante="secundario" ancho="completo" onClick={() => ir({ v: "nombre" }, true)}>
            Volver a la entrada
          </Boton>
        </>
      );
      break;

    case "listo":
      contenido = (
        <>
          <Encabezado
            icono="cheque"
            color="verde"
            titulo="Listo"
            detalle="Este teléfono queda recordado. La próxima vez entra con un toque."
          />
          {avisoError}
          {huellaAqui !== false ? (
            <>
              <p className="text-center text-encabezado font-semibold text-texto">
                Abrir con huella o cara en este teléfono
              </p>
              <div className="flex flex-col gap-2.5">
                <Boton tamano="grande" ancho="completo" cargando={ocupado} onClick={activarHuella}>
                  Activar
                </Boton>
                <Boton variante="plano" ancho="completo" onClick={irALaApp}>
                  Ahora no
                </Boton>
              </div>
            </>
          ) : (
            <Boton tamano="grande" ancho="completo" onClick={irALaApp}>
              Empezar
            </Boton>
          )}
          {vista.adentro.otros.length > 0 ? (
            <Aviso tono="info">Le avisamos a tu otro teléfono que entraste desde aquí.</Aviso>
          ) : null}
        </>
      );
      break;

    case "tope":
      contenido = (
        <Tope
          adentro={vista.adentro}
          alRecordar={(adentro) => ir({ v: "listo", adentro })}
          alSoloEstaVez={irALaApp}
        />
      );
      break;

    case "tengo":
      contenido = (
        <>
          <Atras alTocar={() => ir({ v: "nombre" }, true)}>Entrada</Atras>
          <Encabezado
            icono="llave"
            titulo="Tengo un código"
            detalle="Primero, escribe tu nombre."
          />
          {avisoError}
          <BuscarNombre
            buscar={buscarNombres}
            etiqueta="Tu nombre"
            alElegir={(p) => ir({ v: "codigo", persona: dePersona(p), para: "alta" })}
          />
          <p className="-mt-4 px-1 text-pie text-texto-secundario">
            Si no apareces, avisa a la jefatura.
          </p>
        </>
      );
      break;

    case "olvide_nombre":
      contenido = (
        <>
          <Atras alTocar={() => ir({ v: "olvide", persona: null }, true)}>Atrás</Atras>
          <Encabezado
            icono="candado"
            titulo="Olvidé mi PIN"
            detalle="Primero, escribe tu nombre."
          />
          <BuscarNombre
            buscar={buscarNombres}
            etiqueta="Tu nombre"
            alElegir={(p) => ir({ v: "codigo", persona: dePersona(p), para: "pin" })}
          />
        </>
      );
      break;

    case "codigo": {
      const { persona, para } = vista;
      contenido = (
        <>
          <Atras
            alTocar={() =>
              ir(para === "alta" ? { v: "tengo" } : { v: "olvide", persona: null }, true)
            }
          >
            {para === "alta" ? "No soy yo" : "Atrás"}
          </Atras>
          <EncabezadoPersona
            persona={persona}
            detalle={
              para === "alta"
                ? `Escribe el código de ${LARGO_CODIGO} números que te llegó por Telegram o que te dio la jefatura.`
                : `Escribe el código de ${LARGO_CODIGO} números que te mandó la jefatura. Dura 10 minutos.`
            }
          />
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              revisarEscrito(persona, para);
            }}
          >
            <Campo
              etiqueta={`Código de ${LARGO_CODIGO} números`}
              etiquetaOculta
              placeholder={"0".repeat(LARGO_CODIGO)}
              inputMode="numeric"
              autoComplete="one-time-code"
              autoCorrect="off"
              spellCheck={false}
              maxLength={LARGO_CODIGO}
              pattern="[0-9]*"
              autoFocus
              value={codigo}
              onChange={(e) => {
                setCodigo(escribiendoCodigo(e.currentTarget.value));
                setError(null);
              }}
              className="[&_input]:h-14 [&_input]:text-center [&_input]:font-mono [&_input]:text-titulo-2 [&_input]:indent-[0.4em] [&_input]:tracking-[0.4em] [&_input]:tabular-nums [&_p]:text-center"
              ayuda={error ? undefined : "Sirve una sola vez."}
              error={error}
            />
            <Boton
              type="submit"
              tamano="grande"
              ancho="completo"
              cargando={ocupado}
              textoCargando="Revisando…"
            >
              Continuar
            </Boton>
          </form>
          {para === "alta" ? (
            <>
              <Boton
                variante="plano"
                ancho="completo"
                aria-expanded={noLlego}
                onClick={() => setNoLlego((v) => !v)}
              >
                No me llegó el código
              </Boton>
              {noLlego ? (
                <Aviso tono="info">
                  Revisa el chat «Verification Codes» en Telegram o pide a la jefatura que te lo
                  comparta.
                </Aviso>
              ) : null}
            </>
          ) : null}
        </>
      );
      break;
    }

    case "eres": {
      const { persona, codigo: escrito, delQr } = vista;
      contenido = (
        <>
          <EncabezadoPersona
            persona={persona}
            titulo={`Hola, ${persona.nombre}`}
            detalle={persona.detalle ?? undefined}
          />
          <p className="-mt-2 text-center text-cuerpo text-texto-secundario">
            Vamos a crear tu PIN. Toma 1 minuto.
          </p>
          {avisoError}
          <div className="flex flex-col gap-2.5">
            <Boton
              tamano="grande"
              ancho="completo"
              cargando={ocupado}
              onClick={() =>
                iniciar(async () => {
                  const r = await entrarConCodigoEscrito(persona.ref, escrito).catch(
                    noHuboRespuesta,
                  );
                  if (r.resultado === "ok") return irALaApp();
                  if (r.resultado === "anulado") return ir({ v: "anulado" });
                  if (r.resultado === "vencido") return ir({ v: "vencido" });
                  if (r.resultado === "usado") return ir({ v: "usado" });
                  setError(r.mensaje);
                })
              }
            >
              Continuar
            </Boton>
            {delQr ? (
              <Boton variante="plano" ancho="completo" onClick={() => ir({ v: "noyo" })}>
                No soy yo
              </Boton>
            ) : null}
          </div>
        </>
      );
      break;
    }

    case "noyo":
      contenido = (
        <>
          <Encabezado
            icono="atencion"
            color="naranja"
            titulo="Ese código es de otra persona"
            detalle="Devuelve la hoja a la jefatura y pide la tuya. No uses un código ajeno."
          />
          <Boton variante="secundario" ancho="completo" onClick={() => ir({ v: "nombre" }, true)}>
            Ir a la entrada
          </Boton>
        </>
      );
      break;

    case "anulado":
      contenido = (
        <>
          <Encabezado
            icono="atencion"
            color="naranja"
            titulo="Ese código ya no sirve"
            detalle="Hubo 5 intentos fallidos y lo anulamos por seguridad. Pide a la jefatura que te mande uno nuevo."
          />
          <Boton variante="secundario" ancho="completo" onClick={() => ir({ v: "nombre" }, true)}>
            Ir a la entrada
          </Boton>
        </>
      );
      break;

    case "vencido":
      contenido = (
        <>
          <Encabezado
            icono="reloj"
            color="gris"
            titulo="Este código venció"
            detalle="Pide a la jefatura que te mande uno nuevo."
          />
          <Boton variante="secundario" ancho="completo" onClick={() => ir({ v: "nombre" }, true)}>
            Ir a la entrada
          </Boton>
        </>
      );
      break;

    case "usado":
      contenido = (
        <>
          <Encabezado
            icono="atencion"
            color="naranja"
            titulo="Este código ya se usó"
            detalle="Si tú creaste tu PIN, entra con tu nombre y PIN."
          />
          <Aviso tono="atencion">Si no fuiste tú, avisa hoy a la jefatura.</Aviso>
          <Boton variante="secundario" ancho="completo" onClick={() => ir({ v: "nombre" }, true)}>
            Ir a la entrada
          </Boton>
        </>
      );
      break;

    case "olvide": {
      const persona = vista.persona;
      contenido = (
        <>
          <Atras alTocar={() => ir({ v: "nombre" }, true)}>Entrada</Atras>
          <Encabezado icono="candado" titulo="Olvidé mi PIN" />
          <Lista titulo="Con tu teléfono de siempre">
            <FilaLista titulo="Ábrelo, toca «Olvidé mi PIN» y usa tu huella o cara." />
          </Lista>
          <Lista titulo="Sin tu teléfono">
            <FilaLista
              titulo="Pídele un código al jefe o al suplente."
              detalle="Si eres de la colegiada, pídeselo al moderador."
            />
          </Lista>
          <Boton
            tamano="grande"
            ancho="completo"
            onClick={() =>
              ir(persona ? { v: "codigo", persona, para: "pin" } : { v: "olvide_nombre" })
            }
          >
            Ya tengo el código
          </Boton>
        </>
      );
      break;
    }

    case "hola": {
      const { persona, codigo: escrito, adentro } = vista;
      const listo = (a: Adentro) =>
        ir(a.recordado ? { v: "pin_cambiado", adentro: a } : { v: "tope", adentro: a });
      contenido = (
        <>
          <EncabezadoPersona
            persona={persona}
            titulo={`Hola, ${persona.nombre}`}
            detalle="Crea tu PIN nuevo. El anterior deja de servir."
          />
          <FlujoCrearPin
            alGuardar={async (nuevo) => {
              if (adentro) {
                const otra = await definirPin(nuevo).catch(noHuboRespuesta);
                if (!otra.ok)
                  return "sinSesion" in otra && otra.sinSesion
                    ? "Tu PIN nuevo no se guardó y este código ya se usó. Pide otro."
                    : otra.error;
                listo(adentro);
                return null;
              }
              const r = await entrarConCodigoEscrito(persona.ref, escrito, nuevo).catch(
                noHuboRespuesta,
              );
              if (r.resultado !== "ok") {
                if (r.resultado === "anulado") ir({ v: "anulado" });
                else if (r.resultado === "vencido") ir({ v: "vencido" });
                else if (r.resultado === "usado") ir({ v: "usado" });
                else {
                  ir({ v: "codigo", persona, para: "pin" });
                  setError(r.mensaje);
                }
                return null;
              }
              if (!r.pinGuardado) {
                ir({ v: "hola", persona, codigo: escrito, adentro: r });
                return "Tu PIN nuevo no se guardó. Escríbelo otra vez.";
              }
              listo(r);
              return null;
            }}
          />
        </>
      );
      break;
    }

    case "pin_cambiado":
      contenido = (
        <>
          <Encabezado
            icono="cheque"
            color="verde"
            titulo="Listo"
            detalle="Ya puedes entrar con tu PIN nuevo. Este teléfono queda recordado."
          />
          <Aviso tono="info">Avisamos a la jefatura y a tu otro equipo.</Aviso>
          <Boton tamano="grande" ancho="completo" onClick={irALaApp}>
            Empezar
          </Boton>
        </>
      );
      break;
  }

  return (
    <div
      key={vista.v}
      className={`flex flex-col gap-6 ${atras ? "animate-paso-atras" : "animate-paso-adelante"}`}
    >
      {contenido}
    </div>
  );
}

/** «Ya tienes 2 equipos»: cerrar uno (y recordar este) o entrar solo esta vez (maqueta A1). */
function Tope({
  adentro,
  alRecordar,
  alSoloEstaVez,
}: {
  adentro: Adentro;
  alRecordar: (a: Adentro) => void;
  alSoloEstaVez: () => void;
}) {
  const [otros, setOtros] = useState<EquipoPropio[]>(adentro.otros);
  const [ocupado, iniciar] = useTransition();
  const [cerrando, setCerrando] = useState<string | null>(null);

  return (
    <>
      <Encabezado
        icono="telefono"
        color="naranja"
        titulo={`Ya tienes ${adentro.maximo} ${adentro.maximo === 1 ? "equipo" : "equipos"}`}
        detalle="Para recordar este teléfono, cierra uno de los otros. O entra solo esta vez."
      />
      <Lista titulo="Mis equipos">
        {otros.map((d) => (
          <FilaLista
            key={d.id}
            icono={d.tipo === "computadora" ? "computadora" : "telefono"}
            colorIcono="gris"
            titulo={d.nombre}
            detalle={d.detalle}
            accesorio={
              <Boton
                variante="peligro-tintado"
                tamano="compacto"
                cargando={ocupado && cerrando === d.id}
                disabled={ocupado}
                onClick={() => {
                  setCerrando(d.id);
                  guardarAccion(
                    iniciar,
                    {
                      nombre: "Cerrar el otro equipo",
                      accion: cerrarOtroYRecordar,
                      args: () => [d.id],
                      repetible: false,
                    },
                    (r) => {
                      if (r.recordado) alRecordar(r);
                      else setOtros(r.otros);
                    },
                  );
                }}
              >
                Cerrar
              </Boton>
            }
          />
        ))}
      </Lista>
      <div className="flex flex-col gap-2">
        <Boton variante="secundario" tamano="grande" ancho="completo" onClick={alSoloEstaVez}>
          Entrar solo esta vez
        </Boton>
        <p className="text-center text-pie text-texto-secundario">
          Al cerrar la app tendrás que volver a poner tu PIN.
        </p>
      </div>
    </>
  );
}
