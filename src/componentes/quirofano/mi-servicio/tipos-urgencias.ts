import type { ReactNode } from "react";
import type { CargaMiServicio } from "@/lib/datos/quirofano/mi-servicio/carga";

/** El botón «Urgencias N», con la lista más nueva que se haya leído. */
export type PintarUrgencias = (urgencias: CargaMiServicio["urgencias"]) => ReactNode;
