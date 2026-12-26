"use client";

import { useEffect, useState } from "react";
import { Boton, ChoqueDeGuardado, FilaLista, Lista, useVisto } from "@/componentes/ui";
import { juntarTextos, type Choque, type QuienCambio } from "@/lib/dominio/guardado";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";

type Caso = "cama" | "alergias" | "vigilar" | "egreso" | "deshacer";

const LUNA: QuienCambio = {
  nombre: "Ana Luna Ficticia",
  tipo: "residente",
  grado: "R3",
  tu: false,
};
const RIOS: QuienCambio = {
  nombre: "Beto Ríos Ficticio",
  tipo: "medico_base",
  grado: null,
  tu: false,
};
const haceMin = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
const cambio = (dato: string, ahora: unknown, tipo: "cambio" | "confirmar" = "cambio"): Choque => ({
  tipo,
  datos: [{ dato, ahora, por: LUNA, en: haceMin(2) }],
});

const VIGILAR_AHORA = "Sangrado en el apósito";
const VIGILAR_MIO = "Fiebre en la noche, avisar si pasa de 38";

/** Los casos de la tarjeta de choque, y la prueba de que lo visto no cambia aunque la pantalla se refresque. */
export function Guardados() {
  const [caso, setCaso] = useState<Caso | null>(null);
  const [choque, setChoque] = useState<Choque | null>(null);
  const [quedo, setQuedo] = useState("");
  const [enFicha, setEnFicha] = useState("");
  const abrir = (c: Caso, x: Choque) => {
    setCaso(c);
    setChoque(x);
  };
  const cerrar = () => setChoque(null);
  const guardar = (texto: string) => {
    setQuedo(texto);
    cerrar();
  };
  const comun = {
    choque,
    alCerrar: cerrar,
    descripcion: "Paciente de ejemplo",
    zona: ZONA_HORARIA,
  };

  return (
    <div className="flex flex-col gap-8 pb-10">
      <Lista titulo="Abrir la tarjeta">
        <FilaLista
          titulo="El mismo dato"
          detalle="La cama"
          onClick={() => {
            setEnFicha("214");
            abrir("cama", cambio("cama", "208"));
          }}
        />
        <FilaLista
          titulo="«Sin alergias» cuando ya hay una"
          onClick={() => abrir("alergias", cambio("alergias", ["Penicilina"], "confirmar"))}
        />
        <FilaLista
          titulo="Un texto"
          detalle="Se puede juntar"
          onClick={() => abrir("vigilar", cambio("texto", VIGILAR_AHORA))}
        />
        <FilaLista
          titulo="El paciente egresó"
          onClick={() =>
            abrir("egreso", {
              tipo: "egresado",
              egreso: { tipo: "alta", por: RIOS, en: haceMin(1) },
            })
          }
        />
        <FilaLista
          titulo="Deshacer tarde"
          onClick={() => abrir("deshacer", cambio("cama", "209"))}
        />
      </Lista>
      <p className="px-4 text-subencabezado text-texto-secundario" data-prueba="quedo">
        {quedo ? `Quedó: ${quedo}` : "Nada guardado"}
      </p>
      <p className="px-4 text-subencabezado text-texto-secundario" data-prueba="en-ficha">
        {enFicha ? `En la ficha, sin guardar: ${enFicha}` : "Nada escrito en la ficha"}
      </p>
      <VistoCongelado />

      {caso === "cama" ? (
        <ChoqueDeGuardado
          {...comun}
          modo="elegir"
          titulo="La cama ya cambió"
          tuyo={enFicha}
          alAbrir="Al abrir decía 201"
          textoDejar="Dejar 208"
          textoPoner={`Poner ${enFicha}`}
          alPoner={() => {
            setEnFicha("");
            guardar("214");
          }}
          alDejar={() => {
            setEnFicha("");
            cerrar();
          }}
        />
      ) : caso === "alergias" ? (
        <ChoqueDeGuardado
          {...comun}
          modo="elegir"
          titulo="Ya tiene una alergia anotada"
          tuyo="Sin alergias conocidas"
          textoDejar="Dejar Penicilina"
          textoPoner="Quitar Penicilina"
          alPoner={() => guardar("Sin alergias conocidas")}
        />
      ) : caso === "vigilar" ? (
        <ChoqueDeGuardado
          {...comun}
          descripcion="Qué vigilar · Paciente de ejemplo"
          modo="elegir"
          titulo="Alguien más ya lo escribió"
          tuyo={VIGILAR_MIO}
          textoDejar="Dejar solo el de ahora"
          textoPoner="Poner solo el mío"
          alPoner={() => guardar(VIGILAR_MIO)}
          alJuntar={() => guardar(juntarTextos(VIGILAR_AHORA, VIGILAR_MIO))}
        />
      ) : caso === "egreso" ? (
        <ChoqueDeGuardado {...comun} modo="egreso" tuyo={VIGILAR_MIO} />
      ) : caso === "deshacer" ? (
        <ChoqueDeGuardado
          {...comun}
          descripcion="Cama · Paciente de ejemplo"
          modo="deshacer"
          tuyo="208"
          cuandoTuyo="Lo pusiste a las 10:40"
        />
      ) : null}
    </div>
  );
}

/** El «en vivo» cambia la cama cada segundo; con la hoja abierta, lo visto se queda como estaba al abrir. */
function VistoCongelado() {
  const [cama, setCama] = useState(201);
  const [abierta, setAbierta] = useState(false);
  const { visto, clave } = useVisto(abierta ? "ejemplo" : null, { cama });
  const [claves, setClaves] = useState<string[]>([]);
  useEffect(() => {
    const t = setInterval(() => setCama((c) => c + 1), 300);
    return () => clearInterval(t);
  }, []);
  return (
    <section className="flex flex-col gap-3 px-4" aria-label="Lo visto al abrir">
      <p className="text-subencabezado text-texto tabular-nums">
        En vivo: <span data-prueba="en-vivo">{cama}</span> · Visto:{" "}
        <span data-prueba="visto">{abierta ? visto.cama : "cerrada"}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Boton variante="gris" onClick={() => setAbierta((a) => !a)}>
          {abierta ? "Cerrar la hoja" : "Abrir la hoja"}
        </Boton>
        <Boton
          variante="gris"
          onClick={() => setClaves([clave({ cama: 5 }), clave({ cama: 5 }), clave({ cama: 6 })])}
        >
          Pedir claves
        </Boton>
      </div>
      <p className="text-pie text-texto-secundario" data-prueba="claves">
        {claves.length
          ? `Repetir usa ${claves[0] === claves[1] ? "la misma" : "otra"}; cambiar el dato usa ${claves[1] === claves[2] ? "la misma" : "otra"}`
          : "Sin claves"}
      </p>
    </section>
  );
}
