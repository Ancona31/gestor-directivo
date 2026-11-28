export type Canal = "telegram" | "correo";

/** Fila que devuelve app.tomar_mensajes: el texto ya viene armado desde la plantilla. */
export interface MensajeTomado {
  id: string;
  toma_id: string;
  canal: Canal;
  /** chat_id (telegram) o dirección (correo). Dato personal: nunca se registra. */
  destino: string;
  asunto: string;
  texto: string;
  intentos: number;
}

export type ResultadoEnvio =
  | { ok: true }
  /** error: código corto sin datos personales. definitivo: reintentar no sirve. */
  | { ok: false; error: string; definitivo: boolean };

export interface Transporte {
  readonly nombre: string;
  enviar(m: MensajeTomado): Promise<ResultadoEnvio>;
}

export type ResultadoVinculo = "vinculado" | "ya_vinculado" | "codigo_invalido" | "demasiados_intentos";

/** Lo único que el worker puede hacer en la base (rol trabajador_mensajes). */
export interface Almacen {
  tomarMensajes(lote: number): Promise<MensajeTomado[]>;
  marcarEnviado(id: string, tomaId: string): Promise<boolean>;
  marcarFallido(id: string, error: string, tomaId: string, definitivo: boolean): Promise<string | null>;
  vincularPersonal(chatId: number, codigo: string): Promise<ResultadoVinculo>;
  registrarEntrante(chatId: number, comando: "start_sin_codigo" | "ayuda" | "otro", resultado: string): Promise<void>;
}
