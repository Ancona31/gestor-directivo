"use client";

import { useMemo, useState } from "react";
import {
  AlertaEnLinea,
  BloqueRiesgo,
  BotonPie,
  CampoEmbudo,
  CasillasConNinguna,
  EmbudoGuiado,
  EstadoResumen,
  FichaResumen,
  FilaResumen,
  GrupoOpcionesEmbudo,
  GrupoResumen,
  OpcionEmbudo,
  Pantalla,
  PendientesResumen,
  SegmentosCampo,
  TarjetaEleccion,
  TarjetaNota,
  TecladoNumerico,
  avanzarFlujo,
  editarDesdeResumen,
  iniciarFlujo,
  irAlResumen,
  marcarPaso,
  posicionEnFlujo,
  retrocederFlujo,
  valorDeTexto,
  type DefinicionFlujo,
  type EstadoFlujo,
} from "@/componentes/ui";

/**
 * Galería del embudo guiado (datos ficticios, sin servidor). Cada pieza se ve sola y, abajo, un
 * embudo de cuatro preguntas usa el cromo completo: avance al tocar, "Pregunta N de M · Faltan
 * K", "Ir al resumen", "Después", resumen editable con un solo confirmar.
 */
interface Datos {
  vía: string | null;
  cronicas: string[] | null;
  hb: number | null;
  nombre: string;
}
const blanco: Datos = { vía: null, cronicas: null, hb: null, nombre: "" };
const DEF: DefinicionFlujo<Datos> = {
  pasos: () => ["via", "nombre", "cronicas", "hb", "resumen"],
  dependencias: {},
};

export function Demostracion() {
  const [abierto, setAbierto] = useState(false);
  const [tarjeta, setTarjeta] = useState(false);
  const [d, setD] = useState<Datos>(blanco);
  const [f, setF] = useState<EstadoFlujo>(() => iniciarFlujo("via"));
  const [dir, setDir] = useState<1 | -1 | 0>(0);
  const [kp, setKp] = useState("");
  const [listo, setListo] = useState(false);
  const [suelto, setSuelto] = useState({
    cronicas: null as string[] | null,
    kp: "9.4",
    campo: "1M19",
  });
  const pos = posicionEnFlujo(DEF, d, f);

  const responder = (cambio: Partial<Datos>, marca: "hecho" | "despues" = "hecho") => {
    const nd = { ...d, ...cambio };
    setD(nd);
    setDir(1);
    const nf = avanzarFlujo(DEF, nd, marcarPaso(f, f.actual, marca));
    setF(nf);
    setKp(nf.actual === "hb" && nd.hb !== null ? String(nd.hb) : "");
  };
  const tocar = (cambio: Partial<Datos>) => {
    setD((x) => ({ ...x, ...cambio }));
    window.setTimeout(() => responder(cambio), 170);
  };

  const pantalla = useMemo(() => {
    switch (f.actual) {
      case "via":
        return {
          pregunta: "¿Por dónde llega?",
          contenido: (
            <GrupoOpcionesEmbudo etiqueta="Vía">
              <OpcionEmbudo
                titulo="Urgencias"
                descripcion="Toca y avanza sola"
                icono="ambulancia"
                color="rojo"
                seleccionada={d.vía === "Urgencias"}
                onClick={() => tocar({ vía: "Urgencias" })}
              />
              <OpcionEmbudo
                titulo="Consulta externa"
                descripcion="Opción con etiqueta"
                icono="calendario"
                color="turquesa"
                etiqueta="Sugerido"
                seleccionada={d.vía === "Consulta externa"}
                onClick={() => tocar({ vía: "Consulta externa" })}
              />
            </GrupoOpcionesEmbudo>
          ),
        };
      case "nombre":
        return {
          pregunta: "¿Cómo se llama?",
          contenido: (
            <CampoEmbudo
              etiqueta="Nombre"
              enfocar
              valor={d.nombre}
              alCambiar={(v) => setD((x) => ({ ...x, nombre: v }))}
              tono={d.nombre.length >= 3 ? "ok" : null}
              pista={d.nombre.length >= 3 ? "Nombre completo." : "Al menos 3 letras."}
              placeholder="Paciente Prueba"
            />
          ),
          pie: (
            <BotonPie disabled={d.nombre.trim().length < 3} onClick={() => responder({})}>
              Continuar
            </BotonPie>
          ),
        };
      case "cronicas":
        return {
          pregunta: "¿Tiene enfermedades crónicas?",
          contenido: (
            <CasillasConNinguna
              ninguna={{ titulo: "No, ninguna" }}
              encabezado="Sí: marca las que tenga"
              opciones={[
                { valor: "hta", titulo: "Hipertensión" },
                { valor: "dm", titulo: "Diabetes" },
              ]}
              valor={d.cronicas}
              alElegirNinguna={() => tocar({ cronicas: [] })}
              alCambiar={(v) => setD((x) => ({ ...x, cronicas: v }))}
            />
          ),
          pie: (
            <>
              <BotonPie
                variante="despues"
                icono="reloj"
                onClick={() => responder({ cronicas: null }, "despues")}
              >
                Después
              </BotonPie>
              <BotonPie disabled={!d.cronicas?.length} onClick={() => responder({})}>
                Listo
              </BotonPie>
            </>
          ),
        };
      case "hb":
        return {
          pregunta: "Hemoglobina",
          contenido: (
            <TecladoNumerico
              etiqueta="Hemoglobina"
              valor={kp}
              alCambiar={setKp}
              unidad="g/dL"
              decimales={1}
              esperarAlBajar
              juzgar={(v) =>
                v < 10 ? { fuera: true, texto: "Menor de 10 g/dL · quedará en rojo" } : null
              }
              alEnter={() => valorDeTexto(kp) !== null && responder({ hb: valorDeTexto(kp) })}
            />
          ),
          pie: (
            <BotonPie
              disabled={valorDeTexto(kp) === null}
              onClick={() => responder({ hb: valorDeTexto(kp) })}
            >
              Siguiente
            </BotonPie>
          ),
        };
      default:
        return {
          pregunta: "Revisa y confirma",
          contenido: (
            <div className="flex flex-col">
              <FichaResumen titulo={d.nombre || "Sin nombre"} linea="Datos ficticios" />
              <EstadoResumen
                color="amarillo"
                titulo="Entrará como: Recién ingresado"
                detalle="Le falta protocolo."
              />
              <GrupoResumen titulo="Capturado">
                {(["via", "nombre", "cronicas", "hb"] as const).map((k) => (
                  <FilaResumen
                    key={k}
                    clave={{ via: "Vía", nombre: "Nombre", cronicas: "Crónicas", hb: "Hb" }[k]}
                    valor={
                      k === "via"
                        ? (d.vía ?? "—")
                        : k === "nombre"
                          ? d.nombre || "—"
                          : k === "cronicas"
                            ? d.cronicas === null
                              ? "—"
                              : d.cronicas.length
                                ? d.cronicas.join(", ")
                                : "Ninguna"
                            : d.hb === null
                              ? "—"
                              : `${d.hb} g/dL`
                    }
                    tono={k === "hb" && d.hb !== null && d.hb < 10 ? "rojo" : undefined}
                    etiqueta={
                      k === "cronicas" && d.cronicas === null
                        ? "pendiente"
                        : k === "nombre" && !d.nombre
                          ? "obligatorio"
                          : null
                    }
                    onClick={() => {
                      setDir(1);
                      setF(editarDesdeResumen(DEF, d, f, k));
                    }}
                  />
                ))}
              </GrupoResumen>
              <PendientesResumen
                pendientes={
                  d.cronicas === null
                    ? [{ texto: "Preguntar enfermedades crónicas", icono: "documento" }]
                    : []
                }
              />
            </div>
          ),
          pie: (
            <BotonPie
              icono="cheque"
              onClick={() => {
                setAbierto(false);
                setListo(true);
              }}
            >
              Confirmar
            </BotonPie>
          ),
        };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, d, kp]);

  return (
    <Pantalla
      titulo="Embudo guiado"
      subtitulo="El de la maqueta aprobada de ingreso. Datos ficticios."
      volver={{ href: "/muestra", etiqueta: "Galería" }}
    >
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6 pb-16">
        <section className="flex flex-col gap-2.5">
          <h2 className="text-titulo-3">Embudo completo</h2>
          <p className="text-subencabezado text-texto-secundario">
            Teléfono: pantalla completa que entra de lado. Escritorio: tarjeta de 520 px sobre el
            velo. Atrás, ✕ (guarda borrador), «Pregunta N de M · Faltan K», «Ir al resumen» y la
            línea de lo ya resuelto.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <BotonPie
              onClick={() => {
                setD(blanco);
                setF(iniciarFlujo("via"));
                setDir(0);
                setListo(false);
                setAbierto(true);
              }}
            >
              Abrir embudo de muestra
            </BotonPie>
            <BotonPie variante="plano" onClick={() => setTarjeta(true)}>
              Tarjeta del botón +
            </BotonPie>
          </div>
          {listo ? (
            <TarjetaNota icono="cheque" color="verde" titulo="Confirmado">
              Así termina: un solo confirmar.
            </TarjetaNota>
          ) : null}
        </section>
        <section className="flex flex-col gap-2.5">
          <h2 className="text-titulo-3">Opción grande, casillas con «Ninguna»</h2>
          <OpcionEmbudo
            titulo="Tomar foto de la cartilla"
            descripcion="tamano alta"
            icono="camara"
            color="indigo"
            tamano="alta"
          />
          <OpcionEmbudo titulo="Derecho" letra="D" />
          <CasillasConNinguna
            ninguna={{ titulo: "Sin alergias conocidas" }}
            encabezado="Sí: marca a qué"
            opciones={[
              { valor: "p", titulo: "Penicilina" },
              { valor: "l", titulo: "Látex" },
            ]}
            valor={suelto.cronicas}
            alElegirNinguna={() => setSuelto((x) => ({ ...x, cronicas: [] }))}
            alCambiar={(v) => setSuelto((x) => ({ ...x, cronicas: v }))}
          />
        </section>
        <section className="flex flex-col gap-2.5">
          <h2 className="text-titulo-3">Campo con validación en vivo</h2>
          <CampoEmbudo
            etiqueta="Agregado"
            etiquetaVisible
            valor={suelto.campo}
            monoespaciado
            mayusculas
            limpiar={(v) => v.toUpperCase().slice(0, 8)}
            alCambiar={(v) => setSuelto((x) => ({ ...x, campo: v }))}
            pista="Se valida por partes mientras se escribe."
            debajo={
              <SegmentosCampo
                segmentos={[
                  { texto: "1 a 6", estado: "ok" },
                  { texto: "M o F", estado: "ok" },
                  { texto: "Año", estado: "" },
                  { texto: "OR · ES · PE", estado: "" },
                ]}
              />
            }
          />
        </section>
        <section className="flex flex-col gap-2.5">
          <h2 className="text-titulo-3">Teclado numérico grande</h2>
          <p className="text-subencabezado text-texto-secundario">
            Teclas de 56 px; acepta el teclado físico. El «menor que» espera 650 ms antes de avisar.
          </p>
          <TecladoNumerico
            etiqueta="Hemoglobina"
            valor={suelto.kp}
            alCambiar={(v) => setSuelto((x) => ({ ...x, kp: v }))}
            unidad="g/dL"
            decimales={1}
            esperarAlBajar
            juzgar={(v) =>
              v < 10 ? { fuera: true, texto: "Menor de 10 g/dL · quedará en rojo" } : null
            }
          />
        </section>
        <section className="flex flex-col gap-2.5">
          <h2 className="text-titulo-3">Rojo solo para el riesgo real</h2>
          <BloqueRiesgo
            titulo="Glucosa mayor de 200"
            subtitulo="No operable por ahora"
            detalle="214 mg/dL. No bloquea el ingreso; el semáforo queda en rojo."
          />
          <div className="flex gap-3">
            <AlertaEnLinea tipo="alergia">Alergia: Penicilina</AlertaEnLinea>
            <AlertaEnLinea tipo="anticoagulante">Enoxaparina</AlertaEnLinea>
          </div>
        </section>
      </div>
      <TarjetaEleccion
        abierto={tarjeta}
        alCerrar={() => setTarjeta(false)}
        titulo="Ingresar paciente"
        subtitulo="¿Por dónde llega?"
        opciones={[
          {
            valor: "u",
            titulo: "Urgencias",
            descripcion: "Lesión quirúrgica, complicación o antibiótico IV",
            icono: "ambulancia",
            color: "rojo",
          },
          {
            valor: "p",
            titulo: "Posquirúrgico",
            descripcion: "Viene de cirugía, urgente o programada",
            icono: "tijeras",
            color: "morado",
          },
          {
            valor: "o",
            titulo: "De otro servicio",
            descripcion: "Ya internado; también a cargo de ortopedia",
            icono: "edificio",
            color: "indigo",
          },
          {
            valor: "c",
            titulo: "Consulta externa",
            descripcion: "Programado; conserva a su médico",
            icono: "calendario",
            color: "turquesa",
          },
        ]}
        alElegir={() => setTarjeta(false)}
      />
      <EmbudoGuiado
        abierto={abierto}
        titulo="Embudo de muestra"
        paso={f.actual}
        direccion={dir}
        seccion="Muestra"
        pregunta={pantalla.pregunta}
        pie={pantalla.pie}
        posicion={pos}
        resuelto={
          <>
            <b className="font-semibold text-texto">Muestra</b> · datos ficticios
          </>
        }
        alIrAlResumen={
          d.nombre.trim().length >= 3 && f.actual !== "resumen" && f.actual !== "nombre"
            ? () => {
                setDir(1);
                setF(irAlResumen(DEF, d, f));
              }
            : undefined
        }
        alAtras={() => {
          const r = retrocederFlujo(DEF, d, f);
          if (!r) setAbierto(false);
          else {
            setDir(-1);
            setF(r);
          }
        }}
        alCerrar={() => setAbierto(false)}
      >
        {pantalla.contenido}
      </EmbudoGuiado>
    </Pantalla>
  );
}
