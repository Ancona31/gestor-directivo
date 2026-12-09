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
import { escribiendoCodigoAlta, LARGO_CODIGO, normalizarCodigo } from "@/lib/acceso/codigos";
import { describirEquipo } from "@/lib/acceso/equipo";
import {
  autenticarCon,
  passkeyDisponible,
  registrarPasskey,
  webauthnDisponible,
} from "@/lib/acceso/passkey-cliente";
import { RUTA_ENTRAR_JEFE } from "@/lib/acceso/rutas-acceso";
import { fechaHoraMerida } from "@/lib/dominio/fechas";
import { iniciales } from "@/lib/dominio/plantilla";
import {
  buscarNombres,
  cerrarOtroYRecordar,
  entrarConCodigoEscrito,
  entrarConNombre,
  revisarCodigoEscrito,
  type Adentro,
  type EquipoPropio,
} from "@/lib/servidor/entrada";
import {
  entrarConHuella,
  opcionesEntradaConHuella,
  opcionesRegistroDispositivo,
  verificarRegistroDispositivo,
} from "@/lib/servidor/passkeys";

/** A dónde sigue el personal al entrar (el proxy lo lleva a /bienvenida si aún no crea su PIN). */
const DESTINO = "/hoy";

export type VistaInicial = "nombre" | "codigo" | "olvide";

type Vista =
  | { v: "nombre" }
  | { v: "pin"; persona: PersonaBuscada }
  | { v: "pausado"; minutos: number; tope: boolean }
  | { v: "apagado" }
  | { v: "terminado" }
  | { v: "listo"; adentro: Adentro }
  | { v: "tope"; adentro: Adentro }
  | { v: "codigo" }
  | { v: "eres"; codigo: string; nombre: string }
  | { v: "noyo" }
  | { v: "vencido" }
  | { v: "usado" }
  | { v: "olvide" }
  | { v: "escribir" }
  | { v: "hola"; codigo: string; nombre: string }
  | { v: "pin_cambiado"; adentro: Adentro };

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

export function Entrada({
  hospital,
  codigoQr,
  inicial,
}: {
  /** Nombre del hospital que este equipo recuerda (null: aún no abre su dirección). */
  hospital: string | null;
  /** Código de la hoja que trajo el QR: abre directo en «Hola, …». */
  codigoQr: string | null;
  inicial: VistaInicial;
}) {
  const [vista, setVistaCruda] = useState<Vista>({ v: inicial });
  const [atras, setAtras] = useState(false);
  const [pin, setPin] = useState("");
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const conHuella = useSyncExternalStore(sinSuscripcion, webauthnDisponible, () => false);
  const [huellaAqui, setHuellaAqui] = useState<boolean | null>(null);
  const enviando = useRef(false);
  const revisado = useRef(false);

  function ir(siguiente: Vista, haciaAtras = false) {
    setAtras(haciaAtras);
    setError(null);
    setPin("");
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

  // QR de la hoja: «Hola, [nombre]» sin escribir nada.
  useEffect(() => {
    if (!codigoQr || revisado.current) return;
    revisado.current = true;
    iniciar(async () => {
      const r = await revisarCodigoEscrito(codigoQr, "alta");
      mostrarRevision(codigoQr, r.resultado, r.nombre, r.mensaje, "alta");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codigoQr]);

  function mostrarRevision(
    texto: string,
    resultado: string,
    nombre: string | null,
    mensaje: string | null,
    tipo: "alta" | "pin",
  ) {
    if (resultado === "ok" && nombre)
      return ir(
        tipo === "alta"
          ? { v: "eres", codigo: texto, nombre }
          : { v: "hola", codigo: texto, nombre },
      );
    if (tipo === "alta" && resultado === "vencido") return ir({ v: "vencido" });
    if (tipo === "alta" && resultado === "usado") return ir({ v: "usado" });
    setVistaCruda({ v: tipo === "alta" ? "codigo" : "escribir" });
    setCodigo(tipo === "alta" ? escribiendoCodigoAlta(texto) : normalizarCodigo(texto));
    setError(mensaje);
  }

  function entrarConPin(persona: PersonaBuscada, valor: string) {
    if (enviando.current) return;
    enviando.current = true;
    setError(null);
    iniciar(async () => {
      try {
        const r = await entrarConNombre(persona.ref, valor);
        setPin("");
        switch (r.resultado) {
          case "ok":
            return trasEntrar(r, true);
          case "pausado":
          case "tope_hospital":
          case "demasiados":
            return ir({ v: "pausado", minutos: r.minutos, tope: r.resultado !== "pausado" });
          case "apagado":
            return ir({ v: "apagado" });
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

  function revisarAlta() {
    const texto = normalizarCodigo(codigo);
    if (texto.length !== LARGO_CODIGO.alta)
      return setError("El código de tu hoja tiene 8 letras y números.");
    setError(null);
    iniciar(async () => {
      const r = await revisarCodigoEscrito(texto, "alta");
      mostrarRevision(texto, r.resultado, r.nombre, r.mensaje, "alta");
    });
  }

  function revisarPin(texto: string) {
    setError(null);
    iniciar(async () => {
      const r = await revisarCodigoEscrito(texto, "pin");
      mostrarRevision(texto, r.resultado, r.nombre, r.mensaje, "pin");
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
            <Boton variante="plano" ancho="completo" onClick={() => ir({ v: "codigo" })}>
              Tengo un código
            </Boton>
            <Boton variante="plano" ancho="completo" onClick={() => ir({ v: "olvide" })}>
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
            titulo="Abre la dirección de tu hospital"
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
          <Encabezado
            inicio={
              <Avatar
                texto={iniciales(vista.persona.nombre)}
                semilla={vista.persona.ref}
                tamano="grande"
              />
            }
            titulo={vista.persona.nombre}
            detalle={describirGrupo(vista.persona)}
          />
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
          <Boton variante="plano" ancho="completo" onClick={() => ir({ v: "olvide" })}>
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
          <Boton variante="secundario" ancho="completo" onClick={() => ir({ v: "olvide" })}>
            Olvidé mi PIN
          </Boton>
        </>
      );
      break;

    case "apagado":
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
              onClick={() => ir({ v: "olvide" })}
            />
            <FilaLista
              icono="sello"
              colorIcono="indigo"
              titulo="Con un código"
              detalle="Te lo da el jefe o el suplente"
              onClick={() => ir({ v: "escribir" })}
            />
          </Lista>
        </>
      );
      break;

    case "terminado":
      contenido = (
        <>
          <Encabezado icono="candado" color="gris" titulo="Tu acceso terminó" />
          <Aviso tono="info">Si es un error, habla con la jefatura.</Aviso>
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

    case "codigo":
      contenido = (
        <>
          <Atras alTocar={() => ir({ v: "nombre" }, true)}>Entrada</Atras>
          <Encabezado
            icono="sello"
            titulo="Tengo un código"
            detalle="Escanea el QR de tu hoja con la cámara del teléfono, o escribe el código."
          />
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              revisarAlta();
            }}
          >
            <Campo
              etiqueta="Código de tu hoja"
              etiquetaOculta
              placeholder="XXXX-XXXX"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              maxLength={9}
              autoFocus
              value={codigo}
              onChange={(e) => {
                setCodigo(escribiendoCodigoAlta(e.currentTarget.value));
                setError(null);
              }}
              className="text-center font-mono text-titulo-2 tracking-[0.18em]"
              ayuda="Viene en la hoja que te dio la jefatura. Sirve una sola vez."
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
        </>
      );
      break;

    case "eres":
      contenido = (
        <>
          <Encabezado
            inicio={
              <Avatar texto={iniciales(vista.nombre)} semilla={vista.nombre} tamano="grande" />
            }
            titulo={`Hola, ${vista.nombre}`}
            detalle="Vamos a crear tu PIN. Toma 1 minuto."
          />
          {avisoError}
          <div className="flex flex-col gap-2.5">
            <Boton
              tamano="grande"
              ancho="completo"
              cargando={ocupado}
              onClick={() =>
                iniciar(async () => {
                  const r = await entrarConCodigoEscrito(vista.codigo, "alta");
                  if (r.resultado === "ok") return irALaApp();
                  if (r.resultado === "vencido") return ir({ v: "vencido" });
                  if (r.resultado === "usado") return ir({ v: "usado" });
                  setError(r.mensaje);
                })
              }
            >
              Sí, soy yo
            </Boton>
            <Boton variante="plano" ancho="completo" onClick={() => ir({ v: "noyo" })}>
              No soy yo
            </Boton>
          </div>
        </>
      );
      break;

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

    case "vencido":
      contenido = (
        <>
          <Encabezado
            icono="reloj"
            color="gris"
            titulo="Este código venció"
            detalle="Pasaron los 7 días. Pide a la jefatura una hoja nueva."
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

    case "olvide":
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
          <Boton tamano="grande" ancho="completo" onClick={() => ir({ v: "escribir" })}>
            Ya tengo el código
          </Boton>
        </>
      );
      break;

    case "escribir":
      contenido = (
        <>
          <Atras alTocar={() => ir({ v: "olvide" }, true)}>Atrás</Atras>
          <Encabezado titulo="Escribe el código" detalle="6 letras y números. Dura 10 minutos." />
          <Campo
            etiqueta="Código de 6 caracteres"
            etiquetaOculta
            placeholder="······"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            maxLength={6}
            autoFocus
            disabled={ocupado}
            value={codigo}
            onChange={(e) => {
              const v = normalizarCodigo(e.currentTarget.value).slice(0, LARGO_CODIGO.pin);
              setCodigo(v);
              setError(null);
              // Se revisa solo al escribir el sexto caracter.
              if (v.length === LARGO_CODIGO.pin && v !== codigo) revisarPin(v);
            }}
            className="text-center font-mono text-titulo-2 tracking-[0.3em]"
            ayuda={ocupado ? "Revisando…" : "Se revisa solo al escribir el sexto caracter."}
            error={error}
          />
        </>
      );
      break;

    case "hola":
      contenido = (
        <>
          <Encabezado
            inicio={
              <Avatar texto={iniciales(vista.nombre)} semilla={vista.nombre} tamano="grande" />
            }
            titulo={`Hola, ${vista.nombre}`}
            detalle="Crea tu PIN nuevo. El anterior deja de servir."
          />
          <FlujoCrearPin
            alGuardar={async (nuevo) => {
              const r = await entrarConCodigoEscrito(vista.codigo, "pin", nuevo);
              if (r.resultado !== "ok") {
                ir({ v: "escribir" });
                setCodigo("");
                setError(r.mensaje);
                return null;
              }
              if (!r.pinGuardado) {
                irALaApp();
                return null;
              }
              if (!r.recordado) ir({ v: "tope", adentro: r });
              else ir({ v: "pin_cambiado", adentro: r });
              return null;
            }}
          />
        </>
      );
      break;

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
        titulo="Ya tienes 2 equipos"
        detalle="Para recordar este teléfono, cierra uno de los otros. O entra solo esta vez."
      />
      <Lista titulo="Mis equipos">
        {otros.map((d) => (
          <FilaLista
            key={d.id}
            icono="telefono"
            colorIcono="gris"
            titulo={describirEquipo(d.navegador)}
            detalle={`Desde el ${fechaHoraMerida(new Date(d.creado))}${
              d.ultimoUso ? ` · usado el ${fechaHoraMerida(new Date(d.ultimoUso))}` : ""
            }`}
            accesorio={
              <Boton
                variante="peligro-tintado"
                tamano="compacto"
                cargando={ocupado && cerrando === d.id}
                disabled={ocupado}
                onClick={() => {
                  setCerrando(d.id);
                  iniciar(async () => {
                    const r = await cerrarOtroYRecordar(d.id);
                    if (r.recordado) alRecordar(r);
                    else setOtros(r.otros);
                  });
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
