"use client";

/**
 * «Iniciar protocolo quirúrgico» / «Volver a pedir el protocolo» (0510). Una sola pantalla: lo que
 * lleva el protocolo, marcado lo que falta; lo que ya tiene, desmarcado con su leyenda («ya tiene ·
 * ayer 21:52») y se puede volver a marcar; lo ya pedido, sin casilla (no se duplica). Debajo,
 * «¿Requiere material de osteosíntesis?» Sí / No, obligatoria y sin valor por omisión (0968): con
 * «Sí» nace su pendiente, donde se elige; si ya estaba pedido, queda «Sí» sin preguntar, y si
 * la estancia ya lo tiene contestado (Sí o No), tampoco se pregunta ni se vuelve a guardar. Un
 * toque confirma; la barra «Sigue» trae «Deshacer» (10 minutos, quien lo inició o el jefe).
 */
import { enOrden, los } from "@/app/(personal)/_piso/cierres-en-orden";
import { useMemo, useState } from "react";
import { useReloj } from "@/componentes/RelojDelHospital";
import {
  Aviso,
  BotonPie,
  CasillaEmbudo,
  EmbudoGuiado,
  GrupoOpcionesEmbudo,
  OpcionEmbudo,
} from "@/componentes/ui";
import {
  ETIQUETA_RENGLON,
  hechoProtocolo,
  leyendaRenglon,
  marcadosDe,
  porPedir,
  textoBotonProtocolo,
  TITULO_ACCION_PROTOCOLO,
  escribirDatoDeCama,
  cirugiaYMaterialVistosValidos,
  type LoVistoDeCirugiaYMaterial,
  type ProtocoloPropuesto,
  type CirugiaYMaterialVistos,
  type RenglonTipo,
} from "@/lib/dominio/censo";
import {
  deshacerInicioProtocoloAccion,
  pedirProtocoloAccion,
} from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import {
  ConHecho,
  Resuelto,
  alDeshacer,
  choqueDe,
  conChoque,
  preguntarProtocolo,
  useBorradorSalida,
  useVistoDelEmbudo,
  type PacienteSalida,
} from "./EmbudosSalida";
import { useAMedias } from "./a-medias";
import { AvisosDeLoVigente, useVigente } from "./vigente";
import { useChoqueVisto, type ChoqueDelEmbudo, type ResultadoGuardado } from "./EmbudoPasos";
import { TarjetaDeChoque } from "@/componentes/censo/TarjetaDeChoque";
import { preguntaMaterial } from "./flujo-salidas";
import { tituloDeError, noSabemos } from "@/lib/navegacion/acciones";

const MATERIAL: RenglonTipo = "material_osteosintesis";

export function EmbudoIniciarProtocolo({
  p,
  propuesta,
  materialContestado,
  visto,
  accion,
}: {
  p: PacienteSalida;
  propuesta: ProtocoloPropuesto;
  /** «¿Requiere material?» ya contestado en la estancia (0968); null: sin contestar. */
  materialContestado: boolean | null;
  visto: CirugiaYMaterialVistos;
  accion: "iniciar" | "volver";
}) {
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <Pantalla
          p={p}
          propuesta={propuesta}
          materialContestado={materialContestado}
          visto={visto}
          accion={accion}
          alSalir={salir}
          alTerminar={(pedidos, inicioId) =>
            listo({
              ...hechoProtocolo(accion, pedidos, p.nombre),
              icono: "tijeras",
              color: "azul",
              deshacer:
                pedidos.length > 0
                  ? {
                      hacer: async () =>
                        alDeshacer(
                          await deshacerInicioProtocoloAccion(p.estanciaId, inicioId).catch(
                            noSabemos,
                          ),
                          p.nombre,
                          TITULO_ACCION_PROTOCOLO[accion],
                        ),
                    }
                  : null,
              textoDeshecho: "No se pidió nada",
            })
          }
        />
      )}
    />
  );
}

function Pantalla({
  p,
  propuesta,
  materialContestado,
  visto,
  accion,
  alSalir,
  alTerminar,
}: {
  p: PacienteSalida;
  propuesta: ProtocoloPropuesto;
  materialContestado: boolean | null;
  visto: CirugiaYMaterialVistos;
  accion: "iniciar" | "volver";
  alSalir: () => void;
  alTerminar: (pedidos: string[], inicioId: string) => void;
}) {
  const [abierto, setAbierto] = useState(true);
  const renglonMaterial = propuesta.renglones.find((r) => r.tipo === MATERIAL);
  const materialYaPedido = renglonMaterial?.estado === "abierto";
  // Ya contestado en la estancia: no se pregunta ni se guarda otra vez (ni nace otro pendiente).
  const yaContestado = !preguntaMaterial(materialContestado);
  const [marcados, setMarcados] = useState<Set<RenglonTipo>>(() => {
    const m = marcadosDe(propuesta);
    m.delete(MATERIAL);
    return m;
  });
  // null = sin contestar (el botón no se habilita); el renglón ya pedido cuenta como «Sí».
  const [requiere, setRequiere] = useState<boolean | null>(
    yaContestado ? materialContestado : materialYaPedido ? true : null,
  );
  const [alAbrir] = useState(() => ({ marcados: [...marcados], requiere }));
  const contesto =
    requiere !== alAbrir.requiere ||
    marcados.size !== alAbrir.marcados.length ||
    alAbrir.marcados.some((t) => !marcados.has(t));
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<{
    texto: string;
    codigo: string;
    tono: "atencion" | "error";
  } | null>(null);
  const v = useVistoDelEmbudo(p.estanciaId, visto, cirugiaYMaterialVistosValidos);
  const [choque, setChoque] = useState<ChoqueDelEmbudo | null>(null);
  const yaSeVio = useChoqueVisto(choque);
  /** Se retomó lo de antes: los renglones marcados son de lo que se veía entonces. */
  const [retomado, setRetomado] = useState(false);
  const vigente = useVigente({
    contestando: contesto || enviando || choque !== null,
    revisa: retomado ? ["pendientes"] : [],
    visto: v.enBorrador,
  });
  const borrador = useBorradorSalida(p, "iniciar-protocolo", TITULO_ACCION_PROTOCOLO[accion]);
  const aMedias = useAMedias<{
    marcados: RenglonTipo[];
    requiere: boolean | null;
    visto: object;
    vigente: object | null;
  }>({
    lugar: borrador,
    hay: contesto,
    datos: () => ({
      marcados: [...marcados],
      requiere,
      visto: v.visto,
      vigente: vigente.loVisto(),
    }),
    alRetomar: (d) => {
      setRetomado(true);
      vigente.retomar(d.vigente, true);
      v.enBorrador.retomar(d.visto);
      setMarcados(new Set(d.marcados));
      // Ya contestado, o ya pedido: vale lo que hay.
      if (!yaContestado && !materialYaPedido) setRequiere(d.requiere);
    },
  });
  const reloj = useReloj();
  const ahora = reloj.ahora();
  const pedir = useMemo(() => {
    const m = new Set(marcados);
    if (requiere === true && renglonMaterial && !yaContestado) m.add(MATERIAL);
    else m.delete(MATERIAL);
    return porPedir(propuesta, m);
  }, [propuesta, marcados, requiere, renglonMaterial, yaContestado]);
  const contestado = requiere !== null;
  const titulo = TITULO_ACCION_PROTOCOLO[accion];

  function alternar(t: RenglonTipo) {
    if (enviando) return;
    setError(null);
    setMarcados((m) => {
      const n = new Set(m);
      if (n.has(t)) n.delete(t);
      else n.add(t);
      return n;
    });
  }

  async function pedirlo(visto: LoVistoDeCirugiaYMaterial): Promise<ResultadoGuardado> {
    const requiereMaterial = yaContestado ? null : requiere;
    const r = await enOrden(pedirProtocoloAccion, {
      de: los(["preguntar_cirugia", "material_osteosintesis"]),
    })(p.estanciaId, {
      tipos: pedir,
      requiereMaterial,
      visto,
      clave: v.clave({ pedir, requiereMaterial, visto }),
    }).catch(noSabemos);
    if (r.ok) {
      aMedias.olvidar();
      alTerminar(r.valor.pedidos, r.valor.inicioId);
      return { ok: true };
    }
    if (!choqueDe(r) && r.codigo === "regla") v.alDia();
    const tuyo = [
      titulo,
      requiereMaterial === null ? "" : escribirDatoDeCama("material", requiereMaterial),
    ];
    return conChoque(r, (c) =>
      preguntarProtocolo(
        p.nombre,
        c,
        visto,
        tuyo.filter(Boolean).join(" · "),
        accion === "iniciar" ? "Iniciarlo de todos modos" : "Pedirlo de todos modos",
        (nuevo) => {
          v.soltarClave(c);
          return pedirlo(nuevo);
        },
      ),
    );
  }

  async function correr(guardar: () => Promise<ResultadoGuardado>) {
    if (enviando) return;
    setEnviando(true);
    setError(null);
    const llego = aMedias.empezar();
    const r = await guardar();
    llego(r.ok);
    setEnviando(false);
    setChoque(r.ok ? null : (r.choque ?? null));
    if (!r.ok && !r.choque)
      setError({
        texto: r.error,
        codigo: r.codigo,
        tono: r.codigo === "dato" || r.codigo === "regla" ? "atencion" : "error",
      });
  }

  function confirmar() {
    if (pedir.length === 0 || requiere === null) return;
    void correr(() => pedirlo(v.visto));
  }
  const elegir = choque?.elegir;

  return (
    <>
      <EmbudoGuiado
        abierto={abierto}
        titulo={titulo}
        paso="protocolo"
        direccion={0}
        seccion={accion === "iniciar" ? "Pasa a manejo quirúrgico" : "Protocolo prequirúrgico"}
        pregunta={accion === "iniciar" ? "¿Qué se pide del protocolo?" : "¿Qué se vuelve a pedir?"}
        ayuda="Marcado lo que falta. Desmarca lo que ya no se ocupa."
        posicion={{ texto: "", textoFaltan: "", fraccion: 1 }}
        resuelto={<Resuelto p={p} />}
        iconoResuelto="tijeras"
        alAtras={() => !enviando && setAbierto(false)}
        alCerrar={() => !enviando && setAbierto(false)}
        alCerrado={() => {
          aMedias.olvidar();
          alSalir();
        }}
        ocupado={enviando}
        pie={
          <BotonPie
            id="f-iniciar-protocolo"
            icono="tijeras"
            cargando={enviando}
            disabled={pedir.length === 0 || !contestado}
            onClick={confirmar}
          >
            {enviando ? "Guardando…" : textoBotonProtocolo(accion, pedir.length)}
          </BotonPie>
        }
      >
        <AvisosDeLoVigente cambios={vigente.cambios} noSeGuardo={null} {...vigente.avisos} />
        <div className="flex flex-col gap-2" role="group" aria-label="Lo que lleva el protocolo">
          {propuesta.renglones
            .filter((r) => r.tipo !== MATERIAL)
            .map((r) => {
              const ya = r.estado === "abierto";
              return (
                <CasillaEmbudo
                  key={r.tipo}
                  data-renglon-protocolo={r.tipo}
                  data-estado={r.estado}
                  titulo={ETIQUETA_RENGLON[r.tipo]}
                  descripcion={leyendaRenglon(r, ahora, reloj.zona)}
                  marcada={!ya && marcados.has(r.tipo)}
                  disabled={ya || enviando}
                  className={ya ? "opacity-60" : undefined}
                  onClick={() => alternar(r.tipo)}
                />
              );
            })}
          <div className="mt-3" data-pregunta-material="">
            <p className="px-1 pb-2 text-pie font-semibold text-texto-secundario">
              ¿Requiere material de osteosíntesis?
            </p>
            {renglonMaterial && materialYaPedido ? (
              <p className="px-1 text-pie text-texto-secundario" data-material-ya-pedido="">
                Sí · {leyendaRenglon(renglonMaterial, ahora, reloj.zona)}
              </p>
            ) : yaContestado ? (
              <p className="px-1 text-pie text-texto-secundario" data-material-contestado="">
                {materialContestado ? "Sí" : "No"} · ya contestado
              </p>
            ) : (
              <GrupoOpcionesEmbudo etiqueta="Material de osteosíntesis">
                <OpcionEmbudo
                  id="o-material-si"
                  titulo="Sí requiere material"
                  descripcion="Nace el pendiente «Elegir material de osteosíntesis»"
                  icono="clip"
                  color="azul"
                  seleccionada={requiere === true}
                  disabled={enviando}
                  onClick={() => {
                    setError(null);
                    setRequiere(true);
                  }}
                />
                <OpcionEmbudo
                  id="o-material-no"
                  titulo="No requiere material"
                  icono="cruz"
                  color="gris"
                  seleccionada={requiere === false}
                  disabled={enviando}
                  onClick={() => {
                    setError(null);
                    setRequiere(false);
                  }}
                />
              </GrupoOpcionesEmbudo>
            )}
          </div>
          {pedir.length === 0 && !error ? (
            <p className="px-1 pt-1 text-pie text-texto-secundario" data-nada-que-pedir="">
              {propuesta.renglones.every((r) => r.estado === "abierto")
                ? "Todo el protocolo ya está pedido."
                : "Marca al menos un renglón."}
            </p>
          ) : null}
          {pedir.length > 0 && !contestado && !error ? (
            <p className="px-1 pt-1 text-pie text-texto-secundario" data-falta-material="">
              Contesta si requiere material para continuar.
            </p>
          ) : null}
          {error ? (
            <div className="mt-2">
              <Aviso tono={error.tono} titulo={tituloDeError(error.codigo)} anunciar="urgente">
                {error.texto}
              </Aviso>
            </div>
          ) : null}
        </div>
      </EmbudoGuiado>
      <TarjetaDeChoque
        pregunta={
          choque && {
            ...choque,
            elegir: elegir
              ? {
                  ...elegir,
                  alPoner: () => yaSeVio() && void correr(elegir.poner),
                  alDejar: () => {
                    if (!yaSeVio()) return;
                    setChoque(null);
                    setAbierto(false);
                  },
                }
              : null,
          }
        }
        guardando={enviando}
        alCerrar={() => {
          if (enviando || !yaSeVio()) return;
          setChoque(null);
          if (!elegir) setAbierto(false);
        }}
      />
    </>
  );
}
