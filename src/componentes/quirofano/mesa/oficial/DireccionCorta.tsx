import { Fragment } from "react";
import { direccionCorta } from "@/lib/dominio/quirofano/mesa/enlace-dia";

/** El enlace, corto. Si no cabe en un renglón, sigue en el otro después de una diagonal, sin partirse. */
export function DireccionCorta({ url }: { url: string }) {
  return direccionCorta(url)
    .split(/(?<=\/)/)
    .map((parte, i) => (
      <Fragment key={i}>
        {i > 0 ? <wbr /> : null}
        <span className="inline-block max-w-full">{parte}</span>
      </Fragment>
    ));
}
