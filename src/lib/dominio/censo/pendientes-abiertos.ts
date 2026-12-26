/**
 * Los pendientes abiertos de un paciente, los mismos en el censo y en su ficha: todos los que trae la lectura, menos los
 * resueltos con un toque que aún no llegan del servidor. Las dos cuentas salen de aquí. Puro.
 */
interface ConPendientes {
  pendientes: readonly { id: string }[];
  pendientesTexto: readonly string[];
}

export function conPendientesAbiertos<P extends ConPendientes>(
  p: P,
  oculto: (id: string) => boolean,
): P {
  if (!p.pendientes.some((x) => oculto(x.id))) return p;
  return {
    ...p,
    pendientes: p.pendientes.filter((x) => !oculto(x.id)),
    pendientesTexto: p.pendientesTexto.filter((_, i) => !oculto(p.pendientes[i].id)),
  };
}

/**
 * Los que la ficha cuenta en «Pendientes» y enseña en otra sección: «En su sección: 3 de protocolo y 2 de antecedentes».
 * null si no hay.
 */
export function enOtraSeccion(n: {
  protocolo: number;
  antecedentes: number;
  imagenes: number;
}): string | null {
  const partes = [
    n.protocolo ? `${n.protocolo} de protocolo` : null,
    n.antecedentes ? `${n.antecedentes} de antecedentes` : null,
    n.imagenes ? `${n.imagenes} de imágenes` : null,
  ].filter((x) => x !== null);
  if (!partes.length) return null;
  const ultima = partes.pop();
  return `En su sección: ${partes.length ? `${partes.join(", ")} y ` : ""}${ultima}`;
}
