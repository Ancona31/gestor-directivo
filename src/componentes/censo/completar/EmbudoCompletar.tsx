"use client";

/**
 * «Completar ingreso» (Ángel, 23 dic): el paciente que entró solo a la bitácora al cerrar su cirugía.
 * Pregunta solo lo que falta, con las piezas del ingreso, y guarda cada respuesta al tocarla: se
 * puede dejar en cualquier paso sin perder lo contestado. La cama va aparte (espera de cama).
 */
import { enOrden } from "@/app/(personal)/_piso/cierres-en-orden";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertaEnLinea,
  Aviso,
  BotonPie,
  CampoEmbudo,
  EmbudoGuiado,
  EstadoVacio,
  GrupoOpcionesEmbudo,
  OpcionEmbudo,
} from "@/componentes/ui";
import { completarIngresoAccion } from "@/app/(personal)/_piso/acciones";
import { cerrarEstudioConFotosAccion } from "@/app/(personal)/_piso/acciones-adjuntos";
import {
  OpcionesAntecedente,
  TEXTO_PREGUNTA,
} from "@/componentes/censo/ingreso/OpcionesAntecedente";
import { HojaSinEstudio } from "@/componentes/censo/ingreso/HojaSinEstudio";
import { OpcionesLado } from "@/componentes/censo/ingreso/OpcionesLado";
import {
  ConHecho,
  Resuelto,
  type DatosHecho,
  type IdentidadSalida,
} from "@/componentes/censo/salidas/EmbudosSalida";
import { RanurasDeEstudio, type FotoTomada } from "@/componentes/fotos/RanurasDeEstudio";
import { useFotosDeEstudio } from "@/componentes/fotos/useFotosDeEstudio";
import {
  ETIQUETA_FALTA_INGRESO,
  ETIQUETA_LADO,
  ladoDeTexto,
  YA_LO_CONTESTARON,
  type FaltaIngreso,
  type RespuestaIngreso,
  type TipoPendiente,
} from "@/lib/dominio/censo";
import { MAX_MOTIVO_SIN_ESTUDIO, motivoOtroValido } from "@/lib/dominio/censo/estudios-de-imagen";
import { tituloDeError, noSabemos } from "@/lib/navegacion/acciones";
import { useAMedias } from "@/componentes/censo/salidas/a-medias";
import {
  cierreDelRecorrido,
  faltaAnterior,
  retomarCompletar,
  siguienteFalta,
  type EscritoAMedias,
} from "./flujo-completar";

/** El pendiente que cierra cada respuesta; el lado y el tratante, ninguno. */
const LO_QUE_CIERRA: Record<RespuestaIngreso["dato"], readonly TipoPendiente[]> = {
  alergias: ["preguntar_alergias"],
  cronicas: ["preguntar_cronicas"],
  anticoagulante: ["preguntar_anticoagulante"],
  imagen: ["rx_lesion"],
  lado: [],
  tratante: [],
};

export interface DatosCompletar {
  faltan: readonly FaltaIngreso[];
  diagnostico: { cie10: string | null; texto: string | null };
  alergias: readonly string[];
  sinAlergiasConocidas: boolean;
  /** El pendiente «Radiografía de la lesión» al que se ligan las fotos. */
  pendienteImagen: string | null;
  /** Médicos de base que pueden ser tratantes; null: no se pudo leer la lista. */
  medicos: readonly { id: string; nombre: string; ausente: boolean }[] | null;
}

export function EmbudoCompletar({
  p,
  datos,
  espacio,
}: {
  p: IdentidadSalida;
  datos: DatosCompletar;
  /** Espacio de borradores de quien captura (`salidas:<persona>`). */
  espacio: string;
}) {
  const router = useRouter();
  /** Se mandó algo desde la última lectura fresca: lo que guardan Censo y Hoy ya no vale. */
  const tocado = useRef(false);
  const refrescar = useCallback(() => {
    if (!tocado.current) return;
    tocado.current = false;
    router.refresh();
  }, [router]);
  // «Atrás» del teléfono o del navegador no pasa por `listo` ni `salir`: al ocultarse esta pantalla,
  // la que quedó a la vista pide datos frescos (y otra vez si lo mandado seguía en camino).
  const visible = useRef(true);
  useEffect(() => {
    visible.current = true;
    return () => {
      visible.current = false;
      refrescar();
    };
  }, [refrescar]);
  const guardando = async <T,>(mandar: () => Promise<T>): Promise<T> => {
    tocado.current = true;
    try {
      return await mandar();
    } finally {
      tocado.current = true;
      if (!visible.current) refrescar();
    }
  };
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <Recorrido
          p={p}
          datos={datos}
          espacio={espacio}
          guardando={guardando}
          // Una sola vez y ANTES de regresar: descarta lo guardado en memoria y la pantalla a la que
          // se vuelve llega fresca, sin enseñar la marca «Por completar» vieja.
          listo={(h) => {
            refrescar();
            listo(h);
          }}
          salir={() => {
            refrescar();
            salir();
          }}
        />
      )}
    />
  );
}

function Recorrido({
  p,
  datos,
  espacio,
  guardando,
  listo,
  salir,
}: {
  p: IdentidadSalida;
  datos: DatosCompletar;
  espacio: string;
  /** Envuelve cada envío: deja anotado que hay que pedir datos frescos al salir. */
  guardando: <T>(mandar: () => Promise<T>) => Promise<T>;
  listo: (h: DatosHecho) => void;
  salir: () => void;
}) {
  // Lo que faltaba al abrir: el recorrido no cambia bajo el dedo aunque lleguen datos nuevos.
  const [total] = useState(datos.faltan.length);
  const [faltan, setFaltan] = useState<readonly FaltaIngreso[]>(datos.faltan);
  const [paso, setPaso] = useState<FaltaIngreso | null>(datos.faltan[0] ?? null);
  const [pendienteImagen] = useState(datos.pendienteImagen);
  const [dir, setDir] = useState<1 | -1 | 0>(0);
  const [abierto, setAbierto] = useState(true);
  const [algoGuardado, setAlgoGuardado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<{ titulo: string; texto: string } | null>(null);
  /** Lo que otra persona ya contestó: se dice en la pantalla siguiente. */
  const [aviso, setAviso] = useState<string | null>(null);
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [fotos, setFotos] = useState<FotoTomada[]>([]);
  const [hojaSinEstudio, setHojaSinEstudio] = useState(false);
  const [otroMotivo, setOtroMotivo] = useState<string | null>(null);
  const subida = useFotosDeEstudio({ refrescar: false });
  /** Contra el doble toque: el segundo se compararía con lo que el primero ya guardó. */
  const enCurso = useRef(false);
  /** Lo que se escribió y no se ha guardado. Las fotos no se guardan en el equipo: se vuelven a tomar. */
  const aMedias = useAMedias<EscritoAMedias>({
    lugar: useMemo(
      () => ({
        espacio,
        id: `completar:${p.estanciaId}`,
        titulo: "Borrador · Completar ingreso",
        detalle: p.nombre,
      }),
      [espacio, p.estanciaId, p.nombre],
    ),
    hay: !!paso && (marcadas.length > 0 || otroMotivo !== null),
    datos: () => ({ paso, marcadas, otroMotivo }),
    alRetomar: (d) => {
      const r = retomarCompletar(d, datos.faltan);
      if (r === "ya_contestado") {
        aMedias.soltar();
        setAviso(YA_LO_CONTESTARON);
      } else if (r) {
        setPaso(r.paso);
        setMarcadas(r.marcadas);
        setOtroMotivo(r.otroMotivo);
      }
    },
  });

  if (!paso)
    return (
      <EstadoVacio
        icono="cheque"
        titulo="Nada por completar"
        descripcion={`Al ingreso de ${p.nombre} no le falta ningún dato.`}
        className="mt-16"
        accion={
          <BotonPie className="flex-none" onClick={salir}>
            Regresar
          </BotonPie>
        }
      />
    );

  const ocupado = enviando || subida.fase === "subiendo";

  function seguir(quedan: readonly FaltaIngreso[], dicho: string | null, guardado: boolean) {
    const sigue = siguienteFalta(quedan, paso!);
    setMarcadas([]);
    setOtroMotivo(null);
    setError(null);
    if (sigue) {
      setAviso(dicho);
      setPaso(sigue);
      setDir(1);
      return;
    }
    // Se terminó. Sin haber guardado nada (todo «Seguir después»), solo se regresa.
    if (!guardado && !dicho) return setAbierto(false);
    listo({
      ...cierreDelRecorrido(p.nombre, quedan, dicho),
      icono: quedan.length ? "lista" : "cheque",
      color: quedan.length ? "naranja" : "verde",
      excluir: ["completar_ingreso"],
    });
  }

  async function guardar(respuesta: RespuestaIngreso) {
    if (ocupado || enCurso.current) return;
    enCurso.current = true;
    setEnviando(true);
    setError(null);
    const llego = aMedias.empezar();
    const r = await guardando(() =>
      enOrden(completarIngresoAccion, {
        de: (estanciaId) => ({ estanciaId, tipos: LO_QUE_CIERRA[respuesta.dato] }),
      })(p.estanciaId, respuesta).catch(noSabemos),
    );
    enCurso.current = false;
    if (r.ok) aMedias.soltar();
    llego(r.ok);
    setEnviando(false);
    if (!r.ok) {
      setError({
        titulo: tituloDeError(r.sesionVencida ? "sesion" : "codigo" in r ? r.codigo : null),
        texto: r.error,
      });
      return;
    }
    setFaltan(r.valor.faltan);
    setAlgoGuardado(true);
    seguir(r.valor.faltan, r.valor.aviso, true);
  }

  async function guardarFotos() {
    if (ocupado || !fotos.length || !pendienteImagen) return;
    setError(null);
    const ok = await guardando(() =>
      subida.subir(
        { estanciaId: p.estanciaId, pendienteId: pendienteImagen },
        fotos,
        async (guardado) => {
          const c = await enOrden(cerrarEstudioConFotosAccion)(
            pendienteImagen,
            false,
            guardado,
          ).catch(noSabemos);
          return c.ok ? { ok: true } : { ok: false, error: c.error };
        },
      ),
    );
    if (!ok) return;
    for (const f of fotos) URL.revokeObjectURL(f.url);
    setFotos([]);
    const quedan = faltan.filter((f) => f !== "imagen");
    setFaltan(quedan);
    setAlgoGuardado(true);
    seguir(quedan, null, true);
  }

  const despues = (
    <BotonPie
      variante="despues"
      id="f-despues"
      disabled={ocupado}
      onClick={() => seguir(faltan, null, algoGuardado)}
    >
      Seguir después
    </BotonPie>
  );

  const pantalla = (() => {
    switch (paso) {
      case "lado": {
        const dicho = ladoDeTexto(datos.diagnostico.texto);
        const elegir = (lado: keyof typeof ETIQUETA_LADO) =>
          void guardar({ dato: "lado", lado, visto: datos.diagnostico });
        return {
          pregunta: "¿De qué lado?",
          ayuda: `Quirófano escribió «${datos.diagnostico.texto ?? "sin texto"}».${dicho ? " Confírmalo." : ""}`,
          contenido: <OpcionesLado valor={dicho} alElegir={elegir} />,
          boton: dicho ? (
            <BotonPie id="f-ok" cargando={enviando} onClick={() => elegir(dicho)}>
              Confirmar
            </BotonPie>
          ) : null,
        };
      }
      case "cronicas":
      case "alergias":
        return {
          pregunta: TEXTO_PREGUNTA[paso],
          contenido: (
            <OpcionesAntecedente
              pregunta={paso}
              valor={marcadas.length ? marcadas : null}
              alElegirNinguna={() => void guardar({ dato: paso, respuesta: [] })}
              alCambiar={setMarcadas}
            />
          ),
          boton: marcadas.length ? (
            <BotonPie
              id="f-ok"
              cargando={enviando}
              onClick={() => void guardar({ dato: paso, respuesta: marcadas })}
            >
              Continuar
            </BotonPie>
          ) : null,
        };
      case "anticoagulante":
        return {
          pregunta: TEXTO_PREGUNTA.anticoagulante,
          contenido: (
            <OpcionesAntecedente
              pregunta="anticoagulante"
              valor={null}
              alElegir={(a) =>
                void guardar({ dato: "anticoagulante", respuesta: a === "no" ? [] : [a] })
              }
            />
          ),
        };
      case "imagen":
        return {
          pregunta: "Fotos del estudio de la lesión",
          ayuda: "De antes de operar. Toma la foto de la placa o de la pantalla.",
          contenido: (
            <div className="flex flex-col gap-3">
              <RanurasDeEstudio prefijo="lesion" fotos={fotos} alCambiar={setFotos} />
              {otroMotivo !== null ? (
                <CampoEmbudo
                  etiqueta="Por qué no hay estudio"
                  etiquetaVisible
                  nombreCampo="motivo-sin-estudio"
                  enfocar
                  valor={otroMotivo}
                  maxLength={MAX_MOTIVO_SIN_ESTUDIO}
                  enterKeyHint="done"
                  alCambiar={setOtroMotivo}
                />
              ) : null}
              <div className="flex flex-col items-start">
                <button
                  type="button"
                  id="f-sin-estudio"
                  disabled={ocupado}
                  onClick={() => setHojaSinEstudio(true)}
                  className="inline-flex min-h-11 items-center text-subencabezado text-acento disabled:opacity-40"
                >
                  Sin estudio: decir por qué
                </button>
                <button
                  type="button"
                  id="o-lesion-no-aplica"
                  disabled={ocupado}
                  onClick={() => void guardar({ dato: "imagen", decision: "no_aplica" })}
                  className="inline-flex min-h-11 items-center text-left text-subencabezado text-acento disabled:opacity-40"
                >
                  No aplica: la lesión no requiere estudio de imagen
                </button>
              </div>
              <HojaSinEstudio
                abierto={hojaSinEstudio}
                alCerrar={() => setHojaSinEstudio(false)}
                alElegir={(motivo) =>
                  motivo === "otro"
                    ? setOtroMotivo("")
                    : void guardar({ dato: "imagen", decision: "sin_estudio", motivo })
                }
              />
              {subida.error ? <Aviso tono="atencion">{subida.error.texto}</Aviso> : null}
            </div>
          ),
          boton:
            otroMotivo !== null ? (
              <BotonPie
                id="f-ok"
                cargando={enviando}
                disabled={!motivoOtroValido(otroMotivo)}
                onClick={() =>
                  void guardar({
                    dato: "imagen",
                    decision: "sin_estudio",
                    motivo: "otro",
                    texto: otroMotivo,
                  })
                }
              >
                Listo
              </BotonPie>
            ) : fotos.length ? (
              <BotonPie
                id="f-ok"
                disabled={ocupado || !pendienteImagen}
                onClick={() => void guardarFotos()}
              >
                {subida.fase === "subiendo"
                  ? `Subiendo… ${Math.round(subida.progreso * 100)} %`
                  : subida.error?.reintentable
                    ? "Reintentar"
                    : "Guardar fotos"}
              </BotonPie>
            ) : null,
        };
      case "tratante":
        return {
          pregunta: "¿Quién es su médico tratante?",
          ayuda: "Quien pidió la cirugía y quien operó no pueden serlo. Elige a un médico de base.",
          contenido: datos.medicos?.length ? (
            <GrupoOpcionesEmbudo etiqueta="Médicos de base">
              {datos.medicos.map((m) => (
                <OpcionEmbudo
                  key={m.id}
                  id={`o-tratante-${m.id}`}
                  titulo={m.nombre}
                  descripcion={m.ausente ? "Ausente hoy" : undefined}
                  icono="persona"
                  onClick={() => void guardar({ dato: "tratante", medicoId: m.id })}
                />
              ))}
            </GrupoOpcionesEmbudo>
          ) : (
            <Aviso tono="atencion">
              {datos.medicos
                ? "El servicio no tiene médicos de base activos. Los agrega el jefe."
                : "No se pudo leer la lista de médicos. Cierra y vuelve a intentarlo."}
            </Aviso>
          ),
        };
    }
  })();

  return (
    <EmbudoGuiado
      abierto={abierto}
      titulo="Completar ingreso"
      paso={paso}
      direccion={dir}
      seccion={ETIQUETA_FALTA_INGRESO[paso]}
      pregunta={pantalla.pregunta}
      ayuda={pantalla.ayuda}
      posicion={{
        texto: enviando ? "Guardando" : "Se guarda al contestar",
        textoFaltan: "",
        fraccion: total ? (total - faltan.length) / total : 1,
      }}
      resuelto={<Resuelto p={p} />}
      pie={
        <>
          {despues}
          {pantalla.boton}
        </>
      }
      alAtras={() => {
        if (ocupado) return;
        const antes = faltaAnterior(faltan, paso);
        if (!antes) return setAbierto(false);
        setError(null);
        setAviso(null);
        setMarcadas([]);
        setOtroMotivo(null);
        setPaso(antes);
        setDir(-1);
      }}
      alCerrar={() => !ocupado && setAbierto(false)}
      alCerrado={() => {
        aMedias.olvidar();
        for (const f of fotos) URL.revokeObjectURL(f.url);
        salir();
      }}
      ocupado={ocupado}
    >
      <div className="flex flex-col gap-3" data-completar={paso}>
        {aviso ? <Aviso tono="info">{aviso}</Aviso> : null}
        {/* Las que ya están en su ficha se muestran; aquí no se vuelven a preguntar. */}
        {paso !== "alergias" && datos.alergias.length ? (
          <span data-alergias-conocidas="">
            <AlertaEnLinea tipo="alergia">Alergia: {datos.alergias.join(", ")}</AlertaEnLinea>
          </span>
        ) : paso !== "alergias" && datos.sinAlergiasConocidas ? (
          <p data-alergias-conocidas="" className="text-pie text-texto-secundario">
            Sin alergias conocidas
          </p>
        ) : null}
        {pantalla.contenido}
        {error ? (
          <Aviso tono="atencion" titulo={error.titulo} anunciar="urgente">
            {error.texto}
          </Aviso>
        ) : null}
      </div>
    </EmbudoGuiado>
  );
}
