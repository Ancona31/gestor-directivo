"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Aviso, Boton, Campo, FilaLista, Icono, Lista, Pantalla } from "@/componentes/ui";
import {
  LIMITES_IDENTIDAD,
  unidadImpresa,
  type Identidad as DatosIdentidad,
  type RanuraLogo,
} from "@/lib/dominio/identidad";
import { CandadoTitular } from "../../configuracion/_comun/candado";
import { useCambios } from "../_componentes/useCambios";
import { guardarIdentidadAccion, quitarLogoAccion } from "./acciones";
import { noSabemos } from "@/lib/navegacion/acciones";

interface Textos {
  instituciones: [string, string, string];
  unidad: string;
  delegacion: string;
  ciudad: string;
}

function textosDe(i: DatosIdentidad): Textos {
  return {
    instituciones: [i.instituciones[0] ?? "", i.instituciones[1] ?? "", i.instituciones[2] ?? ""],
    unidad: i.unidad ?? "",
    delegacion: i.delegacion ?? "",
    ciudad: i.ciudad ?? "",
  };
}

const igual = (a: Textos, b: Textos) => JSON.stringify(a) === JSON.stringify(b);

/**
 * «Identidad de la unidad» (Configuración, solo el jefe; 0390): lo que sale arriba en el censo
 * impreso y en los siete formatos. Renglones de la institución, nombre de la unidad como se
 * imprime, delegación y ciudad, y los logos (uno principal y, opcional, uno secundario). La
 * plataforma no trae ninguno: cada jefatura sube el suyo. Vista previa en vivo de la cabecera.
 *
 * Solo el jefe titular la cambia (1100). El suplente la ve en solo lectura, con el candado «Solo el
 * jefe titular» y sin botones que fallen; los catálogos de los formatos (si vienen) siguen suyos.
 */
export function Identidad({
  identidad,
  titular,
  catalogos,
}: {
  identidad: DatosIdentidad;
  /** El jefe titular (no su suplente): solo él cambia logos y membrete (1100). */
  titular: boolean;
  catalogos?: ReactNode;
}) {
  const router = useRouter();
  const { guardar, ocupado, avisos } = useCambios();
  const [guardados, setGuardados] = useState<Textos>(() => textosDe(identidad));
  const [t, setT] = useState<Textos>(() => textosDe(identidad));
  const [logos, setLogos] = useState({
    principal: identidad.logo,
    secundario: identidad.logoSecundario,
  });
  const [subiendo, setSubiendo] = useState<RanuraLogo | null>(null);
  const [errorLogo, setErrorLogo] = useState<string | null>(null);
  const [, iniciar] = useTransition();
  const archivo = useRef<HTMLInputElement>(null);
  const ranuraElegida = useRef<RanuraLogo>("principal");
  const cambiado = !igual(t, guardados);

  const guardarTextos = () => {
    const previos = guardados;
    guardar(
      () => guardarIdentidadAccion(t),
      (v) => {
        const nuevos = textosDe(v);
        setGuardados(nuevos);
        setT(nuevos);
        return {
          mensaje: "Identidad guardada. Sale así en el censo y en los formatos.",
          deshacer: async () => {
            const r = await guardarIdentidadAccion(previos).catch(noSabemos);
            if (r.ok) {
              setGuardados(previos);
              setT(previos);
            }
            return r;
          },
        };
      },
    );
  };

  const elegir = (ranura: RanuraLogo) => {
    ranuraElegida.current = ranura;
    setErrorLogo(null);
    archivo.current?.click();
  };

  const subir = async (f: File) => {
    const ranura = ranuraElegida.current;
    setSubiendo(ranura);
    setErrorLogo(null);
    try {
      const forma = new FormData();
      forma.set("ranura", ranura);
      forma.set("archivo", f);
      const r = await fetch("/api/identidad/logo", {
        method: "POST",
        body: forma,
        credentials: "same-origin",
      });
      if (!r.ok) {
        setErrorLogo((await r.text()).slice(0, 200) || "No se pudo subir el logo.");
        return;
      }
      const v = (await r.json()) as {
        logo: { ruta: string } | null;
        logoSecundario: { ruta: string } | null;
      };
      setLogos({ principal: v.logo, secundario: v.logoSecundario });
      iniciar(() => router.refresh());
    } catch {
      setErrorLogo("Revisa la conexión y vuelve a intentarlo.");
    } finally {
      setSubiendo(null);
    }
  };

  const quitar = (ranura: RanuraLogo) =>
    guardar(
      () => quitarLogoAccion(ranura),
      (v) => {
        setLogos({ principal: v.logo, secundario: v.logoSecundario });
        return {
          mensaje: ranura === "principal" ? "Se quitó el logo." : "Se quitó el segundo logo.",
        };
      },
    );

  const srcLogo = (ranura: RanuraLogo) => {
    const l = logos[ranura];
    return l
      ? `/api/identidad/logo?ranura=${ranura}&v=${encodeURIComponent(l.ruta.slice(-12))}`
      : null;
  };

  const vista: DatosIdentidad = {
    ...identidad,
    instituciones: t.instituciones.map((x) => x.trim()).filter(Boolean),
    unidad: t.unidad.trim() || null,
    delegacion: t.delegacion.trim() || null,
    ciudad: t.ciudad.trim() || null,
  };

  return (
    <Pantalla titulo="Identidad de la unidad" subtitulo="Censo impreso y formatos">
      <div className="flex flex-col gap-8 pb-8" data-identidad="">
        {avisos}
        <section aria-label="Vista previa de la cabecera" className="flex flex-col gap-2">
          <h2 className="mx-4 text-[0.75rem] font-semibold tracking-[0.04em] text-texto-secundario uppercase">
            Así sale en el papel
          </h2>
          <CabeceraPrevia
            identidad={vista}
            logo={srcLogo("principal")}
            logo2={srcLogo("secundario")}
          />
          <p className="mx-4 text-pie text-texto-secundario">
            Carta, tinta negra: en los formatos el logo sale en escala de grises (se genera al
            imprimir).
          </p>
        </section>

        {titular ? null : (
          <p
            className="mx-4 flex items-center gap-2 text-pie text-texto-secundario"
            data-identidad-solo-lectura=""
          >
            <CandadoTitular />
            Logo y membrete: los ves igual que en el papel; los cambia el jefe titular.
          </p>
        )}

        <Lista
          titulo="Logos"
          pie="PNG, JPG o SVG de hasta 1 MB. Argus lo guarda como PNG en un espacio privado del servicio; no hay enlaces públicos. La plataforma no trae ningún logo."
        >
          {(["principal", "secundario"] as const).map((ranura) => {
            const src = srcLogo(ranura);
            return (
              <FilaLista
                key={ranura}
                inicio={
                  <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-white ring-1 ring-separador">
                    {src ? (
                      // eslint-disable-next-line @next/next/no-img-element -- PNG privado servido por la app, sin optimizador
                      <img
                        src={src}
                        alt=""
                        className="size-11 object-contain"
                        data-logo-previa={ranura}
                      />
                    ) : (
                      <Icono nombre="sello" tamano={20} className="text-texto-terciario" />
                    )}
                  </span>
                }
                titulo={ranura === "principal" ? "Logo principal" : "Segundo logo (opcional)"}
                detalle={
                  src
                    ? "Cargado"
                    : ranura === "principal"
                      ? "Sin logo: el hueco queda vacío"
                      : "Sin segundo logo"
                }
                accesorio={titular ? undefined : <CandadoTitular />}
                extremo={
                  titular ? (
                    <span className="flex items-center gap-1.5">
                      {src ? (
                        <Boton
                          variante="plano"
                          tamano="compacto"
                          onClick={() => quitar(ranura)}
                          disabled={ocupado}
                        >
                          Quitar
                        </Boton>
                      ) : null}
                      <Boton
                        variante="tintado"
                        tamano="compacto"
                        onClick={() => elegir(ranura)}
                        cargando={subiendo === ranura}
                        data-subir-logo={ranura}
                      >
                        {src ? "Cambiar" : "Subir"}
                      </Boton>
                    </span>
                  ) : undefined
                }
              />
            );
          })}
        </Lista>
        <input
          ref={archivo}
          type="file"
          accept="image/png,image/jpeg,image/svg+xml"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          data-archivo-logo=""
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (f) void subir(f);
          }}
        />
        {errorLogo ? (
          <Aviso tono="error" titulo="No se subió el logo" anunciar="urgente">
            {errorLogo}
          </Aviso>
        ) : null}

        <section aria-label="Institución" className="flex flex-col gap-3 px-4">
          <h2 className="text-[0.75rem] font-semibold tracking-[0.04em] text-texto-secundario uppercase">
            Institución
          </h2>
          {[0, 1, 2].map((i) => (
            <Campo
              key={i}
              etiqueta={`Renglón ${i + 1}`}
              value={t.instituciones[i]}
              maxLength={LIMITES_IDENTIDAD.institucion}
              readOnly={!titular}
              placeholder={i === 0 ? "Nombre de la institución" : "Opcional"}
              onChange={(e) => {
                const v = e.currentTarget.value;
                setT((x) => {
                  const inst = [...x.instituciones] as Textos["instituciones"];
                  inst[i] = v;
                  return { ...x, instituciones: inst };
                });
              }}
            />
          ))}
        </section>

        <section aria-label="Unidad" className="flex flex-col gap-3 px-4">
          <h2 className="text-[0.75rem] font-semibold tracking-[0.04em] text-texto-secundario uppercase">
            Unidad
          </h2>
          <Campo
            etiqueta="Nombre de la unidad como se imprime"
            value={t.unidad}
            maxLength={LIMITES_IDENTIDAD.unidad}
            readOnly={!titular}
            placeholder={identidad.unidadRegistrada}
            ayuda={`Vacío: «${identidad.unidadRegistrada}», el nombre registrado.`}
            onChange={(e) => {
              const v = e.currentTarget.value;
              setT((x) => ({ ...x, unidad: v }));
            }}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Campo
              etiqueta="Delegación"
              value={t.delegacion}
              maxLength={LIMITES_IDENTIDAD.delegacion}
              readOnly={!titular}
              onChange={(e) => {
                const v = e.currentTarget.value;
                setT((x) => ({ ...x, delegacion: v }));
              }}
            />
            <Campo
              etiqueta="Ciudad"
              value={t.ciudad}
              maxLength={LIMITES_IDENTIDAD.ciudad}
              readOnly={!titular}
              ayuda="Sale en «Lugar y fecha» del consentimiento."
              onChange={(e) => {
                const v = e.currentTarget.value;
                setT((x) => ({ ...x, ciudad: v }));
              }}
            />
          </div>
        </section>

        <Lista
          titulo="Servicio"
          pie="El nombre del servicio se cambia en Configuración › Servicio."
        >
          {/* El nombre, abajo y entero: a 390 px no cabe como valor (se recortaba). */}
          <FilaLista titulo="Servicio" detalle={identidad.servicio} />
        </Lista>

        {titular ? (
          <div className="flex flex-wrap items-center justify-end gap-2 px-4">
            {cambiado ? (
              <Boton variante="plano" onClick={() => setT(guardados)} disabled={ocupado}>
                Descartar
              </Boton>
            ) : null}
            <Boton
              variante="relleno"
              ancho="movil"
              onClick={guardarTextos}
              disabled={!cambiado}
              cargando={ocupado}
              data-guardar-identidad=""
            >
              Guardar
            </Boton>
          </div>
        ) : null}

        {catalogos}
      </div>
    </Pantalla>
  );
}

/** La cabecera de los formatos, en pequeño (misma composición que la hoja). */
function CabeceraPrevia({
  identidad,
  logo,
  logo2,
}: {
  identidad: DatosIdentidad;
  logo: string | null;
  logo2: string | null;
}) {
  const inst = identidad.instituciones.join(" · ");
  return (
    <div className="mx-4 overflow-hidden rounded-[14px] bg-white p-4 text-black shadow-tarjeta ring-1 ring-separador">
      <div className="flex items-center gap-3 border-b-2 border-black pb-2">
        <div className="grid size-14 shrink-0 place-items-center">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- PNG privado servido por la app
            <img src={logo} alt="Logo" className="size-14 object-contain grayscale" />
          ) : (
            <span className="grid size-14 place-items-center border border-dashed border-black/50 text-center text-[8px] leading-tight text-black/60 uppercase">
              Sin logo
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          {inst ? (
            <p className="truncate text-[9px] font-semibold tracking-[0.06em] uppercase">{inst}</p>
          ) : null}
          <p className="truncate text-[15px] leading-tight font-bold">{unidadImpresa(identidad)}</p>
          <p className="truncate text-[12px]">{identidad.servicio}</p>
        </div>
        <div className="hidden shrink-0 text-right sm:block">
          <p className="text-[14px] leading-tight font-bold">Solicitud de servicios</p>
          <span className="mt-1 inline-block border-[1.5px] border-black px-1.5 text-[10px] font-bold tracking-wide">
            4-30-200
          </span>
        </div>
        {logo2 ? (
          // eslint-disable-next-line @next/next/no-img-element -- PNG privado servido por la app
          <img
            src={logo2}
            alt="Segundo logo"
            className="size-14 shrink-0 object-contain grayscale"
          />
        ) : null}
      </div>
      {identidad.delegacion || identidad.ciudad ? (
        <p className="mt-2 text-[11px] text-black/70">
          {[identidad.delegacion, identidad.ciudad].filter(Boolean).join(" · ")}
        </p>
      ) : null}
    </div>
  );
}
