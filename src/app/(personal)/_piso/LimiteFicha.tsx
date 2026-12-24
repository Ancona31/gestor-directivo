"use client";

import { Component, type ReactNode } from "react";
import { Boton, EstadoVacio } from "@/componentes/ui";
import { avisarVersionNueva, esClienteDesactualizado } from "@/lib/navegacion/version-nueva";

interface Props {
  /** Paciente mostrado: al cambiar, el límite se reinicia (la ficha de otro paciente se intenta). */
  clave: string;
  children: ReactNode;
}

interface Estado {
  /** Referencia corta del fallo (para soporte); null sin fallo. */
  referencia: string | null;
  clave: string;
}

function nuevaReferencia(): string {
  const n = Math.floor(Math.random() * 36 ** 4)
    .toString(36)
    .padStart(4, "0");
  return `F-${Date.now().toString(36).slice(-4)}${n}`.toUpperCase();
}

/**
 * Límite de error de la ficha dentro de su panel (inspector o pantalla empujada): si la ficha
 * truena al mostrarse, el panel sigue vivo con un mensaje, la referencia y "Reintentar"; la
 * pantalla de atrás no se cae y cerrar el panel la deja en reposo. Un cliente de un despliegue
 * anterior se recarga (reintentar no lo arreglaría). La referencia y el tipo de error van a la
 * consola; nunca datos del paciente.
 */
export class LimiteFicha extends Component<Props, Estado> {
  state: Estado = { referencia: null, clave: this.props.clave };

  static getDerivedStateFromError(): Partial<Estado> {
    return { referencia: nuevaReferencia() };
  }

  static getDerivedStateFromProps(props: Props, estado: Estado): Partial<Estado> | null {
    return props.clave !== estado.clave ? { clave: props.clave, referencia: null } : null;
  }

  componentDidCatch(error: unknown) {
    const tipo = error instanceof Error ? error.name : typeof error;
    console.error(`[ficha] no se pudo mostrar (ref. ${this.state.referencia}, ${tipo})`, error);
    if (esClienteDesactualizado(error)) avisarVersionNueva();
  }

  render() {
    const { referencia } = this.state;
    if (!referencia) return this.props.children;
    return (
      <div data-ficha-error={referencia}>
        <EstadoVacio
          icono="atencion"
          titulo="No se pudo mostrar la ficha"
          descripcion={`Si estabas guardando algo, no sabemos si se guardó; revísalo antes de repetir. Si sigue, avisa al jefe de servicio con la referencia ${referencia}.`}
          accion={
            <Boton icono="deshacer" onClick={() => this.setState({ referencia: null })}>
              Reintentar
            </Boton>
          }
        />
      </div>
    );
  }
}
