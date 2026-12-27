"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Boton, BurbujaIcono, Icono, clases, clasesControl } from "@/componentes/ui";
import { CampoComplemento } from "@/componentes/ui/CampoComplemento";
import { NOTA_CODIGO } from "@/lib/dominio/complemento";
import {
  ESPERA_BUSQUEDA_MS,
  claveOpcion,
  complementoConOfrecido,
  consultaCie,
  esTeclaResaltado,
  nombreDelCatalogo,
  opcionConEnter,
  siguienteResaltado,
  type CatalogoCie,
  type OpcionCie,
} from "@/lib/dominio/quirofano/cie";
import {
  avisoDeLado,
  complementoAlElegir,
  conLadoAlFinal,
  seguirAlDiagnostico,
  type DiagnosticoDeLaOperacion,
  type PuestoSolo,
} from "@/lib/dominio/quirofano/complemento-escrito";
import { soloLaUltima } from "@/lib/dominio/solo-la-ultima";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  admiteSugerencias,
  complementoTrasElegir,
  ESPERA_SUGERENCIAS_MS,
  opcionesConSugerencias,
  pideSugerencias,
  restoParaComplemento,
  type GrupoSugerencias,
  type ResultadoSugerencias,
} from "@/lib/dominio/quirofano/procedimientos-quirurgicos";

const TEXTOS: Record<CatalogoCie, { buscar: string; ejemplo: string; sinResultados: string }> = {
  cie10: {
    buscar: "Diagnóstico",
    ejemplo: "Buscar: fractura húmero, S72…",
    sinResultados: "Sin resultados en CIE-10.",
  },
  cie9: {
    buscar: "Operación",
    ejemplo: "Buscar: RAFI fémur, 79.35…",
    sinResultados: "Sin resultados en CIE-9.",
  },
};

export interface PropsBuscadorCie {
  catalogo: CatalogoCie;
  /**
   * Búsqueda en la base: una ruta que se cancela con la señal (fuente-cie) o una acción del
   * servidor, que la ignora. null = no se pudo buscar ahora.
   */
  buscar: (texto: string, senal: AbortSignal) => Promise<OpcionCie[] | null>;
  /** Código elegido (null = todavía ninguno). */
  codigo: OpcionCie | null;
  /** El complemento: texto del médico que acompaña al código (obligatorio, 1136). */
  texto: string;
  alCambiar: (valor: { codigo: OpcionCie | null; texto: string }) => void;
  /** Tope del texto libre. */
  maxTexto?: number;
  error?: string;
  /** Enfoca la búsqueda al aparecer. */
  autoFocus?: boolean;
  /**
   * Procedimientos de Quirófano (ver BuscadorProcedimiento): sugerencias cuando lo encontrado no
   * basta.
   */
  sugerir?: (texto: string) => Promise<ResultadoSugerencias>;
  /**
   * Solo la operación de urgencia del ingreso de Piso, que se queda como estaba (Ángel: «Dejar Piso
   * igual»): al elegir, el complemento vacío se llena con lo tecleado tal cual, sin leer ni avisar
   * del lado, y lo demás que traía el texto se ofrece con un toque.
   */
  comoEnPiso?: boolean;
  /**
   * Solo en la operación: el diagnóstico que la acompaña. De él se lee el lado, y con él se avisa
   * si falta o si dicen lados distintos.
   */
  diagnostico?: DiagnosticoDeLaOperacion;
  /**
   * Solo en el diagnóstico cuando la operación ya estaba escrita y no se captura aquí: el aviso del
   * lado va bajo el diagnóstico.
   */
  operacionEscrita?: string;
  /**
   * Lo que ya se busca al aparecer (la hoja de programar, 1138: el texto de Piso). El código lo
   * elige el médico; al elegirlo, ese texto queda puesto en el complemento.
   */
  busquedaInicial?: string;
}

/** Lo que pasa con las sugerencias de la consulta en curso. */
type EstadoSugerencias = { q: string; r: ResultadoSugerencias | "cargando" };

/**
 * Buscador de código CIE-10 o CIE-9 con el comportamiento del de Piso: se escribe («fractura
 * húmero»), salen al instante las opciones con todas esas palabras (sin importar acentos ni
 * orden) y se elige el código (toque, o flechas y Enter). El código elegido queda a la vista con
 * su nombre del catálogo y «Cambiar»; debajo, el «Complemento» (obligatorio, del médico), con lo
 * tecleado en la búsqueda ya puesto y el cursor al final (Ángel, 26-dic). Cambiar de código cambia
 * también lo que se puso solo; lo que el médico editó nunca se toca.
 */
export function BuscadorCie({
  catalogo,
  buscar,
  codigo,
  texto,
  alCambiar,
  maxTexto = 300,
  error,
  autoFocus,
  sugerir,
  comoEnPiso = false,
  diagnostico,
  operacionEscrita,
  busquedaInicial = "",
}: PropsBuscadorCie) {
  const t = TEXTOS[catalogo];
  const idLista = useId();
  const idBuscar = useId();
  const idTexto = useId();
  const refBuscar = useRef<HTMLInputElement>(null);
  const [buscando, setBuscando] = useState(codigo === null);
  const [q, setQ] = useState(codigo === null ? busquedaInicial.replace(/\s+/g, " ").trim() : "");
  const [resultados, setResultados] = useState<{ q: string; opciones: OpcionCie[] } | null>(null);
  /** El texto cuya búsqueda falló. */
  const [falloDe, setFalloDe] = useState<string | null>(null);
  // La opción resaltada se recuerda por su clave, no por su lugar: al llegar las sugerencias
  // (arriba) la selección con el teclado sigue en la misma opción.
  const [resaltadoClave, setResaltadoClave] = useState<string | null>(null);
  const [enfocarTexto, setEnfocarTexto] = useState(false);
  const [sugeridas, setSugeridas] = useState<EstadoSugerencias | null>(null);
  // Lo que se puso solo en el complemento. Mientras siga igual, nadie lo ha tocado.
  const [solo, setSolo] = useState<PuestoSolo | null>(null);
  const [cambioSoloCodigo, setCambioSoloCodigo] = useState(false);
  // Solo con `comoEnPiso`: los otros procedimientos que traía el texto.
  const [resto, setResto] = useState("");
  // Lo ya respondido no se vuelve a pedir (ni cuesta otra consulta) mientras el buscador viva.
  const respondidas = useRef(new Map<string, ResultadoSugerencias>());
  const pedidaPara = useRef<string | null>(null);

  const consulta = consultaCie(q);
  const buscador = useMemo(
    () =>
      soloLaUltima(
        buscar,
        (texto, r) => {
          setFalloDe(r === null ? texto : null);
          // Sin respuesta nueva se queda a la vista (atenuado) lo ya encontrado.
          if (r === null) return;
          setResultados({ q: texto, opciones: r });
          setResaltadoClave(null);
        },
        (texto, error) => {
          fallaDeAccionCallada(error);
          setFalloDe(texto);
        },
      ),
    [buscar],
  );
  useEffect(() => {
    if (!consulta) return;
    const id = window.setTimeout(() => buscador.pedir(consulta), ESPERA_BUSQUEDA_MS);
    return () => {
      window.clearTimeout(id);
      buscador.soltar();
    };
  }, [consulta, buscador]);
  const fallo = falloDe !== null && falloDe === consulta;
  /** Lo que se ve en la lista es de un texto anterior: se atenúa y Enter no elige nada solo. */
  const atrasada = !!consulta && resultados !== null && resultados.q !== consulta;
  const esperando = !!consulta && resultados?.q !== consulta && !fallo;

  // Tras elegir, el cursor pasa al complemento, al final de lo que ya tenga (no se selecciona:
  // lo escrito por el médico no se pierde con la siguiente tecla).
  useEffect(() => {
    if (!enfocarTexto || buscando) return;
    const campo = document.getElementById(idTexto);
    if (campo instanceof HTMLTextAreaElement || campo instanceof HTMLInputElement) {
      campo.focus();
      const fin = campo.value.length;
      campo.setSelectionRange(fin, fin);
      // Que también se lean las notas de abajo (el lado puesto solo, el aviso con sus botones).
      campo
        .closest("[data-buscador-cie]")
        ?.querySelector("[data-notas-complemento]")
        ?.scrollIntoView?.({ block: "nearest" });
    }
    setEnfocarTexto(false); // eslint-disable-line react-hooks/set-state-in-effect -- una sola vez
  }, [enfocarTexto, buscando, idTexto]);

  const pedirSugerencias = useCallback(
    (qq: string) => {
      if (!sugerir) return;
      pedidaPara.current = qq;
      const ya = respondidas.current.get(qq);
      if (ya) {
        setSugeridas({ q: qq, r: ya });
        return;
      }
      setSugeridas({ q: qq, r: "cargando" });
      const listo = (r: ResultadoSugerencias) => {
        if (r.estado === "ok") respondidas.current.set(qq, r);
        setSugeridas((s) => (s?.q === qq ? { q: qq, r } : s));
      };
      sugerir(qq).then(listo, () => listo({ estado: "no_disponible" }));
    },
    [sugerir],
  );

  // Lo local ya llegó para esta consulta y no trae buenas opciones: se piden sugerencias solas
  // (con una pausa más, para no consultar mientras se sigue escribiendo).
  const locales = consulta && resultados?.q === consulta ? resultados.opciones : null;
  const autoSugerir = !!sugerir && !!locales && !fallo && pideSugerencias(consulta!, locales);
  useEffect(() => {
    if (!autoSugerir || !consulta || pedidaPara.current === consulta) return;
    const id = window.setTimeout(() => pedirSugerencias(consulta), ESPERA_SUGERENCIAS_MS);
    return () => window.clearTimeout(id);
  }, [autoSugerir, consulta, pedirSugerencias]);

  const deEstaConsulta = sugeridas && sugeridas.q === consulta ? sugeridas.r : null;
  const sugerencias =
    deEstaConsulta && deEstaConsulta !== "cargando" && deEstaConsulta.estado === "ok"
      ? deEstaConsulta.opciones
      : [];
  const grupos =
    deEstaConsulta && deEstaConsulta !== "cargando" && deEstaConsulta.estado === "ok"
      ? deEstaConsulta.grupos
      : undefined;
  const propias = consulta ? (resultados?.opciones ?? []) : [];
  const opciones = sugerir ? opcionesConSugerencias(propias, sugerencias, grupos) : propias;
  const abierta = buscando && opciones.length > 0;
  const resaltado = resaltadoClave
    ? opciones.findIndex((o) => claveOpcion(o) === resaltadoClave)
    : -1;
  const setResaltado = (i: number) => {
    const o = opciones[i];
    setResaltadoClave(o ? claveOpcion(o) : null);
  };
  // «Sin resultados» espera a las sugerencias solo si se están pidiendo o están por pedirse.
  const sugerenciasTerminadas =
    deEstaConsulta === null ? !autoSugerir : deEstaConsulta !== "cargando";
  const ofrecerBoton =
    !!sugerir &&
    !!locales &&
    !fallo &&
    !autoSugerir &&
    !deEstaConsulta &&
    admiteSugerencias(consulta!);
  const idOpcion = (i: number) => `${idLista}-${i}`;

  function elegir(o: OpcionCie) {
    if (comoEnPiso) {
      setResto(sugerir ? restoParaComplemento(o.codigo, grupos) : "");
      alCambiar({ codigo: o, texto: complementoTrasElegir(o, texto, q) });
      return cerrarBusqueda();
    }
    const r = complementoAlElegir({
      catalogo,
      opcion: o,
      escrito: q,
      anterior: codigo,
      texto,
      solo,
      diagnostico,
      maximo: maxTexto,
    });
    setSolo(r.solo);
    setCambioSoloCodigo(r.cambioSoloCodigo);
    alCambiar({ codigo: o, texto: r.texto });
    cerrarBusqueda();
    // El cursor sigue en el mismo lugar lógico: el complemento, justo debajo.
    setEnfocarTexto(true);
  }

  function cerrarBusqueda() {
    setBuscando(false);
    setQ("");
    setResultados(null);
    setSugeridas(null);
    pedidaPara.current = null;
    setResaltadoClave(null);
  }

  // El diagnóstico cambió de lado (o de código): lo que se puso solo en la operación lo sigue. Lo
  // que el médico ya tocó se queda como está.
  const dxCodigo = diagnostico?.codigo;
  const dxTexto = diagnostico?.texto;
  const dxLado = diagnostico?.lado;
  useEffect(() => {
    if (comoEnPiso || catalogo !== "cie9" || !codigo) return;
    const dx = { codigo: dxCodigo, texto: dxTexto, lado: dxLado };
    const puesto = seguirAlDiagnostico(codigo, texto, solo, dx, maxTexto);
    if (!puesto) return;
    setSolo(puesto); // eslint-disable-line react-hooks/set-state-in-effect -- sigue al diagnóstico
    alCambiar({ codigo, texto: puesto.texto });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo cuando cambia el diagnóstico
  }, [dxCodigo, dxTexto, dxLado]);

  const avisoLado =
    comoEnPiso || !codigo
      ? null
      : catalogo === "cie9"
        ? avisoDeLado(diagnostico, texto)
        : operacionEscrita !== undefined
          ? avisoDeLado({ codigo: codigo.codigo, texto }, operacionEscrita)
          : null;

  function alTeclear(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    const tecla = e.key;
    if (esTeclaResaltado(tecla) && opciones.length > 0) {
      // Inicio y Fin mueven el cursor del campo si no hay una opción resaltada.
      if ((tecla === "Home" || tecla === "End") && resaltado < 0) return;
      e.preventDefault();
      setResaltado(siguienteResaltado(resaltado, opciones.length, tecla));
      return;
    }
    if (e.key === "Enter") {
      // Con la lista de un texto anterior, Enter solo elige lo que se resaltó a propósito.
      if (atrasada && resaltado < 0) {
        e.preventDefault();
        return;
      }
      const o = opcionConEnter(opciones, resaltado);
      if (o) {
        e.preventDefault();
        elegir(o);
      }
      return;
    }
    if (e.key === "Escape") {
      if (q) {
        e.preventDefault();
        e.stopPropagation();
        setQ("");
        setResultados(null);
        setSugeridas(null);
        pedidaPara.current = null;
        setResaltadoClave(null);
      } else if (codigo) {
        e.preventDefault();
        e.stopPropagation();
        setBuscando(false);
      }
    }
  }

  // Desplaza la lista para que se vea la opción resaltada con el teclado.
  useEffect(() => {
    if (resaltado < 0) return;
    document.getElementById(idOpcion(resaltado))?.scrollIntoView({ block: "nearest" });
  });

  return (
    <div className="flex min-w-0 flex-col gap-3" data-buscador-cie={catalogo}>
      {buscando ? (
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={idBuscar} className="px-1 text-pie font-semibold text-texto-secundario">
            {t.buscar} · código {catalogo === "cie10" ? "CIE-10" : "CIE-9"}
          </label>
          <div className="relative">
            <Icono
              nombre="lupa"
              tamano={17}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-texto-terciario"
            />
            <input
              ref={refBuscar}
              id={idBuscar}
              type="search"
              role="combobox"
              aria-expanded={abierta}
              aria-controls={idLista}
              aria-autocomplete="list"
              aria-activedescendant={abierta && resaltado >= 0 ? idOpcion(resaltado) : undefined}
              aria-invalid={error && !codigo ? true : undefined}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
              autoFocus={autoFocus}
              placeholder={t.ejemplo}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                // Texto borrado: lo encontrado ya no viene al caso de lo que se escriba después.
                if (!consultaCie(e.target.value)) setResultados(null);
              }}
              onKeyDown={alTeclear}
              className={clases(clasesControl, "pl-9", esperando && "pr-28")}
            />
            {esperando ? (
              <span
                className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-pie text-texto-secundario"
                role="status"
                data-buscando=""
              >
                Buscando…
              </span>
            ) : null}
          </div>
          <ListaOpcionesCie
            id={idLista}
            catalogo={catalogo}
            opciones={opciones}
            grupos={grupos}
            abierta={abierta}
            atrasada={atrasada}
            esperandoSugerencias={buscando && deEstaConsulta === "cargando"}
            resaltado={resaltado}
            alElegir={elegir}
            alResaltar={setResaltado}
          />
          {consulta &&
          resultados?.q === consulta &&
          opciones.length === 0 &&
          !fallo &&
          sugerenciasTerminadas ? (
            <p className="px-1 text-pie text-texto-secundario" role="status">
              {t.sinResultados}
            </p>
          ) : null}
          {deEstaConsulta && deEstaConsulta !== "cargando" && deEstaConsulta.estado !== "ok" ? (
            <p className="px-1 text-pie text-texto-secundario" role="status" data-sugerencias="no">
              {deEstaConsulta.estado === "frenado"
                ? "Espera un momento para pedir más sugerencias."
                : "Sugerencias inteligentes no disponibles."}
            </p>
          ) : null}
          {ofrecerBoton ? (
            <div>
              <Boton variante="gris" tamano="compacto" onClick={() => pedirSugerencias(consulta!)}>
                Buscar con sugerencias
              </Boton>
            </div>
          ) : null}
          {error && !codigo ? (
            <p className="px-1 text-pie font-medium text-rojo-texto" role="alert">
              {error}
            </p>
          ) : null}
          {fallo ? (
            <p className="px-1 text-pie text-texto-secundario" role="status">
              No se pudo buscar ahora. Intenta de nuevo.
            </p>
          ) : null}
          {codigo ? (
            <div>
              <Boton variante="gris" tamano="compacto" onClick={() => setBuscando(false)}>
                Dejar {codigo.codigo}
              </Boton>
            </div>
          ) : null}
        </div>
      ) : codigo ? (
        <div className="flex flex-col gap-1">
          <div className="flex min-h-fila items-center gap-3 rounded-lg bg-superficie px-4 py-2">
            <span className="shrink-0 font-mono text-cuerpo font-semibold text-texto tabular-nums">
              {codigo.codigo}
            </span>
            <span
              className="min-w-0 flex-1 text-subencabezado break-words text-texto-secundario"
              data-nombre-catalogo=""
            >
              {nombreDelCatalogo(codigo)}
            </span>
            <Boton
              variante="tintado"
              tamano="compacto"
              onClick={() => {
                setCambioSoloCodigo(false);
                setResto("");
                setBuscando(true);
                window.requestAnimationFrame(() => refBuscar.current?.focus());
              }}
            >
              Cambiar
            </Boton>
          </div>
          <p className="px-1 text-pie text-texto-secundario" data-nota-codigo="">
            {NOTA_CODIGO[catalogo]}
          </p>
        </div>
      ) : null}

      {codigo ? (
        // 1136: obligatorio, con su paréntesis de qué es y por qué (también en el ingreso de Piso).
        <CampoComplemento
          id={idTexto}
          catalogo={catalogo}
          value={texto}
          maxLength={maxTexto}
          error={error}
          alCambiar={(t) => {
            setCambioSoloCodigo(false);
            alCambiar({ codigo, texto: t });
          }}
        />
      ) : null}
      {codigo && !buscando && resto ? (
        <RestoParaComplemento
          resto={resto}
          alAnadir={() => {
            alCambiar({ codigo, texto: complementoConOfrecido(texto, resto, maxTexto) });
            setResto("");
          }}
        />
      ) : null}
      {codigo && !buscando ? (
        <NotasDelComplemento
          cambioSoloCodigo={cambioSoloCodigo}
          ladoPuesto={solo && texto === solo.texto ? solo.lado : null}
          porque={catalogo === "cie9" ? "el diagnóstico" : "el código"}
          aviso={avisoLado}
          cabe={BOTONES_LADO.every((b) => conLadoAlFinal(texto, b.lado, maxTexto))}
          alPoner={(lado) => {
            const conLado = conLadoAlFinal(texto, lado, maxTexto);
            if (!conLado) return;
            alCambiar({ codigo, texto: conLado });
            setEnfocarTexto(true);
          }}
        />
      ) : null}
    </div>
  );
}

/** Encabezados de la lista cuando hay sugerencias (discretos, como los de grupo). */
export const TITULO_SUGERIDAS = "Sugeridas";
export const TITULO_OTRAS = "Otras coincidencias";

type Tramo = {
  titulo: string | null;
  tipo: "sugeridas" | "catalogo";
  filas: { o: OpcionCie; i: number }[];
};

/**
 * Tramos de la lista. Sin sugerencias: una sola, sin título (como siempre, también en Piso). Con
 * sugerencias: ellas primero (un tramo por procedimiento si el texto traía varios; si no, uno con
 * «Sugeridas») y debajo «Otras coincidencias» del catálogo. Las opciones ya vienen en ese orden
 * (opcionesConSugerencias), así que el índice de cada fila es su lugar para el teclado.
 */
function tramos(
  opciones: readonly OpcionCie[],
  grupos: readonly GrupoSugerencias[] | undefined,
): Tramo[] {
  const conIndice = opciones.map((o, i) => ({ o, i }));
  const sugeridas = conIndice.filter((x) => x.o.origen === "sugerida");
  if (sugeridas.length === 0) return [{ titulo: null, tipo: "catalogo", filas: conIndice }];
  const agrupadas = new Set(grupos && grupos.length >= 2 ? grupos.flatMap((g) => g.codigos) : []);
  const arriba: Tramo[] = [
    ...(grupos && grupos.length >= 2 ? grupos : []).map((g) => ({
      titulo: g.interpretacion,
      tipo: "sugeridas" as const,
      filas: sugeridas.filter((x) => g.codigos.includes(x.o.codigo)),
    })),
    {
      titulo: TITULO_SUGERIDAS,
      tipo: "sugeridas",
      filas: sugeridas.filter((x) => !agrupadas.has(x.o.codigo)),
    },
  ];
  return [
    ...arriba,
    {
      titulo: TITULO_OTRAS,
      tipo: "catalogo" as const,
      filas: conIndice.filter((x) => x.o.origen !== "sugerida"),
    },
  ].filter((t) => t.filas.length > 0);
}

export interface PropsListaOpcionesCie {
  id: string;
  catalogo: CatalogoCie;
  opciones: readonly OpcionCie[];
  /** Varios procedimientos: un encabezado por cada uno (su nombre claro). */
  grupos?: readonly GrupoSugerencias[];
  abierta: boolean;
  /** Lo que se ve es de un texto anterior (viene en camino lo de ahora): atenuada. */
  atrasada?: boolean;
  /** Se están pidiendo sugerencias: un aviso discreto ARRIBA de la lista, donde llegarán. */
  esperandoSugerencias?: boolean;
  resaltado: number;
  alElegir: (o: OpcionCie) => void;
  alResaltar: (i: number) => void;
}

/**
 * La lista de opciones del buscador. Las sugeridas llevan una marca discreta: «i» con el motivo
 * en burbuja (se abre con un toque sin elegir la opción) o, si la confianza es baja, el signo de
 * atención con «Por confirmar». El motivo también va para el lector de pantalla.
 *
 * Lo que el usuario está mirando no se mueve cuando la lista cambia (llegan las sugerencias
 * arriba): la opción resaltada, o la primera visible si ya se había desplazado, queda en su lugar.
 */
export function ListaOpcionesCie({
  id,
  catalogo,
  opciones,
  grupos,
  abierta,
  atrasada = false,
  esperandoSugerencias = false,
  resaltado,
  alElegir,
  alResaltar,
}: PropsListaOpcionesCie) {
  const idOpcion = (i: number) => `${id}-${i}`;
  const caja = useRef<HTMLDivElement>(null);
  const ancla = useRef<{ clave: string; y: number } | null>(null);

  // Qué opción se está mirando y a qué altura de la caja.
  const recordarAncla = useCallback(() => {
    const c = caja.current;
    if (!c) return;
    const arriba = c.getBoundingClientRect().top;
    const filas = [...c.querySelectorAll<HTMLElement>("[data-clave]")];
    const el =
      filas.find((f) => f.getAttribute("aria-selected") === "true") ??
      (c.scrollTop > 0
        ? filas.find((f) => f.getBoundingClientRect().bottom > arriba + 1)
        : undefined);
    ancla.current = el
      ? { clave: el.dataset.clave ?? "", y: el.getBoundingClientRect().top - arriba }
      : null;
  }, []);

  useLayoutEffect(() => {
    const c = caja.current;
    const a = ancla.current;
    if (c && a) {
      const el = [...c.querySelectorAll<HTMLElement>("[data-clave]")].find(
        (f) => f.dataset.clave === a.clave,
      );
      if (el) {
        const d = el.getBoundingClientRect().top - c.getBoundingClientRect().top - a.y;
        if (Math.abs(d) >= 1) c.scrollTop += d;
      }
    }
    recordarAncla();
  });

  const fila = ({ o, i }: { o: OpcionCie; i: number }) => {
    const baja = o.origen === "sugerida" && o.confianza === "baja";
    return (
      <li
        key={claveOpcion(o)}
        id={idOpcion(i)}
        role="option"
        aria-selected={i === resaltado}
        data-codigo={o.codigo}
        data-clave={claveOpcion(o)}
        data-confianza={o.origen === "sugerida" ? o.confianza : undefined}
        // El campo no pierde el foco al tocar; se elige al soltar (deslizar la lista con el dedo
        // no elige nada).
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => alElegir(o)}
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") alResaltar(i);
        }}
        className={clases(
          "relative flex min-h-fila cursor-pointer items-center gap-3 px-4 py-2 select-none",
          "after:absolute after:right-0 after:bottom-0 after:left-4 after:h-(--grosor-linea) after:bg-separador after:content-[''] last:after:hidden",
          i === resaltado ? "bg-resaltado" : "active:bg-resaltado",
        )}
      >
        <span className="min-w-0 flex-1 text-cuerpo text-texto escritorio:text-subencabezado">
          {o.descripcion}
          {/* Las sugeridas no repiten «sugerida» en cada renglón: ya van bajo su encabezado
              («Sugeridas» o el del procedimiento), que también nombra al grupo para el lector. */}
          {o.delServicio ? (
            <span className="ml-2 text-pie text-texto-secundario">del servicio</span>
          ) : null}
          {o.origen === "sugerida" && o.motivo ? (
            <span className="sr-only">
              . {baja ? "Por confirmar. " : ""}
              {o.motivo}
            </span>
          ) : null}
        </span>
        {o.origen === "sugerida" && (o.motivo || baja) ? (
          <BurbujaIcono
            titulo={baja ? "Por confirmar" : "Por qué"}
            texto={o.motivo || undefined}
            dentroDeControl
            datos={{ "data-motivo": o.codigo }}
            className="after:absolute after:-inset-2.5 after:content-['']"
          >
            <Icono
              nombre={baja ? "atencion" : "info"}
              tamano={17}
              className={baja ? "text-naranja-texto" : "text-texto-terciario"}
            />
          </BurbujaIcono>
        ) : null}
        <span className="shrink-0 font-mono text-subencabezado text-texto-secundario tabular-nums">
          {o.codigo}
        </span>
      </li>
    );
  };
  const titulo = "px-4 pt-3 pb-1 text-pie font-semibold break-words text-texto-secundario";
  return (
    <div
      ref={caja}
      hidden={!abierta && !esperandoSugerencias}
      onScroll={recordarAncla}
      className="relative max-h-[min(22rem,50vh)] overflow-y-auto overscroll-contain rounded-lg bg-superficie [scrollbar-width:thin]"
    >
      {esperandoSugerencias ? (
        // Mismo alto y lugar que el encabezado «Sugeridas» que lo reemplaza: no brinca nada.
        <div
          className={clases(titulo, "motion-safe:animate-pulse")}
          role="status"
          data-sugerencias="cargando"
        >
          Buscando sugerencias…
        </div>
      ) : null}
      <ul
        id={id}
        role="listbox"
        aria-label={`Opciones ${catalogo === "cie10" ? "CIE-10" : "CIE-9"}`}
        aria-busy={atrasada || undefined}
        data-atrasada={atrasada ? "" : undefined}
        className={clases("transition-opacity duration-150", atrasada && "opacity-50")}
        hidden={!abierta}
      >
        {tramos(opciones, grupos).map((t, k) =>
          t.titulo === null ? (
            t.filas.map(fila)
          ) : (
            <li
              key={`grupo-${k}`}
              role="group"
              aria-labelledby={`${id}-g${k}`}
              data-grupo={k}
              data-tramo={t.tipo}
            >
              <div id={`${id}-g${k}`} className={titulo}>
                {t.titulo}
                {t.tipo === "sugeridas" && t.titulo !== TITULO_SUGERIDAS ? (
                  <span className="sr-only">: sugeridas</span>
                ) : null}
              </div>
              <ul role="none">{t.filas.map(fila)}</ul>
            </li>
          ),
        )}
      </ul>
    </div>
  );
}

const BOTONES_LADO = [
  { lado: "derecho", etiqueta: "Derecha" },
  { lado: "izquierdo", etiqueta: "Izquierda" },
  { lado: "bilateral", etiqueta: "Ambos" },
] as const;

/**
 * Lo que se dice bajo el complemento, sin bloquear nada: que solo cambió el código, que un lado se
 * puso solo, que falta el lado (con sus botones) o que el diagnóstico y la operación no coinciden.
 */
function NotasDelComplemento({
  cambioSoloCodigo,
  ladoPuesto,
  porque,
  aviso,
  cabe,
  alPoner,
}: {
  cambioSoloCodigo: boolean;
  ladoPuesto: string | null;
  porque: string;
  aviso: "falta" | "distintos" | null;
  /** El lado cabe sin cortar lo escrito. */
  cabe: boolean;
  alPoner: (lado: (typeof BOTONES_LADO)[number]["lado"]) => void;
}) {
  if (!cambioSoloCodigo && !ladoPuesto && !aviso) return null;
  return (
    <div className="flex min-w-0 flex-col gap-1.5 px-1" data-notas-complemento="">
      {cambioSoloCodigo ? (
        <p className="text-pie text-texto-secundario" role="status">
          Cambió solo el código. Lo que escribiste se quedó igual.
        </p>
      ) : null}
      {ladoPuesto ? (
        <p className="text-pie text-texto-secundario" role="status" data-lado-puesto="">
          «{ladoPuesto}» se puso solo porque lo dice {porque}. Bórralo si no va.
        </p>
      ) : null}
      {aviso === "distintos" ? (
        <p className="text-pie text-naranja-texto" role="status" data-aviso-lado="distintos">
          El diagnóstico y la operación dicen lados distintos. Revísalo.
        </p>
      ) : null}
      {aviso === "falta" ? (
        <div className="flex flex-col gap-1.5" data-aviso-lado="falta">
          <p className="text-pie text-naranja-texto" role="status">
            No dice de qué lado.{cabe ? "" : " Ya no cabe: acorta el texto para agregarlo."}
          </p>
          {cabe ? (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Agregar el lado">
              {BOTONES_LADO.map((b) => (
                <Boton
                  key={b.lado}
                  variante="gris"
                  tamano="compacto"
                  onClick={() => alPoner(b.lado)}
                  data-poner-lado={b.lado}
                >
                  {b.etiqueta}
                </Boton>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Solo con `comoEnPiso`: los otros procedimientos que traía el texto, a un toque. */
export function RestoParaComplemento({ resto, alAnadir }: { resto: string; alAnadir: () => void }) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-1.5 px-1" data-resto-complemento="">
      <p className="text-pie break-words text-texto-secundario">También escribiste: {resto}</p>
      <Boton variante="gris" tamano="compacto" onClick={alAnadir}>
        Añadir al complemento
      </Boton>
    </div>
  );
}
