/**
 * Controles que guardan con cada toque (reglas, vigencias): cada toque espera al anterior. Si en un dato no quedó lo de
 * la persona, los toques que venían detrás en ese mismo dato ya no se mandan (partían de lo que ya no es); los de los
 * demás datos, sí. Puro; en la pantalla, `const [enFila] = useState(toquesEnFila)`.
 */
export function toquesEnFila() {
  let fila: Promise<void> = Promise.resolve();
  const tandas: Record<string, number> = {};
  /** `guardar` contesta si quedó lo de la persona. */
  return (dato: string, guardar: () => Promise<boolean>): Promise<void> => {
    const suya = tandas[dato] ?? 0;
    const correr = async () => {
      if (suya !== (tandas[dato] ?? 0)) return;
      if (!(await guardar())) tandas[dato] = suya + 1;
    };
    fila = fila.then(correr, correr);
    return fila;
  };
}
