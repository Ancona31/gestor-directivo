import { Icono } from "@/componentes/ui/Icono";
import { mayuscula } from "@/lib/dominio/quirofano/dia";
import {
  cambiosPublicos,
  cuandoCaduca,
  gruposPublicos,
  serviciosPublicos,
  versionPublica,
  type FilaPublica,
  type ProgramacionDelDia,
} from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { diaLargo, rangoDias } from "@/lib/dominio/quirofano/mesa/oficial";

type Publicada = Extract<ProgramacionDelDia, { estado: "publicada" }>;

const MARCA = {
  cambio: { texto: "CAMBIÓ", tono: "naranja" },
  nueva: { texto: "NUEVA", tono: "verde" },
  quitada: { texto: "YA NO VA", tono: "rojo" },
} as const;

/**
 * La programación como sale en la maqueta: por sala y turno; en el celular, una cirugía por renglón. Sin
 * estado propio: la dibujan igual el servidor (el adelanto) y la pantalla.
 */
export function DiaPublicado({
  datos,
  elegido,
  alElegir,
}: {
  datos: Publicada;
  /** El servicio elegido vive afuera: sigue ahí al volver a la página. */
  elegido: string | null;
  alElegir?: (servicio: string | null) => void;
}) {
  const { dias } = datos;
  const servicios = serviciosPublicos(dias);
  // El que se eligió puede ya no venir en la versión nueva.
  const servicio = elegido && servicios.includes(elegido) ? elegido : null;
  const varios = dias.length > 1;
  const encabezado = varios ? mayuscula(rangoDias(dias.map((d) => d.fecha))) : null;

  return (
    <article data-programacion-del-dia="">
      <header className="dp-cab">
        <div>
          <h1>{encabezado ?? (dias[0] ? diaLargo(dias[0].fecha) : "Programación quirúrgica")}</h1>
          <p>
            {["Programación quirúrgica", datos.hospital].filter(Boolean).join(" · ")}
            {!varios && dias[0] ? (
              <>
                <br />
                {[dias[0].festivo, versionPublica(dias[0], datos.zona)].filter(Boolean).join(" · ")}
              </>
            ) : null}
          </p>
        </div>
        {servicios.length > 1 ? (
          <div className="dp-fil" role="group" aria-label="Servicio">
            {[null, ...servicios].map((s) => (
              <button
                key={s ?? "todas"}
                type="button"
                aria-pressed={s === servicio}
                data-servicio={s ?? ""}
                onClick={alElegir ? () => alElegir(s) : undefined}
              >
                {s ?? "Todas"}
              </button>
            ))}
          </div>
        ) : null}
      </header>

      {dias.map((d) => {
        const cambios = cambiosPublicos(d);
        const grupos = gruposPublicos(d, servicio);
        return (
          <section key={d.fecha} data-dia-publico={d.fecha} aria-label={diaLargo(d.fecha)}>
            {varios ? (
              <div className="dp-dia">
                <h2>{diaLargo(d.fecha)}</h2>
                <p>{[d.festivo, versionPublica(d, datos.zona)].filter(Boolean).join(" · ")}</p>
              </div>
            ) : null}
            {d.porLiberar ? (
              <div className="dp-av" data-por-liberar="">
                <Icono nombre="reloj" tamano={20} />
                <p>
                  <b>Hay cambios que aún no se liberan</b>
                  Esta es la última versión liberada. Se actualiza sola cuando salga la siguiente.
                </p>
              </div>
            ) : null}
            {cambios ? (
              <div className="dp-av" data-cambios-version={d.version}>
                <Icono nombre="lapiz" tamano={20} />
                <p>
                  <b>{cambios.titulo}</b>
                  {cambios.detalle}
                </p>
              </div>
            ) : null}
            {grupos.map((g) => (
              <div key={g.llave} className="dp-gr">
                <h3>{g.titulo}</h3>
                <div className="dp-cols" aria-hidden="true">
                  <span>Hora</span>
                  <span>Paciente</span>
                  <span>Viene de</span>
                  <span>Procedimiento</span>
                  <span>Serv.</span>
                  <span>Cirujano</span>
                  <span>Anestesiólogo</span>
                </div>
                <ul>
                  {g.filas.map((f, i) => (
                    <Fila key={i} f={f} />
                  ))}
                </ul>
              </div>
            ))}
            {grupos.length ? null : (
              <p className="dp-nada">
                {servicio ? `Sin cirugías de ${servicio}` : "Sin cirugías programadas"}
              </p>
            )}
          </section>
        );
      })}
      <p className="dp-fin">
        Solo lectura.
        <br />
        {cuandoCaduca(dias.map((d) => d.fecha))}
      </p>
    </article>
  );
}

function Fila({ f }: { f: FilaPublica }) {
  const m = f.marca ? MARCA[f.marca.tipo] : null;
  return (
    <li className="dp-f" data-quitada={f.marca?.tipo === "quitada" ? "" : undefined}>
      <time className="dp-h">
        {f.inicio}
        <small>{f.fin}</small>
      </time>
      {m ? (
        <span className="dp-mk">
          <b data-tono={m.tono}>{m.texto}</b>
          {f.marca?.antes ? <span>Antes: {f.marca.antes}</span> : null}
        </span>
      ) : null}
      <span className="dp-n">{f.paciente ?? "Sin nombre"}</span>
      <span className="dp-px">{f.procedimiento ?? "Sin procedimiento"}</span>
      <span className="dp-mas">
        <span className="dp-sv">{f.servicio}</span>
        <span className="dp-pr" data-vacio={f.procedencia ? undefined : ""}>
          {f.procedencia}
        </span>
        <span className="dp-ci" data-vacio={f.cirujano ? undefined : ""}>
          {f.cirujano}
        </span>
      </span>
      <span className="dp-an" data-vacio={f.anestesiologo ? undefined : ""}>
        {f.anestesiologo ? (
          <>
            <i>Anestesia: </i>
            {f.anestesiologo}
          </>
        ) : null}
      </span>
    </li>
  );
}
