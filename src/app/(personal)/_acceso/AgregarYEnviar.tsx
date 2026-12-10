"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Avatar, Aviso, Boton, Hoja, Icono, Insignia, clases } from "@/componentes/ui";
import { nombreNormalizado } from "@/lib/acceso/accesos-jefatura";
import {
  erroresDeLaBase,
  formatoTelefono,
  nombreLimpio,
  nombresPegados,
  resumenRevision,
  revisarRenglones,
  soloNumeros,
  telefonoConLada,
  textoVistaPrevia,
  type RenglonPersona,
  type RevisionRenglon,
} from "@/lib/acceso/formulario-personas";
import {
  detalleDeEntrega,
  estaEntregado,
  resumenEntregas,
  type Entrega,
  type EstadoEntrega,
} from "@/lib/acceso/resultado-envio";
import { paredMerida } from "@/lib/dominio/fechas";
import { iniciales } from "@/lib/dominio/plantilla";
import {
  actualizarEnviosPendientes,
  mensajesParaCompartir,
  reintentarPorTelegram,
  type PersonaConCodigo,
  type PersonaNueva,
} from "@/lib/servidor/envio-codigos";
import { useCompartir, VistaCompartir } from "./Compartir";
import { ImprimirHojaCodigos, type DatosHoja, type TiraCodigo } from "./HojaCodigos";
import { Encabezado, IconoGrande } from "./PiezasEnvio";

/**
 * «Agregar personas» con envío de códigos (maqueta acceso-telegram.html, secciones 1A, 1B, 3 y 6A;
 * docs/especificacion/origen/acceso.md «Códigos por Telegram»). La misma pieza en Jefatura ›
 * Accesos y en la colegiada; cada una pone arriba sus campos (grupo y fecha de fin, o grupo y
 * servicio de origen) y su acción del servidor.
 *  1. Un renglón por persona, nombre y teléfono en casillas separadas (la objeción del jefe), con la
 *     revisión al escribir; «Pegar una lista de nombres» solo pega nombres.
 *  2. «Revisa antes de enviar»: nombre y teléfono en grande.
 *  3. «Enviando códigos…» y el resultado: «Entregados» y «Faltan por entregar», con «Compartir» por
 *     persona, «Imprimir hoja (N)» solo de los que faltan y, si Telegram falló, «Intentar de nuevo».
 * Sin Telegram configurado, el botón es «Agregar» y todo queda en «Faltan por entregar».
 *
 * Los códigos en claro solo viven aquí, en memoria, mientras la pantalla está abierta.
 */

type Paso = "agregar" | "pegar" | "previa" | "enviando" | "resultado";

type Respuesta = { ok: true; personas: PersonaConCodigo[] } | { ok: false; error: string };

interface Resultado {
  entregas: Entrega[];
  /** Por persona: el código (para la hoja), el sello y el mensaje para compartir. */
  datos: Map<
    string,
    {
      persona: PersonaConCodigo;
      mensaje: { ok: true; mensaje: string } | { ok: false; error: string } | null;
    }
  >;
  yaEstaban: number;
  porTelegram: boolean;
}

/** Sondeo de los envíos sin confirmar: cada 4 s, como mucho 8 veces, solo con la pantalla a la vista. */
const SONDEO_MS = 4000;
const SONDEO_VECES = 8;

let consecutivo = 0;
function renglonNuevo(nombre = ""): RenglonPersona {
  consecutivo += 1;
  return { id: `r${consecutivo}`, nombre, telefono: "" };
}

function hora(iso: string): string {
  return paredMerida(new Date(iso)).slice(11, 16);
}

export function AgregarYEnviar({
  abierta,
  alCerrar,
  campos,
  pieCampos,
  camposAbajo = false,
  describirGrupo,
  existentes,
  telegram,
  enviar,
  tiraDe,
  datosHoja,
}: {
  abierta: boolean;
  alCerrar: () => void;
  /** Los campos de toda la lista (Grupo y «Termina el»; o Grupo y Servicio de origen). */
  campos: ReactNode;
  /** Nota bajo los campos. */
  pieCampos?: ReactNode;
  /** La colegiada pone sus campos después de las personas (maqueta 6A). */
  camposAbajo?: boolean;
  /** «5 residentes · terminan el 31 ene 2027», para la revisión. */
  describirGrupo: (cuantas: number) => string;
  /** Nombres de quien ya está (se marcan en la revisión y no se agregan). */
  existentes: readonly string[];
  telegram: boolean;
  enviar: (personas: PersonaNueva[], porTelegram: boolean) => Promise<Respuesta>;
  tiraDe: (p: PersonaConCodigo) => TiraCodigo;
  datosHoja: DatosHoja;
}) {
  const [paso, setPaso] = useState<Paso>("agregar");
  const [renglones, setRenglones] = useState<RenglonPersona[]>(() => [renglonNuevo()]);
  const [erroresBase, setErroresBase] = useState<Record<string, string>>({});
  const [pegado, setPegado] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [hoja, setHoja] = useState<TiraCodigo[] | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [reintentando, setReintentando] = useState(false);
  const [enviandoPorTelegram, setEnviandoPorTelegram] = useState(true);
  const {
    paso: pasoCompartir,
    compartir,
    setPaso: setPasoCompartir,
    cerrar: cerrarCompartir,
  } = useCompartir();
  const [recienAgregado, setRecienAgregado] = useState<string | null>(null);

  const revision = useMemo(
    () => revisarRenglones(renglones, erroresBase),
    [renglones, erroresBase],
  );
  const yaEstan = useMemo(() => new Set(existentes.map(nombreNormalizado)), [existentes]);
  const porRenglon = new Map(revision.renglones.map((r) => [r.id, r]));
  const listos = renglones.filter((r) => porRenglon.get(r.id)?.estado !== "vacio");
  const nuevas = listos.filter((r) => !yaEstan.has(nombreNormalizado(r.nombre)));
  const conTelefono = nuevas.filter((r) => porRenglon.get(r.id)?.telefono).length;

  function reiniciar() {
    setPaso("agregar");
    setRenglones([renglonNuevo()]);
    setErroresBase({});
    setPegado("");
    setError(null);
    setResultado(null);
    setHoja(null);
    cerrarCompartir();
  }

  function cerrar() {
    // Con un resultado a la vista, «Listo» olvida los códigos; sin él, se conserva lo escrito.
    if (paso === "resultado" || paso === "enviando") reiniciar();
    else {
      setPaso("agregar");
      setError(null);
    }
    alCerrar();
  }

  // Códigos a la vista: avisar antes de salir de la página (se perderían).
  useEffect(() => {
    if (!resultado) return;
    const antes = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", antes);
    return () => window.removeEventListener("beforeunload", antes);
  }, [resultado]);

  // Sondeo corto de los envíos «pendientes» mientras el resultado está abierto.
  const hayPendientes = resultado?.entregas.some((e) => e.estado === "pendiente") ?? false;
  useEffect(() => {
    if (!abierta || paso !== "resultado" || !hayPendientes) return;
    let veces = 0;
    let vivo = true;
    const t = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      veces += 1;
      if (veces > SONDEO_VECES) return window.clearInterval(t);
      void actualizarEnviosPendientes().then((r) => {
        if (!vivo || !r.estados.length) return;
        const ahora = new Date().toISOString();
        setResultado((res) =>
          res
            ? {
                ...res,
                entregas: res.entregas.map((e) => {
                  const nuevo = r.estados.find((x) => x.personaId === e.personaId);
                  return nuevo && e.estado === "pendiente"
                    ? { ...e, estado: nuevo.estado, en: ahora }
                    : e;
                }),
              }
            : res,
        );
      });
    }, SONDEO_MS);
    return () => {
      vivo = false;
      window.clearInterval(t);
    };
  }, [abierta, paso, hayPendientes]);

  function cambiar(id: string, cambio: Partial<RenglonPersona>) {
    setRenglones((rs) => rs.map((r) => (r.id === id ? { ...r, ...cambio } : r)));
    if (erroresBase[id])
      setErroresBase((e) => {
        const { [id]: _quitado, ...resto } = e;
        void _quitado;
        return resto;
      });
  }

  function agregarOtra() {
    const r = renglonNuevo();
    setRecienAgregado(r.id);
    setRenglones((rs) => [...rs, r]);
  }

  function pegarLista() {
    const nombres = nombresPegados(
      pegado,
      renglones.map((r) => r.nombre),
    );
    setRenglones((rs) => {
      const conAlgo = rs.filter((r) => r.nombre.trim() || r.telefono.trim());
      return [...conAlgo, ...nombres.map((n) => renglonNuevo(n))];
    });
    setPegado("");
    setPaso("agregar");
  }

  async function mandar(porTelegram: boolean) {
    setError(null);
    setEnviandoPorTelegram(porTelegram);
    setPaso("enviando");
    const enviados = nuevas;
    const r = await enviar(
      enviados.map((x) => ({
        nombre: nombreLimpio(x.nombre),
        telefono: porRenglon.get(x.id)?.telefono ?? null,
      })),
      porTelegram,
    );
    if (!r.ok) {
      const porLaBase = erroresDeLaBase(r.error);
      if (porLaBase) {
        const errores: Record<string, string> = {};
        for (const e of porLaBase) {
          const renglon = enviados[e.renglon - 1];
          if (renglon) errores[renglon.id] = e.mensaje;
        }
        setErroresBase(errores);
        setPaso("agregar");
        return;
      }
      setError(r.error);
      setPaso("previa");
      return;
    }
    const ahora = new Date().toISOString();
    const nuevasPersonas = r.personas.filter((p) => !p.yaEstaba);
    const entregas: Entrega[] = nuevasPersonas.map((p) => ({
      personaId: p.personaId,
      nombre: p.nombre,
      estado: (p.envio ?? "no_pedido") as EstadoEntrega,
      en: ahora,
      telefono: porRenglon.get(enviados[p.orden - 1]?.id ?? "")?.telefono ?? null,
    }));
    const datos: Resultado["datos"] = new Map(
      nuevasPersonas.map((p) => [p.personaId, { persona: p, mensaje: null }]),
    );
    setResultado({
      entregas,
      datos,
      // Los que la revisión ya marcó (no se mandaron) y los que la base encontró.
      yaEstaban: listos.length - enviados.length + r.personas.length - nuevasPersonas.length,
      porTelegram,
    });
    setPaso("resultado");
    // Los mensajes para compartir, antes del toque.
    const conSello = nuevasPersonas.filter((p) => p.sello);
    if (conSello.length) {
      const mensajes = await mensajesParaCompartir(conSello.map((p) => p.sello!));
      setResultado((res) => {
        if (!res) return res;
        const copia = new Map(res.datos);
        conSello.forEach((p, i) => {
          const d = copia.get(p.personaId);
          if (d) copia.set(p.personaId, { ...d, mensaje: mensajes[i] ?? null });
        });
        return { ...res, datos: copia };
      });
    }
  }

  async function reintentar() {
    if (!resultado) return;
    const fallaron = resultado.entregas.filter((e) => e.estado === "fallo");
    const sellos = fallaron
      .map((e) => resultado.datos.get(e.personaId)?.persona.sello)
      .filter((s): s is string => Boolean(s));
    if (!sellos.length) return;
    setReintentando(true);
    setAviso("Enviando de nuevo…");
    const r = await reintentarPorTelegram(sellos);
    setReintentando(false);
    const ahora = new Date().toISOString();
    setResultado((res) =>
      res
        ? {
            ...res,
            entregas: res.entregas.map((e) => {
              const n = r.find((x) => x.personaId === e.personaId);
              return n ? { ...e, estado: n.estado as EstadoEntrega, en: ahora } : e;
            }),
          }
        : res,
    );
  }

  function compartirDe(e: Entrega) {
    setError(null);
    const d = resultado?.datos.get(e.personaId);
    if (!d?.mensaje) return setError("Preparando el mensaje… vuelve a tocar en un momento.");
    if (!d.mensaje.ok) return setError(d.mensaje.error);
    void compartir({ id: e.personaId, nombre: e.nombre, tipo: "alta" }, d.mensaje.mensaje);
  }

  function marcarEntregado(personaId: string) {
    const ahora = new Date().toISOString();
    setResultado((res) =>
      res
        ? {
            ...res,
            entregas: res.entregas.map((e) =>
              e.personaId === personaId ? { ...e, estado: "compartido", en: ahora } : e,
            ),
          }
        : res,
    );
  }

  const faltan = resultado?.entregas.filter((e) => !estaEntregado(e.estado)) ?? [];
  const titulo =
    paso === "pegar"
      ? "Pegar una lista"
      : paso === "previa"
        ? "Revisa antes de enviar"
        : paso === "agregar"
          ? "Agregar personas"
          : "Códigos";

  const pie =
    paso === "agregar" ? (
      <div className="flex w-full flex-col gap-2">
        {revision.resumen ? (
          <p role="alert" className="text-center text-pie font-semibold text-rojo-texto">
            {revision.resumen}
          </p>
        ) : null}
        <Boton
          ancho="completo"
          tamano="grande"
          disabled={!revision.listo}
          onClick={() => {
            setError(null);
            setPaso("previa");
          }}
          data-vista-previa=""
        >
          {textoVistaPrevia(revision.personas)}
        </Boton>
      </div>
    ) : paso === "pegar" ? (
      <Boton ancho="completo" tamano="grande" disabled={!pegado.trim()} onClick={pegarLista}>
        Agregar a la lista
      </Boton>
    ) : paso === "previa" ? (
      <div className="flex w-full flex-col gap-2">
        <Boton
          ancho="completo"
          tamano="grande"
          disabled={nuevas.length === 0}
          onClick={() => void mandar(telegram)}
        >
          {telegram ? "Agregar y enviar códigos" : "Agregar"}
        </Boton>
        {telegram ? (
          <Boton
            ancho="completo"
            variante="plano"
            disabled={nuevas.length === 0}
            onClick={() => void mandar(false)}
          >
            Agregar sin enviar (imprimir hoja)
          </Boton>
        ) : null}
      </div>
    ) : undefined;

  return (
    <>
      <Hoja
        abierto={abierta}
        alCerrar={cerrar}
        titulo={titulo}
        tamano="mediano"
        cerrarConGesto={paso === "agregar" && listos.length === 0}
        accionIzquierda={
          paso === "agregar" ? (
            <Boton variante="plano" onClick={cerrar}>
              Cancelar
            </Boton>
          ) : paso === "pegar" ? (
            <Boton variante="plano" onClick={() => setPaso("agregar")}>
              Cancelar
            </Boton>
          ) : paso === "previa" ? (
            <Boton variante="plano" icono="flecha-izquierda" onClick={() => setPaso("agregar")}>
              Corregir
            </Boton>
          ) : undefined
        }
        accionDerecha={
          paso === "resultado" && !pasoCompartir ? (
            <Boton variante="plano" onClick={cerrar}>
              Listo
            </Boton>
          ) : undefined
        }
        acciones={pie}
      >
        {paso === "agregar" ? (
          <div className="flex flex-col gap-6 pb-4" data-paso-agregar="">
            {camposAbajo ? null : (
              <div className="flex flex-col gap-2">
                {campos}
                {pieCampos}
              </div>
            )}
            <div className="flex flex-col gap-2.5">
              <p className="px-4 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
                Personas
              </p>
              <ul className="flex flex-col gap-2.5" aria-label="Personas">
                {renglones.map((r) => (
                  <RenglonDePersona
                    key={r.id}
                    renglon={r}
                    revision={porRenglon.get(r.id)!}
                    enfocar={recienAgregado === r.id}
                    soloUno={renglones.length === 1}
                    alCambiar={(c) => cambiar(r.id, c)}
                    alQuitar={() =>
                      setRenglones((rs) =>
                        rs.length === 1 ? [renglonNuevo()] : rs.filter((x) => x.id !== r.id),
                      )
                    }
                  />
                ))}
              </ul>
              <div className="flex flex-col gap-1 pt-1">
                <Boton ancho="completo" variante="secundario" icono="mas" onClick={agregarOtra}>
                  Agregar otra persona
                </Boton>
                <Boton ancho="completo" variante="plano" onClick={() => setPaso("pegar")}>
                  Pegar una lista de nombres
                </Boton>
              </div>
              <p className="px-4 text-pie text-texto-secundario">
                Cada teléfono se revisa al escribirlo: deben ser 10 números y no repetirse. Sin
                teléfono, el código se lo compartes tú.
              </p>
            </div>
            {camposAbajo ? (
              <div className="flex flex-col gap-2">
                {campos}
                {pieCampos}
              </div>
            ) : null}
          </div>
        ) : null}

        {paso === "pegar" ? <PegarLista valor={pegado} alCambiar={setPegado} /> : null}

        {paso === "previa" ? (
          <div className="flex flex-col gap-5 pb-4" data-paso-previa="">
            <ul
              aria-label="Revisa antes de enviar"
              className="esquina-continua flex flex-col divide-y divide-separador overflow-hidden rounded-grupo bg-superficie"
            >
              {listos.map((r) => {
                const tel = porRenglon.get(r.id)?.telefono ?? null;
                const ya = yaEstan.has(nombreNormalizado(r.nombre));
                return (
                  <li key={r.id} className="flex items-center gap-3 px-4 py-3">
                    <Avatar texto={iniciales(r.nombre) || "?"} semilla={r.nombre} tamano="chico" />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-cuerpo text-texto [overflow-wrap:break-word]">
                        {nombreLimpio(r.nombre)}
                      </span>
                      {ya ? (
                        <span className="text-pie text-naranja-texto">
                          Ya está en la plantilla; no se agrega
                        </span>
                      ) : tel ? (
                        <span className="font-redondeada text-titulo-3 tracking-[0.02em] text-texto tabular-nums">
                          {telefonoConLada(tel)}
                        </span>
                      ) : (
                        <span className="text-pie text-texto-secundario">
                          Sin teléfono · se comparte a mano
                        </span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="-mt-2 px-4 text-pie text-texto-secundario">
              {resumenRevision({
                grupo: describirGrupo(nuevas.length),
                nuevas: nuevas.length,
                conTelefono,
                telegram,
              })}
            </p>
            {telegram ? (
              <Aviso tono="info">
                Lee cada número con calma: el código le llegará a ese teléfono. Sirve una vez y
                vence en 7 días.
              </Aviso>
            ) : (
              <Aviso tono="info">
                Al agregarlas te muestro su código para compartirlo o imprimir su hoja. Sirve una
                vez y vence en 7 días.
              </Aviso>
            )}
            {error ? (
              <Aviso tono="error" anunciar="urgente">
                {error}
              </Aviso>
            ) : null}
          </div>
        ) : null}

        {paso === "enviando" ? (
          <div className="flex flex-col items-center gap-3 py-16 text-center" data-paso-enviando="">
            <Encabezado
              arriba={<IconoGrande icono="enviar" tono="azul" />}
              titulo={enviandoPorTelegram ? "Enviando códigos…" : "Agregando personas…"}
            >
              {enviandoPorTelegram && conTelefono
                ? `${conTelefono} por Telegram. No cierres esta pantalla.`
                : "No cierres esta pantalla."}
            </Encabezado>
          </div>
        ) : null}

        {paso === "resultado" && resultado ? (
          pasoCompartir ? (
            <VistaCompartir
              paso={pasoCompartir}
              alCompartir={(p, m) => void compartir(p, m)}
              alPaso={setPasoCompartir}
              alAviso={setAviso}
              alTerminar={(marcado) => {
                if (marcado) marcarEntregado(pasoCompartir.persona.id);
                cerrarCompartir();
              }}
            />
          ) : (
            <ResultadoEnvio
              resultado={resultado}
              error={error}
              reintentando={reintentando}
              alCompartir={compartirDe}
              alReintentar={() => void reintentar()}
              alImprimir={() =>
                setHoja(
                  faltan
                    .map((e) => resultado.datos.get(e.personaId)?.persona)
                    .filter((p): p is PersonaConCodigo => Boolean(p?.codigo))
                    .map(tiraDe),
                )
              }
              alListo={cerrar}
            />
          )
        ) : null}

        {aviso ? <AvisoFugaz texto={aviso} alTerminar={() => setAviso(null)} /> : null}
      </Hoja>

      <ImprimirHojaCodigos
        abierta={hoja !== null && hoja.length > 0}
        tiras={hoja ?? []}
        datos={datosHoja}
        alCerrar={() => setHoja(null)}
        alTerminar={() => setHoja(null)}
      />
    </>
  );
}

/** Un aviso corto («Mensaje copiado») dentro de la hoja, que se va solo. */
function AvisoFugaz({ texto, alTerminar }: { texto: string; alTerminar: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(alTerminar, 2600);
    return () => window.clearTimeout(t);
  }, [texto, alTerminar]);
  return (
    <p
      role="status"
      className="pointer-events-none sticky bottom-3 mx-auto w-fit max-w-full rounded-full bg-texto px-4 py-2 text-center text-subencabezado font-semibold text-fondo shadow-lg"
    >
      {texto}
    </p>
  );
}

function PegarLista({ valor, alCambiar }: { valor: string; alCambiar: (v: string) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2 pb-4" data-paso-pegar="">
      <p id={`${id}-ayuda`} className="px-4 text-subencabezado text-texto-secundario">
        Un nombre por renglón. Los teléfonos se escriben después, uno por uno, para evitar errores.
      </p>
      <label htmlFor={id} className="sr-only">
        Nombres, uno por renglón
      </label>
      <textarea
        id={id}
        value={valor}
        rows={8}
        autoFocus
        spellCheck={false}
        aria-describedby={`${id}-ayuda`}
        onChange={(e) => alCambiar(e.currentTarget.value)}
        className="esquina-continua min-h-[168px] w-full resize-y rounded-grupo bg-superficie px-4 py-3 text-cuerpo leading-snug text-texto outline-none focus:shadow-[inset_0_0_0_2px_var(--color-foco)]"
      />
    </div>
  );
}

/** Un renglón del formulario: avatar, nombre (da vuelta si es largo), «×» y el teléfono debajo. */
function RenglonDePersona({
  renglon,
  revision,
  enfocar,
  soloUno,
  alCambiar,
  alQuitar,
}: {
  renglon: RenglonPersona;
  revision: RevisionRenglon;
  /** Recién agregado con «Agregar otra persona»: el foco va a su nombre. */
  enfocar: boolean;
  soloUno: boolean;
  alCambiar: (c: Partial<RenglonPersona>) => void;
  alQuitar: () => void;
}) {
  const nombre = useRef<HTMLTextAreaElement>(null);
  const telefono = useRef<HTMLInputElement>(null);
  const idMensaje = useId();

  // El nombre crece con lo escrito (los nombres largos dan vuelta).
  useLayoutEffect(() => {
    const t = nombre.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight}px`;
  }, [renglon.nombre]);

  useEffect(() => {
    if (enfocar) nombre.current?.focus();
  }, [enfocar]);

  const mal = revision.estado === "error";
  const bien = revision.estado === "bien";
  const etiqueta = nombreLimpio(renglon.nombre) || "esta persona";
  return (
    <li
      data-renglon-persona=""
      data-estado={revision.estado}
      className={clases(
        "esquina-continua flex flex-col gap-0.5 rounded-[12px] bg-superficie py-1.5 pr-1.5 pl-3",
        mal && "shadow-[inset_0_0_0_1.5px_var(--color-rojo-texto)]",
      )}
    >
      <div className="flex items-center gap-2">
        <Avatar texto={iniciales(renglon.nombre) || "?"} semilla={renglon.id} tamano="chico" />
        <textarea
          ref={nombre}
          rows={1}
          value={renglon.nombre}
          placeholder="Nombre completo"
          aria-label="Nombre"
          autoCapitalize="words"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => alCambiar({ nombre: e.currentTarget.value.replace(/\r?\n/g, " ") })}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              telefono.current?.focus();
            }
          }}
          className="min-h-11 min-w-0 flex-1 resize-none overflow-hidden bg-transparent px-2 py-2.5 text-cuerpo leading-tight font-semibold text-texto outline-none placeholder:font-normal placeholder:text-texto-terciario"
        />
        <button
          type="button"
          onClick={alQuitar}
          aria-label={`Quitar a ${etiqueta}`}
          disabled={soloUno && !renglon.nombre && !renglon.telefono}
          className="relative inline-flex size-11 shrink-0 items-center justify-center rounded-full text-texto-secundario active:bg-relleno disabled:opacity-30 [@media(hover:hover)]:hover:bg-relleno"
        >
          <Icono nombre="cruz" tamano={16} grosor={2.4} />
        </button>
      </div>
      <div className="ml-11 flex items-center gap-1.5 border-t border-separador pl-2">
        <span className="text-cuerpo text-texto-secundario">+52</span>
        <input
          ref={telefono}
          type="tel"
          inputMode="numeric"
          autoComplete="off"
          placeholder="10 números"
          aria-label={`Teléfono de ${etiqueta}`}
          aria-invalid={mal || undefined}
          aria-describedby={revision.mensaje ? idMensaje : undefined}
          value={formatoTelefono(renglon.telefono)}
          onChange={(e) => alCambiar({ telefono: soloNumeros(e.currentTarget.value) })}
          className="min-h-11 min-w-0 flex-1 bg-transparent px-1 py-2.5 text-cuerpo tracking-[0.02em] text-texto tabular-nums outline-none placeholder:text-texto-terciario"
        />
      </div>
      {revision.mensaje ? (
        <p
          id={idMensaje}
          role="status"
          data-mensaje-renglon=""
          className={clases(
            "ml-11 pr-2 pb-1 pl-2 text-pie",
            mal
              ? "font-semibold text-rojo-texto"
              : bien
                ? "text-verde-texto"
                : "text-texto-secundario",
          )}
        >
          {revision.mensaje}
        </p>
      ) : null}
    </li>
  );
}

/** «5 personas agregadas»: Entregados y Faltan por entregar (maqueta 1A «Enviados» y 1B). */
function ResultadoEnvio({
  resultado,
  error,
  reintentando,
  alCompartir,
  alReintentar,
  alImprimir,
  alListo,
}: {
  resultado: Resultado;
  error: string | null;
  reintentando: boolean;
  alCompartir: (e: Entrega) => void;
  alReintentar: () => void;
  alImprimir: () => void;
  alListo: () => void;
}) {
  const r = resumenEntregas(resultado.entregas);
  const entregados = resultado.entregas.filter((e) => estaEntregado(e.estado));
  const faltan = resultado.entregas.filter((e) => !estaEntregado(e.estado));
  const imprimibles = faltan.filter((e) => resultado.datos.get(e.personaId)?.persona.codigo);
  return (
    <div className="flex flex-col gap-6 pb-4" data-paso-resultado="">
      <Encabezado
        arriba={
          <IconoGrande
            icono={r.tono === "verde" ? "cheque" : "atencion"}
            tono={r.tono === "verde" ? "verde" : "naranja"}
          />
        }
        titulo={r.titulo}
      >
        {r.detalle}
        {resultado.yaEstaban
          ? ` ${resultado.yaEstaban === 1 ? "1 ya estaba" : `${resultado.yaEstaban} ya estaban`} en la plantilla.`
          : ""}
      </Encabezado>
      {r.reintentar ? (
        <Aviso tono="atencion">
          Telegram no respondió. Intenta de nuevo en unos minutos o compártelos tú.
        </Aviso>
      ) : null}
      {r.sinSaldo ? (
        <Aviso tono="atencion">
          Se acabó el saldo para enviar por Telegram. Mientras se recarga, compártelos tú o imprime
          la hoja.
        </Aviso>
      ) : null}
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}

      {entregados.length ? (
        <GrupoEntregas titulo="Entregados">
          {entregados.map((e) => (
            <RenglonEntrega key={e.personaId} entrega={e}>
              <Insignia tono="verde" icono="cheque" className="mt-1.5 self-start">
                Entregado
              </Insignia>
            </RenglonEntrega>
          ))}
        </GrupoEntregas>
      ) : null}

      {faltan.length ? (
        <GrupoEntregas titulo="Faltan por entregar">
          {faltan.map((e) => (
            <RenglonEntrega
              key={e.personaId}
              entrega={e}
              extremo={
                <button
                  type="button"
                  onClick={() => alCompartir(e)}
                  aria-label={`Compartir el código de ${e.nombre}`}
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-acento-suave text-acento active:brightness-95"
                >
                  <Icono nombre="compartir" tamano={20} grosor={2.2} />
                </button>
              }
            />
          ))}
        </GrupoEntregas>
      ) : null}

      {faltan.length ? (
        <p className="-mt-3 px-4 text-pie text-texto-secundario">
          El botón de compartir abre el menú de tu teléfono con el mensaje ya escrito. Los códigos
          solo se ven ahora: si cierras, a quien le falte le mandas uno nuevo desde su renglón.
        </p>
      ) : null}

      <div className="flex flex-col gap-2.5">
        {r.reintentar ? (
          <Boton ancho="completo" tamano="grande" cargando={reintentando} onClick={alReintentar}>
            Intentar de nuevo por Telegram
          </Boton>
        ) : null}
        {imprimibles.length ? (
          <Boton ancho="completo" variante="secundario" icono="imprimir" onClick={alImprimir}>
            {`Imprimir hoja (${imprimibles.length})`}
          </Boton>
        ) : null}
        <Boton
          ancho="completo"
          tamano="grande"
          variante={r.reintentar ? "plano" : "primario"}
          onClick={alListo}
        >
          Listo
        </Boton>
      </div>
    </div>
  );
}

function GrupoEntregas({ titulo, children }: { titulo: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1.5">
      <h4
        id={id}
        className="px-4 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase"
      >
        {titulo}
      </h4>
      <ul className="esquina-continua flex flex-col divide-y divide-separador overflow-hidden rounded-grupo bg-superficie">
        {children}
      </ul>
    </section>
  );
}

function RenglonEntrega({
  entrega,
  extremo,
  children,
}: {
  entrega: Entrega;
  extremo?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li
      data-entrega=""
      data-estado={entrega.estado}
      className="flex items-center gap-3 py-2.5 pr-2 pl-4"
    >
      <Avatar texto={iniciales(entrega.nombre) || "?"} semilla={entrega.personaId} tamano="chico" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-cuerpo text-texto [overflow-wrap:break-word]">{entrega.nombre}</span>
        <small className="text-pie text-texto-secundario">
          {detalleDeEntrega(entrega, hora(entrega.en))}
        </small>
        {children}
      </span>
      {extremo}
    </li>
  );
}
