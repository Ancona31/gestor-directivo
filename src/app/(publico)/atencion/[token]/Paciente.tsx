"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Aviso, Boton, Campo, Icono, IconoRecuadro } from "@/componentes/ui";
import {
  antesDeUsted,
  AVISO_DE_PRIVACIDAD,
  errorDeCorreo,
  errorDeDatos,
  errorDeTelefono,
  LARGO_TEXTO,
  soloTelefono,
  type CampoDelPaciente,
  type DatosDelPaciente,
  type InicioDelPaciente,
} from "@/lib/dominio/atencion-paciente";
import { usePaciente, type Pedir } from "./usePaciente";

const PREGUNTAR_MS = 10_000;

type Paso = "inicio" | "contacto" | "escribe" | "enviado" | "turno";

/** Lo del paciente: una cosa por pantalla, con letra grande. El orden y los textos son los de la maqueta aprobada. */
export function Paciente({ token }: { token: string }) {
  const { lo, sinRed, pedir, abrir } = usePaciente(token);
  const [paso, setPaso] = useState<Paso>("inicio");
  /** Dejó su teléfono en camino a otra cosa. */
  const [sigue, setSigue] = useState(false);

  const entro = lo?.estado === "abierta" && lo.inicio !== null;
  // Cada pantalla empieza arriba.
  useEffect(() => {
    // Sin regresarlo: en los navegadores nuevos contesta una promesa, y un efecto no la acepta.
    window.scrollTo(0, 0);
  }, [paso, entro]);

  if (!lo)
    return sinRed ? (
      <Solo titulo="No se pudo abrir" texto="Revise su internet.">
        <Boton tamano="grande" ancho="completo" onClick={() => void abrir()}>
          Volver a intentar
        </Boton>
      </Solo>
    ) : null;
  if (lo.estado !== "abierta")
    return lo.estado === "espera" ? (
      <Solo titulo="Un momento" texto="Vuelva a abrir esta página en unos minutos." />
    ) : (
      <Solo titulo="Esta dirección no abre" texto="Lea el QR de la pantalla del hospital." />
    );
  if (!lo.inicio) return <Datos pedir={pedir} alEntrar={() => setPaso("inicio")} />;

  const inicio = lo.inicio;
  const ir = (p: Paso) => () => setPaso(p);
  switch (paso) {
    case "contacto":
      return (
        <Contacto
          pedir={pedir}
          nuevo={inicio.telefono !== null}
          sigue={sigue}
          alVolver={ir("inicio")}
          alGuardar={ir(sigue ? "escribe" : "inicio")}
        />
      );
    case "escribe":
      return (
        <Escribe
          pedir={pedir}
          inicio={inicio}
          alVolver={ir("inicio")}
          alEnviar={(conTurno) => setPaso(conTurno ? "turno" : "enviado")}
        />
      );
    case "enviado":
      return (
        <>
          <Titulo>Listo, ya se envió</Titulo>
          <Tarjeta>
            <p className="text-titulo-2 font-bold text-balance">
              Vuelva a entrar aquí para ver la respuesta
            </p>
          </Tarjeta>
          <Final>
            <Boton tamano="grande" ancho="completo" onClick={ir("inicio")}>
              Terminar
            </Boton>
          </Final>
        </>
      );
    case "turno":
      return <Turno turno={inicio.turno} pedir={pedir} alVolver={ir("inicio")} />;
    default:
      return (
        <Inicio
          inicio={inicio}
          alVerTurno={ir("turno")}
          alPedir={() => {
            setSigue(true);
            setPaso(inicio.telefono ? "escribe" : "contacto");
          }}
          alCambiarTelefono={() => {
            setSigue(false);
            setPaso("contacto");
          }}
        />
      );
  }
}

// ── Piezas ────────────────────────────────────────────────────────────────────

const Titulo = ({ children }: { children: ReactNode }) => (
  <h1 className="text-titulo-1 font-bold text-balance">{children}</h1>
);
const Ayuda = ({ children }: { children: ReactNode }) => (
  <p className="mt-1.5 text-cuerpo text-texto-secundario">{children}</p>
);
/** Lo que se toca para seguir, siempre abajo. */
const Final = ({ children }: { children: ReactNode }) => (
  <div className="mt-auto flex flex-col gap-3">{children}</div>
);
const Tarjeta = ({ children, fuerte }: { children: ReactNode; fuerte?: boolean }) => (
  <div
    className={`esquina-continua flex flex-col gap-1.5 rounded-grupo px-5 py-6 text-center ${
      fuerte ? "bg-acento-solido text-sobre-acento" : "bg-superficie"
    }`}
  >
    {children}
  </div>
);

function Atras({ alVolver }: { alVolver: () => void }) {
  return (
    <button
      type="button"
      onClick={alVolver}
      className="-mt-3 -mb-3 -ml-1.5 flex min-h-toque items-center gap-0.5 self-start text-cuerpo font-medium text-acento active:opacity-50"
    >
      <Icono nombre="chevron-derecha" tamano={21} grosor={2.4} className="rotate-180" />
      Atrás
    </button>
  );
}

function Solo({
  titulo,
  texto,
  children,
}: {
  titulo: string;
  texto: string;
  children?: ReactNode;
}) {
  return (
    <>
      <div className="my-auto text-center" role="status">
        <Titulo>{titulo}</Titulo>
        <Ayuda>{texto}</Ayuda>
      </div>
      {children}
    </>
  );
}

/** Manda, y dice qué pasó sin borrar lo escrito. */
function useEnvio(pedir: Pedir) {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function enviar(
    p: Parameters<Pedir>[0],
    alTerminar: (r: Awaited<ReturnType<Pedir>>) => void,
  ) {
    if (enviando) return;
    setEnviando(true);
    setError(null);
    const r = await pedir(p);
    setEnviando(false);
    setError(r.error);
    if (!r.error) alTerminar(r);
  }
  return {
    enviando,
    enviar,
    aviso: error ? (
      <Aviso tono="error" anunciar="urgente">
        {error}
      </Aviso>
    ) : null,
  };
}

/** Lleva al primer campo que falta. */
const enfocar = (forma: HTMLFormElement, campo: string) =>
  forma.querySelector<HTMLElement>(`[name="${campo}"]`)?.focus();

// ── Pantallas ─────────────────────────────────────────────────────────────────

function Datos({ pedir, alEntrar }: { pedir: Pedir; alEntrar: () => void }) {
  const [datos, setDatos] = useState<DatosDelPaciente>({ nombre: "", afiliacion: "", curp: "" });
  const [mal, setMal] = useState<ReturnType<typeof errorDeDatos>>(null);
  const { enviando, enviar, aviso } = useEnvio(pedir);

  function entrar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const falta = errorDeDatos(datos);
    setMal(falta);
    if (falta) return enfocar(e.currentTarget, falta.campo);
    void enviar({ que: "entrar", datos }, alEntrar);
  }
  const campo = (c: CampoDelPaciente) => ({
    name: c,
    value: datos[c],
    error: mal?.campo === c ? mal.texto : undefined,
    onChange: (e: { currentTarget: { value: string } }) => {
      setDatos({ ...datos, [c]: e.currentTarget.value });
      if (mal?.campo === c) setMal(null);
    },
    autoComplete: "off",
    autoCorrect: "off",
    spellCheck: false,
  });

  return (
    <form className="flex flex-1 flex-col gap-5" noValidate onSubmit={entrar}>
      <div>
        <Titulo>Datos del paciente</Titulo>
        <Ayuda>Si usted es un familiar, ponga los datos del paciente.</Ayuda>
        {AVISO_DE_PRIVACIDAD ? <Ayuda>{AVISO_DE_PRIVACIDAD}</Ayuda> : null}
      </div>
      <Campo
        etiqueta="Nombre completo"
        {...campo("nombre")}
        autoCapitalize="words"
        maxLength={120}
      />
      <Campo
        etiqueta="Número de afiliación"
        {...campo("afiliacion")}
        autoCapitalize="characters"
        maxLength={30}
      />
      <Campo etiqueta="CURP" {...campo("curp")} autoCapitalize="characters" maxLength={24} />
      {aviso}
      <Final>
        <Boton type="submit" tamano="grande" ancho="completo" cargando={enviando}>
          Entrar
        </Boton>
      </Final>
    </form>
  );
}

const dia = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short" });

function Inicio({
  inicio: { nombre, respuesta, turno, telefono },
  alVerTurno,
  alPedir,
  alCambiarTelefono,
}: {
  inicio: InicioDelPaciente;
  alVerTurno: () => void;
  alPedir: () => void;
  alCambiarTelefono: () => void;
}) {
  return (
    <>
      <div>
        <p className="flex items-center gap-2 text-subencabezado font-semibold text-texto-secundario">
          <Icono nombre="persona" tamano={18} />
          <span className="min-w-0 [overflow-wrap:anywhere]">{nombre}</span>
        </p>
        <div className="mt-2">
          <Titulo>¿Qué necesita?</Titulo>
        </div>
      </div>
      {respuesta ? (
        <section className="esquina-continua flex flex-col gap-1 rounded-grupo bg-acento-solido px-5 py-4 text-sobre-acento">
          <h2 className="text-subencabezado font-semibold">
            {`Jefatura le contestó · ${dia.format(new Date(respuesta.en))}`}
          </h2>
          <p className="text-titulo-3 font-medium whitespace-pre-line [overflow-wrap:anywhere]">
            {respuesta.texto}
          </p>
        </section>
      ) : null}
      {turno ? (
        <Boton tamano="grande" ancho="completo" onClick={alVerTurno}>
          {`Ver mi turno: ${turno.numero}`}
        </Boton>
      ) : null}
      <button
        type="button"
        onClick={alPedir}
        className="boton-resorte esquina-continua flex min-h-20 items-center gap-3.5 rounded-grupo bg-superficie px-4 py-3 text-left"
      >
        <IconoRecuadro icono="personas" color="indigo" className="size-11! rounded-[13px]!" />
        <span className="flex-1 text-titulo-3 font-semibold">
          Otro asunto
          <small className="block text-subencabezado font-normal text-texto-secundario">
            Quiero hablar con el jefe
          </small>
        </span>
        <Icono nombre="chevron-derecha" tamano={18} className="text-texto-cuaternario" />
      </button>
      {telefono ? (
        <button
          type="button"
          onClick={alCambiarTelefono}
          className="esquina-continua flex min-h-14 items-center gap-3 rounded-grupo bg-relleno px-4 py-2 text-left active:bg-relleno-fuerte"
        >
          <Icono nombre="telefono" tamano={20} className="text-texto-secundario" />
          <span className="flex-1 text-subencabezado text-texto-secundario">
            Su teléfono
            <b className="block text-cuerpo font-semibold text-texto tabular-nums">
              {`Termina en ${telefono}`}
            </b>
          </span>
          <span className="text-cuerpo font-medium text-acento">Cambiar</span>
        </button>
      ) : null}
    </>
  );
}

function Contacto({
  pedir,
  nuevo,
  sigue,
  alVolver,
  alGuardar,
}: {
  pedir: Pedir;
  /** Ya había dejado uno. */
  nuevo: boolean;
  sigue: boolean;
  alVolver: () => void;
  alGuardar: () => void;
}) {
  const [telefono, setTelefono] = useState("");
  const [correo, setCorreo] = useState("");
  const [intento, setIntento] = useState(false);
  const { enviando, enviar, aviso } = useEnvio(pedir);
  const malTelefono = errorDeTelefono(telefono);
  const malCorreo = errorDeCorreo(correo);

  function guardarContacto(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setIntento(true);
    if (malTelefono) return enfocar(e.currentTarget, "telefono");
    if (malCorreo) return enfocar(e.currentTarget, "correo");
    void enviar({ que: "contacto", telefono, correo }, alGuardar);
  }

  return (
    <form className="flex flex-1 flex-col gap-5" noValidate onSubmit={guardarContacto}>
      <Atras alVolver={alVolver} />
      <div>
        <Titulo>{nuevo ? "Su teléfono nuevo" : "¿A qué teléfono le llamamos?"}</Titulo>
        <Ayuda>Aquí le avisamos de su atención.</Ayuda>
      </div>
      <Campo
        etiqueta="Teléfono, a 10 números"
        name="telefono"
        type="tel"
        inputMode="numeric"
        autoComplete="off"
        value={telefono}
        onChange={(e) => setTelefono(soloTelefono(e.currentTarget.value))}
        error={telefono || intento ? malTelefono : undefined}
      />
      <Campo
        etiqueta="Correo, si tiene"
        name="correo"
        inputMode="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        autoComplete="off"
        maxLength={120}
        value={correo}
        onChange={(e) => setCorreo(e.currentTarget.value)}
        error={malCorreo}
      />
      {aviso}
      <Final>
        <Boton type="submit" tamano="grande" ancho="completo" cargando={enviando}>
          {sigue ? "Seguir" : "Guardar"}
        </Boton>
      </Final>
    </form>
  );
}

function Escribe({
  pedir,
  inicio,
  alVolver,
  alEnviar,
}: {
  pedir: Pedir;
  inicio: InicioDelPaciente;
  alVolver: () => void;
  alEnviar: (conTurno: boolean) => void;
}) {
  const [texto, setTexto] = useState("");
  const { enviando, enviar, aviso } = useEnvio(pedir);
  const conTurno = inicio.haySuTurno && !inicio.turno;
  return (
    <form
      className="flex flex-1 flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        // Si se acabaron mientras escribía, queda enviado y sin turno.
        void enviar({ que: "escribir", texto, conTurno }, ({ lo }) =>
          alEnviar(conTurno && lo?.estado === "abierta" && !!lo.inicio?.turno),
        );
      }}
    >
      <Atras alVolver={alVolver} />
      <Titulo>¿Por qué quiere hablar con el jefe?</Titulo>
      <Campo
        variante="area"
        etiqueta="Escríbalo con sus palabras"
        rows={6}
        maxLength={LARGO_TEXTO}
        value={texto}
        onChange={(e) => setTexto(e.currentTarget.value)}
      />
      {inicio.turno || !inicio.sinTurno ? null : (
        <p className="text-cuerpo text-texto-secundario">{inicio.sinTurno}</p>
      )}
      {aviso}
      <Final>
        <Boton
          type="submit"
          tamano="grande"
          ancho="completo"
          cargando={enviando}
          disabled={texto.trim().length < 3}
        >
          {conTurno ? "Sacar turno" : "Enviar"}
        </Boton>
      </Final>
    </form>
  );
}

/** Se actualiza solo mientras lo mira. */
function Turno({
  turno: t,
  pedir,
  alVolver,
}: {
  turno: InicioDelPaciente["turno"];
  pedir: Pedir;
  alVolver: () => void;
}) {
  const espera = t !== null;
  useEffect(() => {
    if (!espera) return;
    const preguntar = () => {
      if (document.visibilityState === "visible") void pedir({ que: "abrir", sello: null });
    };
    const reloj = window.setInterval(preguntar, PREGUNTAR_MS);
    document.addEventListener("visibilitychange", preguntar);
    return () => {
      window.clearInterval(reloj);
      document.removeEventListener("visibilitychange", preguntar);
    };
  }, [espera, pedir]);

  if (!t)
    return (
      <>
        <div role="status">
          <Tarjeta>
            <p className="text-titulo-grande font-bold">Ya pasó</p>
            <p className="text-cuerpo text-texto-secundario">Gracias por venir.</p>
          </Tarjeta>
        </div>
        <Final>
          <Boton tamano="grande" ancho="completo" onClick={alVolver}>
            Terminar
          </Boton>
        </Final>
      </>
    );
  const numero = <p className="text-[6rem] leading-none font-bold tabular-nums">{t.numero}</p>;
  if (t.pasa)
    return (
      <div role="status">
        <Tarjeta fuerte>
          <h1 className="text-cuerpo">Es su turno</h1>
          {numero}
          <p className="text-titulo-3 font-semibold">{`${t.quien}, pase con el jefe`}</p>
        </Tarjeta>
      </div>
    );
  return (
    <>
      <Atras alVolver={alVolver} />
      <Tarjeta>
        <h1 className="text-cuerpo text-texto-secundario">Su turno</h1>
        {numero}
        <p className="text-cuerpo">{t.quien}</p>
      </Tarjeta>
      <div role="status">
        <Tarjeta>
          <p className="text-cuerpo text-texto-secundario">Antes que usted</p>
          <p className="text-titulo-grande font-bold">{antesDeUsted(t.antes)}</p>
        </Tarjeta>
      </div>
      <p className="px-2 text-center text-cuerpo text-texto-secundario">
        Vale solo por hoy. Esté pendiente de la pantalla.
      </p>
    </>
  );
}
