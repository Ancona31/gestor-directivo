/**
 * Página (servidor) de un embudo de salida: lee el censo con la sesión de quien captura, busca al
 * paciente y arma lo que su embudo necesita. Sin paciente (ya egresó u otro servicio) o sin lo que
 * el embudo pide (p. ej. salida sin cirugía), lo dice con un estado vacío y una salida clara.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProveedorReloj } from "@/componentes/RelojDelHospital";
import { formatoProcedimiento } from "@/lib/dominio/censo/diagnostico";
import { CargandoEmbudo, ErrorAlCargar } from "@/componentes/censo/ingreso/Estados";
import { EstadoVacio, clasesBoton } from "@/componentes/ui";
import { EmbudoCompletar } from "@/componentes/censo/completar/EmbudoCompletar";
import {
  leerCamasLibres,
  leerCensoDelDia,
  leerEstanciaPorCompletar,
  leerMaterialContestado,
  leerProtocoloPropuesto,
  type CensoDeAlgunos,
  type CensoDelDia,
} from "@/lib/datos/censo";
import { exigirCaptura } from "@/lib/datos/censo/exigir-captura";
import { leerDatosParaIngreso } from "@/lib/datos/censo/ingreso";
import { leerVigente } from "@/lib/datos/censo/vigente";
import {
  accionProtocolo,
  camaAjena,
  faltanDelIngreso,
  fueraSinCama,
  horaCorta,
  queYDonde,
  textoEsperaHilo,
  textoManejoConjunto,
  cirugiaYMaterialVistos,
  type Vigente,
  sinPrefijoFalta,
} from "@/lib/dominio/censo";
import {
  EmbudoActualizar,
  EmbudoAltaDemorada,
  EmbudoCama,
  EmbudoGrave,
  EmbudoOtroServicio,
  EmbudoRegresa,
  EmbudoRequiereCirugia,
  EmbudoSalida,
  EmbudoTercerNivel,
  MarcoSalida,
} from "./EmbudosSalida";
import {
  identidad,
  leerEgreso,
  pacienteDeSalida,
  pedidoDeEgreso,
  serviciosDe,
  type PedidoDeEgreso,
} from "@/lib/datos/censo/egreso";
import { EgresoDelPaciente } from "./EgresoDelPaciente";
import { EmbudoIniciarProtocolo } from "./EmbudoIniciarProtocolo";
import { EmbudoProgramar } from "./EmbudoProgramar";
import { EmbudoValoracion } from "./EmbudoValoracion";
import { EmbudoFuera, EmbudoRegreso } from "./EmbudosFuera";
import { ProveedorVigente } from "./vigente";
import { camaApartadaDe } from "./camas-apartadas";
import { cuando } from "./flujo-salidas";

export type ClaveSalida =
  | "salida"
  | "egreso"
  | "alta-demorada"
  | "estado"
  | "actualizar"
  | "grave"
  | "cama"
  | "tercer-nivel"
  | "otro-servicio"
  | "regresa"
  | "requiere-cirugia"
  | "iniciar-protocolo"
  | "programar"
  | "fuera"
  | "regreso"
  | "valoracion"
  | "completar";

export function PaginaSalida({
  params,
  embudo,
  busqueda,
}: {
  params: Promise<{ estancia: string }>;
  embudo: ClaveSalida;
  /** Parámetros de la dirección (p. ej. `?hora=ahora` en "Regresó" sin cama). */
  busqueda?: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense
      fallback={
        <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col">
          <CargandoEmbudo />
        </main>
      }
    >
      <Contenido params={params} embudo={embudo} busqueda={busqueda} />
    </Suspense>
  );
}

function Vacio({
  titulo,
  descripcion,
  estanciaId,
}: {
  titulo: string;
  descripcion: string;
  estanciaId?: string;
}) {
  return (
    <div className="flex flex-1 flex-col px-4">
      <EstadoVacio
        icono="bandeja"
        titulo={titulo}
        descripcion={descripcion}
        className="mt-16"
        accion={
          <Link
            href={estanciaId ? `/censo?paciente=${estanciaId}` : "/censo"}
            className={clasesBoton({})}
          >
            Ir al censo
          </Link>
        }
      />
    </div>
  );
}

/**
 * Con un prioritario del jefe abierto no se va de alta ni pasa a otro servicio (Ángel, 5 dic: «no
 * debería poderse sacar del censo si tiene un pendiente prioritario»; «que bloquee alta y cambio
 * de servicio, defunción no»). La defunción, el alta voluntaria y el traslado a otra unidad no
 * esperan (Ángel, 6 dic: «no son cosas que podamos decidir nosotros directamente»): un toque abre
 * su egreso. Se dice antes de entrar al embudo; la base también lo rechaza (0593, 0602).
 */
function BloqueoPrioritario({
  estanciaId,
  nombre,
  prioritarios,
  sinSuFoto,
}: {
  estanciaId: string;
  nombre: string;
  prioritarios: readonly string[];
  /** De esos, los que se pidieron «Con foto» y aún no la tienen. */
  sinSuFoto: readonly string[];
}) {
  const foto = sinSuFoto.length
    ? ` Falta la foto de ${sinSuFoto.map((t) => `«${t}»`).join(", ")}: se pidió con foto y sin ella no queda hecho; tómala o marca «No aplica».`
    : "";
  const lista = prioritarios.map((t) => `«${t}»`).join(", ");
  const egreso = (tipo: string) => `/censo/${estanciaId}/egreso?tipo=${tipo}`;
  return (
    <div className="flex flex-1 flex-col px-4" data-bloqueo="prioritario">
      <EstadoVacio
        icono="bandera"
        titulo="No puede salir del censo"
        descripcion={`El jefe marcó como prioritario ${lista} de ${nombre}.${foto} Para darlo de alta o pasarlo a otro servicio hay que resolverlo, o que el jefe le quite la prioridad. La defunción, el alta voluntaria y el traslado a otra unidad no esperan.`}
        className="mt-16"
        accion={
          <div className="flex flex-col items-center gap-2">
            <Link href={`/censo?paciente=${estanciaId}`} className={clasesBoton({})}>
              Ir a sus pendientes
            </Link>
            <Link
              href={egreso("alta_voluntaria")}
              replace
              className={clasesBoton({ variante: "gris" })}
            >
              Alta voluntaria
            </Link>
            <Link href={egreso("traslado")} replace className={clasesBoton({ variante: "gris" })}>
              Traslado a otra unidad
            </Link>
            <Link href={egreso("defuncion")} replace className={clasesBoton({ variante: "gris" })}>
              Fue defunción
            </Link>
          </div>
        }
      />
    </div>
  );
}

const SinRespuestaDelServidor = () => (
  <ErrorAlCargar mensaje="No hubo respuesta del servidor. Revisa la conexión e intenta de nuevo." />
);

const NoEstaEnElCenso = () => (
  <Vacio
    titulo="No está en el censo"
    descripcion="El paciente ya egresó o no es de este servicio. No se cambió nada."
  />
);

/** «Completar ingreso»: lee solo a este paciente, no el censo. */
async function CuerpoCompletar({ estancia }: { estancia: string }) {
  const { cliente, captura } = await exigirCaptura();
  const f = await leerEstanciaPorCompletar(cliente, estancia).catch(() => "sin_respuesta" as const);
  if (f === "sin_respuesta") return <SinRespuestaDelServidor />;
  if (!f) return <NoEstaEnElCenso />;
  const faltan = faltanDelIngreso(f);
  // Los mismos médicos de base que ofrece el ingreso; sin la lista, ese paso lo dice.
  const medicos = faltan.includes("tratante")
    ? await leerDatosParaIngreso(cliente)
        .then((d) => d.medicos)
        .catch(() => null)
    : [];
  return (
    <EmbudoCompletar
      p={identidad(f)}
      espacio={`salidas:${captura.personalId ?? "jefe"}`}
      datos={{
        faltan,
        diagnostico: { cie10: f.diagnostico.cie10, texto: f.diagnostico.texto },
        alergias: f.paciente.alergias,
        sinAlergiasConocidas: f.paciente.sin_alergias_conocidas,
        pendienteImagen: f.pendientes.find((x) => x.tipo === "rx_lesion")?.id ?? null,
        medicos,
      }}
    />
  );
}

async function Contenido({
  params,
  embudo,
  busqueda,
}: {
  params: Promise<{ estancia: string }>;
  embudo: ClaveSalida;
  busqueda?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { estancia } = await params;
  const b = await busqueda;
  const horaAhora = b?.hora === "ahora";
  const pedido = pedidoDeEgreso(b);
  // Embudo de la valoración (0463): el pendiente del hilo, el modo y el motivo ya escrito.
  const valoracion =
    embudo === "valoracion"
      ? {
          pendiente: typeof b?.pendiente === "string" ? b.pendiente : "",
          modo:
            b?.modo === "agregar" ||
            b?.modo === "todavia_no" ||
            b?.modo === "decidir" ||
            b?.modo === "no_se_pudo"
              ? (b.modo as "agregar" | "todavia_no" | "decidir" | "no_se_pudo")
              : null,
          motivo: typeof b?.motivo === "string" ? b.motivo.slice(0, 500) : null,
        }
      : null;
  if (!/^[0-9a-f-]{36}$/i.test(estancia)) notFound();
  // La raíz es siempre el mismo marco: si el servidor vuelve a pintar sin el paciente (egresado),
  // la pantalla "Hecho" con su Deshacer sigue a la vista.
  return (
    <MarcoSalida estanciaId={estancia}>
      {embudo === "completar" ? (
        <CuerpoCompletar estancia={estancia} />
      ) : (
        <Cuerpo
          estancia={estancia}
          embudo={embudo}
          horaAhora={horaAhora}
          pedido={pedido}
          valoracion={valoracion}
        />
      )}
    </MarcoSalida>
  );
}

interface PropsCuerpo {
  estancia: string;
  embudo: Exclude<ClaveSalida, "completar">;
  horaAhora: boolean;
  pedido: PedidoDeEgreso;
  valoracion: {
    pendiente: string;
    modo: "agregar" | "todavia_no" | "decidir" | "no_se_pudo" | null;
    motivo: string | null;
  } | null;
}

/**
 * Lee al paciente como está en el censo y pinta el embudo con la hora del servidor y la zona del hospital. Solo «cama»
 * lee el censo entero: dice con quién la comparte y qué camas están apartadas.
 */
async function Cuerpo(props: PropsCuerpo) {
  const { cliente, captura } = await exigirCaptura();
  const valoracion = props.valoracion?.pendiente || null;
  let censo: CensoDeAlgunos;
  let completo: CensoDelDia | null = null;
  let ahora: Vigente | null;
  try {
    // Antes que el censo: si algo cambia entre las dos lecturas, se avisa de más y no de menos.
    ahora = await leerVigente(cliente, props.estancia, valoracion);
    censo =
      props.embudo === "cama"
        ? (completo = await leerCensoDelDia(cliente))
        : await leerCensoDelDia(cliente, new Date(), { estancias: [props.estancia] });
  } catch {
    return <SinRespuestaDelServidor />;
  }
  return (
    <ProveedorReloj instante={censo.generadoEn} zona={censo.zonaHoraria}>
      <ProveedorVigente de={ahora && { estanciaId: props.estancia, valoracion, ahora }}>
        {completo
          ? await pantallaDeCama(props.estancia, completo, cliente, captura)
          : await pantallaDelEmbudo(props, censo, cliente, captura)}
      </ProveedorVigente>
    </ProveedorReloj>
  );
}

async function pantallaDeCama(
  estancia: string,
  censo: CensoDelDia,
  cliente: Awaited<ReturnType<typeof exigirCaptura>>["cliente"],
  captura: Awaited<ReturnType<typeof exigirCaptura>>["captura"],
) {
  const f = censo.pacientes.find((x) => x.estancia_id === estancia);
  if (!f) return <NoEstaEnElCenso />;
  let libres: string[] = [];
  try {
    libres = censo.servicio ? await leerCamasLibres(cliente, censo.servicio.id) : [];
  } catch {
    libres = [];
  }
  // Apartadas por una salida de la unidad (0191): se ven y se pueden liberar para usarlas.
  const apartadas = censo.pacientes
    .filter((x) => x.fuera && x.cama && !camaAjena(x) && x.estancia_id !== f.estancia_id)
    .map((x) =>
      camaApartadaDe({
        ...x.fuera!,
        cama: x.cama!,
        estancia_id: x.estancia_id,
        nombre: x.paciente.nombre,
      }),
    );
  return (
    <EmbudoCama
      p={{ ...pacienteDeSalida(f, captura.personalId), comparteCama: f.comparteCama }}
      libres={libres.filter((c) => c !== f.cama)}
      apartadas={apartadas}
    />
  );
}

async function pantallaDelEmbudo(
  { estancia, embudo, horaAhora, pedido, valoracion }: PropsCuerpo,
  censo: CensoDeAlgunos,
  cliente: Awaited<ReturnType<typeof exigirCaptura>>["cliente"],
  captura: Awaited<ReturnType<typeof exigirCaptura>>["captura"],
) {
  const f = censo.pacientes.find((x) => x.estancia_id === estancia);
  if (!f) return <NoEstaEnElCenso />;
  const p = pacienteDeSalida(f, captura.personalId);

  switch (embudo) {
    case "valoracion": {
      const x = f.pendientes.find((y) => y.id === valoracion?.pendiente);
      const h = x?.hilo;
      if (!x || !h || !valoracion)
        return (
          <Vacio
            titulo="Ya no está abierta"
            descripcion="Esa valoración ya se contestó o se cerró. No se cambió nada."
            estanciaId={f.estancia_id}
          />
        );
      const madre = h.madre ? h : f.pendientes.find((y) => y.id === h.madreId)?.hilo;
      const dueno = madre?.dueno ?? madre?.quien ?? h.quien;
      const modo = valoracion.modo ?? (h.madre ? "no_apto" : "contesto");
      const d = h.madre ? h.decision : null;
      // La pregunta ya no está (otro la contestó): no se decide dos veces.
      if (
        (modo === "decidir" && d?.sobre !== "no_candidato") ||
        (modo === "no_se_pudo" && d?.sobre !== "no_se_pudo")
      )
        return (
          <Vacio
            titulo="Ya se decidió"
            descripcion="Esa pregunta ya se contestó. No se cambió nada."
            estanciaId={f.estancia_id}
          />
        );
      const esJefe = captura.tipo === "jefe";
      return (
        <EmbudoValoracion
          p={p}
          pendienteId={x.id}
          contexto={{
            modo,
            tipo: h.madreTipo,
            dueno,
            quien: h.quien,
            compartibles: madre?.compartibles ?? [],
            esJefe,
            noSePudo: d?.hijo ? { que: textoEsperaHilo(d.hijo), nota: d.hijo.nota } : null,
            noCandidato: d?.sobre === "no_candidato" ? { quien: d.quien, motivo: d.motivo } : null,
          }}
          decisionId={modo === "decidir" || modo === "no_se_pudo" ? (d?.decisionId ?? null) : null}
          motivoPrevio={modo === "no_apto" ? valoracion.motivo : null}
        />
      );
    }
    case "salida": {
      const c = f.cirugia;
      if (!c || !c.salida_quirofano)
        return (
          <Vacio
            titulo="Aún no se opera"
            descripcion={`${f.paciente.nombre} no tiene una cirugía realizada; la salida se marca después de operarse.`}
            estanciaId={f.estancia_id}
          />
        );
      const prealta = new Date(Date.parse(c.salida_quirofano) + 24 * 3_600_000).toISOString();
      return (
        <EmbudoSalida
          p={p}
          cirugiaId={c.id}
          procedimiento={formatoProcedimiento(
            { cie9: c.procedimiento_cie9, texto: c.procedimiento },
            "Cirugía",
          )}
          contexto={{
            sugerirHb: f.sugerirHbPosquirurgica,
            sangradoMl: c.sangrado_ml,
            cirugiaMayor: !!c.mayor,
            prealtaEstimada: cuando(prealta, new Date(censo.generadoEn), censo.zonaHoraria),
            unidadesDestino: censo.config.unidades_destino,
            otroServicio: {
              servicios: await serviciosDe(cliente),
              camaActual: f.cama,
              camaAjena: camaAjena(f),
            },
          }}
        />
      );
    }
    case "egreso": {
      let e: Awaited<ReturnType<typeof leerEgreso>>;
      try {
        e = await leerEgreso(cliente, censo, f, pedido);
      } catch {
        return <SinRespuestaDelServidor />;
      }
      if ("bloqueo" in e)
        return (
          <BloqueoPrioritario
            estanciaId={f.estancia_id}
            nombre={f.paciente.nombre}
            {...e.bloqueo}
          />
        );
      // Con cirugía programada, la alerta dice el día y pide el motivo (1475); sin ella, nada cambia.
      return <EgresoDelPaciente p={p} {...e} />;
    }
    case "alta-demorada":
      return <EmbudoAltaDemorada p={p} />;
    case "estado":
      // «Cambiar estado a mano» se quitó (Ángel, 3 dic, 0422): cambia solo.
      return (
        <Vacio
          titulo="El estado cambia solo"
          descripcion="Ya no se cambia a mano: cambia al completar el protocolo, al programar, al operarse, con «Actualizar hoy» y al egresar."
          estanciaId={f.estancia_id}
        />
      );
    case "actualizar":
      return (
        <EmbudoActualizar
          p={p}
          // Su motivo sale en su renglón, para corregirlo.
          aCargoDeOtro={f.manejo_conjunto ? textoManejoConjunto(f.manejo_conjunto) : null}
        />
      );
    case "grave":
      return (
        <EmbudoGrave
          p={p}
          motivoActual={f.grave ? (f.grave_motivo ?? "Grave") : null}
          version={f.version}
        />
      );
    case "tercer-nivel":
      return <EmbudoTercerNivel p={p} unidades={censo.config.unidades_destino} />;
    case "otro-servicio":
      return (
        <EmbudoOtroServicio
          p={p}
          servicios={await serviciosDe(cliente)}
          conjunto={f.manejo_conjunto?.servicio ?? null}
        />
      );
    case "regresa": {
      if (!f.manejo_conjunto && !camaAjena(f))
        return (
          <Vacio
            titulo="Ya está en Ortopedia"
            descripcion={`${f.paciente.nombre} está a cargo de Ortopedia en su cama. No se cambió nada.`}
            estanciaId={f.estancia_id}
          />
        );
      let libres: string[] = [];
      try {
        libres = censo.servicio ? await leerCamasLibres(cliente, censo.servicio.id) : [];
      } catch {
        libres = [];
      }
      return (
        <EmbudoRegresa
          p={p}
          libres={libres.filter((c) => c !== f.cama)}
          servicio={
            f.manejo_conjunto?.servicio ??
            (f.via_ingreso === "otro_servicio" ? f.via_ingreso_detalle : null)
          }
        />
      );
    }
    case "requiere-cirugia": {
      // «¿Requiere material?» ya contestado en esta estancia (0968): no se vuelve a preguntar.
      let materialContestado;
      try {
        materialContestado = await leerMaterialContestado(cliente, f.estancia_id);
      } catch {
        return (
          <ErrorAlCargar mensaje="No hubo respuesta del servidor. Revisa la conexión e intenta de nuevo." />
        );
      }
      return (
        <EmbudoRequiereCirugia
          p={p}
          materialContestado={materialContestado}
          visto={cirugiaYMaterialVistos({ ...f, material: materialContestado })}
        />
      );
    }
    case "iniciar-protocolo": {
      // Lo que ya tiene sale de la base (laboratorios vigentes, valoración apta, ya pedido).
      let propuesta;
      let materialContestado;
      try {
        [propuesta, materialContestado] = await Promise.all([
          leerProtocoloPropuesto(cliente, f.estancia_id),
          leerMaterialContestado(cliente, f.estancia_id),
        ]);
      } catch {
        return (
          <ErrorAlCargar mensaje="No hubo respuesta del servidor. Revisa la conexión e intenta de nuevo." />
        );
      }
      return (
        <EmbudoIniciarProtocolo
          p={p}
          propuesta={propuesta}
          materialContestado={materialContestado}
          visto={cirugiaYMaterialVistos({ ...f, material: materialContestado })}
          accion={accionProtocolo({ requiere_protocolo: f.requiere_protocolo, estado: f.estado })}
        />
      );
    }
    case "programar":
      if (!f.programar)
        return (
          <Vacio
            titulo="Aún no está para programar"
            descripcion={
              f.requiere_protocolo === false
                ? `${f.paciente.nombre} no requiere protocolo prequirúrgico.`
                : `«Programar cirugía» aparece solo cuando el protocolo está completo. Falta: ${
                    // Lo que falta lo dice el juez (0640), no el semáforo (sus avisos no faltan).
                    (f.protocolo?.motivos ?? f.semaforo.motivos)
                      .map((m) => sinPrefijoFalta(m.texto))
                      .join(", ") || "completar el protocolo"
                  }.`
            }
            estanciaId={f.estancia_id}
          />
        );
      return <EmbudoProgramar p={p} programar={f.programar} fila={f} avisos={f.avisosProtocolo} />;
    case "fuera":
      if (f.fuera)
        return (
          <Vacio
            titulo="Ya está fuera de la unidad"
            descripcion={`${f.paciente.nombre} salió a las ${horaCorta(f.fuera.salio_en, censo.generadoEn, censo.zonaHoraria)}: ${queYDonde(f.fuera)}. No se cambió nada.`}
            estanciaId={f.estancia_id}
          />
        );
      if (camaAjena(f))
        return (
          <Vacio
            titulo="Está en cama de otro servicio"
            descripcion={`${f.paciente.nombre} está en una cama de otro servicio; «Fuera de la unidad» es para quien conserva su cama aquí.`}
            estanciaId={f.estancia_id}
          />
        );
      return <EmbudoFuera p={p} unidades={censo.config.unidades_destino} />;
    case "regreso":
      if (!f.fuera)
        return (
          <Vacio
            titulo="Está en la unidad"
            descripcion={`${f.paciente.nombre} no está fuera de la unidad. No se cambió nada.`}
            estanciaId={f.estancia_id}
          />
        );
      if (fueraSinCama(f) && f.fuera.cama_liberada) {
        // Su cama se liberó: pide cama (la de antes si sigue libre, las libres o en espera).
        let libres: string[] = [];
        try {
          libres = censo.servicio ? await leerCamasLibres(cliente, censo.servicio.id) : [];
        } catch {
          libres = [];
        }
        return (
          <EmbudoRegreso
            p={p}
            salioEn={f.fuera.salio_en}
            queDonde={queYDonde(f.fuera)}
            pideCama={{ liberada: f.fuera.cama_liberada, libres }}
            horaAhora={horaAhora}
          />
        );
      }
      return <EmbudoRegreso p={p} salioEn={f.fuera.salio_en} queDonde={queYDonde(f.fuera)} />;
  }
}
