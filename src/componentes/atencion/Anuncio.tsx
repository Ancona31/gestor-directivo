import type { AnuncioDelDia } from "@/lib/dominio/atencion";
import "./anuncio.css";

/** Un anuncio de la tele de turnos, en grande allá y en chico en la pantalla del jefe: todo mide en `em`. */
export function Anuncio({ anuncio }: { anuncio: AnuncioDelDia }) {
  return (
    <div className="anuncio" data-dibujo={anuncio.dibujo}>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        {anuncio.dibujo === "reloj" ? <Reloj /> : <Aviso />}
      </svg>
      <h2>{anuncio.titulo}</h2>
      <p>{anuncio.texto}</p>
    </div>
  );
}

const Reloj = () => (
  <>
    <circle cx="100" cy="104" r="76" className="fuerte" />
    <circle cx="100" cy="104" r="60" className="blanco" />
    <path d="M100 104L78 78M100 104l34-22" className="linea" />
    <circle cx="100" cy="104" r="8" className="fuerte" />
    {[0, 90, 180, 270].map((a) => (
      <rect
        key={a}
        x="97"
        y="49"
        width="6"
        height="11"
        rx="3"
        transform={`rotate(${a} 100 104)`}
        className="suave"
      />
    ))}
  </>
);

const Aviso = () => (
  <>
    <path
      d="M34 86h34l66-36v104l-66-36H34a14 14 0 0 1-14-14v-4a14 14 0 0 1 14-14z"
      className="fuerte"
    />
    <path d="M50 120l10 42h24l-10-38z" className="suave" />
    <path d="M154 78q14 24 0 48M172 62q26 40 0 80" className="linea" />
  </>
);
