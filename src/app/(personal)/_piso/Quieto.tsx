"use client";

import { Component, createRef, type ReactNode } from "react";

/** El que se desplaza y contiene a `el`; si ninguno, la página. */
function desplazable(el: HTMLElement): Element {
  for (let x = el.parentElement; x; x = x.parentElement) {
    if (x === document.body) break;
    const { overflowY } = getComputedStyle(x);
    if ((overflowY === "auto" || overflowY === "scroll") && x.scrollHeight > x.clientHeight)
      return x;
  }
  return document.scrollingElement ?? document.documentElement;
}

/**
 * Lo de adentro se queda en el mismo lugar de la pantalla aunque arriba crezca o se encoja algo: el segundo de dos
 * toques seguidos cae donde se apuntó (las alergias en su renglón, 26-dic). Se mide justo antes de cada cambio y la
 * diferencia se corrige en el desplazamiento, antes de pintar. Es una clase porque solo ellas pueden medir antes del
 * cambio (`getSnapshotBeforeUpdate`).
 */
export class Quieto extends Component<{ children: ReactNode; className?: string }> {
  private caja = createRef<HTMLDivElement>();

  getSnapshotBeforeUpdate(): number | null {
    return this.caja.current?.getBoundingClientRect().top ?? null;
  }

  componentDidUpdate(_: unknown, __: unknown, antes: number | null) {
    const el = this.caja.current;
    if (!el || antes === null) return;
    const movido = el.getBoundingClientRect().top - antes;
    if (Math.abs(movido) >= 1) desplazable(el).scrollTop += movido;
  }

  render() {
    return (
      <div ref={this.caja} className={this.props.className}>
        {this.props.children}
      </div>
    );
  }
}
