import type { ReactElement } from "react";
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import { prepararTipografia } from "./tipografia";

/**
 * Solo para servidor (Node). Renderiza un documento de react-pdf (normalmente un
 * <DocumentoPDF>) y devuelve los bytes del PDF.
 */
export async function renderizarPDF(elemento: ReactElement): Promise<Buffer> {
  prepararTipografia();
  return renderToBuffer(elemento as ReactElement<DocumentProps>);
}
