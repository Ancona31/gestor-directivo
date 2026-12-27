"use client";

import { useId, useState, type ReactNode } from "react";
import { Alerta, Boton, Campo, clases, Hoja, Icono, Insignia, useVisto } from "@/componentes/ui";
import type { Choque } from "@/lib/dominio/guardado";
import {
  contratoParaGuardar,
  contratoTrasRechazo,
  contratoVivo,
  dejarEnContrato,
  dejarEnEmpresa,
  diaSiguiente,
  empresaAlDia,
  empresaTrasRechazo,
  errorDeContrato,
  errorDeProveedor,
  ETIQUETA_ESTADO,
  fechaCorta,
  fechaLarga,
  formaDeContrato,
  formaDeEmpresa,
  formatoPesos,
  leerPesos,
  NOTA_EXTENSION_MAX,
  plural,
  resumenEmpresa,
  vistoDeContrato,
  vistoDeEmpresa,
  type ContratoDeEmpresa,
  type DatosContrato,
  type DatosProveedor,
  type ExtensionContrato,
  type FichaEmpresa,
  type FilaEmpresa,
  type VistoContrato,
  type VistoEmpresa,
} from "@/lib/material/contratos";
import { apartarChoque, esViejo, type ConChoque } from "@/lib/material/guardado";
import { loQueSeManda } from "@/lib/material/repetir";
import { versionDeLoVisto } from "@/lib/material/tras-rechazo";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { useCambios } from "../../../jefatura/_componentes/useCambios";
import type { CargaExcel } from "@/lib/material/cotejo";
import {
  activarContrato,
  activarEmpresa,
  anotarExtension,
  anularExtension,
  guardarContrato,
  guardarEmpresa,
  leerFichaEmpresa,
} from "./acciones";
import { useAlMomento } from "../_comun/useAlMomento";
import { BarraInferior } from "../sistemas/piezas";
import { DiscrepanciasResueltas, discrepanciasDe } from "./DiscrepanciasResueltas";
import { PersonasConAcceso } from "./PersonasConAcceso";
import {
  Apartado,
  BotonIcono,
  ConfirmarAjuste,
  FilaAjuste,
  FormContrato,
  Grupo,
  type Consecuencia,
} from "./piezas";
import type { ContratoParaExcel } from "./SubirExcel";
import { TarjetaDeChoque } from "./TarjetaDeChoque";
import { useDosValores } from "./useDosValores";

const SIN_CONEXION = () => ({
  ok: false as const,
  error: "No hubo conexión. Vuelve a intentarlo.",
});

export interface ContratoParaGrupos {
  id: string;
  version: number;
  anio: number;
  desde: string;
  hasta: string;
}

/**
 * Se guardaron los datos: su aviso es el de la ficha, como los del contrato, para que solo quede el del
 * último guardado. Aquí no deja otro.
 */
export function avisarDatosGuardados(
  f: FichaEmpresa,
  alCambiar: (f: FichaEmpresa, mensaje?: string) => void,
): null {
  alCambiar(f, "Datos del proveedor guardados.");
  return null;
}

/**
 * La ficha de un proveedor (maqueta material-configuracion.html): nombre, su contrato vigente
 * abierto y los anteriores plegados, cada uno con su vigencia, partida, extensión y los grupos
 * que trae; «Agregar contrato»; contacto; y qué personas entran a su página.
 */
export function FichaDeEmpresa({
  ficha,
  resumen,
  empresas = [],
  hoy,
  aviso,
  alCambiar: alCambiarFicha,
  alAbrirGrupo,
  alAgregarContrato,
  alAgregarGrupos,
  alSubirExcel,
}: {
  ficha: FichaEmpresa;
  resumen: FilaEmpresa | null;
  /** Las del servicio: para decir a cuál está ligada hoy una cuenta. */
  empresas?: readonly FilaEmpresa[];
  hoy: string;
  aviso?: ReactNode;
  alCambiar: (f: FichaEmpresa, mensaje?: string) => void;
  alAbrirGrupo: (id: string) => void;
  alAgregarContrato: () => void;
  alAgregarGrupos: (c: ContratoParaGrupos) => void;
  alSubirExcel: (c: ContratoParaExcel) => void;
}) {
  const { guardar, ocupado, avisos, limpiar } = useCambios();
  const [datos, setDatos] = useState<DatosProveedor>(() => formaDeEmpresa(ficha));
  const { visto, clave, trasChoque, guardado } = useVisto(ficha.id, vistoDeEmpresa(ficha));
  const [choque, setChoque] = useState<Choque | null>(null);
  const [mostrarError, setMostrarError] = useState(false);
  const original = formaDeEmpresa(visto);
  const sucio = JSON.stringify(datos) !== JSON.stringify(original);
  const error = errorDeProveedor(datos);
  const anteriores = ficha.contratos.filter(
    (c) => c.estado === "anterior" || c.estado === "desactivado",
  );
  const vivos = ficha.contratos.filter(
    (c) => c.estado !== "anterior" && c.estado !== "desactivado",
  );
  const [ajustar, setAjustar] = useState(false);
  const cambiosEmpresa = useCambios();
  // Junto a qué se guardó por última vez: ahí sale el aviso. Lo que viene de otra pantalla, arriba.
  const [donde, setDonde] = useState<string>("arriba");
  const avisoEn = (lugar: string) => (donde === lugar ? (aviso ?? null) : null);
  // Con algo escrito sin guardar (p. ej. tras cerrar la tarjeta de choque) ya no se dice «guardados».
  const avisoDatos = sucio ? null : avisoEn("datos");
  const vivo = ficha.contratos.find(contratoVivo);

  const enPantalla = useAlMomento({ datos, visto });

  /** Una ficha más nueva (se cambió un contrato, una persona…): lo escrito sin guardar se queda. */
  function alCambiar(f: FichaEmpresa, mensaje?: string, lugar = "arriba") {
    const alDia = empresaAlDia(
      enPantalla.current.datos,
      enPantalla.current.visto,
      vistoDeEmpresa(f),
    );
    setDatos(alDia.datos);
    guardado(alDia.visto);
    // Se guardó otra cosa: su aviso no se queda detrás de un error de antes.
    if (mensaje) {
      limpiar();
      setDonde(lugar);
    }
    alCambiarFicha(f, mensaje);
  }
  /** Tras «Dejar lo de ahora» o un rechazo: la ficha como quedó. Si no se pudo leer, sigue la que hay (null). */
  function releer(poner = (f: FichaEmpresa) => alCambiar(f)): Promise<FichaEmpresa | null> {
    return leerFichaEmpresa(ficha.id)
      .catch(siFallaLaAccion(SIN_CONEXION))
      .then((r) => {
        if (!r.ok) return null;
        poner(r.valor);
        return r.valor;
      });
  }
  /** Otra persona lo cambió y no se sabe qué (protección apagada): se enseña, y volver a guardar es otro guardado. */
  function alDiaTrasRechazo() {
    guardado(visto);
    void releer((f) => {
      const ahora = enPantalla.current;
      const queda = empresaTrasRechazo(ahora.datos, ahora.visto, vistoDeEmpresa(f), datos);
      setDatos(queda.datos);
      guardado(queda.visto);
      alCambiarFicha(f);
    });
  }

  const dosValores = useDosValores("activo", cambiosEmpresa, () => releer());
  function activarla() {
    setAjustar(false);
    dosValores.poner(
      ficha,
      !ficha.activo,
      (g) =>
        activarEmpresa(ficha.id, !ficha.activo, ficha.version, g).catch(
          siFallaLaAccion(SIN_CONEXION),
        ),
      (f) => {
        alCambiar(f, f.activo ? "Proveedor reactivado." : "Proveedor desactivado.", "ajuste");
        return null;
      },
    );
  }

  function guardarDatos(desde = visto, tras: Choque | null = null) {
    if (error) {
      setMostrarError(true);
      return;
    }
    const version = versionDeLoVisto<VistoEmpresa>(desde, vistoDeEmpresa(ficha), ficha.version);
    guardar<ConChoque<FichaEmpresa>>(
      () =>
        guardarEmpresa(ficha.id, datos, version, {
          visto: desde,
          clave: clave(loQueSeManda(datos, desde, tras)),
        })
          .catch(siFallaLaAccion(SIN_CONEXION))
          .then((r) => {
            if (esViejo(r)) alDiaTrasRechazo();
            return apartarChoque(r);
          }),
      (r) => {
        setChoque(r.choque);
        if (r.choque) return null;
        setMostrarError(false);
        setDatos(formaDeEmpresa(r.valor));
        guardado(vistoDeEmpresa(r.valor));
        setDonde("datos");
        return avisarDatosGuardados(r.valor, alCambiarFicha);
      },
      (ok) => {
        if (!ok) setChoque(null);
      },
    );
  }
  function dejarLoDeAhora() {
    if (!choque) return;
    setDatos(dejarEnEmpresa(datos, trasChoque(choque), choque));
    setChoque(null);
    void releer();
  }

  const campo = (etiqueta: string, clave: keyof DatosProveedor, tipo: "text" | "tel" | "email") => (
    <label className="flex min-h-[3.25rem] items-center gap-3 px-4 py-1.5 [&+&]:border-t [&+&]:border-separador">
      <span className="w-24 shrink-0 text-cuerpo text-texto">{etiqueta}</span>
      <input
        type={tipo}
        value={datos[clave]}
        onChange={(e) => setDatos({ ...datos, [clave]: e.currentTarget.value })}
        maxLength={clave === "telefono" ? 40 : 120}
        autoComplete="off"
        placeholder="Opcional"
        className="min-h-11 min-w-0 flex-1 rounded-[10px] bg-relleno-suave px-3 text-cuerpo text-texto outline-none placeholder:text-texto-terciario focus-visible:outline-3 focus-visible:outline-foco"
      />
    </label>
  );

  return (
    <div className="flex flex-col gap-1 pb-6">
      <Grupo className="px-4 pt-3 pb-3.5">
        <label className="sr-only" htmlFor={`nombre-${ficha.id}`}>
          Nombre del proveedor
        </label>
        <input
          id={`nombre-${ficha.id}`}
          value={datos.nombre}
          onChange={(e) => setDatos({ ...datos, nombre: e.currentTarget.value })}
          maxLength={120}
          autoComplete="off"
          title="Nombre del proveedor"
          aria-invalid={mostrarError && error ? true : undefined}
          className="-mx-2 min-h-11 w-[calc(100%+1rem)] rounded-[10px] bg-transparent px-2 py-1 text-titulo-2 font-bold text-texto outline-none focus-visible:bg-relleno-suave focus-visible:outline-3 focus-visible:outline-foco [@media(hover:hover)]:hover:bg-relleno-suave"
        />
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-subencabezado text-texto-secundario">
          {ficha.activo ? (
            <span>{resumen ? resumenEmpresa(resumen) : "Sin contrato"}</span>
          ) : (
            <Insignia tono="gris">Desactivado</Insignia>
          )}
        </p>
      </Grupo>

      {avisoEn("arriba") ? <div className="pt-2.5">{avisoEn("arriba")}</div> : null}
      <Apartado>Contratos</Apartado>
      {vivos.length === 0 ? (
        <Grupo>
          <p className="px-4 py-5 text-center text-subencabezado text-texto-secundario">
            Sin contrato todavía
          </p>
        </Grupo>
      ) : (
        <div className="flex flex-col gap-2.5">
          {vivos.map((c, i) => (
            <TarjetaContrato
              key={c.id}
              c={c}
              empresaId={ficha.id}
              abiertoDeInicio={c.estado !== "proximo" || i === 0}
              hoy={hoy}
              alReleer={() => releer()}
              aviso={avisoEn(c.id)}
              cargas={(ficha.cargas ?? []).filter((x) => x.contratoId === c.id)}
              alCambiar={(f, m) => alCambiar(f, m, c.id)}
              alAbrirGrupo={alAbrirGrupo}
              alSubirExcel={() =>
                alSubirExcel({ id: c.id, version: c.version, numero: c.numero, anio: c.anio })
              }
              alAgregarGrupos={() =>
                alAgregarGrupos({
                  id: c.id,
                  version: c.version,
                  anio: c.anio,
                  desde: c.desde,
                  hasta: c.hasta,
                })
              }
            />
          ))}
        </div>
      )}
      {anteriores.length ? (
        <>
          <Apartado>Anteriores</Apartado>
          <div className="flex flex-col gap-2.5">
            {anteriores.map((c) => (
              <TarjetaContrato
                key={c.id}
                c={c}
                empresaId={ficha.id}
                abiertoDeInicio={vivos.length === 0 && c === anteriores[0]}
                hoy={hoy}
                alReleer={() => releer()}
                aviso={avisoEn(c.id)}
                cargas={(ficha.cargas ?? []).filter((x) => x.contratoId === c.id)}
                alCambiar={(f, m) => alCambiar(f, m, c.id)}
                alAbrirGrupo={alAbrirGrupo}
                alSubirExcel={() =>
                  alSubirExcel({ id: c.id, version: c.version, numero: c.numero, anio: c.anio })
                }
                alAgregarGrupos={() =>
                  alAgregarGrupos({
                    id: c.id,
                    version: c.version,
                    anio: c.anio,
                    desde: c.desde,
                    hasta: c.hasta,
                  })
                }
              />
            ))}
          </div>
        </>
      ) : null}
      {ficha.activo ? (
        <div className="pt-3">
          <Boton
            variante="tintado"
            tamano="grande"
            ancho="completo"
            icono="mas"
            onClick={alAgregarContrato}
          >
            Agregar contrato
          </Boton>
        </div>
      ) : null}

      <Apartado>Contacto</Apartado>
      <Grupo>
        {campo("Persona", "contacto", "text")}
        {campo("Teléfono", "telefono", "tel")}
        {campo("Correo", "correo", "email")}
      </Grupo>
      {mostrarError && error ? (
        <p className="px-4 pt-1.5 text-pie font-semibold text-rojo-texto" role="alert">
          {error}
        </p>
      ) : null}
      {sucio ? (
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          <span className="mr-auto inline-flex items-center gap-1.5 text-pie text-texto-secundario">
            <Icono nombre="info" tamano={14} grosor={2.4} />
            Cambios sin guardar
          </span>
          <Boton variante="gris" onClick={() => setDatos(original)} disabled={ocupado}>
            Deshacer
          </Boton>
          <Boton
            variante="primario"
            onClick={() => guardarDatos()}
            cargando={ocupado}
            textoCargando="Guardando…"
          >
            Guardar
          </Boton>
        </div>
      ) : null}

      {(avisos ?? avisoDatos) ? <div className="pt-2">{avisos ?? avisoDatos}</div> : null}

      <TarjetaDeChoque
        choque={choque}
        mio={{ ...datos }}
        visto={{ ...visto }}
        descripcion={ficha.nombre}
        guardando={ocupado}
        alCerrar={() => setChoque(null)}
        alDejar={dejarLoDeAhora}
        alPoner={() => choque && guardarDatos(trasChoque(choque), choque)}
      />

      <PersonasConAcceso
        ficha={ficha}
        empresas={empresas}
        alCambiar={alCambiar}
        alReleer={() => void releer()}
      />

      <div className="pt-4">
        <Grupo>
          <FilaAjuste
            texto={ficha.activo ? "Desactivar proveedor" : "Reactivar proveedor"}
            destructiva={ficha.activo}
            alTocar={() => setAjustar(true)}
            deshabilitada={cambiosEmpresa.ocupado}
          />
        </Grupo>
        <p className="px-4 pt-1.5 text-pie text-texto-secundario">Nada se borra.</p>
        {(cambiosEmpresa.avisos ?? avisoEn("ajuste")) ? (
          <div className="pt-2">{cambiosEmpresa.avisos ?? avisoEn("ajuste")}</div>
        ) : null}
      </div>
      <ConfirmarAjuste
        abierto={ajustar}
        titulo={ficha.activo ? "¿Desactivar proveedor?" : "¿Reactivar proveedor?"}
        accion={ficha.activo ? "Desactivar" : "Reactivar"}
        destructiva={ficha.activo}
        ocupado={cambiosEmpresa.ocupado}
        bloqueo={
          ficha.activo && vivo
            ? `Primero desactiva su contrato ${vivo.anio} (${ETIQUETA_ESTADO[vivo.estado].texto.toLowerCase()}).`
            : undefined
        }
        consecuencias={
          ficha.activo
            ? [
                {
                  icono: "edificio",
                  color: "gris",
                  titulo: "No se le agregan contratos",
                  detalle: "Queda al final de la lista.",
                },
                {
                  icono: "reloj",
                  color: "azul",
                  titulo: "Sus contratos se quedan",
                  detalle: "Con sus precios, en la historia.",
                },
                {
                  icono: "personas",
                  color: "indigo",
                  titulo: "Sus cuentas siguen en Acceso",
                },
              ]
            : [
                {
                  icono: "edificio",
                  color: "verde",
                  titulo: "Vuelve a recibir contratos",
                },
              ]
        }
        alConfirmar={activarla}
        alCerrar={() => setAjustar(false)}
      />
      {dosValores.tarjeta}
    </div>
  );
}

function TarjetaContrato({
  c,
  empresaId,
  abiertoDeInicio,
  hoy,
  aviso,
  cargas,
  alCambiar,
  alReleer,
  alAbrirGrupo,
  alAgregarGrupos,
  alSubirExcel,
}: {
  c: ContratoDeEmpresa;
  empresaId: string;
  abiertoDeInicio: boolean;
  hoy: string;
  /** Lo último que se guardó de este contrato. */
  aviso: ReactNode;
  cargas: CargaExcel[];
  alCambiar: (f: FichaEmpresa, mensaje?: string) => void;
  /** Volver a leer la ficha (alguien más la cambió). */
  alReleer: () => Promise<FichaEmpresa | null>;
  alAbrirGrupo: (id: string) => void;
  alAgregarGrupos: () => void;
  alSubirExcel: () => void;
}) {
  const id = useId();
  const [abierto, setAbierto] = useState(abiertoDeInicio);
  const [verDiscrepancias, setVerDiscrepancias] = useState(false);
  const resueltas = discrepanciasDe(cargas);
  const [editando, setEditando] = useState(false);
  const [extension, setExtension] = useState(false);
  const [quitar, setQuitar] = useState<ExtensionContrato | null>(null);
  const [ajustar, setAjustar] = useState(false);
  const { guardar, ocupado, avisos } = useCambios();
  const etiqueta = ETIQUETA_ESTADO[c.estado];
  const desactivado = c.desactivadoEn !== null;
  const claves = c.grupos.reduce((n, g) => n + g.claves, 0);

  const dosValores = useDosValores("activo", { guardar, ocupado }, alReleer);
  function activarlo() {
    setAjustar(false);
    dosValores.poner(
      { id: c.id, nombre: `Contrato ${c.anio} · ${c.numero}` },
      desactivado,
      (g) =>
        activarContrato(c.id, empresaId, desactivado, c.version, g).catch(
          siFallaLaAccion(SIN_CONEXION),
        ),
      (f) => {
        alCambiar(f, desactivado ? "Contrato reactivado." : "Contrato desactivado.");
        return null;
      },
    );
  }

  const consecuencias: Consecuencia[] = desactivado
    ? [
        {
          icono: "intercambio",
          color: "verde",
          titulo: `Vuelve a traer ${plural(claves, "clave", "claves")}`,
          detalle: "En su vigencia, si nadie las tomó mientras.",
        },
      ]
    : [
        {
          icono: "intercambio",
          color: "naranja",
          titulo:
            c.estado === "proximo"
              ? `Nunca empieza: ${plural(claves, "clave queda", "claves quedan")} sin él`
              : `${plural(claves, "clave queda", "claves quedan")} sin él desde hoy`,
          detalle: "Te avisamos cuáles cambian de proveedor.",
        },
        {
          icono: "reloj",
          color: "azul",
          titulo: "Lo de antes no cambia",
          detalle: "Precios y cirugías antes de hoy siguen con él.",
        },
        {
          icono: "deshacer",
          color: "gris",
          titulo: "Se puede reactivar",
          detalle: "Nada se borra.",
        },
      ];

  function anular(x: ExtensionContrato) {
    setQuitar(null);
    guardar(
      () => anularExtension(x.id, empresaId, x.version).catch(siFallaLaAccion(SIN_CONEXION)),
      (f) => {
        alCambiar(f);
        return { mensaje: "Extensión quitada." };
      },
    );
  }

  return (
    <>
      {aviso}
      <Grupo>
        <button
          type="button"
          aria-expanded={abierto}
          aria-controls={`${id}-cuerpo`}
          onClick={() => setAbierto((v) => !v)}
          className="flex min-h-[3.75rem] w-full items-center gap-3 px-4 py-2 text-left focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/60"
        >
          <Icono nombre="documento" tamano={20} grosor={2.1} className="shrink-0 text-acento" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-cuerpo font-semibold text-texto">Contrato {c.anio}</span>
            <span className="truncate text-pie text-texto-secundario">{c.numero}</span>
          </span>
          <Insignia tono={etiqueta.tono} className="shrink-0">
            {etiqueta.texto}
          </Insignia>
          <Icono
            nombre="chevron-derecha"
            tamano={16}
            grosor={2.6}
            className={clases(
              "shrink-0 text-texto-cuaternario transition-transform duration-(--duracion-media) ease-resorte motion-reduce:transition-none",
              abierto && "rotate-90",
            )}
          />
        </button>
        <div id={`${id}-cuerpo`} hidden={!abierto}>
          <div className="relative grid grid-cols-2 border-t border-separador">
            <div className="flex min-w-0 flex-col gap-0.5 px-4 py-3">
              <span className="text-pie text-texto-secundario">Vigencia</span>
              <span className="text-subencabezado font-semibold text-texto">
                {fechaCorta(c.desde)} – {fechaCorta(c.hasta)}
              </span>
            </div>
            <div className="flex min-w-0 flex-col gap-0.5 border-l border-separador py-3 pr-12 pl-4">
              <span className="text-pie text-texto-secundario">Partida</span>
              <span
                className={clases(
                  "text-subencabezado [overflow-wrap:anywhere]",
                  c.partida ? "font-semibold text-texto" : "text-texto-secundario",
                )}
              >
                {c.partida ?? "Sin partida"}
              </span>
            </div>
            {c.montoMinimo !== null || c.montoMaximo !== null ? (
              <div className="col-span-2 flex flex-wrap gap-x-4 border-t border-separador px-4 py-2 text-pie text-texto-secundario">
                {c.montoMinimo !== null ? <span>Mínimo {formatoPesos(c.montoMinimo)}</span> : null}
                {c.montoMaximo !== null ? <span>Máximo {formatoPesos(c.montoMaximo)}</span> : null}
              </div>
            ) : null}
            {desactivado ? null : (
              <div className="absolute top-1 right-1">
                <BotonIcono
                  icono="lapiz"
                  etiqueta={`Editar datos del contrato ${c.numero}`}
                  ayuda="Editar número, vigencia, partida y montos"
                  alTocar={() => setEditando(true)}
                />
              </div>
            )}
          </div>

          {desactivado && c.desactivadoEn ? (
            <p className="border-t border-separador px-4 py-2.5 text-subencabezado text-texto-secundario">
              Desactivado desde el {fechaLarga(c.desactivadoEn)}
            </p>
          ) : null}

          {c.estado === "extension" && c.extensionDesde ? (
            <div className="px-3 pb-1">
              <div className="flex flex-wrap items-center gap-3 rounded-[14px] bg-naranja-suave px-3.5 py-3">
                <Icono
                  nombre="reloj"
                  tamano={18}
                  grosor={2.3}
                  className="shrink-0 text-naranja-texto"
                />
                <span className="min-w-[12rem] flex-1 text-subencabezado">
                  <b className="text-texto">En extensión desde el {fechaLarga(c.extensionDesde)}</b>
                  <br />
                  <span className="text-texto-secundario">
                    Mismo proveedor y mismos precios. Pedir material nunca se bloquea.
                  </span>
                </span>
                <Boton variante="gris" onClick={() => setExtension(true)}>
                  Anotar extensión
                </Boton>
              </div>
            </div>
          ) : null}

          {c.juntadas ? (
            <p
              className="border-t border-separador px-4 py-2.5 text-subencabezado text-texto-secundario"
              data-juntadas={c.juntadas}
            >
              <b className="text-texto">Conviene volver a subir su Excel.</b>{" "}
              {c.juntadas === 1
                ? "Trae una clave con varias terminaciones y se guardó"
                : `Trae ${c.juntadas} claves con varias terminaciones y cada una se guardó`}{" "}
              en un solo renglón. Al subirlo quedan separadas, cada una con su precio; lo pedido no
              cambia.
            </p>
          ) : null}

          {c.extensiones.length ? (
            <>
              <Encabezado izquierda="Extensiones anotadas" />
              <ul role="list" className="flex list-none flex-col pl-0">
                {c.extensiones.map((x) => (
                  <li
                    key={x.id}
                    className="flex min-h-[3.25rem] items-center gap-2 border-t border-separador pr-1 pl-4"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-subencabezado font-semibold text-texto">
                        Desde {fechaCorta(x.desde)}
                      </span>
                      {x.nota ? (
                        <span className="text-pie text-texto-secundario [overflow-wrap:anywhere]">
                          {x.nota}
                        </span>
                      ) : null}
                    </span>
                    <span className="text-subencabezado text-texto tabular-nums">
                      {x.monto !== null ? formatoPesos(x.monto) : "—"}
                    </span>
                    <BotonIcono
                      icono="cruz"
                      tono="neutro"
                      etiqueta={`Quitar la extensión desde ${fechaCorta(x.desde)}`}
                      ayuda="Quitar esta extensión (se anotó por error)"
                      alTocar={() => setQuitar(x)}
                      deshabilitado={ocupado}
                    />
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          <Encabezado izquierda="Qué trae" derecha={plural(c.grupos.length, "grupo", "grupos")} />
          {c.grupos.length === 0 ? (
            <p className="border-t border-separador px-4 py-3 text-subencabezado text-texto-secundario">
              Todavía no trae ningún grupo
            </p>
          ) : (
            <ul role="list" className="flex list-none flex-col pl-0">
              {c.grupos.map((g) => (
                <li key={g.id} className="border-t border-separador">
                  <button
                    type="button"
                    onClick={() => alAbrirGrupo(g.id)}
                    className="flex min-h-[3.25rem] w-full items-center gap-2 py-2 pr-3 pl-4 text-left focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/60"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-subencabezado font-semibold text-texto [overflow-wrap:anywhere]">
                        {g.nombre}
                      </span>
                      <span className="text-pie text-texto-secundario">
                        {plural(g.claves, "clave", "claves")}
                        {g.sinPrecio ? (
                          <span className="text-naranja-texto"> · {g.sinPrecio} sin precio</span>
                        ) : null}
                        {g.pasaEn ? ` · pasó a otro proveedor el ${fechaCorta(g.pasaEn)}` : ""}
                      </span>
                    </span>
                    <Icono
                      nombre="chevron-derecha"
                      tamano={15}
                      grosor={2.6}
                      className="shrink-0 text-texto-cuaternario"
                    />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {desactivado ? null : (
            <div className="grid grid-cols-1 gap-2 border-t border-separador p-3 sm:grid-cols-2">
              <Boton
                variante="tintado"
                icono="subir"
                ancho="completo"
                onClick={alSubirExcel}
                title="La app lee grupos, claves y precios, y los compara con el catálogo nacional"
              >
                Subir su Excel
              </Boton>
              <Boton variante="gris" icono="mas" ancho="completo" onClick={alAgregarGrupos}>
                Agregar grupos a mano
              </Boton>
            </div>
          )}
          {cargas.length ? (
            <button
              type="button"
              onClick={() => setVerDiscrepancias(true)}
              className="flex min-h-[3.25rem] w-full items-center gap-2 border-t border-separador py-2 pr-3 pl-4 text-left focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/60"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-subencabezado font-semibold text-texto">
                  Discrepancias resueltas: {resueltas}
                </span>
                <span className="text-pie text-texto-secundario">
                  Registro de respaldo: qué se decidió, quién y cuándo
                </span>
              </span>
              <Icono
                nombre="chevron-derecha"
                tamano={15}
                grosor={2.6}
                className="shrink-0 text-texto-cuaternario"
              />
            </button>
          ) : null}
          <FilaAjuste
            texto={desactivado ? "Reactivar contrato" : "Desactivar contrato"}
            destructiva={!desactivado}
            alTocar={() => setAjustar(true)}
            deshabilitada={ocupado}
          />
        </div>
        <ConfirmarAjuste
          abierto={ajustar}
          titulo={
            desactivado ? `¿Reactivar el contrato ${c.anio}?` : `¿Desactivar el contrato ${c.anio}?`
          }
          accion={desactivado ? "Reactivar" : "Desactivar"}
          destructiva={!desactivado}
          ocupado={ocupado}
          consecuencias={consecuencias}
          alConfirmar={activarlo}
          alCerrar={() => setAjustar(false)}
        />
        {dosValores.tarjeta}

        <DiscrepanciasResueltas
          abierto={verDiscrepancias}
          numero={c.numero}
          anio={c.anio}
          cargas={cargas}
          empresaId={empresaId}
          alCerrar={() => setVerDiscrepancias(false)}
          alCambiar={(f, m) => {
            setVerDiscrepancias(false);
            alCambiar(f, m);
          }}
        />
        <EditarContrato
          abierto={editando}
          c={c}
          empresaId={empresaId}
          alReleer={alReleer}
          alCerrar={() => setEditando(false)}
          alGuardado={(f) => {
            setEditando(false);
            alCambiar(f, "Contrato guardado.");
          }}
        />
        <AnotarExtension
          abierto={extension}
          c={c}
          empresaId={empresaId}
          hoy={hoy}
          alCerrar={() => setExtension(false)}
          alGuardado={(f) => {
            setExtension(false);
            alCambiar(f, "Extensión anotada.");
          }}
        />
        <Alerta
          abierto={quitar !== null}
          alCerrar={() => setQuitar(null)}
          titulo="¿Quitar esta extensión?"
          mensaje="Queda en el registro como anulada. La vigencia del contrato no cambia."
          acciones={[
            { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setQuitar(null) },
            { etiqueta: "Quitar", estilo: "destructiva", alElegir: () => quitar && anular(quitar) },
          ]}
        />
      </Grupo>
      {/* Fuera de la tarjeta para que se vea aunque lo tocado (una extensión) quede lejos del final. */}
      {avisos ? <BarraInferior arriba={avisos} /> : null}
    </>
  );
}

function Encabezado({ izquierda, derecha }: { izquierda: string; derecha?: string }) {
  return (
    <div className="flex items-center gap-2 px-4 pt-3 pb-1.5 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
      <span className="flex-1">{izquierda}</span>
      {derecha ? <span>{derecha}</span> : null}
    </div>
  );
}

function EditarContrato({
  abierto,
  c,
  empresaId,
  alReleer,
  alCerrar,
  alGuardado,
}: {
  abierto: boolean;
  c: ContratoDeEmpresa;
  empresaId: string;
  alReleer: () => Promise<FichaEmpresa | null>;
  alCerrar: () => void;
  alGuardado: (f: FichaEmpresa) => void;
}) {
  const [datos, setDatos] = useState<DatosContrato>(() => formaDeContrato(vistoDeContrato(c)));
  // El contrato como estaba al abrir la hoja, aunque la ficha se vuelva a leer.
  const { visto, clave, trasChoque, guardado } = useVisto(
    abierto ? c.id : null,
    vistoDeContrato(c),
  );
  const enPantalla = useAlMomento({ datos, visto });
  const [choque, setChoque] = useState<Choque | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { guardar, ocupado, avisos } = useCambios();
  const [abiertoAntes, setAbiertoAntes] = useState(abierto);
  if (abierto !== abiertoAntes) {
    setAbiertoAntes(abierto);
    if (abierto) {
      setDatos(formaDeContrato(vistoDeContrato(c)));
      setError(null);
      setChoque(null);
    }
  }
  /** Como en la ficha: el formulario enseña lo que cambió otra persona, y volver a guardar es otro guardado. */
  function alDiaTrasRechazo() {
    guardado(visto);
    void alReleer().then((f) => {
      const ahora = f?.contratos.find((x) => x.id === c.id);
      if (!ahora) return;
      const hoy = enPantalla.current;
      const queda = contratoTrasRechazo(hoy.datos, hoy.visto, vistoDeContrato(ahora), datos);
      setDatos(queda.datos);
      guardado(queda.visto);
    });
  }
  function guardarlo(desde = visto, tras: Choque | null = null) {
    const e = errorDeContrato(datos);
    if (e) {
      setError(e);
      return;
    }
    setError(null);
    const version = versionDeLoVisto<VistoContrato>(desde, vistoDeContrato(c), c.version);
    guardar<ConChoque<FichaEmpresa>>(
      () =>
        guardarContrato(c.id, empresaId, datos, version, {
          visto: desde,
          clave: clave(loQueSeManda(datos, desde, tras)),
        })
          .catch(siFallaLaAccion(SIN_CONEXION))
          .then((r) => {
            if (esViejo(r)) alDiaTrasRechazo();
            return apartarChoque(r);
          }),
      (r) => {
        setChoque(r.choque);
        if (r.choque) return null;
        guardado(desde);
        alGuardado(r.valor);
        return null;
      },
      (ok) => {
        if (!ok) setChoque(null);
      },
    );
  }
  function dejarLoDeAhora() {
    if (!choque) return;
    const ahora = trasChoque(choque);
    const quedan = dejarEnContrato(datos, ahora, choque);
    setDatos(quedan);
    setChoque(null);
    void alReleer();
    // Sin nada más escrito, no queda qué guardar.
    if (JSON.stringify(quedan) === JSON.stringify(formaDeContrato(ahora))) alCerrar();
  }
  return (
    <Hoja
      abierto={abierto}
      alCerrar={alCerrar}
      titulo="Datos del contrato"
      accionIzquierda={
        <Boton variante="plano" onClick={alCerrar}>
          Cancelar
        </Boton>
      }
      accionDerecha={
        <Boton
          variante="plano"
          onClick={() => guardarlo()}
          cargando={ocupado}
          className="font-semibold"
        >
          Guardar
        </Boton>
      }
    >
      <div className="flex flex-col gap-3">
        <FormContrato datos={datos} alCambiar={setDatos} error={error} conMontos />
        <p className="text-pie text-texto-secundario">
          Con la vigencia la app sabe a quién le toca cada clave en cada fecha. Los montos se usan
          para comparar lo gastado (Administrativo).
        </p>
        {avisos}
      </div>
      <TarjetaDeChoque
        choque={choque}
        mio={{ ...(errorDeContrato(datos) ? {} : contratoParaGuardar(datos)) }}
        visto={{ ...visto }}
        descripcion={`Contrato ${c.numero}`}
        guardando={ocupado}
        alCerrar={() => setChoque(null)}
        alDejar={dejarLoDeAhora}
        alPoner={() => choque && guardarlo(trasChoque(choque), choque)}
      />
    </Hoja>
  );
}

function AnotarExtension({
  abierto,
  c,
  empresaId,
  hoy,
  alCerrar,
  alGuardado,
}: {
  abierto: boolean;
  c: ContratoDeEmpresa;
  empresaId: string;
  hoy: string;
  alCerrar: () => void;
  alGuardado: (f: FichaEmpresa) => void;
}) {
  const propuesta = () => (c.hasta < hoy ? diaSiguiente(c.hasta) : hoy);
  const [desde, setDesde] = useState(propuesta);
  const [monto, setMonto] = useState("");
  const [nota, setNota] = useState("");
  // Repetirla por mala señal lleva la misma clave: el dinero no se suma dos veces.
  const { clave, guardado } = useVisto(abierto ? c.id : null, {});
  const [error, setError] = useState<string | null>(null);
  const { guardar, ocupado, avisos } = useCambios();
  const [abiertoAntes, setAbiertoAntes] = useState(abierto);
  if (abierto !== abiertoAntes) {
    setAbiertoAntes(abierto);
    if (abierto) {
      setDesde(propuesta());
      setMonto("");
      setNota("");
      setError(null);
    }
  }
  function anotar() {
    const m = leerPesos(monto);
    if (!desde) return setError("Pon desde cuándo.");
    if (!m.ok || (m.valor !== null && m.valor <= 0))
      return setError("El dinero autorizado no es válido.");
    setError(null);
    guardar<FichaEmpresa>(
      () =>
        anotarExtension(
          c.id,
          empresaId,
          desde,
          m.valor,
          nota,
          clave({ desde, monto: m.valor, nota }),
        )
          .catch(siFallaLaAccion(SIN_CONEXION))
          .then((r) => {
            // Sí se había anotado y alguien la quitó: volver a tocar «Anotar» ya es otra.
            const d = apartarChoque(r);
            if (esViejo(r) || (d.ok && d.valor.choque)) guardado({});
            return r;
          }),
      (f) => {
        guardado({});
        alGuardado(f);
        return null;
      },
    );
  }
  return (
    <Hoja
      abierto={abierto}
      alCerrar={alCerrar}
      titulo="Anotar extensión"
      tamano="chico"
      accionIzquierda={
        <Boton variante="plano" onClick={alCerrar}>
          Cancelar
        </Boton>
      }
      accionDerecha={
        <Boton variante="plano" onClick={anotar} cargando={ocupado} className="font-semibold">
          Anotar
        </Boton>
      }
    >
      <div className="flex flex-col gap-3">
        <Campo
          etiqueta="Desde"
          type="date"
          value={desde}
          onChange={(e) => setDesde(e.currentTarget.value)}
        />
        <Campo
          etiqueta="Dinero autorizado (sin IVA)"
          inputMode="decimal"
          value={monto}
          onChange={(e) => setMonto(e.currentTarget.value)}
          placeholder="p. ej. 400,000.00"
          autoComplete="off"
        />
        <Campo
          etiqueta="Nota"
          value={nota}
          onChange={(e) => setNota(e.currentTarget.value)}
          maxLength={NOTA_EXTENSION_MAX}
          placeholder="Opcional"
          autoComplete="off"
        />
        <p className="text-pie text-texto-secundario">Se suma al máximo del contrato.</p>
        {error ? (
          <p className="text-pie font-semibold text-rojo-texto" role="alert">
            {error}
          </p>
        ) : null}
        {avisos}
      </div>
    </Hoja>
  );
}
