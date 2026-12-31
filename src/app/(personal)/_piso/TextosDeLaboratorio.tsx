"use client";

/**
 * «Anotados como texto» y «Pasar a laboratorios» (pedido 98; Ángel, 26 dic: «Sí, propuesta 3»). Lo que se había
 * cerrado como texto o con pura foto se ve donde se buscan los laboratorios, dice que no cuenta para los avisos y lo
 * pasa una persona: revisa estudio, número y unidad, elige el día de la toma (ninguno viene puesto) y guarda. Con varios
 * estudios, cada uno se confirma; lo que no se confirme se queda como texto.
 */
import { enOrden, los, TIPOS } from "./cierres-en-orden";
import { useId, useState } from "react";
import { Aviso, Boton, Icono, Modal, clases, useVisto } from "@/componentes/ui";
import { OtroRenglon } from "@/componentes/censo/bateria/CapturaBateria";
import { VisorAdjuntos } from "@/componentes/censo/VisorAdjuntos";
import { useReloj } from "@/componentes/RelojDelHospital";
import {
  NOTA_EN_TEXTO,
  RENGLONES_FIJOS,
  TITULO_EN_TEXTO,
  diasDelTexto,
  entradaDelTexto,
  limpiarNumero,
  partesDelTexto,
  primerDiaDeToma,
  problemaDelTexto,
  textoFecha,
  type LabEnTexto,
  type ParteDelTexto,
  type ResultadoDelTexto,
} from "@/lib/dominio/censo";
import { diaCorto } from "@/lib/dominio/historico-labs";
import { pasarALaboratoriosAccion } from "./acciones-adjuntos";
import { deshacerBateriaAccion } from "./acciones";
import { usePiso } from "./contexto";

const SIN_DATOS = {};
const YA_NO_ESTA =
  "Se había guardado, pero después alguien lo deshizo, lo anuló o lo corrigió. Revísalo en Laboratorios; si vuelves a tocar «Guardar», se guarda de nuevo.";

const llaveDe = (t: LabEnTexto) => `${t.pendiente_id}:${t.anotado_en}:${t.solo_foto}`;

export function AnotadosComoTexto({
  estanciaId,
  textos,
  ingresoEn,
  paciente,
  alCambiar,
  soloVer = false,
  enfocable = true,
}: {
  estanciaId: string;
  textos: readonly LabEnTexto[];
  ingresoEn: string;
  paciente: string;
  /** Tras pasar uno o deshacerlo. */
  alCambiar?: () => void;
  /** El egresado y el histórico: se ve, sin botón. */
  soloVer?: boolean;
  /** En el pase, solo la tarjeta que está a la vista. */
  enfocable?: boolean;
}) {
  const titulo = useId();
  const { zona } = useReloj();
  const [pasando, setPasando] = useState<LabEnTexto | null>(null);
  const [fotos, setFotos] = useState<{ de: LabEnTexto; id: string } | null>(null);
  const verFoto = (t: LabEnTexto) => setFotos({ de: t, id: t.fotos[0].id });
  return (
    <>
      {textos.length ? (
        <section aria-labelledby={titulo} data-labs-en-texto="" className="flex flex-col gap-1.5">
          <h3 id={titulo} className="px-1 text-pie font-semibold text-texto-secundario">
            {TITULO_EN_TEXTO}
          </h3>
          <ul className="esquina-continua overflow-hidden rounded-[14px] bg-superficie">
            {textos.map((t) => (
              <li
                key={llaveDe(t)}
                data-lab-en-texto={t.pendiente_id}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 border-separador px-4 py-2.5 not-first:border-t-[0.5px]"
              >
                <div className="min-w-0 flex-1 basis-40">
                  <p className="text-cuerpo break-words text-texto select-text">
                    {t.partes.join(", ")}
                  </p>
                  <p className="text-pie text-texto-secundario">
                    {t.solo_foto ? "Solo hay foto · anotado" : "Anotado"} el{" "}
                    {diaCorto(t.anotado_en, zona)}
                    {t.por ? ` · ${t.por}` : ""}
                  </p>
                </div>
                {t.fotos.length ? (
                  <Boton
                    variante="plano"
                    tamano="compacto"
                    tabIndex={enfocable ? 0 : -1}
                    onClick={() => verFoto(t)}
                  >
                    Ver foto
                  </Boton>
                ) : null}
                {soloVer ? null : (
                  <Boton
                    variante="tintado"
                    tamano="compacto"
                    tabIndex={enfocable ? 0 : -1}
                    aria-label={`Pasar a laboratorios: ${t.partes.join(", ")}`}
                    onClick={() => setPasando(t)}
                  >
                    Pasar a laboratorios
                  </Boton>
                )}
              </li>
            ))}
          </ul>
          <p className="px-1 text-pie text-texto-secundario">{NOTA_EN_TEXTO}</p>
        </section>
      ) : null}
      {pasando ? (
        <PasarALaboratorios
          key={llaveDe(pasando)}
          estanciaId={estanciaId}
          texto={pasando}
          ingresoEn={ingresoEn}
          paciente={paciente}
          alCerrar={() => setPasando(null)}
          alCambiar={alCambiar}
          alVerFoto={pasando.fotos.length ? () => verFoto(pasando) : undefined}
        />
      ) : null}
      <VisorAdjuntos
        adjuntos={fotos?.de.fotos ?? []}
        abierto={fotos?.id ?? null}
        alCerrar={() => setFotos(null)}
        alCambiar={(id) => setFotos((f) => (f ? { ...f, id } : f))}
      />
    </>
  );
}

function PasarALaboratorios({
  estanciaId,
  texto: t,
  ingresoEn,
  paciente,
  alCerrar,
  alCambiar,
  alVerFoto,
}: {
  estanciaId: string;
  texto: LabEnTexto;
  ingresoEn: string;
  paciente: string;
  alCerrar: () => void;
  alCambiar?: () => void;
  alVerFoto?: () => void;
}) {
  const { avisar, conDeshacer, revisar } = usePiso();
  const reloj = useReloj();
  const base = useId();
  const [partes, setPartes] = useState(() => partesDelTexto(t));
  const [fecha, setFecha] = useState<string | null>(null);
  const [otraFecha, setOtraFecha] = useState(false);
  // La misma clave mientras se repita lo mismo; si se corrige algo, ya es otro guardado.
  const { clave, soltarClave } = useVisto(llaveDe(t), SIN_DATOS);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const dias = diasDelTexto(t, reloj.zona);
  const varias = partes.length > 1;

  const cambiar = (parte: string, cambio: (p: ParteDelTexto) => ParteDelTexto) => {
    setError(null);
    setPartes((ps) => ps.map((p) => (p.parte === parte ? cambio(p) : p)));
  };
  const elegir = (dia: string | null, otra: boolean) => {
    setError(null);
    setFecha(dia);
    setOtraFecha(otra);
  };

  async function guardar() {
    if (ocupado) return;
    const ahora = reloj.ahora();
    const problema = problemaDelTexto(partes, fecha, {
      anotadoEn: t.anotado_en,
      ingresoEn,
      ahora,
      zona: reloj.zona,
    });
    if (problema || !fecha) return setError(problema);
    setError(null);
    setOcupado(true);
    try {
      const entrada = entradaDelTexto(partes, fecha, { ahora, zona: reloj.zona });
      const r = await enOrden(pasarALaboratoriosAccion, {
        de: () => los(TIPOS.laboratorios)(estanciaId),
      })(
        { pendiente_id: t.pendiente_id, anotado_en: t.anotado_en },
        entrada,
        // El día, no la hora: esa cambia sola en cada intento.
        clave([fecha, entrada.fijos, entrada.otros]),
      );
      if (!r.ok) {
        if (r.sesionVencida) revisar(r);
        // Lo de atrás pudo cambiar: se vuelve a leer sin cerrar la hoja ni perder lo escrito.
        else alCambiar?.();
        if (r.viejo) {
          soltarClave();
          return setError(YA_NO_ESTA);
        }
        return setError(r.error);
      }
      const { bateriaId } = r.valor;
      avisar({
        titulo: "Ya está en Laboratorios",
        mensaje: `${partes
          .filter((p) => p.confirmada)
          .map((p) => p.parte)
          .join(", ")} · ${textoFecha(fecha)}`,
        icono: "matraz",
        tono: "verde",
        enPagina: true,
        accion: conDeshacer({
          nombre: "Deshacer «Pasar a laboratorios»",
          accion: deshacerBateriaAccion,
          args: () => [bateriaId],
          mensaje: "Vuelve a quedar como texto y no cuenta para los avisos",
          alDeshacer: alCambiar,
        }),
      });
      alCambiar?.();
      alCerrar();
    } catch {
      setError(
        "No hubo respuesta del servidor. Lo que escribiste sigue aquí; vuelve a tocar «Guardar».",
      );
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Modal
      abierto
      alCerrar={() => {
        if (!ocupado) alCerrar();
      }}
      titulo="Pasar a laboratorios"
      descripcion={`${paciente} · se anotó el ${diaCorto(t.anotado_en, reloj.zona)}`}
      tamano="mediano"
      cerrarConVelo={false}
      acciones={
        <>
          <Boton onClick={() => void guardar()} cargando={ocupado} textoCargando="Guardando…">
            Guardar
          </Boton>
          <Boton variante="gris" disabled={ocupado} onClick={alCerrar}>
            Cerrar
          </Boton>
        </>
      }
    >
      <div className="flex flex-col gap-4" data-pasar-a-laboratorios={t.pendiente_id}>
        {t.solo_foto ? (
          <Aviso tono="atencion">
            Solo hay foto: ábrela y escribe el resultado.
            {alVerFoto ? (
              <Boton variante="plano" tamano="compacto" onClick={alVerFoto}>
                Ver foto
              </Boton>
            ) : null}
          </Aviso>
        ) : varias ? (
          <p className="px-1 text-pie text-texto-secundario">
            Confirma uno por uno. Lo que no confirmes se queda como texto.
          </p>
        ) : null}
        {partes.map((p) => (
          <Parte
            key={p.parte}
            p={p}
            varias={varias}
            soloFoto={t.solo_foto}
            alCambiar={(c) => cambiar(p.parte, c)}
          />
        ))}
        <section aria-labelledby={`${base}-dia`} className="flex flex-col gap-2">
          <h3 id={`${base}-dia`} className="px-1 text-pie font-semibold text-texto-secundario">
            ¿Qué día se tomó la muestra?
          </h3>
          <div
            role="radiogroup"
            aria-labelledby={`${base}-dia`}
            className="grid grid-cols-4 gap-1.5"
          >
            {[...dias, null].map((d) => {
              const sel = d ? !otraFecha && fecha === d : otraFecha;
              return (
                <button
                  key={d ?? "otra"}
                  type="button"
                  role="radio"
                  aria-checked={sel}
                  data-dia-toma={d ?? "otra"}
                  onClick={() => elegir(d, d === null)}
                  className={clases(
                    "boton-resorte esquina-continua min-h-11 rounded-[12px] px-1 text-subencabezado font-semibold transition-[background-color,color] duration-150",
                    sel
                      ? "bg-acento-solido text-sobre-acento"
                      : "bg-relleno text-texto hover:bg-relleno-fuerte",
                  )}
                >
                  {d ? diaSinSemana(d) : "Otra fecha"}
                </button>
              );
            })}
          </div>
          {otraFecha ? (
            <label className="esquina-continua flex min-h-11 items-center gap-3 rounded-[12px] bg-superficie px-3">
              <span className="text-subencabezado text-texto-secundario">Día</span>
              <input
                type="date"
                aria-label="Día de la toma"
                autoFocus
                value={fecha ?? ""}
                max={dias[0]}
                min={primerDiaDeToma(ingresoEn, reloj.zona)}
                onChange={(e) => elegir(e.target.value || null, true)}
                className="min-w-0 flex-1 border-0 bg-transparent text-cuerpo text-texto outline-none"
              />
            </label>
          ) : null}
          <p className="px-1 text-pie text-texto-secundario" aria-live="polite">
            {fecha
              ? `Tomado el ${textoFecha(fecha)}`
              : `Se anotó el ${diaCorto(t.anotado_en, reloj.zona)}; la toma pudo ser antes`}
          </p>
        </section>
        {error ? (
          <p role="alert" className="px-1 text-pie font-medium text-rojo-texto">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

/** «24 dic», sin el día de la semana: cabe en un botón. */
const diaSinSemana = (dia: string) => diaCorto(`${dia}T12:00:00Z`, "UTC");

/** Una parte del texto: lo que decía arriba y lo que se propone debajo, para corregirlo. */
function Parte({
  p,
  varias,
  soloFoto,
  alCambiar,
}: {
  p: ParteDelTexto;
  varias: boolean;
  soloFoto: boolean;
  alCambiar: (cambio: (p: ParteDelTexto) => ParteDelTexto) => void;
}) {
  const poner = (id: string, r: ResultadoDelTexto | null) =>
    alCambiar((x) => ({
      ...x,
      // Lo que se corrige después de confirmar se vuelve a confirmar.
      confirmada: varias ? false : x.confirmada,
      resultados: x.resultados.flatMap((y) => (y.id === id ? (r ? [r] : []) : [y])),
    }));
  return (
    <section aria-label={p.parte} data-parte-del-texto={p.parte} className="flex flex-col gap-1.5">
      <p className="px-1 text-subencabezado break-words text-texto select-text">
        {soloFoto ? "Se pidió: " : "Decía: "}
        <b className="font-semibold">«{p.parte}»</b>
      </p>
      {p.resultados.map((r) =>
        r.clase === "fijo" ? (
          <label
            key={r.id}
            data-renglon={r.clave}
            className="esquina-continua flex min-h-11 items-center gap-3 rounded-[14px] bg-superficie px-4 py-2"
          >
            <span className="min-w-0 flex-1 text-cuerpo text-texto">
              {RENGLONES_FIJOS[r.clave].nombre}
            </span>
            <input
              inputMode="decimal"
              autoComplete="off"
              placeholder="—"
              value={r.valor}
              onChange={(e) => poner(r.id, { ...r, valor: limpiarNumero(e.target.value) })}
              className="h-10 w-24 rounded-[10px] bg-relleno px-3 text-right text-cuerpo font-semibold tabular-nums text-texto outline-none placeholder:font-normal placeholder:text-texto-cuaternario focus:shadow-[0_0_0_3px_var(--color-foco)]"
            />
            <span className="w-14 shrink-0 text-pie text-texto-secundario">
              {RENGLONES_FIJOS[r.clave].unidad}
            </span>
          </label>
        ) : (
          <OtroRenglon
            key={r.id}
            o={r.otro}
            n={1}
            sugerencias={[]}
            alCambiar={(c) => poner(r.id, { ...r, otro: { ...r.otro, ...c } })}
            alQuitar={p.resultados.length > 1 ? () => poner(r.id, null) : undefined}
            alTecla={() => {}}
            admite={() => true}
            alPasar={(k) =>
              poner(r.id, { clase: "fijo", id: r.id, clave: k, valor: limpiarNumero(r.otro.valor) })
            }
          />
        ),
      )}
      {p.masNumeros ? (
        <p className="px-1 text-pie text-naranja-texto">
          Trae más de un número: revisa que no falte ningún estudio.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {varias ? (
          <Boton
            variante={p.confirmada ? "tintado" : "gris"}
            tamano="compacto"
            aria-pressed={p.confirmada}
            aria-label={`Confirmar ${p.parte}`}
            onClick={() => alCambiar((x) => ({ ...x, confirmada: !x.confirmada }))}
          >
            {p.confirmada ? <Icono nombre="cheque" tamano={14} grosor={2.4} /> : null}
            {p.confirmada ? "Confirmado" : "Confirmar"}
          </Boton>
        ) : null}
        {p.masNumeros || soloFoto ? (
          <Boton
            variante="plano"
            tamano="compacto"
            onClick={() =>
              alCambiar((x) => {
                const id = crypto.randomUUID();
                return {
                  ...x,
                  confirmada: varias ? false : x.confirmada,
                  resultados: [
                    ...x.resultados,
                    {
                      clase: "otro",
                      id,
                      otro: { id, nombre: "", valor: "", unidad: "", de: x.parte },
                    },
                  ],
                };
              })
            }
          >
            Agregar otro
          </Boton>
        ) : null}
      </div>
    </section>
  );
}
