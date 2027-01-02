"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Boton, Campo, Icono } from "@/componentes/ui";
import { DE_LA_HOJA, type Opcion as OpcionDeIncapacidad } from "@/lib/dominio/atencion-incapacidad";
import {
  antesDeUsted,
  AVISO_DE_PRIVACIDAD,
  errorDeCorreo,
  errorDeDatos,
  errorDeTelefono,
  LARGO_TEXTO,
  PAGINA_APAGADA,
  soloTelefono,
  type CampoDelPaciente,
  type DatosDelPaciente,
  type InicioDelPaciente,
} from "@/lib/dominio/atencion-paciente";
import { Fecha } from "./Fecha";
import { DeSuIncapacidad, QuePaso } from "./Incapacidad";
import { Piso } from "./Piso";
import { Cambio, Queja, Registrada, Solicitud, Venga } from "./Queja";
import { Atras, Ayuda, enfocar, Final, Opcion, Solo, Tarjeta, Titulo, useEnvio } from "./piezas";
import { yaSeFue } from "./SuPaciente";
import { Revisar, SinRed, useAlDia } from "./Revisar";
import { seQuedoEnSuTurno, usePaciente, type Pedir } from "./usePaciente";

/** «turno»: lo que hay acaba de llegar. «verTurno»: lo abrió después, y se vuelve a preguntar. */
type Paso =
  | "inicio"
  | "contacto"
  | "antes"
  | "escribe"
  | "enviado"
  | "turno"
  | "verTurno"
  | "incapacidad"
  | "opcion"
  | "queja"
  | "registrada"
  | "venga"
  | "cambio"
  | "solicitud"
  | "fecha"
  | "piso";
/** A dónde iba cuando se le pidió su teléfono. */
type Sigue = "escribe" | "queja" | "sacar" | "fecha" | "piso";

/** Lo del paciente: una cosa por pantalla, con letra grande. El orden y los textos son los de la maqueta aprobada. */
export function Paciente({ token }: { token: string }) {
  const { lo, sinRed, pedir, abrir, curp, corregir, recordarTurno } = usePaciente(token);
  const [paso, setPaso] = useState<Paso>(() => (seQuedoEnSuTurno(token) ? "turno" : "inicio"));
  const [sigue, setSigue] = useState<Sigue | null>(null);
  const [opcion, setOpcion] = useState<OpcionDeIncapacidad>("pago");
  const { enviando, enviar, aviso } = useEnvio(pedir);

  const entro = lo?.estado === "abierta" && lo.inicio !== null;
  // Cada pantalla empieza arriba.
  useEffect(() => {
    // Sin regresarlo: en los navegadores nuevos contesta una promesa, y un efecto no la acepta.
    window.scrollTo(0, 0);
  }, [paso, entro]);
  useEffect(() => recordarTurno(paso === "turno" || paso === "verTurno"), [paso, recordarTurno]);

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
    ) : lo.estado === "apagada" ? (
      <Solo titulo={PAGINA_APAGADA.titulo} texto={PAGINA_APAGADA.texto} />
    ) : (
      <Solo titulo="Esta dirección no abre" texto="Lea el QR de la pantalla del hospital." />
    );
  if (!lo.inicio) return <Datos pedir={pedir} alEntrar={() => setPaso("inicio")} />;

  const inicio = lo.inicio;
  const ir = (p: Paso) => () => setPaso(p);
  const verOpcion = (o: OpcionDeIncapacidad) => {
    setOpcion(o);
    setPaso("opcion");
  };
  /** Si se acabaron mientras tanto, se queda donde estaba, que ya dice por qué. */
  const sacarTurno = (de: OpcionDeIncapacidad | "queja" | "piso" = opcion) => {
    setPaso(de === "queja" ? "registrada" : de === "piso" ? "piso" : "opcion");
    void enviar({ que: "turno", opcion: de }, ({ lo: queda }) => {
      if (queda?.estado === "abierta" && queda.inicio?.turno) setPaso("turno");
    });
  };
  /** Lo primero que pide atención, deja su teléfono. */
  const conTelefono = (a: Sigue) => () => {
    setSigue(a);
    if (!inicio.telefono) setPaso("contacto");
    else if (a === "sacar") sacarTurno();
    else setPaso(a);
  };
  /** Se manda en el hospital, con el QR de hoy. La que acaba de mandar sigue ahí. */
  const problema = inicio.queja
    ? ir("registrada")
    : inicio.conQr
      ? conTelefono("queja")
      : undefined;
  const revisar = (a: "fecha" | "piso", de: string) =>
    inicio.mensaje ? (
      <Solo titulo={inicio.mensaje} />
    ) : inicio.sinPendientes ? (
      <Solo
        titulo={`En este momento no tiene una cirugía pendiente con ${lo.servicio}.`}
        texto="Si tiene dudas, pregunte en el módulo de informes."
      />
    ) : (
      <Revisar
        de={de}
        inicio={inicio}
        curp={curp}
        corregir={corregir}
        alPedirTelefono={() => {
          setSigue(a);
          setPaso("contacto");
        }}
      />
    );
  const suFecha = (
    <Fecha
      inicio={inicio}
      servicio={lo.servicio}
      revisar={revisar("fecha", "Mi fecha de cirugía")}
      pedir={pedir}
      alVolver={ir("inicio")}
    />
  );
  switch (paso) {
    case "contacto":
      return (
        <Contacto
          pedir={pedir}
          nuevo={inicio.telefono !== null}
          sigue={sigue !== null && !inicio.telefono}
          alVolver={ir(
            sigue === "sacar"
              ? "opcion"
              : sigue === "fecha" && inicio.telefono
                ? "fecha"
                : "inicio",
          )}
          alGuardar={sigue === "sacar" ? () => sacarTurno() : ir(sigue ?? "inicio")}
        />
      );
    case "antes":
      return (
        <>
          <Atras alVolver={ir("inicio")} />
          <div>
            <Titulo>Antes, vea si es uno de estos</Titulo>
            <Ayuda>Aquí se resuelve más rápido.</Ayuda>
          </div>
          <Incapacidad onClick={ir("incapacidad")} />
          <Problema onClick={problema} />
          <MiFecha onClick={conTelefono("fecha")} />
          <Final>
            <Boton
              variante="gris"
              tamano="grande"
              ancho="completo"
              onClick={conTelefono("escribe")}
            >
              No, es otra cosa
            </Boton>
          </Final>
        </>
      );
    case "incapacidad":
      return <QuePaso alVolver={ir("inicio")} alElegir={verOpcion} />;
    case "opcion":
      return (
        <DeSuIncapacidad
          key={opcion}
          opcion={opcion}
          inicio={inicio}
          pedir={pedir}
          alVolver={ir("incapacidad")}
          alVerTurno={ir("verTurno")}
          alSacarTurno={conTelefono("sacar")}
          sacando={enviando}
          aviso={aviso}
        />
      );
    case "escribe":
      return (
        <Escribe
          pedir={pedir}
          inicio={inicio}
          alVolver={ir("antes")}
          alEnviar={(conTurno) => setPaso(conTurno ? "turno" : "enviado")}
        />
      );
    case "queja":
      return (
        <Queja
          medicos={inicio.medicos}
          pedir={pedir}
          alVolver={ir("inicio")}
          alEnviar={ir("registrada")}
        />
      );
    case "registrada":
      if (!inicio.queja) break;
      return (
        <Registrada
          queja={inicio.queja}
          inicio={inicio}
          aviso={aviso}
          sacando={enviando}
          alHablar={
            inicio.turno
              ? ir("verTurno")
              : inicio.haySuTurno
                ? () => sacarTurno("queja")
                : ir("venga")
          }
          alCambiar={ir(inicio.queja.solicitud ? "solicitud" : "cambio")}
          alTerminar={ir("inicio")}
        />
      );
    case "venga":
      return (
        <Venga
          conQr={inicio.conQr}
          horario={inicio.horario}
          alVolver={ir("registrada")}
          alTerminar={ir("inicio")}
        />
      );
    case "cambio":
      if (!inicio.queja) break;
      return (
        <Cambio
          medico={inicio.queja.medico}
          pedir={pedir}
          alVolver={ir("registrada")}
          alHacer={ir("solicitud")}
        />
      );
    case "solicitud":
      if (!inicio.queja?.solicitud) break;
      return <Solicitud token={inicio.queja.solicitud} alTerminar={ir("inicio")} />;
    case "fecha":
      return suFecha;
    case "piso":
      // De consulta externa: lo mismo que en su fecha.
      if (inicio.cirugia && (!inicio.piso || yaSeFue(inicio.piso))) return suFecha;
      return (
        <Piso
          inicio={inicio}
          servicio={lo.servicio}
          revisar={revisar("piso", "Su paciente en piso")}
          pedir={pedir}
          alVolver={ir("inicio")}
          alVerTurno={ir("verTurno")}
          alSacarTurno={() => sacarTurno("piso")}
          sacando={enviando}
          aviso={aviso}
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
    case "verTurno":
      return (
        <Turno
          turno={inicio.turno}
          paso={inicio.paso}
          quitado={inicio.quitado}
          yaLeido={paso === "turno"}
          pedir={pedir}
          alVolver={ir("inicio")}
        />
      );
  }
  return (
    <Inicio
      inicio={inicio}
      alVerTurno={ir("verTurno")}
      alPedir={ir("antes")}
      alVerPiso={conTelefono("piso")}
      alVerIncapacidad={ir("incapacidad")}
      alDecirProblema={problema}
      alVerFecha={conTelefono("fecha")}
      alVerComprobante={verOpcion}
      alCambiarTelefono={() => {
        setSigue(null);
        setPaso("contacto");
      }}
    />
  );
}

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
      </div>
      <Campo
        etiqueta="Nombre completo"
        {...campo("nombre")}
        placeholder="María García López"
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
      <details className="group text-subencabezado text-texto-secundario">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 [&::-webkit-details-marker]:hidden">
          Aviso de privacidad
          <Icono
            nombre="chevron-derecha"
            tamano={14}
            grosor={2.6}
            className="text-texto-terciario transition-transform group-open:rotate-90 motion-reduce:transition-none"
          />
        </summary>
        <div className="flex flex-col gap-3 pb-2">
          {AVISO_DE_PRIVACIDAD.map((parrafo) => (
            <p key={parrafo}>{parrafo}</p>
          ))}
        </div>
      </details>
      {aviso}
      <Final>
        <Boton type="submit" tamano="grande" ancho="completo" cargando={enviando}>
          Entrar
        </Boton>
      </Final>
    </form>
  );
}

const Incapacidad = ({ onClick }: { onClick: () => void }) => (
  <Opcion
    icono="documento"
    color="turquesa"
    titulo="Incapacidad"
    detalle="A dónde ir y su comprobante"
    onClick={onClick}
  />
);

const Problema = ({ onClick }: { onClick?: () => void }) => (
  <Opcion
    icono="portapapeles"
    color="naranja"
    titulo="Tuve un problema con mi médico"
    detalle={onClick ? "Cuéntenos qué pasó" : "Se hace en el hospital, con el QR"}
    onClick={onClick}
  />
);

const MiFecha = ({ onClick }: { onClick: () => void }) => (
  <Opcion
    icono="calendario"
    color="azul"
    titulo="Mi fecha de cirugía"
    detalle="En qué paso va"
    onClick={onClick}
  />
);

const dia = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short" });

function Inicio({
  inicio: { nombre, respuesta, turno, telefono, comprobantes },
  alVerTurno,
  alPedir,
  alVerPiso,
  alVerIncapacidad,
  alDecirProblema,
  alVerFecha,
  alVerComprobante,
  alCambiarTelefono,
}: {
  inicio: InicioDelPaciente;
  alVerTurno: () => void;
  alPedir: () => void;
  alVerPiso: () => void;
  alVerIncapacidad: () => void;
  /** Sin él, desde aquí no se puede. */
  alDecirProblema?: () => void;
  alVerFecha: () => void;
  alVerComprobante: (o: OpcionDeIncapacidad) => void;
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
      <Opcion
        icono="cama"
        color="verde"
        titulo="Mi paciente está en piso"
        detalle="Vea cómo va hoy"
        onClick={alVerPiso}
      />
      <Incapacidad onClick={alVerIncapacidad} />
      <Problema onClick={alDecirProblema} />
      <MiFecha onClick={alVerFecha} />
      <Opcion
        icono="personas"
        color="indigo"
        titulo="Otro asunto"
        detalle="Quiero hablar con el jefe"
        onClick={alPedir}
      />
      {comprobantes.map((c) => (
        <Boton
          key={c.tipo}
          variante="gris"
          tamano="grande"
          ancho="completo"
          icono="documento"
          onClick={() => alVerComprobante(c.tipo)}
        >
          {DE_LA_HOJA[c.tipo].boton}
        </Boton>
      ))}
      {respuesta || telefono || comprobantes.length ? null : (
        <p className="px-2 text-center text-cuerpo text-texto-secundario">
          <b className="block font-semibold">Respuesta de jefatura, comprobantes y teléfono</b>
          Véalo en el teléfono desde el que escribió o pregunte en jefatura.
        </p>
      )}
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
  // Con el mensaje general solo escribe si saca turno. Si se acabaron mientras escribía, no se le borra.
  const cerrado = inicio.mensaje !== null && !conTurno;
  const porQue = inicio.turno ? (cerrado ? inicio.mensaje : null) : inicio.sinTurno;
  if (cerrado && !texto)
    return (
      <>
        <Atras alVolver={alVolver} />
        <Solo titulo="Otro asunto" texto={porQue ?? inicio.mensaje!} />
      </>
    );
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
      {porQue ? <p className="text-cuerpo text-texto-secundario">{porQue}</p> : null}
      {cerrado ? null : aviso}
      <Final>
        <Boton
          type="submit"
          tamano="grande"
          ancho="completo"
          cargando={enviando}
          disabled={cerrado || texto.trim().length < 3}
        >
          {conTurno ? "Sacar turno" : "Enviar"}
        </Boton>
      </Final>
    </form>
  );
}

/** Lee al abrirla. No se actualiza sola: para ver cómo va se recarga la página. */
export function Turno({
  turno: t,
  paso,
  quitado,
  yaLeido,
  pedir,
  alVolver,
}: {
  turno: InicioDelPaciente["turno"];
  /** Ya entró con el jefe. */
  paso: boolean;
  /** El jefe lo quitó. */
  quitado: boolean;
  yaLeido: boolean;
  pedir: Pedir;
  alVolver: () => void;
}) {
  const { queda, leer } = useAlDia(pedir, null, yaLeido);
  const atras = <Atras alVolver={alVolver} />;

  if (queda === "sinRed")
    return (
      <>
        {atras}
        <SinRed alReintentar={leer} />
      </>
    );
  // Lo de antes no se enseña como si fuera de ahora.
  if (queda === "espera") return atras;
  if (!t)
    return (
      <>
        <div role="status">
          <Tarjeta>
            <p className="text-titulo-grande font-bold">
              {paso ? "Ya pasó" : quitado ? "Su turno se canceló." : "Su turno ya pasó."}
            </p>
            {paso || quitado ? (
              <p className="text-cuerpo text-texto-secundario">
                {paso
                  ? "Gracias por venir."
                  : "Si quiere hablar con el jefe, pregunte en jefatura."}
              </p>
            ) : null}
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
      <>
        {atras}
        <div role="status">
          <Tarjeta fuerte>
            <h1 className="text-cuerpo">Es su turno</h1>
            {numero}
            <p className="text-titulo-3 font-semibold">{`${t.quien}, pase con el jefe`}</p>
          </Tarjeta>
        </div>
      </>
    );
  return (
    <>
      {atras}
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
        Vale solo por hoy. Esté pendiente de la pantalla de la sala. Para ver aquí cómo va, vuelva a
        cargar esta página.
      </p>
    </>
  );
}
