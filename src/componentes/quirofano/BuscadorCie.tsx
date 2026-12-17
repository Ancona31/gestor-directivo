"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Boton, BurbujaIcono, Campo, Icono, clases, clasesControl } from "@/componentes/ui";
import {
  ESPERA_BUSQUEDA_MS,
  claveOpcion,
  consultaCie,
  esTeclaResaltado,
  opcionConEnter,
  siguienteResaltado,
  textoTrasElegir,
  type CatalogoCie,
  type OpcionCie,
} from "@/lib/dominio/quirofano/cie";
import {
  admiteSugerencias,
  complementoConResto,
  complementoTrasElegir,
  ESPERA_SUGERENCIAS_MS,
  pideSugerencias,
  restoParaComplemento,
  sinRepetidos,
  type GrupoSugerencias,
  type ResultadoSugerencias,
} from "@/lib/dominio/quirofano/procedimientos-quirurgicos";

const TEXTOS: Record<
  CatalogoCie,
  { buscar: string; ejemplo: string; texto: string; ayudaTexto: string; sinResultados: string }
> = {
  cie10: {
    buscar: "Diagnóstico",
    ejemplo: "Buscar: fractura húmero, S72…",
    texto: "Diagnóstico como quieres que aparezca",
    ayudaTexto: "Por ejemplo «Fractura de olécranon derecho».",
    sinResultados: "Sin resultados en CIE-10.",
  },
  cie9: {
    buscar: "Operación",
    ejemplo: "Buscar: RAFI fémur, 79.35…",
    texto: "Operación como quieres que aparezca",
    ayudaTexto: "Por ejemplo «RAFI de fémur con placa bloqueada».",
    sinResultados: "Sin resultados en CIE-9.",
  },
};

export interface PropsBuscadorCie {
  catalogo: CatalogoCie;
  /** Búsqueda en la base (una acción del servidor). null = no se pudo buscar ahora. */
  buscar: (texto: string) => Promise<OpcionCie[] | null>;
  /** Código elegido (null = todavía ninguno). */
  codigo: OpcionCie | null;
  /** Texto libre que acompaña al código. */
  texto: string;
  alCambiar: (valor: { codigo: OpcionCie | null; texto: string }) => void;
  /** Tope del texto libre. */
  maxTexto?: number;
  error?: string;
  /** Enfoca la búsqueda al aparecer. */
  autoFocus?: boolean;
  /**
   * Quirófano (procedimientos, ver BuscadorProcedimiento): sugerencias cuando lo encontrado no
   * basta, y el texto libre pasa a ser el «Complemento», precargado con lo que se escribió.
   */
  sugerir?: (texto: string) => Promise<ResultadoSugerencias>;
}

/** Lo que pasa con las sugerencias de la consulta en curso. */
type EstadoSugerencias = { q: string; r: ResultadoSugerencias | "cargando" };

/**
 * Buscador de código CIE-10 o CIE-9 con el comportamiento del de Piso: se escribe («fractura
 * húmero»), salen al instante las opciones con todas esas palabras (sin importar acentos ni
 * orden), se elige el código (toque, o flechas y Enter) y en seguida se escribe el texto como se
 * quiera que aparezca. El código elegido queda a la vista con «Cambiar».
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
}: PropsBuscadorCie) {
  const t = TEXTOS[catalogo];
  const conComplemento = !!sugerir;
  const idLista = useId();
  const idBuscar = useId();
  const idTexto = useId();
  const refBuscar = useRef<HTMLInputElement>(null);
  const [buscando, setBuscando] = useState(codigo === null);
  const [q, setQ] = useState("");
  const [resultados, setResultados] = useState<{ q: string; opciones: OpcionCie[] } | null>(null);
  const [fallo, setFallo] = useState(false);
  const [resaltado, setResaltado] = useState(-1);
  const [enfocarTexto, setEnfocarTexto] = useState(false);
  const [sugeridas, setSugeridas] = useState<EstadoSugerencias | null>(null);
  // Varios procedimientos en lo escrito: tras elegir el principal, los demás para el Complemento.
  const [resto, setResto] = useState("");
  // Lo ya respondido no se vuelve a pedir (ni cuesta otra consulta) mientras el buscador viva.
  const respondidas = useRef(new Map<string, ResultadoSugerencias>());
  const pedidaPara = useRef<string | null>(null);

  const consulta = consultaCie(q);
  useEffect(() => {
    if (!consulta) return;
    let vigente = true;
    const id = window.setTimeout(() => {
      buscar(consulta)
        .then((r) => {
          if (!vigente) return;
          setFallo(r === null);
          setResultados({ q: consulta, opciones: r ?? [] });
          setResaltado(-1);
        })
        .catch(() => {
          if (vigente) setFallo(true);
        });
    }, ESPERA_BUSQUEDA_MS);
    return () => {
      vigente = false;
      window.clearTimeout(id);
    };
  }, [consulta, buscar]);

  // Tras elegir, el cursor pasa al texto (seleccionado: lo que se escriba lo reemplaza).
  useEffect(() => {
    if (!enfocarTexto || buscando) return;
    const campo = document.getElementById(idTexto);
    if (campo instanceof HTMLInputElement) {
      campo.focus();
      campo.select();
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
    setResto(conComplemento ? restoParaComplemento(o.codigo, grupos) : "");
    alCambiar({
      codigo: o,
      texto: conComplemento ? complementoTrasElegir(o, texto, q) : textoTrasElegir(o, texto),
    });
    setBuscando(false);
    setQ("");
    setResultados(null);
    setSugeridas(null);
    pedidaPara.current = null;
    setResaltado(-1);
    // Con el complemento ya precargado no se abre el teclado: un toque menos (se edita si se quiere).
    setEnfocarTexto(!conComplemento);
  }

  function alTeclear(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    const tecla = e.key;
    if (esTeclaResaltado(tecla) && opciones.length > 0) {
      // Inicio y Fin mueven el cursor del campo si no hay una opción resaltada.
      if ((tecla === "Home" || tecla === "End") && resaltado < 0) return;
      e.preventDefault();
      setResaltado((r) => siguienteResaltado(r, opciones.length, tecla));
      return;
    }
    if (e.key === "Enter") {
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
        setResaltado(-1);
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
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={alTeclear}
              className={clases(clasesControl, "pl-9")}
            />
          </div>
          <ListaOpcionesCie
            id={idLista}
            catalogo={catalogo}
            opciones={opciones}
            grupos={grupos}
            abierta={abierta}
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
          {deEstaConsulta === "cargando" ? (
            <p
              className="px-1 text-pie text-texto-secundario motion-safe:animate-pulse"
              role="status"
              data-sugerencias="cargando"
            >
              Buscando sugerencias…
            </p>
          ) : deEstaConsulta && deEstaConsulta.estado !== "ok" ? (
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
        <div className="flex min-h-fila items-center gap-3 rounded-lg bg-superficie px-4 py-2">
          <span className="shrink-0 font-mono text-cuerpo font-semibold text-texto tabular-nums">
            {codigo.codigo}
          </span>
          <span className="min-w-0 flex-1 text-subencabezado break-words text-texto-secundario">
            {codigo.descripcion}
          </span>
          <Boton
            variante="tintado"
            tamano="compacto"
            onClick={() => {
              setResto("");
              setBuscando(true);
              window.requestAnimationFrame(() => refBuscar.current?.focus());
            }}
          >
            Cambiar
          </Boton>
        </div>
      ) : null}

      {codigo ? (
        <Campo
          // Varias líneas que crecen con lo escrito: un diagnóstico largo nunca se corta (regla
          // de colisiones del teléfono).
          variante="area"
          rows={2}
          className="[&_textarea]:[field-sizing:content] [&_textarea]:resize-none"
          id={idTexto}
          etiqueta={conComplemento ? "Complemento" : t.texto}
          ayuda={conComplemento ? "Como la dices tú: técnica, niveles, lado." : t.ayudaTexto}
          value={texto}
          maxLength={maxTexto}
          autoComplete="off"
          error={error}
          onChange={(e) => alCambiar({ codigo, texto: e.target.value.replace(/\n/g, " ") })}
        />
      ) : null}
      {codigo && !buscando && resto ? (
        <RestoParaComplemento
          resto={resto}
          alAnadir={() => {
            alCambiar({ codigo, texto: complementoConResto(texto, resto, maxTexto) });
            setResto("");
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * Lo local primero y luego las sugerencias. Con grupos (varios procedimientos), las sugerencias
 * van en el orden de sus grupos y lo local que también se sugirió se muestra en su grupo.
 */
export function opcionesConSugerencias(
  propias: readonly OpcionCie[],
  sugerencias: readonly OpcionCie[],
  grupos: readonly GrupoSugerencias[] | undefined,
): OpcionCie[] {
  if (!grupos || grupos.length < 2) return sinRepetidos([...propias, ...sugerencias]);
  const agrupadas = new Set(grupos.flatMap((g) => g.codigos));
  return sinRepetidos([...propias.filter((o) => !agrupadas.has(o.codigo)), ...sugerencias]);
}

/** Tramos de la lista: lo suelto (sin título) y un tramo por procedimiento. */
function tramos(
  opciones: readonly OpcionCie[],
  grupos: readonly GrupoSugerencias[] | undefined,
): { titulo: string | null; filas: { o: OpcionCie; i: number }[] }[] {
  const conIndice = opciones.map((o, i) => ({ o, i }));
  if (!grupos || grupos.length < 2) return [{ titulo: null, filas: conIndice }];
  const deGrupo = (g: GrupoSugerencias) => conIndice.filter((x) => g.codigos.includes(x.o.codigo));
  const agrupadas = new Set(grupos.flatMap((g) => g.codigos));
  return [
    { titulo: null, filas: conIndice.filter((x) => !agrupadas.has(x.o.codigo)) },
    ...grupos.map((g) => ({ titulo: g.interpretacion, filas: deGrupo(g) })),
  ].filter((t) => t.filas.length > 0);
}

export interface PropsListaOpcionesCie {
  id: string;
  catalogo: CatalogoCie;
  opciones: readonly OpcionCie[];
  /** Varios procedimientos: un encabezado por cada uno (su nombre claro). */
  grupos?: readonly GrupoSugerencias[];
  abierta: boolean;
  resaltado: number;
  alElegir: (o: OpcionCie) => void;
  alResaltar: (i: number) => void;
}

/**
 * La lista de opciones del buscador. Las sugeridas llevan una marca discreta: «i» con el motivo
 * en burbuja (se abre con un toque sin elegir la opción) o, si la confianza es baja, el signo de
 * atención con «Por confirmar». El motivo también va para el lector de pantalla.
 */
export function ListaOpcionesCie({
  id,
  catalogo,
  opciones,
  grupos,
  abierta,
  resaltado,
  alElegir,
  alResaltar,
}: PropsListaOpcionesCie) {
  const idOpcion = (i: number) => `${id}-${i}`;
  const fila = ({ o, i }: { o: OpcionCie; i: number }) => {
    const baja = o.origen === "sugerida" && o.confianza === "baja";
    return (
      <li
        key={claveOpcion(o)}
        id={idOpcion(i)}
        role="option"
        aria-selected={i === resaltado}
        data-codigo={o.codigo}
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
          {o.delServicio ? (
            <span className="ml-2 text-pie text-texto-secundario">del servicio</span>
          ) : o.origen === "sugerida" ? (
            <span className="ml-2 text-pie text-texto-secundario">sugerida</span>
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
  return (
    <ul
      id={id}
      role="listbox"
      aria-label={`Opciones ${catalogo === "cie10" ? "CIE-10" : "CIE-9"}`}
      hidden={!abierta}
      className="max-h-[min(22rem,50vh)] overflow-y-auto overscroll-contain rounded-lg bg-superficie [scrollbar-width:thin]"
    >
      {tramos(opciones, grupos).map((t, k) =>
        t.titulo === null ? (
          t.filas.map(fila)
        ) : (
          <li key={`grupo-${k}`} role="group" aria-labelledby={`${id}-g${k}`} data-grupo={k}>
            <div
              id={`${id}-g${k}`}
              className="px-4 pt-3 pb-1 text-pie font-semibold break-words text-texto-secundario"
            >
              {t.titulo}
            </div>
            <ul role="none">{t.filas.map(fila)}</ul>
          </li>
        ),
      )}
    </ul>
  );
}

/** Lo demás que traía el texto (otros procedimientos), para el Complemento con un toque. */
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
