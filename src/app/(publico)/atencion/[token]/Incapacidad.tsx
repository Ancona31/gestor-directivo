"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { HojaPorDireccion } from "@/componentes/atencion/HojaPorDireccion";
import { Boton, Campo, Icono, Selector } from "@/componentes/ui";
import {
  COMPROBANTE_VACIO,
  errorDelComprobante,
  LARGO_DETALLE,
  LARGO_EMPRESA,
  LO_FIJO,
  OPCIONES,
  renglones,
  type Comprobante,
  type DatosDelComprobante,
  type Opcion as OpcionDeIncapacidad,
  type TextoDeOpcion,
  type TipoDeComprobante,
} from "@/lib/dominio/atencion-incapacidad";
import type { InicioDelPaciente } from "@/lib/dominio/atencion-paciente";
import { Atras, Ayuda, enfocar, Final, Opcion, Titulo, useEnvio } from "./piezas";
import type { Pedir } from "./usePaciente";

export const QuePaso = ({
  alVolver,
  alElegir,
}: {
  alVolver: () => void;
  alElegir: (o: OpcionDeIncapacidad) => void;
}) => (
  <>
    <Atras alVolver={alVolver} />
    <Titulo>¿Qué pasó con su incapacidad?</Titulo>
    {OPCIONES.map((o) => (
      <Opcion key={o} {...LO_FIJO[o]} onClick={() => alElegir(o)} />
    ))}
  </>
);

/** Cada opción tiene su final: la indicación sola, o los datos y su comprobante. */
export function DeSuIncapacidad({
  opcion,
  inicio,
  pedir,
  alVolver,
  alVerTurno,
  alSacarTurno,
  sacando,
  aviso,
}: {
  opcion: OpcionDeIncapacidad;
  inicio: InicioDelPaciente;
  pedir: Pedir;
  alVolver: () => void;
  alVerTurno: () => void;
  alSacarTurno: () => void;
  sacando: boolean;
  aviso: ReactNode;
}) {
  const [corrige, setCorrige] = useState(false);
  const texto = inicio.textos[opcion];
  const conJefe = (
    <Final>
      <p className="px-2 text-center text-cuerpo text-texto-secundario">
        ¿Ya fue y no se resolvió?
      </p>
      {aviso}
      {inicio.turno ? (
        <Boton variante="gris" tamano="grande" ancho="completo" onClick={alVerTurno}>
          {`Ver mi turno: ${inicio.turno.numero}`}
        </Boton>
      ) : inicio.haySuTurno ? (
        <Boton
          variante="gris"
          tamano="grande"
          ancho="completo"
          cargando={sacando}
          onClick={alSacarTurno}
        >
          Sacar turno con el jefe
        </Boton>
      ) : (
        <p className="px-2 text-center text-cuerpo text-texto-secundario">{inicio.sinTurno}</p>
      )}
    </Final>
  );

  if (opcion === "pago")
    return (
      <>
        <Atras alVolver={alVolver} />
        <Titulo>{LO_FIJO.pago.titulo}</Titulo>
        <Indicaciones titulo="Vaya a" texto={{ ...texto, mas: "" }} />
        <div className="flex flex-col gap-3">
          {renglones(texto.mas).map((r) => (
            <p key={r} className="text-titulo-3 font-normal">
              {r}
            </p>
          ))}
        </div>
        {conJefe}
      </>
    );

  const suyo = inicio.comprobantes.find((c) => c.tipo === opcion);
  if (!suyo || corrige)
    return (
      <Datos
        tipo={opcion}
        suyo={suyo}
        inicio={inicio}
        pedir={pedir}
        alVolver={suyo ? () => setCorrige(false) : alVolver}
        alGuardar={() => {
          setCorrige(false);
          window.scrollTo(0, 0);
        }}
      />
    );
  return (
    <>
      <Atras alVolver={alVolver} />
      <Titulo>Su comprobante está listo</Titulo>
      <Indicaciones titulo="Vaya con" texto={texto} />
      <HojaPorDireccion key={JSON.stringify(suyo)} token={suyo.token} />
      <div>
        <Boton variante="plano" ancho="completo" onClick={() => setCorrige(true)}>
          Corregir mis datos
        </Boton>
        <p className="px-2 text-center text-cuerpo text-texto-secundario">
          Siempre lo encuentra aquí, en la pantalla de inicio.
        </p>
      </div>
      {conJefe}
    </>
  );
}

/** A dónde o con quién ir, y qué llevar. */
function Indicaciones({ titulo, texto: t }: { titulo: string; texto: TextoDeOpcion }) {
  const lleva = renglones(t.lleva);
  const cosa = (texto: string, obligatorio = false) => (
    <li key={texto} className="flex min-h-14 items-center gap-3 px-4 py-2.5 text-titulo-3">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-acento-suave text-acento">
        <Icono nombre="documento" tamano={16} />
      </span>
      <span className="min-w-0 font-medium">
        {texto}
        {obligatorio ? (
          <em className="block text-subencabezado font-semibold text-rojo-texto not-italic">
            Obligatorio
          </em>
        ) : null}
      </span>
    </li>
  );
  return (
    <>
      <section className="flex flex-col gap-2">
        <h2 className="px-1 text-encabezado font-semibold">{titulo}</h2>
        <div className="esquina-continua flex items-center gap-3 rounded-grupo bg-acento-suave px-4 py-3.5">
          <Icono nombre="persona" tamano={24} className="shrink-0 text-acento" />
          <p className="min-w-0 text-titulo-3 font-semibold">
            {t.donde}
            {t.mas ? (
              <small className="block text-subencabezado font-normal whitespace-pre-line text-texto-secundario">
                {t.mas}
              </small>
            ) : null}
          </p>
        </div>
      </section>
      {t.obligatorio || lleva.length ? (
        <section className="flex flex-col gap-2">
          <h2 className="px-1 text-encabezado font-semibold">Lleve</h2>
          <ul className="esquina-continua divide-y divide-separador rounded-grupo bg-superficie">
            {t.obligatorio ? cosa(t.obligatorio, true) : null}
            {lleva.map((x) => cosa(x))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

function Datos({
  tipo,
  suyo,
  inicio,
  pedir,
  alVolver,
  alGuardar,
}: {
  tipo: TipoDeComprobante;
  /** El que ya hizo: se corrige. */
  suyo: Comprobante | undefined;
  inicio: InicioDelPaciente;
  pedir: Pedir;
  alVolver: () => void;
  alGuardar: () => void;
}) {
  const [datos, setDatos] = useState<DatosDelComprobante>(() => {
    const { medico, ...lo } = suyo ?? COMPROBANTE_VACIO;
    // Si su médico ya no está en el servicio, lo vuelve a elegir.
    return { ...lo, medico: inicio.medicos.some((m) => m.id === medico) ? medico : "" };
  });
  const [mal, setMal] = useState<ReturnType<typeof errorDelComprobante>>(null);
  const { enviando, enviar, aviso } = useEnvio(pedir);
  const texto = inicio.textos[tipo];
  const llevar = texto.obligatorio || renglones(texto.lleva)[0];

  function hacer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const falta = errorDelComprobante(tipo, datos);
    setMal(falta);
    if (falta) return enfocar(e.currentTarget, falta.campo);
    void enviar({ que: "comprobante", tipo, datos }, alGuardar);
  }
  const campo = (c: keyof DatosDelComprobante) => ({
    name: c,
    value: datos[c],
    error: mal?.campo === c ? mal.texto : undefined,
    onChange: (e: { currentTarget: { value: string } }) => {
      setDatos({ ...datos, [c]: e.currentTarget.value });
      if (mal?.campo === c) setMal(null);
    },
    autoComplete: "off",
  });

  return (
    <form className="flex flex-1 flex-col gap-5" noValidate onSubmit={hacer}>
      <Atras alVolver={alVolver} />
      <div>
        <Titulo>{LO_FIJO[tipo].titulo}</Titulo>
        <Ayuda>Con estos datos sale el comprobante para su médico.</Ayuda>
      </div>
      <Selector
        etiqueta="Su médico tratante"
        marcador="Elija"
        opciones={inicio.medicos.map((m) => ({ valor: m.id, etiqueta: m.nombre }))}
        {...campo("medico")}
      />
      {tipo === "dias" ? (
        <fieldset>
          <legend className="px-1 pb-1.5 text-subencabezado font-semibold text-texto-secundario">
            ¿Qué días le faltan?
          </legend>
          <div className="grid grid-cols-2 gap-3">
            <Campo etiqueta="Del día" type="date" {...campo("de")} />
            <Campo etiqueta="Al día" type="date" {...campo("a")} />
          </div>
        </fieldset>
      ) : null}
      {tipo === "error" ? (
        <Campo
          variante="area"
          etiqueta="¿Qué está mal y cómo debe decir?"
          placeholder="La fecha de inicio dice 3 de marzo y debe decir 5 de marzo"
          rows={4}
          maxLength={LARGO_DETALLE}
          {...campo("detalle")}
        />
      ) : null}
      {tipo === "st2" ? null : (
        <Campo
          etiqueta="Razón social de su empresa"
          maxLength={LARGO_EMPRESA}
          {...campo("empresa")}
        />
      )}
      {llevar ? (
        <section className="esquina-continua flex gap-3 rounded-grupo bg-acento-suave p-4">
          <Icono
            nombre={texto.obligatorio ? "atencion" : "documento"}
            tamano={24}
            className="shrink-0 text-acento"
          />
          <p className="min-w-0 text-cuerpo">
            <b className="block font-semibold">
              {texto.obligatorio ? "Es obligatorio llevar" : "Va a tener que llevar"}
            </b>
            {llevar}
          </p>
        </section>
      ) : null}
      {aviso}
      <Final>
        <Boton type="submit" tamano="grande" ancho="completo" cargando={enviando}>
          {suyo ? "Guardar" : "Hacer mi comprobante"}
        </Boton>
      </Final>
    </form>
  );
}
