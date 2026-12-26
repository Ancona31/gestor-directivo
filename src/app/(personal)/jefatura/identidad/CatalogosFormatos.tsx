"use client";

import { useState } from "react";
import { Boton, Campo, clases, FilaLista, Icono, Lista, useVisto } from "@/componentes/ui";
import { escribirTexto, loDeAhora, textosDelChoque } from "@/lib/acceso/guardado-datos";
import {
  CATALOGOS_FABRICA,
  FICHA_FORMATO,
  FORMATOS_DE_PISO,
  LIMITE,
  type CatalogosFormato,
  type Formato,
} from "@/lib/dominio/formatos";
import { congelar, juntarTextos, vistoTrasChoque, type Visto } from "@/lib/dominio/guardado";
import { descargar } from "../../censo/imprimir";
import { useCambios } from "../_componentes/useCambios";
import { loPusisteALas, useTarjetaDeChoque } from "../_componentes/useTarjetaDeChoque";
import { guardarCatalogosAccion } from "./acciones";
import { noSabemos } from "@/lib/navegacion/acciones";

const NOMBRES_DE_DATOS = {
  laboratorio: { nombre: "Lista corta", cambio: "La lista corta ya cambió" },
  prequirurgicos: { nombre: "Prequirúrgicos", cambio: "Los prequirúrgicos ya cambiaron" },
  riesgos: { nombre: "Riesgos", cambio: "Los riesgos ya cambiaron" },
  beneficios: { nombre: "Beneficios", cambio: "Los beneficios ya cambiaron" },
};
const escribir = (_: string, valor: unknown) =>
  Array.isArray(valor) ? valor.join(", ") : escribirTexto(valor);

/** «Guardar los dos», si lo que chocó son textos y juntos caben; si no, null. */
function juntarCatalogos(
  c: CatalogosFormato,
  ahora: Record<string, unknown>,
): CatalogosFormato | null {
  const juntos = { ...c };
  for (const [dato, valor] of Object.entries(ahora)) {
    if ((dato !== "riesgos" && dato !== "beneficios") || typeof valor !== "string") return null;
    juntos[dato] = juntarTextos(valor, c[dato]);
    if (juntos[dato].length > LIMITE[dato]) return null;
  }
  return juntos;
}

/**
 * Catálogos de los formatos del servicio (0391; entrevista del 2 dic, puntos 23 y 25): la lista
 * corta de laboratorio (de fábrica las doce de la maqueta), lo que abre marcado «Laboratorios
 * prequirúrgicos» y el texto habitual de riesgos y beneficios del consentimiento. Solo el jefe.
 * Y las plantillas en blanco de los siete, para fotocopiar y tener de respaldo.
 */
export function CatalogosFormatos({ catalogos }: { catalogos: CatalogosFormato }) {
  const { guardar, ocupado, avisos, limpiar } = useCambios();
  // Lo guardado como se vio al abrir (o al guardar): no se mueve solo mientras se escribe.
  const {
    visto: guardado,
    clave,
    guardado: ponerVisto,
  } = useVisto<CatalogosFormato>("catalogos", catalogos);
  const { abrir, tarjeta } = useTarjetaDeChoque(limpiar);
  const [lab, setLab] = useState<string[]>(catalogos.laboratorio);
  const [pre, setPre] = useState<string[]>(catalogos.prequirurgicos);
  const [nuevo, setNuevo] = useState("");
  const [riesgos, setRiesgos] = useState(catalogos.riesgos);
  const [beneficios, setBeneficios] = useState(catalogos.beneficios);
  const [bajando, setBajando] = useState<Formato | null>(null);
  const [errorBlanco, setErrorBlanco] = useState<string | null>(null);
  const actual: CatalogosFormato = {
    laboratorio: lab,
    prequirurgicos: pre.filter((x) => lab.includes(x)),
    riesgos,
    beneficios,
  };
  const cambiado = JSON.stringify(actual) !== JSON.stringify(guardado);

  const agregar = () => {
    const t = nuevo.replace(/\s+/g, " ").trim().slice(0, 60);
    if (!t || lab.some((x) => x.toLowerCase() === t.toLowerCase()) || lab.length >= 24) return;
    setLab([...lab, t]);
    setNuevo("");
  };

  const llenar = (c: CatalogosFormato) => {
    setLab(c.laboratorio);
    setPre(c.prequirurgicos);
    setRiesgos(c.riesgos);
    setBeneficios(c.beneficios);
  };

  const aplicar = (c: CatalogosFormato) => {
    ponerVisto(c);
    llenar(c);
  };

  /** Va el formulario (null: el de fábrica) y lo que se vio: la base guarda solo la diferencia. */
  const guardarTodo = (c: CatalogosFormato | null, visto: Visto<CatalogosFormato>) => {
    const mio = c ?? CATALOGOS_FABRICA;
    guardar(
      async () => {
        const r = await guardarCatalogosAccion(c, { visto, clave: clave([c, visto]) });
        if (r.ok || !r.choque) return r;
        const choque = r.choque;
        const datos = loDeAhora(choque);
        const ahora = vistoTrasChoque(visto, choque);
        const juntos = c && juntarCatalogos(c, datos);
        abrir(choque, {
          modo: "elegir",
          descripcion: "Catálogos de los formatos",
          ...textosDelChoque(choque, {
            nombres: NOMBRES_DE_DATOS,
            escribir,
            mio: { ...mio },
            visto: { ...visto },
          }),
          alPoner: () => guardarTodo(c, ponerVisto(ahora)),
          alJuntar: juntos ? () => guardarTodo(juntos, ponerVisto(ahora)) : undefined,
          alDejar: () => {
            ponerVisto(ahora);
            llenar({ ...(c ?? actual), ...datos });
          },
        });
        return r;
      },
      (v) => {
        aplicar(v);
        const claveDeshacer = crypto.randomUUID();
        const cuandoTuyo = loPusisteALas();
        return {
          mensaje: c
            ? "Catálogos de los formatos guardados."
            : "Catálogos de fábrica restablecidos.",
          // Lo visto es lo que se dejó: se regresa lo propio y lo de otra persona se queda.
          deshacer: async () => {
            const r = await guardarCatalogosAccion(visto, {
              visto: congelar(mio),
              clave: claveDeshacer,
            }).catch(noSabemos);
            if (r.ok) aplicar(r.valor);
            else if ("choque" in r && r.choque)
              abrir(r.choque, {
                modo: "deshacer",
                descripcion: "Catálogos de los formatos",
                ...textosDelChoque(r.choque, {
                  nombres: NOMBRES_DE_DATOS,
                  escribir,
                  mio: { ...mio },
                  visto: { ...visto },
                }),
                cuandoTuyo,
              });
            return r;
          },
        };
      },
    );
  };

  const enBlanco = async (f: Formato) => {
    setBajando(f);
    setErrorBlanco(null);
    try {
      const r = await fetch("/api/formatos", {
        method: "POST",
        cache: "no-store",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modo: "blanco", formato: f }),
      });
      if (!r.ok) throw new Error((await r.text()).slice(0, 200));
      const url = URL.createObjectURL(await r.blob());
      descargar(url, `${FICHA_FORMATO[f].archivo}-en-blanco.pdf`);
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      setErrorBlanco(
        e instanceof Error && e.message ? e.message : "No se pudo generar la plantilla.",
      );
    } finally {
      setBajando(null);
    }
  };

  return (
    <div className="flex flex-col gap-8" data-catalogos-formatos="">
      {avisos}
      {tarjeta}
      <section aria-label="Laboratorio" className="flex flex-col gap-3 px-4">
        <h2 className="text-[0.75rem] font-semibold tracking-[0.04em] text-texto-secundario uppercase">
          Lista corta de laboratorio
        </h2>
        <p className="text-pie text-texto-secundario">
          Son las casillas de «Exámenes solicitados». Toca un estudio para que abra marcado en
          «Laboratorios prequirúrgicos» (★); la × lo quita de la lista.
        </p>
        <ul className="flex flex-wrap gap-2" aria-label="Estudios de la lista">
          {lab.map((x) => {
            const enPre = pre.includes(x);
            return (
              <li
                key={x}
                className="flex items-center rounded-full border border-separador bg-superficie"
              >
                <button
                  type="button"
                  aria-pressed={enPre}
                  aria-label={`${x}: ${enPre ? "abre marcado en prequirúrgicos" : "no abre marcado"}`}
                  onClick={() => setPre(enPre ? pre.filter((y) => y !== x) : [...pre, x])}
                  className={clases(
                    "boton-resorte min-h-11 rounded-l-full py-2 pr-1.5 pl-3.5 text-subencabezado font-semibold",
                    enPre ? "text-acento" : "text-texto",
                  )}
                >
                  {enPre ? "★ " : ""}
                  {x}
                </button>
                <button
                  type="button"
                  aria-label={`Quitar ${x}`}
                  disabled={lab.length <= 1}
                  onClick={() => {
                    setLab(lab.filter((y) => y !== x));
                    setPre(pre.filter((y) => y !== x));
                  }}
                  className="boton-resorte grid size-11 place-items-center rounded-r-full text-texto-secundario disabled:opacity-40"
                >
                  <Icono nombre="cruz" tamano={12} grosor={2.4} />
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex items-end gap-2">
          <Campo
            etiqueta="Agregar estudio"
            value={nuevo}
            maxLength={60}
            placeholder="p. ej. Procalcitonina"
            className="flex-1"
            onChange={(e) => setNuevo(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                agregar();
              }
            }}
          />
          <Boton variante="tintado" onClick={agregar} disabled={!nuevo.trim() || lab.length >= 24}>
            Agregar
          </Boton>
        </div>
      </section>

      <section aria-label="Consentimiento" className="flex flex-col gap-3 px-4">
        <h2 className="text-[0.75rem] font-semibold tracking-[0.04em] text-texto-secundario uppercase">
          Consentimiento: texto habitual del servicio
        </h2>
        <Campo
          variante="area"
          etiqueta="Riesgos más frecuentes"
          rows={5}
          value={riesgos}
          maxLength={LIMITE.riesgos}
          ayuda="Se puede ajustar en cada consentimiento antes de imprimir."
          onChange={(e) => setRiesgos(e.currentTarget.value)}
        />
        <Campo
          variante="area"
          etiqueta="Beneficios"
          rows={2}
          value={beneficios}
          maxLength={LIMITE.beneficios}
          onChange={(e) => setBeneficios(e.currentTarget.value)}
        />
      </section>

      <div className="flex flex-wrap items-center justify-end gap-2 px-4">
        {JSON.stringify(guardado) !== JSON.stringify(CATALOGOS_FABRICA) ? (
          <Boton variante="plano" onClick={() => guardarTodo(null, guardado)} disabled={ocupado}>
            Restablecer de fábrica
          </Boton>
        ) : null}
        <Boton
          variante="relleno"
          ancho="movil"
          onClick={() => guardarTodo(actual, guardado)}
          disabled={!cambiado || !riesgos.trim() || !beneficios.trim()}
          cargando={ocupado}
          data-guardar-catalogos=""
        >
          Guardar catálogos
        </Boton>
      </div>

      <Lista
        titulo="Plantillas en blanco"
        pie="Para fotocopiar y tener de respaldo si no hay sistema. Llevan la identidad de la unidad; lo demás se llena a mano."
      >
        {FORMATOS_DE_PISO.map((f) => (
          <FilaLista
            key={f}
            icono="imprimir"
            colorIcono="gris"
            titulo={FICHA_FORMATO[f].nombre}
            detalle={FICHA_FORMATO[f].detalle}
            valor={bajando === f ? "Generando…" : "Descargar"}
            onClick={() => void enBlanco(f)}
            data-blanco={f}
          />
        ))}
      </Lista>
      {errorBlanco ? (
        <p role="alert" className="px-4 text-subencabezado text-rojo-texto">
          {errorBlanco}
        </p>
      ) : null}
    </div>
  );
}
