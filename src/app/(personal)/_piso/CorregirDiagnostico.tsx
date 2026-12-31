"use client";

import { enOrden, los, TIPOS, useGuardarEnOrden } from "./cierres-en-orden";
import { useState } from "react";
import { Boton, Campo, FilaLista, Lista, Modal } from "@/componentes/ui";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import {
  COMPLEMENTO_MAX,
  ETIQUETA_LADO,
  complementoDeCodigoValido,
  complementoValido,
  formatoDiagnostico,
  ladoDeTexto,
  type LadoDiagnostico,
} from "@/lib/dominio/censo";
import {
  useBuscadorDiagnosticos,
  useDiagnosticosFrecuentes,
} from "@/componentes/censo/useBuscadorDiagnosticos";
import { EXPLICACION_COMPLEMENTO } from "@/lib/dominio/complemento";
import { yaEgreso } from "@/lib/dominio/pase/en-vivo";
import { corregirDiagnosticoAccion } from "./acciones";
import { usePiso } from "./contexto";
import { guardarAccion } from "@/lib/navegacion/acciones";

const LADOS: LadoDiagnostico[] = ["derecho", "izquierdo", "bilateral", "no_aplica"];

interface Codigo {
  cie10: string;
  /** Descripción oficial: solo aquí, en el buscador, para reconocer el código. */
  descripcion: string | null;
  admiteLado: boolean;
}

/**
 * Corregir el diagnóstico desde la ficha (decisión del 30-nov): el complemento y el código CIE-10
 * del catálogo, los dos obligatorios (1137: ningún diagnóstico queda sin código). El lado se pide solo si el código lo admite y el texto no lo dice.
 * La base lo deja en la auditoría y cierra los pendientes "Anotar código CIE-10" y "Escribir
 * complemento diagnóstico".
 */
export function CorregirDiagnostico({
  abierto,
  alCerrar,
  p,
  egresado = false,
}: {
  abierto: boolean;
  alCerrar: () => void;
  p: PacienteDelCenso;
  /** Egresó con la hoja abierta: lo dice, no guarda y conserva lo escrito. */
  egresado?: boolean;
}) {
  const piso = usePiso();
  const inicial: Codigo | null = p.diagnostico.cie10
    ? {
        cie10: p.diagnostico.cie10,
        descripcion: p.diagnostico.descripcion,
        // La fila no trae admite_lado: si ya tiene lado, el código lo admite.
        admiteLado: Boolean(p.diagnostico.lado),
      }
    : null;
  const [complemento, setComplemento] = useState(p.diagnostico.texto ?? "");
  const [codigo, setCodigo] = useState<Codigo | null>(inicial);
  const [buscando, setBuscando] = useState(!inicial);
  const [q, setQ] = useState("");
  // Texto desde 3 letras, código desde 2; la búsqueda vieja se cancela al seguir escribiendo.
  const { consulta, resultados } = useBuscadorDiagnosticos(q);
  // Sin escribir: los frecuentes del servicio, como en el ingreso (un toque elige).
  const frecuentes = useDiagnosticosFrecuentes(abierto && buscando);
  /** null = el que se lee del complemento (o el que ya tenía con el mismo código). */
  const [lado, setLado] = useState<LadoDiagnostico | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useGuardarEnOrden();

  // Al abrir (o cambiar de paciente) se parte de lo guardado.
  const [abiertoPara, setAbiertoPara] = useState<string | null>(null);
  const clave = abierto ? `${p.estancia_id}:${p.version}` : null;
  if (clave !== abiertoPara) {
    setAbiertoPara(clave);
    if (clave) {
      setComplemento(p.diagnostico.texto ?? "");
      setCodigo(inicial);
      setBuscando(!inicial);
      setQ("");
      setLado(null);
      setError(null);
    }
  }

  const mismoCodigo = codigo?.cie10 === p.diagnostico.cie10;
  const ladoEfectivo: LadoDiagnostico | null =
    lado ?? ladoDeTexto(complemento) ?? (mismoCodigo ? (p.diagnostico.lado ?? null) : null);
  const pideLado = Boolean(codigo?.admiteLado);
  // La regla de la base (app.fn_corregir_diagnostico, 1137): con código y con un complemento que
  // no sea solo el nombre oficial de ese código.
  const repiteOficial =
    complementoValido(complemento) &&
    !complementoDeCodigoValido(complemento, codigo?.descripcion ?? null);
  const listo =
    Boolean(codigo) &&
    complementoValido(complemento) &&
    !repiteOficial &&
    (!pideLado || ladoEfectivo !== null);
  const vista = formatoDiagnostico({
    cie10: codigo?.cie10,
    complemento,
    lado: pideLado ? ladoEfectivo : null,
  });

  function guardar() {
    guardarAccion(
      iniciar,
      {
        nombre: "Corregir el diagnóstico",
        accion: enOrden(corregirDiagnosticoAccion, { de: los(TIPOS.diagnostico) }),
        args: () => [
          p.estancia_id,
          {
            cie10: codigo?.cie10 ?? null,
            complemento,
            lado: pideLado ? ladoEfectivo : null,
            version: p.version,
          },
        ],
        repetible: false,
      },
      (r) => {
        if (!r.ok) {
          if (r.sesionVencida) piso.revisar(r);
          setError(r.error);
          return;
        }
        alCerrar();
        if (r.valor.cambio)
          piso.avisar({
            titulo: "Diagnóstico corregido",
            mensaje: vista,
            icono: "cheque",
            tono: "verde",
          });
      },
    );
  }

  const lista = consulta ? (resultados ?? []) : (frecuentes ?? []);
  return (
    <Modal
      abierto={abierto}
      alCerrar={alCerrar}
      titulo="Diagnóstico"
      descripcion={`${p.paciente.nombre} · queda registrado a tu nombre`}
      cerrarConVelo={complemento === (p.diagnostico.texto ?? "") && mismoCodigo}
      acciones={
        <>
          <Boton onClick={guardar} cargando={guardando} disabled={!listo || egresado}>
            Guardar
          </Boton>
          <Boton variante="gris" onClick={alCerrar}>
            Cancelar
          </Boton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {egresado ? (
          <p role="alert" data-ya-egreso="" className="px-1 text-subencabezado text-rojo-texto">
            {yaEgreso(p.paciente.nombre)} Lo escrito no se guardó.
          </p>
        ) : null}
        <Campo
          etiqueta={
            <>
              Complemento diagnóstico{" "}
              <span className="font-normal" data-explicacion-complemento="">
                {EXPLICACION_COMPLEMENTO.cie10}
              </span>
            </>
          }
          ayuda={
            repiteOficial
              ? "No puede ser solo el nombre del código: escríbelo con tus palabras (lado, grado, nivel o clasificación)."
              : "Como lo maneja el servicio, p. ej. «Fractura de olécranon derecho»."
          }
          value={complemento}
          onChange={(e) => {
            setComplemento(e.target.value);
            setError(null);
          }}
          maxLength={COMPLEMENTO_MAX}
          autoComplete="off"
          autoFocus
          error={error ?? undefined}
        />

        {buscando ? (
          <div className="flex flex-col gap-2">
            <Campo
              etiqueta="Código CIE-10"
              type="search"
              placeholder="Buscar: cadera, S72, tobillo…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              autoComplete="off"
              ayuda={codigo ? undefined : "Obligatorio: búscalo y elígelo."}
            />
            {lista.length > 0 ? (
              <Lista titulo={consulta ? undefined : "Frecuentes en ortopedia"}>
                {lista.map((c) => (
                  <FilaLista
                    key={c.cie10}
                    titulo={c.descripcion}
                    valor={c.cie10}
                    chevron={false}
                    etiqueta={`${c.cie10} ${c.descripcion}`}
                    onClick={() => {
                      setCodigo({
                        cie10: c.cie10,
                        descripcion: c.descripcion,
                        admiteLado: c.admiteLado,
                      });
                      setLado(null);
                      setBuscando(false);
                    }}
                  />
                ))}
              </Lista>
            ) : consulta && resultados ? (
              <p className="px-1 text-pie text-texto-secundario">Sin resultados en CIE-10.</p>
            ) : null}
            {codigo ? (
              <Boton variante="gris" tamano="compacto" onClick={() => setBuscando(false)}>
                Dejar {codigo.cie10}
              </Boton>
            ) : null}
          </div>
        ) : codigo ? (
          <Lista titulo="Código CIE-10">
            <FilaLista
              titulo={codigo.cie10}
              detalle={codigo.descripcion ?? undefined}
              chevron={false}
              accesorio={
                <Boton variante="tintado" tamano="compacto" onClick={() => setBuscando(true)}>
                  Cambiar
                </Boton>
              }
            />
          </Lista>
        ) : null}

        {/* Si el complemento ya dice el lado, no se pregunta (la vista previa lo muestra). */}
        {pideLado && !ladoDeTexto(complemento) ? (
          <Lista titulo="Lado">
            {LADOS.map((l) => (
              <FilaLista
                key={l}
                titulo={ETIQUETA_LADO[l]}
                chevron={false}
                seleccionada={ladoEfectivo === l}
                onClick={() => setLado(l)}
              />
            ))}
          </Lista>
        ) : null}

        {complementoValido(complemento) ? (
          <p className="px-1 text-subencabezado text-texto-secundario">
            En el censo: <span className="text-texto">{vista}</span>
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
