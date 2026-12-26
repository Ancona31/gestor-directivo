"use client";

import { useId, useRef, useState, useTransition } from "react";
import { Boton, Icono, useVisto } from "@/componentes/ui";
import { RUTA_PROVEEDOR } from "@/lib/acceso/proveedor";
import type { RespuestaDelProveedor, ResultadoRespuesta } from "@/lib/datos/material/proveedor";
import type { Choque, Visto } from "@/lib/dominio/guardado";
import {
  alternarRenglon,
  alternarTodo,
  avisosDeSolicitud,
  cambioAlgo,
  choqueDeRespuesta,
  diaLargo,
  horario,
  leFaltaContestar,
  loQueNoChoco,
  loQueQueda,
  loQueVe,
  marcarNinguna,
  mayuscula,
  nssEnGrupos,
  NOTA_PROVEEDOR_MAX,
  respuestaDe,
  sinTocar,
  tieneTodo,
  type ChoqueDeRespuesta as ChoqueEscrito,
  type DiaDelProveedor,
  type LoQueNoChoco,
  type LoQueVio,
  type Marcas,
  type OpcionDelProveedor,
  type RenglonDelProveedor,
  type SolicitudDelProveedor,
} from "@/lib/material/proveedor";
import { loQueSeManda } from "@/lib/material/repetir";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { ChoqueDeRespuesta } from "./ChoqueDeRespuesta";
import type { Confirmar } from "./Cirugias";
import { InsigniaProveedor, Pieza } from "./piezas";

export interface Mensaje {
  tono: "listo" | "aviso" | "error";
  texto: string;
  /** La sesión terminó: ofrece volver a entrar. */
  entrar?: boolean;
}

const SIN_RED = (): ResultadoRespuesta => ({
  ok: false,
  codigo: "otro",
  error: "No hubo conexión. Tus marcas siguen aquí: vuelve a intentarlo.",
});

type Envio = Omit<RespuestaDelProveedor, "visto" | "clave">;
interface Choco {
  envio: Envio;
  visto: Visto<LoQueVio>;
  choque: Choque;
  escrito: ChoqueEscrito;
  abierto: boolean;
}

/** Una cirugía: lo que necesita saber y, si es para mañana o después, sus casillas y «Confirmar». */
export function DetalleCirugia({
  s,
  dia,
  marcas,
  abierto,
  mensaje,
  alMarcar,
  alRegresar,
  confirmar,
  alContestar,
  alDejar,
}: {
  s: SolicitudDelProveedor;
  dia: DiaDelProveedor;
  marcas: Marcas;
  /** Cambia cuando lo que tiene enfrente es otro; mientras marca, no. */
  abierto: string;
  mensaje: Mensaje | null;
  alMarcar: (m: Marcas) => void;
  alRegresar: () => void;
  confirmar: Confirmar;
  alContestar: (r: ResultadoRespuesta) => void;
  /** Otra persona de su empresa contestó antes y se queda lo de ella; `suyo`: lo que no chocó. */
  alDejar: (suyo: LoQueNoChoco) => void;
}) {
  const idTitulo = useId();
  const [ocupado, iniciar] = useTransition();
  const enviando = useRef(false);
  const falta = leFaltaContestar(s);
  const pendientes = sinTocar(s, marcas);
  const hora = horario(s, dia.zona);

  const { visto, clave, trasChoque, guardado } = useVisto(abierto, loQueVe(s));
  // Lo que se mandó y con qué chocó; se conserva mientras la tarjeta sale.
  const [suyo, setSuyo] = useState<Choco | null>(null);

  const cerrarChoque = () => setSuyo((x) => x && { ...x, abierto: false });

  function enviar(envio: Envio, loVisto = visto, tras: Choque | null = null) {
    // Un doble toque no manda dos veces.
    if (enviando.current) return;
    enviando.current = true;
    iniciar(async () => {
      const r = await confirmar({
        ...envio,
        visto: loVisto,
        clave: clave(loQueSeManda(envio, loVisto, tras)),
      }).catch(siFallaLaAccion(SIN_RED));
      enviando.current = false;
      const choque = !r.ok && r.choque;
      iniciar(() => {
        if (choque) {
          const escrito = choqueDeRespuesta(s, envio, loVisto, choque);
          setSuyo({ envio, visto: loVisto, choque, escrito, abierto: true });
          return;
        }
        cerrarChoque();
        // Lo contestado pasa a ser lo visto, y lo siguiente lleva otra clave.
        if (r.ok) guardado(loQueQueda(envio));
        alContestar(r);
      });
    });
  }

  const dato = (titulo: string, valor: React.ReactNode) => (
    <div>
      <dt>{titulo}</dt>
      <dd>{valor || "—"}</dd>
    </div>
  );

  return (
    <article className="prv-detalle" aria-labelledby={idTitulo}>
      <button type="button" className="prv-volver" onClick={alRegresar}>
        <Icono nombre="chevron-derecha" tamano={17} grosor={2.6} className="rotate-180" />
        Cirugías
      </button>
      <header>
        <h2 id={idTitulo}>{s.paciente}</h2>
        <InsigniaProveedor estado={s.estado} grande />
      </header>
      <dl>
        {dato("NSS y agregado", [nssEnGrupos(s.nss), s.agregado].filter(Boolean).join(" · "))}
        {dato("Diagnóstico", s.diagnostico)}
        {dato(
          "Día y turno",
          s.urgencia ? (
            <>
              <b>Hoy</b> · urgencia
            </>
          ) : (
            <>
              <b>{mayuscula(diaLargo(s.fecha))}</b>
              {s.turno ? ` · ${s.turno}` : ""}
              {hora ? (
                <>
                  {" · "}
                  <span className="whitespace-nowrap">{hora}</span>
                </>
              ) : null}
            </>
          ),
        )}
        {dato("Médico", s.medico)}
      </dl>
      {avisosDeSolicitud(s, dia.zona).map((a) => (
        <p key={a.texto} className="mto-nota" data-aviso={a.aviso || undefined}>
          <Icono nombre={a.aviso ? "atencion" : "info"} tamano={16} />
          {a.texto}
        </p>
      ))}
      {s.observaciones ? (
        <p className="prv-obs">
          <small>Observaciones</small>
          {s.observaciones}
        </p>
      ) : null}
      {s.opciones.map((o) => (
        <Opcion
          key={o.id}
          o={o}
          titulo={s.opcionesEnTotal > 1 ? `Opción ${o.orden}` : "Material"}
          marcas={marcas}
          // Mientras se guarda no se cambia lo que ya se mandó.
          alMarcar={s.respondible ? (ocupado ? () => {} : alMarcar) : null}
        />
      ))}
      {s.respondible ? (
        <>
          <label className="mto-campo prv-nota">
            <span>
              Nota <em>opcional</em>
            </span>
            <input
              value={marcas.nota}
              maxLength={NOTA_PROVEEDOR_MAX}
              autoComplete="off"
              readOnly={ocupado}
              onChange={(e) => alMarcar({ ...marcas, nota: e.currentTarget.value })}
            />
          </label>
          <div className="prv-pie">
            <p role="status" data-tono={mensaje?.tono}>
              {mensaje ? (
                <>
                  {mensaje.texto}{" "}
                  {/* Carga completa: el proxy lo manda a desbloquear o a entrar. */}
                  {mensaje.entrar ? <a href={RUTA_PROVEEDOR}>Volver a entrar</a> : null}
                </>
              ) : pendientes.length && pendientes.length < s.opciones.length ? (
                `Falta marcar la ${pendientes.map((o) => `opción ${o.orden}`).join(" y la ")}.`
              ) : (
                `${falta ? "Contesta" : "Puedes cambiar tu respuesta"} ${
                  s.contestaHasta === dia.hoy
                    ? "hoy: es para mañana"
                    : `hasta el ${diaLargo(s.contestaHasta ?? s.fecha)}`
                }`
              )}
            </p>
            <Boton
              variante="primario"
              tamano="grande"
              onClick={() =>
                enviar({
                  solicitudId: s.id,
                  fecha: s.fecha,
                  ...respuestaDe(s, marcas),
                  nota: marcas.nota,
                })
              }
              disabled={pendientes.length > 0 || (!falta && !cambioAlgo(s, marcas))}
              cargando={ocupado}
              textoCargando="Guardando…"
            >
              {falta ? "Confirmar" : "Guardar cambio"}
            </Boton>
          </div>
        </>
      ) : s.nota ? (
        <p className="prv-obs">
          <small>Tu nota</small>
          {s.nota}
        </p>
      ) : null}
      {suyo ? (
        <ChoqueDeRespuesta
          escrito={suyo.escrito}
          abierto={suyo.abierto}
          paciente={s.paciente}
          zona={dia.zona}
          guardando={ocupado}
          alPoner={() => enviar(suyo.envio, trasChoque(suyo.choque), suyo.choque)}
          alJuntar={(nota) => enviar({ ...suyo.envio, nota }, trasChoque(suyo.choque), suyo.choque)}
          alCerrar={() => {
            if (!ocupado) cerrarChoque();
          }}
          alDejar={() => {
            if (ocupado) return;
            cerrarChoque();
            alDejar(loQueNoChoco(s, suyo.envio, suyo.visto, suyo.choque));
          }}
        />
      ) : null}
    </article>
  );
}

function Opcion({
  o,
  titulo,
  marcas,
  alMarcar,
}: {
  o: OpcionDelProveedor;
  titulo: string;
  marcas: Marcas;
  /** null: solo se ve. */
  alMarcar: ((m: Marcas) => void) | null;
}) {
  const suya = marcas.opciones[o.id] ?? { si: [], no: false };
  const todo = tieneTodo(marcas, o);
  const faltan = o.renglones.length - suya.si.length;
  return (
    <section className="prv-opcion" aria-label={`${titulo}: ${o.nombre}`}>
      <header>
        <span className="prv-cr">
          <small>{titulo}</small>
          <h3>{o.nombre}</h3>
        </span>
        {alMarcar ? (
          <Boton
            variante={todo ? "plano" : "tintado"}
            tamano="compacto"
            icono={todo ? undefined : "cheque"}
            onClick={() => alMarcar(alternarTodo(marcas, o))}
          >
            {todo ? "Quitar marcas" : "Tengo todo"}
          </Boton>
        ) : null}
      </header>
      {o.renglones.map((r) =>
        alMarcar ? (
          <button
            key={r.id}
            type="button"
            role="checkbox"
            aria-checked={suya.si.includes(r.id)}
            className="prv-fila"
            onClick={() => alMarcar(alternarRenglon(marcas, o.id, r.id))}
          >
            <i>
              {suya.si.includes(r.id) ? <Icono nombre="cheque" tamano={16} grosor={3} /> : null}
            </i>
            <Pieza r={r} />
          </button>
        ) : (
          <div key={r.id} className="prv-fila">
            <Contestado r={r} />
            <Pieza r={r} />
          </div>
        ),
      )}
      {alMarcar && !todo ? (
        <footer>
          {suya.no ? (
            <span data-tono="rojo">No la tienes</span>
          ) : suya.si.length ? (
            <span data-tono="naranja">
              {faltan > 1 ? `Te faltan ${faltan}` : "Te falta 1"}: quedará como que no la tienes
              completa
            </span>
          ) : (
            <span />
          )}
          {suya.no ? null : (
            <Boton
              variante="plano"
              tamano="compacto"
              onClick={() => alMarcar(marcarNinguna(marcas, o))}
            >
              No la tengo
            </Boton>
          )}
        </footer>
      ) : null}
    </section>
  );
}

/** Lo que dijo, cuando ya no se cambia. */
function Contestado({ r }: { r: RenglonDelProveedor }) {
  if (!r.contestado) return null;
  const texto = r.marcado ? "La tienes" : "No la tienes";
  return (
    <i data-solo-ver="" data-si={r.marcado || undefined} title={texto}>
      <Icono nombre={r.marcado ? "cheque" : "cruz"} tamano={15} grosor={2.8} titulo={texto} />
    </i>
  );
}
