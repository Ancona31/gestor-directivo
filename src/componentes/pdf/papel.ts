import { caminoDeEntrega, leerEntorno } from "@/componentes/impresion/camino";
import { imprimirHojas } from "@/componentes/impresion/entrega";
import { dibujarHojas, liberarHojas } from "@/componentes/impresion/pdf";

const camino = () => caminoDeEntrega(leerEntorno(window.matchMedia("(max-width: 639px)").matches));

/** «Imprimir» del lector: las mismas salidas que las hojas de la app (impresion/camino.ts). */
export const papel = {
  esCompartir: () => camino() === "compartir",
  /** `senal`: se cerró el documento o se pasó a otro. Entonces ya no se abre nada (y lanza). */
  async imprimir(documento: Blob, senal: AbortSignal): Promise<"abierto" | "sin_dialogo"> {
    if (camino() !== "imprimir") return "sin_dialogo";
    const hojas = await dibujarHojas(documento, { ppp: 200, maxLado: 3400, senal });
    const r = await imprimirHojas(hojas, senal).catch((e: unknown) => {
      liberarHojas(hojas);
      throw e;
    });
    // Las hojas siguen en la página hasta que se vuelve a tocar: entonces se sueltan también aquí.
    const soltar = () => liberarHojas(hojas);
    if (r === "abierto") window.addEventListener("pointerdown", soltar, { once: true });
    else soltar();
    return r;
  },
};
