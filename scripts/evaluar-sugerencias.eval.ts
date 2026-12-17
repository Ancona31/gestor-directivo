/**
 * Evaluación de las sugerencias de procedimientos contra la API real (ver
 * scripts/evaluar-sugerencias.config.mts). Sin llave se salta con un aviso. Usa el catálogo de la
 * migración (sin base de datos) y el mismo camino que la app: TRADUCIR → candidatos → ELEGIR →
 * validación. Reporta aciertos en primer lugar y en los seis. Frases ficticias; nada se guarda.
 */
import { describe, it } from "vitest";
import { candidatosAmplios, validarCodigos } from "@/lib/datos/quirofano/procedimientos";
import { clienteDeCatalogo } from "@/lib/datos/quirofano/pruebas-cliente-catalogo";
import { CASOS_EVALUACION, caeEnEsperado } from "@/lib/dominio/quirofano/evaluacion-sugerencias";
import {
  consultaConfigurada,
  sugerirProcedimientos,
} from "@/lib/servidor/quirofano/sugerencias-procedimiento";

const consultar = consultaConfigurada();

describe("evaluación de sugerencias contra la API real", () => {
  if (!consultar) {
    it.skip("sin ANTHROPIC_API_KEY en el entorno: no se evalúa", () => {});
    return;
  }

  it(`corre ${CASOS_EVALUACION.length} frases`, async () => {
    const { cliente } = clienteDeCatalogo();
    let primero = 0;
    let enSeis = 0;
    let fallas = 0;
    const renglones: string[] = [];
    for (const c of CASOS_EVALUACION) {
      const r = await sugerirProcedimientos(c.frase, {
        persona: async () => "evaluacion",
        frenar: async () => true,
        candidatos: (t, pistas) => candidatosAmplios(cliente, t, pistas),
        validar: (codigos) => validarCodigos(cliente, codigos),
        consultar,
      });
      const codigos = r.estado === "ok" ? r.opciones.map((o) => o.codigo) : [];
      const p = !!codigos[0] && caeEnEsperado(codigos[0], c.esperado);
      const s = codigos.some((x) => caeEnEsperado(x, c.esperado));
      if (r.estado !== "ok") fallas++;
      if (p) primero++;
      if (s) enSeis++;
      renglones.push(
        `${p ? "✓" : s ? "·" : "✗"} [${c.especialidad}] ${c.frase} → ${
          r.estado === "ok" ? codigos.join(", ") || "(nada)" : r.estado
        } (esperado: ${c.esperado.join(" / ")})`,
      );
    }
    const n = CASOS_EVALUACION.length;
    const pct = (x: number) => `${Math.round((100 * x) / n)} %`;
    console.log(
      [
        ...renglones,
        "",
        `Primer lugar: ${primero}/${n} (${pct(primero)})`,
        `En los seis:  ${enSeis}/${n} (${pct(enSeis)})`,
        `No disponible: ${fallas}`,
      ].join("\n"),
    );
  });
});
