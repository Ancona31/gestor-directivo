"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Avatar, Aviso, Boton, EstadoVacio, Icono } from "@/componentes/ui";
import type { FalloProveedor, PaginaDelProveedor } from "@/lib/datos/material/proveedor";
import type { AvisoProveedor } from "@/lib/datos/proveedor";
import { RUTA_MI_ACCESO } from "@/lib/acceso/rutas-acceso";
import { iniciales } from "@/lib/dominio/plantilla";
import { leFaltaContestar } from "@/lib/material/proveedor";
import { AvisosDeAcceso } from "./AvisosDeAcceso";
import { Cirugias, type Confirmar } from "./Cirugias";
import { Concentrado } from "./Concentrado";
import { useIr } from "./navegacion";
import { Proximos } from "./Proximos";
import "./proveedor.css";

type Seccion = "cirugias" | "concentrado" | "proximos";

/**
 * Lo que ve el proveedor: sus cirugías con fecha, el concentrado y, aparte y discreto, lo que está por
 * programarse. Al volver a la app se pone al día sola.
 */
export function VistaProveedor({
  nombre,
  empresa,
  avisos,
  pagina,
  confirmar,
}: {
  nombre: string;
  empresa: string | null;
  avisos: AvisoProveedor[];
  pagina: { ok: true; valor: PaginaDelProveedor } | { ok: false; codigo: FalloProveedor };
  confirmar: Confirmar;
}) {
  const router = useRouter();
  const { ir, consulta } = useIr();
  const ver = consulta.get("ver");
  const seccion: Seccion = ver === "concentrado" || ver === "proximos" ? ver : "cirugias";

  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [router]);

  const pestana = (clave: Seccion, texto: string, cuantas = 0) => (
    <button
      type="button"
      className={clave === "proximos" ? "prv-discreta" : undefined}
      aria-current={seccion === clave ? "page" : undefined}
      onClick={() => ir(clave === "cirugias" ? {} : { ver: clave })}
    >
      {texto}
      {cuantas ? (
        <span title="Por confirmar">
          {cuantas}
          <span className="sr-only"> por confirmar</span>
        </span>
      ) : null}
    </button>
  );

  return (
    <>
      <header className="prv-top" data-no-imprimir="">
        <Avatar texto={iniciales(empresa || nombre)} semilla={empresa || nombre} />
        <div className="prv-cr">
          <h1>{empresa || nombre}</h1>
          <p>{empresa ? `${nombre} · Proveedor de material` : "Proveedor de material"}</p>
        </div>
        <Link href={RUTA_MI_ACCESO} className="prv-icono" aria-label="Mi cuenta" title="Mi cuenta">
          <Icono nombre="persona" tamano={21} />
        </Link>
      </header>
      <AvisosDeAcceso avisos={avisos} />
      {pagina.ok ? (
        <>
          <nav className="prv-nav" aria-label="Secciones" data-no-imprimir="">
            {pestana(
              "cirugias",
              "Cirugías",
              pagina.valor.solicitudes.filter(leFaltaContestar).length,
            )}
            {pestana("concentrado", "Concentrado")}
            {pestana("proximos", "Próximos por programar")}
          </nav>
          {seccion === "concentrado" ? (
            <Concentrado
              dia={pagina.valor.dia}
              solicitudes={pagina.valor.solicitudes}
              concentrado={pagina.valor.concentrado}
            />
          ) : seccion === "proximos" ? (
            <Proximos lista={pagina.valor.proximos} />
          ) : (
            <Cirugias
              dia={pagina.valor.dia}
              solicitudes={pagina.valor.solicitudes}
              canceladas={pagina.valor.canceladas}
              confirmar={confirmar}
              releer={() => router.refresh()}
            />
          )}
        </>
      ) : pagina.codigo === "sin_empresa" ? (
        <EstadoVacio
          icono="edificio"
          titulo="Falta ligar tu cuenta"
          descripcion="Avisa a la jefatura del servicio: tiene que ligarte con tu empresa. Después verás aquí tus cirugías."
        />
      ) : (
        <Aviso
          tono="error"
          titulo="No se pudo cargar"
          accion={
            <Boton variante="secundario" onClick={() => window.location.reload()}>
              Volver a cargar
            </Boton>
          }
        >
          Revisa tu conexión.
        </Aviso>
      )}
    </>
  );
}
