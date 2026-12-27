"use client";

import { useRef, useState } from "react";
import { useChoque } from "@/componentes/quirofano/useChoque";
import { Aviso, FilaLista, Lista, Stepper } from "@/componentes/ui";
import { congelar } from "@/lib/dominio/guardado";
import { textosDeVigencia, type VigenciasVistas } from "@/lib/dominio/quirofano/choque-servicio";
import { fechaDiaMes } from "@/lib/dominio/quirofano/dia";
import { NOMBRE_PUNTO, venceEl, type VigenciasMeses } from "@/lib/dominio/quirofano/vigencias";
import { toquesEnFila } from "@/lib/dominio/quirofano/toques-en-fila";
import { SIN_SABER_SI_SE_GUARDO } from "@/lib/dominio/quirofano/sin-respuesta";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { guardarVigenciasExterna } from "@/lib/servidor/quirofano/solicitud-externa";

type Valores = VigenciasMeses & { espera: number };

const meses = (n: number) => `${n} ${n === 1 ? "mes" : "meses"}`;
const dias = (n: number) => `${n} ${n === 1 ? "día hábil" : "días hábiles"}`;

/**
 * Vigencias del protocolo de consulta externa (maqueta `quirofano-servicio.html`, «Vigencias»):
 * cuánto vale cada estudio desde su fecha y el semáforo de espera. Solo la jefatura y su suplente
 * las cambian (cada toque se guarda); los médicos las ven. Piso no cambia aquí (30 días).
 */
export function Vigencias({
  inicial,
  puedeEditar,
  prolongada,
  hoy,
  zona,
}: {
  inicial: Valores;
  puedeEditar: boolean;
  prolongada: number;
  hoy: string;
  zona?: string;
}) {
  const [v, setV] = useState<Valores>(inicial);
  const [estado, setEstado] = useState<{ tono: "exito" | "error"; texto: string } | null>(null);

  const { guardar, tarjeta } = useChoque(zona);
  const [enFila] = useState(toquesEnFila);
  const toques = useRef(0);

  function cambiar(clave: keyof Valores, valor: number) {
    const anterior = v[clave];
    const nuevo = { ...v, [clave]: valor };
    setV(nuevo);
    const toque = ++toques.current;
    void enFila(clave, async () => {
      setEstado(null);
      const r = await guardar({
        envio: ["vigencias", nuevo],
        visto: congelar<VigenciasVistas>({ [clave]: anterior }),
        lanzar: (visto, clave) =>
          guardarVigenciasExterna(nuevo, null, { visto, clave }).catch(
            siFallaLaAccion<Awaited<ReturnType<typeof guardarVigenciasExterna>>>(() => ({
              ok: false,
              error: SIN_SABER_SI_SE_GUARDO,
            })),
          ),
        textos: (c, visto) => textosDeVigencia(c, valor, visto),
      });
      if (r.ok) {
        // Las demás, como quedaron: otra persona pudo cambiarlas.
        if (toque === toques.current) setV(r.valor);
        setEstado({ tono: "exito", texto: "Guardado." });
      } else if (r.choque && r.choque.tipo !== "egresado") {
        const [{ ahora }] = r.choque.datos;
        setV((x) => ({ ...x, [clave]: typeof ahora === "number" ? ahora : anterior }));
      } else {
        setV((x) => ({ ...x, [clave]: anterior }));
        setEstado({ tono: "error", texto: r.error });
      }
      return r.ok;
    });
  }

  const paso = (clave: keyof Valores, min: number, max: number, formato: (n: number) => string) =>
    puedeEditar ? (
      <Stepper
        etiqueta={clave === "espera" ? "Semáforo de espera" : NOMBRE_PUNTO[clave]}
        valor={v[clave]}
        minimo={min}
        maximo={max}
        formato={formato}
        alCambiar={(n) => cambiar(clave, n)}
      />
    ) : (
      <span className="text-cuerpo text-texto-secundario tabular-nums">{formato(v[clave])}</span>
    );

  return (
    <div className="flex flex-col gap-7 pb-10" data-vigencias="">
      {!puedeEditar ? (
        <Aviso tono="info" titulo="Solo la jefatura y su suplente las cambian">
          Tú las ves para saber hasta cuándo vale cada estudio.
        </Aviso>
      ) : null}
      <Lista
        titulo="Consulta externa · desde la fecha de cada estudio"
        pie={`Son más largas que en piso porque son pacientes programados, no hospitalizados. Por ejemplo, una valoración preanestésica de hoy vale hasta el ${fechaDiaMes(venceEl(hoy, v.vpa))} de ${venceEl(hoy, v.vpa).slice(0, 4)}.`}
      >
        <FilaLista titulo="Valoración preoperatoria" accesorio={paso("vpo", 1, 12, meses)} />
        <FilaLista titulo="Valoración preanestésica" accesorio={paso("vpa", 1, 12, meses)} />
        <FilaLista titulo="Laboratorios" accesorio={paso("laboratorios", 1, 12, meses)} />
      </Lista>
      <Lista titulo="Piso">
        <FilaLista
          titulo="Laboratorios"
          detalle="Pacientes hospitalizados; no cambia aquí"
          valor="30 días"
        />
      </Lista>
      <Lista titulo="Incapacidad">
        <FilaLista
          titulo="Prolongada"
          detalle="La calcula la app, sea riesgo de trabajo o enfermedad general; el médico no la marca"
          valor={`Más de ${prolongada} días`}
        />
      </Lista>
      <Lista
        titulo="Espera en consulta externa"
        pie="Días hábiles desde que el médico la mandó, mientras no tenga fecha. Se pone naranja y luego rojo al acercarse."
      >
        <FilaLista titulo="Semáforo de espera" accesorio={paso("espera", 5, 60, dias)} />
      </Lista>
      {estado ? (
        <Aviso tono={estado.tono} anunciar="cortes">
          {estado.texto}
        </Aviso>
      ) : null}
      {tarjeta}
    </div>
  );
}
