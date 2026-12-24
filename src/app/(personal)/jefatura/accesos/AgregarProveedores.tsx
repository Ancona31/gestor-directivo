"use client";

import { useState } from "react";
import { cuantasDeGrupo } from "@/lib/acceso/formulario-personas";
import {
  AVISO_SIN_LIGAR,
  empresaElegida,
  etiquetaProveedor,
  type EmpresaProveedora,
} from "@/lib/acceso/proveedor";
import { agregarProveedoresYEnviar } from "@/lib/servidor/envio-codigos";
import { AgregarYEnviar } from "../../_acceso/AgregarYEnviar";
import type { DatosHoja } from "../../_acceso/HojaCodigos";
import { CampoEmpresa } from "./CampoEmpresa";
import { noSabemos } from "@/lib/navegacion/acciones";

/**
 * «Agregar proveedores» de Jefatura › Accesos (maqueta acceso-telegram.html, 9B; aprobada por Ángel
 * el 10 dic): la empresa arriba, la misma para toda la lista (se sugieren las de Material: con una de
 * ellas la cuenta queda ligada en este mismo paso; si no está ahí, la línea de ayuda lo avisa), y luego el MISMO formulario por
 * persona, «Revisa antes de enviar», «Enviando…» y el resultado que el personal
 * (_acceso/AgregarYEnviar.tsx). Solo el jefe o su suplente (la base lo comprueba).
 */
export function AgregarProveedores({
  abierta,
  alCerrar,
  existentes,
  empresas,
  telegram,
  datosHoja,
}: {
  abierta: boolean;
  alCerrar: () => void;
  /** Nombres de los proveedores activos (se marcan en la revisión y no se agregan). */
  existentes: string[];
  empresas: EmpresaProveedora[];
  telegram: boolean;
  datosHoja: DatosHoja;
}) {
  const [empresa, setEmpresa] = useState("");
  const elegida = empresaElegida(empresas, empresa);

  return (
    <AgregarYEnviar
      abierta={abierta}
      alCerrar={alCerrar}
      titulo="Agregar proveedores"
      existentes={existentes}
      textoYaEsta="Ya tiene acceso como proveedor; no se agrega"
      dondeYaEstan="en la lista de proveedores"
      telegram={telegram}
      datosHoja={datosHoja}
      faltaEnCampos={elegida.nombre ? null : "Escribe la empresa para continuar."}
      describirGrupo={(n) =>
        `${cuantasDeGrupo(n, "proveedor", "proveedores")} de ${elegida.nombre || "su empresa"}`
      }
      enviar={(personas, porTelegram) =>
        agregarProveedoresYEnviar(personas, elegida.nombre, elegida.referencia, porTelegram).catch(
          noSabemos,
        )
      }
      tiraDe={(p) => ({
        persona: p.personaId,
        nombre: p.nombre,
        grupo: "Proveedor",
        linea: etiquetaProveedor(elegida.nombre),
        codigo: p.codigo ?? "",
        venceEn: p.venceEn ?? "",
        fin: null,
      })}
      campos={
        <CampoEmpresa
          valor={empresa}
          alCambiar={setEmpresa}
          empresas={empresas}
          ayuda="La misma para toda la lista"
        />
      }
      pieCampos={
        <p className="px-4 text-pie text-texto-secundario">
          {elegida.nombre && !elegida.referencia
            ? AVISO_SIN_LIGAR
            : "Si ya existe, elígela de la lista. Cada persona verá las solicitudes de su empresa."}
        </p>
      }
    />
  );
}
