"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useChoque } from "@/componentes/quirofano/useChoque";
import { Boton, Interruptor } from "@/componentes/ui";
import { fechaLarga, mayuscula } from "@/lib/dominio/quirofano/dia";
import {
  textosDeFestivo,
  vistoDelFestivo,
  type FestivoVisto,
} from "@/lib/dominio/quirofano/choque-festivo";
import type { Hecho, SinPisar } from "@/lib/datos/quirofano/festivos-operaciones";
import { NOMBRE_FESTIVO_MAX } from "@/lib/dominio/quirofano/festivos";
import {
  renglonesDeFestivos,
  type CambioFestivoPantalla,
  type RenglonFestivo,
} from "@/lib/dominio/quirofano/pantalla-configuracion";
import { SIN_SABER_SI_SE_GUARDO } from "@/lib/dominio/quirofano/sin-respuesta";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { RUTA_QUIROFANO_CONFIGURACION } from "@/lib/navegacion/bloques";
import {
  agregarFestivo,
  anularCambioFestivo,
  quitarFestivo,
} from "@/lib/servidor/quirofano/festivos";
import { useEnVivoQuirofano } from "./en-vivo";
import { useAviso } from "./estado";
import { Pie, Segmentos, Titulo } from "./Piezas";

const sinRespuesta = (): Hecho => ({ ok: false, error: SIN_SABER_SI_SE_GUARDO });

/**
 * Configuración › Festivos (maqueta quirofano-dia-y-hojas.html, pantalla «Festivos»): los del
 * contrato colectivo del Seguro de fábrica con su fecha del año, cada uno con su interruptor
 * (apagarlo lo quita; encenderlo vuelve a lo de fábrica), los que agregó el jefe y «Agregar
 * festivo». Un festivo no bloquea programar: la app solo pregunta.
 */
export function FestivosHospital({
  anio,
  anios,
  cambios,
  hoy,
}: {
  anio: number;
  anios: readonly number[];
  cambios: readonly CambioFestivoPantalla[];
  hoy: string;
}) {
  const router = useRouter();
  const { avisar, aviso } = useAviso();
  const { guardar: sinPisar, tarjeta } = useChoque();
  const [pendiente, iniciar] = useTransition();
  const [tocado, setTocado] = useState<string | null>(null);
  const [fecha, setFecha] = useState(() => (hoy.startsWith(`${anio}-`) ? hoy : `${anio}-01-02`));
  const [nombre, setNombre] = useState("");
  // Los días como se veían al empezar a escribir: si otra persona cambia ese mientras tanto, se pregunta.
  const [alEscribir, setAlEscribir] = useState(cambios);
  const [error, setError] = useState<string | null>(null);
  const { fabrica, agregados } = renglonesDeFestivos(anio, cambios);
  useEnVivoQuirofano(() => router.refresh());

  /** Guarda el día sin pisar lo de otra persona: «dejo» si se dejó lo que ella puso; «sigue» si solo se cerró la tarjeta. */
  async function guardarDia(
    dia: string,
    nuevo: FestivoVisto["festivo"],
    accion: (s: SinPisar) => Promise<Hecho>,
    seVeia = cambios,
  ) {
    const visto = vistoDelFestivo(seVeia, dia);
    const r = await sinPisar({
      envio: ["festivo", dia, nuevo],
      visto,
      lanzar: (visto, clave) => accion({ visto, clave }).catch(siFallaLaAccion(sinRespuesta)),
      textos: (c, visto) => textosDeFestivo(c, nuevo, visto, dia),
    });
    if (r.ok) return r;
    if (!r.choque) {
      if (r.codigo === "conflicto") router.refresh();
      return r;
    }
    router.refresh();
    return r.dejo ? "dejo" : "sigue";
  }

  /** El año de ese día, si no es el que se ve. */
  function verAnio(dia: string) {
    if (!dia.startsWith(`${anio}-`))
      router.replace(`${RUTA_QUIROFANO_CONFIGURACION}/festivos?anio=${dia.slice(0, 4)}`);
  }

  function alternar(r: RenglonFestivo) {
    setTocado(r.clave);
    iniciar(async () => {
      const a = r.accion;
      const res =
        a.tipo === "quitar"
          ? await guardarDia(r.fecha, { cambio: "quitado" }, (s) =>
              quitarFestivo(a.fecha, a.version, s),
            )
          : a.tipo === "anular"
            ? await guardarDia(r.fecha, null, (s) => anularCambioFestivo(a.id, a.version, s))
            : await guardarDia(r.fecha, { cambio: "agregado", nombre: a.nombre }, (s) =>
                agregarFestivo(a.fecha, a.nombre, null, s),
              );
      setTocado(null);
      if (typeof res === "string") return;
      if (!res.ok) avisar({ titulo: res.error, tono: "rojo" });
      else
        avisar({
          titulo: r.vigente ? `${r.nombre}: ya no es festivo` : `${r.nombre}: vuelve a ser festivo`,
        });
    });
  }

  function agregar() {
    const n = nombre.replace(/\s+/g, " ").trim();
    if (!fecha) return setError("Elige la fecha.");
    if (!n) return setError("Escribe el nombre del festivo.");
    setError(null);
    iniciar(async () => {
      const r = await guardarDia(
        fecha,
        { cambio: "agregado", nombre: n },
        (s) => agregarFestivo(fecha, n, null, s),
        alEscribir,
      );
      if (r === "sigue") return;
      if (r === "dejo") {
        setNombre("");
        return verAnio(fecha);
      }
      if (!r.ok) return setError(r.error);
      setNombre("");
      avisar({ titulo: "Festivo agregado", mensaje: `${mayuscula(fechaLarga(fecha))}: ${n}.` });
      verAnio(fecha);
    });
  }

  const renglon = (r: RenglonFestivo) => (
    <div
      key={r.clave}
      className="cq-fd"
      data-festivo={r.fecha}
      data-apagado={r.vigente ? undefined : ""}
    >
      <span className="cq-k">
        <span>{r.nombre}</span>
        {r.regla ? <small>{r.regla}</small> : null}
      </span>
      <span className="dt">{mayuscula(fechaLarga(r.fecha))}</span>
      <Interruptor
        etiquetaAccesible={`${r.nombre}, ${fechaLarga(r.fecha)}`}
        checked={r.vigente}
        disabled={pendiente && tocado === r.clave}
        onChange={() => alternar(r)}
      />
    </div>
  );

  return (
    <div className="cq-festivos">
      {aviso}
      {tarjeta}
      <div className="cq-aviso" data-tono="info" style={{ marginBottom: 14 }}>
        <span>
          <b>Un festivo no bloquea programar.</b>
          Se ve marcado en el tablero y, al programar en él, la app pregunta antes.
        </span>
      </div>
      <Segmentos
        etiqueta="Año"
        opciones={anios.map((a) => ({ valor: String(a), texto: String(a) }))}
        valor={String(anio)}
        alCambiar={(v) =>
          router.replace(`${RUTA_QUIROFANO_CONFIGURACION}/festivos?anio=${v}`, { scroll: false })
        }
      />
      <Titulo>Del Seguro · de fábrica</Titulo>
      <div className="cq-grupo">{fabrica.map(renglon)}</div>
      <Pie>
        Contrato colectivo IMSS–SNTSS. Las fechas que se mueven se calculan solas cada año; el 1 de
        octubre solo aplica cuando cambia el Poder Ejecutivo.
      </Pie>
      <Titulo>Agregados por el jefe</Titulo>
      <div className="cq-grupo">
        {agregados.length ? (
          agregados.map(renglon)
        ) : (
          <div className="cq-fila">
            <span className="cq-k">
              <small>Ninguno este año.</small>
            </span>
          </div>
        )}
        <div className="cq-nuevo-festivo" role="group" aria-label="Agregar festivo">
          <input
            type="date"
            className="cq-campo"
            aria-label="Fecha del festivo"
            value={fecha}
            onChange={(e) => {
              setFecha(e.target.value);
              setError(null);
            }}
          />
          <input
            type="text"
            className="cq-campo nombre"
            aria-label="Nombre del festivo"
            placeholder="Nombre, por ejemplo fumigación de quirófanos"
            maxLength={NOMBRE_FESTIVO_MAX}
            value={nombre}
            onChange={(e) => {
              if (!nombre) setAlEscribir(cambios);
              setNombre(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => e.key === "Enter" && agregar()}
          />
          <Boton
            variante="tintado"
            tamano="compacto"
            icono="mas"
            disabled={pendiente}
            onClick={agregar}
          >
            Agregar festivo
          </Boton>
        </div>
        {error ? (
          <p className="cq-error" role="alert" style={{ padding: "0 14px 10px" }}>
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
