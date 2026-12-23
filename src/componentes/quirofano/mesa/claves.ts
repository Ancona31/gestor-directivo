/**
 * La clave con que la base reconoce un envío repetido. Se conserva hasta conocer el resultado: si la
 * respuesta se perdió, reintentar LO MISMO manda la misma clave y la base devuelve lo que ya guardó
 * en vez de rechazarlo o guardarlo otra vez. Si cambia lo que se manda, la clave es otra.
 */
export interface ClavesDeEnvio {
  /**
   * Manda con la clave de `datos` (lo que identifica al envío; sin `forzar`, que solo confirma el
   * mismo). Se suelta cuando sale bien: con un «no» la base no guardó nada bajo esa clave, y con un
   * «no se pudo» sin causa no se sabe; en los dos casos repetir lo mismo lleva la misma.
   */
  enviar<T extends { ok: boolean }>(
    datos: unknown,
    mandar: (clave: string) => Promise<T>,
  ): Promise<T>;
  /** Se volvió a leer: ya se ve qué quedó, y lo que se mande desde aquí es un envío nuevo. */
  olvidar(): void;
}

export function crearClaves(): ClavesDeEnvio {
  const pendientes = new Map<string, string>();
  return {
    async enviar(datos, mandar) {
      const firma = JSON.stringify(datos);
      const clave = pendientes.get(firma) ?? crypto.randomUUID();
      pendientes.set(firma, clave);
      const r = await mandar(clave);
      if (r.ok && pendientes.get(firma) === clave) pendientes.delete(firma);
      return r;
    },
    olvidar: () => pendientes.clear(),
  };
}
