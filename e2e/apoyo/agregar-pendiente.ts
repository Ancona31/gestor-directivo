import { expect, type Locator } from "@playwright/test";

/**
 * «Agregar pendiente» con su único camino (n1, Ángel 6-dic; docs/especificacion/agregar-pendiente.md):
 * escribir → «Tipo» (se abre solo con la primera letra) → lo que pide el tipo → «Agregar». Sirve en
 * el diálogo de la ficha, del pase, del censo y en «Agregar pendiente prioritario».
 *
 * `tipo` es el valor de la lista (`data-categoria`): simple, laboratorio, hb_posquirurgica, imagen,
 * interconsulta, transfundir, curacion, material, otra_unidad o donadores. Sin `tipo`, pendiente
 * simple. Con `agregar: false` deja todo elegido sin tocar «Agregar» (para revisar o fotografiar).
 */
export interface PedidoE2E {
  texto: string;
  tipo?:
    | "simple"
    | "laboratorio"
    | "hb_posquirurgica"
    | "imagen"
    | "interconsulta"
    | "transfundir"
    | "curacion"
    | "material"
    | "otra_unidad"
    | "donadores";
  /** Interconsulta: el servicio de la lista (si el texto no lo trae ya). */
  servicio?: string;
  /** Interconsulta fuera de la unidad (4-30-8). */
  fuera?: boolean;
  /** Donadores: 1 a 4 de un toque. */
  paquetes?: number;
  /** Donadores: el tipo de sangre, si el expediente no lo trae. */
  tipoSangre?: string;
  /** Teléfono: tocar en lugar de hacer clic. */
  toque?: boolean;
  agregar?: boolean;
  /** Nombre del botón que guarda («Agregar» o «Agregar prioritario»). */
  boton?: string;
}

export async function agregarPendiente(modal: Locator, o: PedidoE2E): Promise<void> {
  const tocar = (l: Locator) => (o.toque ? l.tap() : l.click());
  await modal.getByLabel("Pendiente", { exact: true }).fill(o.texto);
  // La primera letra abre «Tipo» con su lista, sin tocar el renglón.
  const lista = modal.getByRole("radiogroup", { name: "Tipo del pendiente" });
  if (o.tipo && o.tipo !== "simple") {
    await expect(lista).toBeVisible();
    await tocar(lista.locator(`[data-categoria="${o.tipo}"]`));
    await expect(lista).toBeHidden();
    await expect(modal.locator(`[data-tipo-elegido="${o.tipo}"]`)).toBeVisible();
  }
  if (o.tipo === "interconsulta") {
    if (o.fuera) await tocar(modal.locator('[data-ambito="fuera"]'));
    if (o.servicio) {
      const servicio = modal.locator(`[data-servicio="${o.servicio}"]`);
      if (!(await servicio.isVisible()))
        await tocar(modal.locator('[data-renglon="servicio"] > button'));
      await tocar(servicio);
    }
  }
  if (o.tipo === "donadores") {
    if (o.tipoSangre) {
      await tocar(modal.locator('[data-renglon="sangre"] > button'));
      await tocar(modal.locator(`[data-tipo-sangre="${o.tipoSangre}"]`));
    }
    if (o.paquetes) await tocar(modal.locator(`[data-paquetes="${o.paquetes}"]`));
  }
  if (o.agregar === false) return;
  await tocar(modal.getByRole("button", { name: o.boton ?? "Agregar", exact: true }));
}
