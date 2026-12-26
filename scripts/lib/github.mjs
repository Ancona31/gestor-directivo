// Llamadas mínimas a la API de GitHub para los guiones del CI (GITHUB_TOKEN del propio flujo).

export const TRABAJOS_COMPLETA = [
  "guardas",
  "verificar",
  "e2e",
  "supabase",
  "base-de-datos",
  "base-de-datos-horas",
];

export function crearApi({ repo, token, pedir = fetch }) {
  return async function api(ruta, { metodo = "GET", cuerpo } = {}) {
    const respuesta = await pedir(`https://api.github.com/repos/${repo}/${ruta}`, {
      method: metodo,
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        ...(cuerpo && { "content-type": "application/json" }),
      },
      body: cuerpo && JSON.stringify(cuerpo),
    });
    if (!respuesta.ok) throw new Error(`GitHub respondió ${respuesta.status} a ${metodo} ${ruta}`);
    return respuesta.json();
  };
}

/** «e2e (2 de 4)» → «e2e»: el trabajo sin su parte. */
export const nombreBase = (nombre) => nombre.replace(/ \(.*\)$/, "");

/** ¿Corrieron de verdad todos los trabajos de la corrida completa? Los omitidos no cuentan. */
export function fueCompleta(trabajos) {
  const enVerde = (t) => t.conclusion === "success";
  return TRABAJOS_COMPLETA.every((nombre) => {
    const suyos = trabajos.filter((t) => nombreBase(t.name) === nombre);
    return suyos.length > 0 && suyos.every(enVerde);
  });
}

/** Corridas de ci.yml en verde, de la más nueva a la más vieja, sin las de los PR. Se piden por evento:
 *  juntas, los push de un día dejarían fuera la de la noche. */
export async function corridasEnVerde(api, filtro) {
  const porEvento = await Promise.all(
    ["schedule", "workflow_dispatch", "push"].map((evento) =>
      api(`actions/workflows/ci.yml/runs?event=${evento}&status=success&per_page=30&${filtro}`),
    ),
  );
  return porEvento.flatMap((r) => r.workflow_runs).sort((a, b) => b.id - a.id);
}

export async function trabajosDe(api, corrida, intento) {
  const tramo = intento ? `attempts/${intento}/` : "";
  return (await api(`actions/runs/${corrida}/${tramo}jobs?per_page=100`)).jobs;
}
