"use client";

/**
 * Resultado de un pendiente completado, ahí mismo (t1, 0630; docs/especificacion/origen/resultados-en-completados.md).
 * Ángel (6 dic): «en Hb posquirúrgica debe salir el valor capturado… ya sea fotos tomadas de curación,
 * resultados capturados del laboratorio, porque parte del pase de visita es corroborar que los
 * pendientes previos se hayan hecho».
 *
 *  - `ResultadoEnRenglon`: lo que se dice bajo «Hecho … · tardó …»: los valores (los fuera de rango
 *    en rojo), la valoración, la nota y la miniatura de la foto; «Completado sin resultado
 *    capturado» si se esperaba algo y no hay. Va en su propio renglón (en teléfono no compite por
 *    ancho con el título; mismo criterio que el nombre en el censo).
 *  - `DetalleResultado`: dentro del detalle del pendiente: todos los valores, la valoración, la hoja
 *    con su folio, la foto en grande y el acceso a «Estudios y labs» para ver la tendencia.
 *  - La miniatura (`Miniatura`, componentes/censo/fotos, f1): URL firmada de 60 s, al momento y en
 *    memoria (blob:); nada se guarda en el navegador. Solo se pide cuando el renglón se ve (cada
 *    apertura queda registrada en la base) y solo en las listas de completados que se abren a
 *    propósito, nunca en la ficha al abrirla.
 *  - `BloqueDesdeElPase` / `FilaDesdeElPase`: lo que se cerró desde el pase anterior, con su resultado.
 */
import { Boton, clases, FilaLista, Lista } from "@/componentes/ui";
import { Miniatura } from "@/componentes/censo/fotos/Galeria";
import {
  leerResultado,
  resumenResultado,
  SIN_RESULTADO,
  textoOtro,
  textoValor,
  textoValoracion,
  desdeElUltimoPase,
  type HistorialPendientes,
  type RenglonHistorial,
} from "@/lib/dominio/censo";
import { folioDeVale } from "@/lib/material/pedido";
import { fechaCorta, hora } from "./formato";

const vivas = (r: Pick<RenglonHistorial, "fotos">) => (r.fotos ?? []).filter((a) => !a.anulado_en);

/** Lo que va bajo «Hecho … · tardó …». null si no hay nada que agregar. */
export function ResultadoEnRenglon({
  r,
  conMiniatura = false,
}: {
  r: RenglonHistorial;
  /** Pide la miniatura de la primera foto (solo en las listas que se abren a propósito). */
  conMiniatura?: boolean;
}) {
  const s = resumenResultado(r);
  if (s.clase === "ninguno") return null;
  if (s.clase === "sin_resultado")
    return (
      <span className="block text-naranja-texto" data-sin-resultado="">
        {SIN_RESULTADO}
      </span>
    );
  const fotos = vivas(r);
  return (
    <span className="flex min-w-0 items-center gap-2" data-resultado-renglon={r.tipo}>
      {conMiniatura && fotos[0] ? <Miniatura adjunto={fotos[0]} /> : null}
      <span className="min-w-0 text-texto">
        {s.piezas.map((p, i) => (
          <span key={i}>
            {i > 0 ? <span className="text-texto-secundario"> · </span> : null}
            <span
              className={clases(
                p.rojo && "font-semibold text-rojo-texto",
                p.alerta && "font-semibold text-amarillo-texto",
              )}
              data-fuera={p.rojo ? "" : undefined}
              data-alerta={p.alerta ? "" : undefined}
            >
              {p.texto}
            </span>
          </span>
        ))}
        {s.fotos ? (
          <span className="text-texto-secundario">
            {s.piezas.length ? " · " : ""}
            {s.fotos === 1 ? "1 foto" : `${s.fotos} fotos`}
          </span>
        ) : null}
        {s.aproximado ? (
          <span className="text-texto-secundario"> · captura más cercana</span>
        ) : null}
      </span>
    </span>
  );
}

/**
 * El resultado en una línea para las listas que no traen las fotos ni el historial («Pendientes de
 * hoy»): los valores (fuera de rango en rojo), la valoración y cuántas fotos. La nota no se repite
 * si la lista ya la muestra (`notaYaVisible`).
 */
export function LineaResultado({
  tipo,
  decision,
  nota,
  resultado,
  notaYaVisible = false,
}: {
  tipo: RenglonHistorial["tipo"];
  decision: RenglonHistorial["cierre_decision"];
  nota: string | null;
  resultado: unknown;
  notaYaVisible?: boolean;
}) {
  if (resultado === undefined || resultado === null) return null;
  const hecho = decision === null || decision === "hecho";
  const s = resumenResultado({
    tipo,
    estado: hecho ? "resuelto" : "cancelado",
    cierre_decision: decision,
    cierre_nota: nota,
    resultado,
  });
  if (s.clase === "ninguno") return null;
  if (s.clase === "sin_resultado")
    return (
      <p className="text-pie text-naranja-texto" data-sin-resultado="">
        {SIN_RESULTADO}
      </p>
    );
  const piezas = notaYaVisible ? s.piezas.filter((p) => p.texto !== nota?.trim()) : s.piezas;
  const partes = [
    ...piezas,
    ...(s.fotos ? [{ texto: s.fotos === 1 ? "1 foto" : `${s.fotos} fotos`, rojo: false }] : []),
  ];
  if (!partes.length) return null;
  return (
    <p className="text-pie text-texto tabular-nums" data-resultado-renglon={tipo}>
      {partes.map((p, i) => (
        <span key={i}>
          {i > 0 ? <span className="text-texto-secundario"> · </span> : null}
          <span
            className={clases(
              p.rojo && "font-semibold text-rojo-texto",
              "alerta" in p && p.alerta && "font-semibold text-amarillo-texto",
            )}
          >
            {p.texto}
          </span>
        </span>
      ))}
    </p>
  );
}

// ── Detalle ──────────────────────────────────────────────────────────────────
/**
 * Todo lo que se registró al cerrar: los valores capturados (los fuera de rango en rojo), la
 * valoración, la hoja con su folio y el acceso a la pestaña donde se ve la tendencia.
 */
export function DetalleResultado({
  r,
  alVerEstudios,
}: {
  r: RenglonHistorial;
  /** Abre «Estudios y labs» de la ficha (laboratorios con su tendencia, fotos y estudios). */
  alVerEstudios?: () => void;
}) {
  const res = leerResultado(r.resultado);
  const s = resumenResultado(r);
  const labs = res?.labs ?? [];
  const vals = res?.valoraciones ?? [];
  const hayLabs = labs.some((b) => b.valores.length + b.otros.length > 0);
  return (
    <>
      {s.clase === "sin_resultado" ? (
        <Lista>
          <FilaLista
            icono="atencion"
            colorIcono="naranja"
            titulo={<span className="text-naranja-texto">{SIN_RESULTADO}</span>}
            detalle="Se cerró sin valores, nota ni foto."
          />
        </Lista>
      ) : null}
      {hayLabs
        ? labs.map((b) => (
            <Lista
              key={b.bateria_id}
              titulo={`Resultados · toma ${fechaCorta(b.tomado_en)}${b.con_hora ? ` ${hora(b.tomado_en)}` : ""}`}
            >
              {b.valores.map((v) => (
                <FilaLista
                  key={v.clave}
                  titulo={
                    <span className={clases(v.anulado && "text-texto-secundario line-through")}>
                      {textoValor(v)}
                    </span>
                  }
                  detalle={v.anulado ? "Anulado (corregido)" : undefined}
                  valor={
                    v.fuera && !v.anulado ? (
                      <span className="font-semibold text-rojo-texto" data-fuera="">
                        Fuera de rango
                      </span>
                    ) : v.alerta && !v.anulado ? (
                      <span className="font-semibold text-amarillo-texto" data-alerta="">
                        Alerta
                      </span>
                    ) : undefined
                  }
                />
              ))}
              {b.otros.map((o, i) => (
                <FilaLista
                  key={`${o.nombre}-${i}`}
                  titulo={
                    <span className={clases(o.anulado && "text-texto-secundario line-through")}>
                      {textoOtro(o)}
                    </span>
                  }
                  detalle={o.anulado ? "Anulado (corregido)" : undefined}
                />
              ))}
            </Lista>
          ))
        : null}
      {res?.ligado === "aproximado" ? (
        <p className="px-4 text-pie text-texto-secundario">
          Cerrado antes de que la captura quedara ligada al pendiente: es la toma más cercana a su
          cierre.
        </p>
      ) : null}
      {vals.length ? (
        <Lista titulo="Valoración">
          {vals.map((v, i) => (
            <FilaLista
              key={i}
              titulo={
                <span className={clases(v.anulada && "text-texto-secundario line-through")}>
                  {textoValoracion(v)}
                </span>
              }
              detalle={v.nota ? <span className="select-text">{v.nota}</span> : undefined}
            />
          ))}
        </Lista>
      ) : null}
      {/* Lo que se agregó después de cerrarlo (g1, 0671): con quién y cuándo. */}
      {res?.agregados.length ? (
        <div data-agregados="">
          <Lista titulo="Agregado después">
            {res.agregados.map((g, i) => (
              <FilaLista
                key={`${g.en}-${i}`}
                titulo={<span className="select-text">{g.texto}</span>}
                detalle={`${fechaCorta(g.en)} ${hora(g.en)}${g.por ? ` · ${g.por.nombre}` : ""}`}
              />
            ))}
          </Lista>
        </div>
      ) : null}
      {res?.solicitud || res?.actualizacion || res?.material ? (
        <Lista>
          {res.material ? (
            // El material se eligió en su panel: el papel es opcional (el folio es de Material).
            <FilaLista
              titulo={res.material.impresoEn ? "Vale impreso" : "Material guardado"}
              valor={res.material.impresoEn ? folioDeVale(res.material.folio) : undefined}
              detalle={
                res.material.impresoEn
                  ? `${fechaCorta(res.material.impresoEn)} ${hora(res.material.impresoEn)}`
                  : "Sin imprimir la solicitud"
              }
            />
          ) : res.solicitud ? (
            <FilaLista
              titulo={
                res.solicitud.modo === "impresa" ? "Solicitud impresa" : "Solicitud entregada"
              }
              valor={res.solicitud.folio ? `Folio ${res.solicitud.folio}` : undefined}
              detalle={`${fechaCorta(res.solicitud.desde)} ${hora(res.solicitud.desde)}`}
            />
          ) : null}
          {res.actualizacion ? (
            <FilaLista
              titulo="Última actualización"
              detalle={<span className="select-text">{res.actualizacion.texto}</span>}
            />
          ) : null}
        </Lista>
      ) : null}
      {alVerEstudios && (hayLabs || vivas(r).length > 0) ? (
        <Boton variante="tintado" icono="matraz" onClick={alVerEstudios} data-ver-estudios="">
          {hayLabs ? "Ver la tendencia en Estudios y labs" : "Ver en Estudios y labs"}
        </Boton>
      ) : null}
    </>
  );
}

// ── Desde el último pase ──────────────────────────────────────────────────────
function textoDesde(p: NonNullable<ReturnType<typeof desdeElUltimoPase>>["pase"]): string {
  return p.de_pase
    ? `Desde el pase del ${fechaCorta(p.desde)} ${hora(p.desde)}${p.por ? ` · ${p.por}` : ""}`
    : `Desde el ${fechaCorta(p.desde)} ${hora(p.desde)} · sin pase registrado`;
}

/**
 * Arriba de los completados: lo que se cerró desde el pase de visita anterior, con su resultado a la
 * vista. La definición de «el pase anterior» es de la base (`app.ultimo_pase_de`, 0630).
 */
export function BloqueDesdeElPase({
  historial,
  alElegir,
  renglon,
  agrupar,
}: {
  historial: HistorialPendientes | null;
  alElegir: (r: RenglonHistorial) => void;
  renglon: (r: RenglonHistorial, alAbrir: () => void) => React.ReactNode;
  /** Junta los renglones de una serie con foto en uno (f1). */
  agrupar?: (rs: RenglonHistorial[]) => RenglonHistorial[];
}) {
  const d = historial ? desdeElUltimoPase(historial) : null;
  if (!d) return null;
  const renglones = agrupar ? agrupar(d.renglones) : d.renglones;
  return (
    <section data-desde-el-pase="" aria-label="Desde el último pase">
      <Lista titulo="Desde el último pase" pie={textoDesde(d.pase)}>
        {renglones.length === 0 ? (
          <FilaLista
            titulo={<span className="text-texto-secundario">Nada se cerró desde entonces</span>}
          />
        ) : (
          renglones.map((r) => renglon(r, () => alElegir(r)))
        )}
      </Lista>
    </section>
  );
}

/** En la ficha, sobre «Otros pendientes completados»: cuántos desde el pase y el primero a la vista. */
export function FilaDesdeElPase({
  historial,
  alAbrir,
  agrupar,
}: {
  historial: HistorialPendientes | null;
  alAbrir: () => void;
  /** Una serie con foto cuenta como uno (f1). */
  agrupar?: (rs: RenglonHistorial[]) => RenglonHistorial[];
}) {
  const d = historial ? desdeElUltimoPase(historial) : null;
  const n = d ? (agrupar ? agrupar(d.renglones) : d.renglones).length : 0;
  if (!d || n === 0) return null;
  return (
    <FilaLista
      icono="cheque"
      colorIcono="verde"
      etiqueta={`Desde el último pase: ${n} completados`}
      titulo="Desde el último pase"
      valor={String(n)}
      detalle={textoDesde(d.pase)}
      onClick={alAbrir}
    />
  );
}
