import type { ReactNode } from "react";
import type { Turno } from "@/lib/dominio/quirofano/mesa/tipos";
import type { AlergiasQx } from "@/lib/dominio/quirofano/alergias";
import type { NombreIcono } from "@/lib/dominio/iconos";

/** Marcas `data-*` que pone quien usa el calendario (arrastre, pruebas). */
export type DatosCal = Record<`data-${string}`, string | undefined>;

export interface MarcaCal {
  icono?: NombreIcono;
  /** En lugar del icono, un dibujo propio (la caja del material). */
  nodo?: ReactNode;
  /** Lo que significa (en la etiqueta de la tarjeta y en su burbuja). */
  texto: string;
  tono?: "naranja" | "verde" | "gris";
  /** Se escribe junto al icono («1» compromiso). */
  valor?: string;
  datos?: DatosCal;
}

/** Una cirugía en el calendario (o en la lista del Mes). */
export interface TarjetaCal {
  tipo: "tarjeta";
  clave: string;
  /** Color del servicio o del estado (cualquier color CSS; claro y oscuro con `light-dark`). */
  color: string;
  /** Su tiempo de sala: de ahí sale el alto. 0: solo lo que pide su texto. */
  minutos: number;
  hora: string;
  /** Siglas del servicio (colegiada). */
  siglas?: string;
  /** «Patricia Tun Ek, 51 a». */
  titulo: string;
  /** Las del propio servicio, en «Mi servicio». Sin valor (la colegiada), no hay burbuja. */
  alergias?: AlergiasQx;
  /** Complemento del diagnóstico y de la cirugía (nunca el nombre del catálogo). */
  diagnostico?: string | null;
  cirugia: ReactNode;
  marcas?: MarcaCal[];
  /** Etiquetas con texto: «Operada», «Turno completo», «Por autorizar». */
  etiquetas?: { texto: string; tono: "verde" | "naranja" | "rojo" | "azul" | "gris" }[];
  /** «rayada»: por autorizar; «apagada»: suspendida, cancelada o de otro. */
  aspecto?: "normal" | "rayada" | "apagada";
  candado?: boolean;
  /** Lo que se lee en voz alta. */
  etiqueta: string;
  /** Origen del arrastre: `chip:<programación>` (vacío: no se levanta). */
  arrastre?: string;
  /** Recibe otra del mismo turno: `orden|<sala|fecha|turno|espacio>|<programación>`. */
  soltar?: string;
  /** Es la que se está moviendo por toques. */
  moviendo?: boolean;
  datos?: DatosCal;
  clase?: string;
  alTocar?: () => void;
}

/** Lo libre de un turno: un solo «+» con lo que queda. */
export interface LibreCal {
  tipo: "libre";
  /** «sala|fecha|turno|espacio» donde se pone. */
  clave: string;
  minutos: number;
  /** «Libre · 1 h», «1 h» o el motivo si no cabe. */
  texto: string;
  etiqueta: string;
  /** Con algo tomado o arrastrándose: ¿cabe? */
  destino?: "ok" | "no";
  /** Sin él, se ve pero no se toca (lectura, día pasado). */
  alTocar?: () => void;
  datos?: DatosCal;
}

/** Cualquier otra cosa (un préstamo, un lugar apartado). */
export interface NodoCal {
  tipo: "nodo";
  clave: string;
  minutos: number;
  nodo: ReactNode;
}

export type PiezaCal = TarjetaCal | LibreCal | NodoCal;

export interface CeldaCal {
  /** «sala|fecha|turno». */
  clave: string;
  abierto: boolean;
  /** Si no abre: «Sin turno», «Cerrada». */
  motivo?: string;
  /** Encabezado de la celda («Matutino 08:00–13:30»); sin él, lo dice el riel. */
  rotulo?: string;
  piezas: PiezaCal[];
  /** Dónde cae lo que se suelta en cualquier parte del turno («sala|fecha|turno|espacio»). */
  soltar?: string;
  /** Con algo tomado o arrastrándose: el turno entero se ve verde o apagado. */
  destino?: "ok" | "no";
}

export interface FilaCal {
  clave: string;
  /** Color y texto del riel; null: sin turno (fuera de turno, en la colegiada). */
  turno: Turno | null;
  /** Nombre del turno en el riel («Matutino», «Jornada…»). */
  rotulo: string;
  /** Una por columna, en su orden; null: hueco. */
  celdas: (CeldaCal | null)[];
}

export interface GrupoCal {
  clave: string;
  /** Franja con el nombre (la sala, en Semana). Sin título no hay franja. */
  titulo?: string;
  sub?: ReactNode;
  filas: FilaCal[];
  datos?: DatosCal;
}

export interface ColumnaCal {
  clave: string;
  titulo: string;
  sub?: ReactNode;
  /** «3 libres», a la derecha. */
  libres?: string | null;
  /** Hoy, para resaltarlo. */
  hoy?: boolean;
  /** Tocar el encabezado (en Semana, abre el día). */
  alTocar?: () => void;
  etiqueta?: string;
  datos?: DatosCal;
}

export interface DiaTira {
  fecha: string;
  /** «Lun». */
  nombre: string;
  numero: number;
  hoy: boolean;
  pasado: boolean;
  /** «5 lib.», «lleno», «fest.». */
  nota?: string;
  tono?: "verde" | "naranja" | "gris";
  etiqueta: string;
}

export interface DiaMesCal {
  fecha: string;
  numero: number;
  /** De otro mes: no se pinta. */
  fuera: boolean;
  hoy: boolean;
  festivo?: string | null;
  /** Porcentaje ocupado (0–100) de cada turno; sin dato, el turno no abre. */
  ocupacion: Partial<Record<Turno, number>>;
  /** En lugar de la ocupación por turno, si no se tiene: «12 lib.», «lleno». */
  nota?: { texto: string; tono: "verde" | "gris" };
  etiqueta: string;
}
