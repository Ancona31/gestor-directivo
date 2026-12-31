"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Boton, Hoja, Icono, useZona } from "@/componentes/ui";
import { fragmentoDelQr } from "@/lib/acceso/codigos";
import { trazoQr } from "@/lib/acceso/qr";
import type { Directorio } from "@/lib/dominio/quirofano/colegiada-personas";
import { diaCorto } from "@/lib/dominio/quirofano/mesa/textos";
import { fechaEn } from "@/lib/dominio/fechas";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { marcarPresenteAccion, servicioOtroAccion } from "@/lib/servidor/quirofano/mesa/junta";
import { leerDirectorioJuntaAccion } from "@/lib/servidor/quirofano/colegiada";
import { agregarPersonasAccion } from "@/lib/servidor/quirofano/personas-colegiada";
import { soloLeer } from "@/lib/navegacion/fila";

/** Los datos de la hoja de códigos de Acceso (los mismos de «Agregar personas»). */
export interface DatosHojaRegistro {
  hospital: string;
  servicio: string;
  /** Código de la dirección fija del hospital (/h/<código>); null: sin QR. */
  codigoHospital: string | null;
  origen: string;
}

const OTRO = "__otro";

interface Listo {
  personaId: string;
  nombre: string;
  /** Su código de alta (4 números, una vez); null si ya estaba en el directorio. */
  codigo: string | null;
  venceEn: string | null;
}

/**
 * «Agregar persona nueva» en la junta (mesa-decisiones.md §11; maqueta v10, modal-alta-formulario y
 * modal-alta-con-qr): nombre, servicio del hospital (con «Otro…») y cargo. Al guardar: la alta de
 * siempre de la colegiada (`agregarPersonasAccion`, entra al directorio con su código de Acceso) y
 * queda presente con «Alta en la junta». Paso 2: su QR de la hoja de códigos (la dirección fija del
 * hospital con su persona y su código, como la imprime Acceso) para que cree su cuenta. Nada de
 * Acceso cambia: solo se reutiliza.
 */
export function AltaEnJunta({
  cicloId,
  abierta,
  directorio,
  hoja,
  alVolver,
  alCerrar,
}: {
  cicloId: string;
  abierta: boolean;
  directorio: Directorio;
  hoja: DatosHojaRegistro;
  alVolver(): void;
  alCerrar(): void;
}) {
  const router = useRouter();
  const [nombre, setNombre] = useState("");
  const [servicio, setServicio] = useState("");
  const [otro, setOtro] = useState("");
  const [cargo, setCargo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [listo, setListo] = useState<Listo | null>(null);
  const servicios = useMemo(
    () => [...directorio.servicios].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    [directorio.servicios],
  );

  const nombreLimpio = nombre.replace(/\s+/g, " ").trim();
  const completo =
    nombreLimpio.length >= 3 && (servicio === OTRO ? otro.trim().length >= 2 : !!servicio);

  async function guardar() {
    if (!completo || guardando) return;
    setError(null);
    setGuardando(true);
    try {
      let servicioId = servicio;
      if (servicio === OTRO) {
        const s = await servicioOtroAccion({ nombre: otro }).catch(fallaDeAccionCallada);
        if (!s || !s.ok) return setError(s?.mensaje ?? "No se pudo. Vuelve a intentarlo.");
        servicioId = s.id;
      }
      const r = await agregarPersonasAccion([
        { nombre: nombreLimpio, cargo: cargo.trim() || null, servicioHospitalId: servicioId },
      ]).catch(fallaDeAccionCallada);
      if (!r) return setError("No se pudo. Vuelve a intentarlo.");
      if (!r.ok) return setError(r.error);
      let alta: Listo | null = r.hoja[0]
        ? {
            personaId: r.hoja[0].personaId,
            nombre: r.hoja[0].nombre,
            codigo: r.hoja[0].codigo,
            venceEn: r.hoja[0].venceEn,
          }
        : null;
      if (!alta) {
        // Ya estaba en el directorio (mismo nombre y servicio): se marca presente igual.
        const d = await soloLeer(leerDirectorioJuntaAccion).catch(fallaDeAccionCallada);
        const p = d?.directorio.personas.find(
          (x) =>
            x.nombre.toLowerCase() === nombreLimpio.toLowerCase() &&
            x.servicioHospitalId === servicioId,
        );
        if (!p) return setError("Ya estaba en el directorio: agrégalo desde la lista.");
        alta = { personaId: p.personalId, nombre: p.nombre, codigo: null, venceEn: null };
      }
      const m = await marcarPresenteAccion({
        cicloId,
        personalId: alta.personaId,
        presente: true,
        origen: "alta_en_junta",
      }).catch(fallaDeAccionCallada);
      if (!m || !m.ok) return setError(m?.mensaje ?? "Quedó en el directorio, pero no presente.");
      setListo(alta);
      router.refresh();
    } finally {
      setGuardando(false);
    }
  }

  if (listo)
    return (
      <Hoja
        abierto={abierta}
        alCerrar={alCerrar}
        titulo="Listo: ya está presente"
        descripcion={`${listo.nombre} · alta en la junta`}
        tamano="mediano"
        acciones={
          <>
            <Boton variante="gris" onClick={alVolver} ancho="movil" data-ver-presentes="">
              Ver presentes
            </Boton>
            <Boton onClick={alCerrar} ancho="movil">
              Listo
            </Boton>
          </>
        }
      >
        <div className="flex flex-col gap-4" data-alta-lista="">
          <Paso icono="cheque" titulo="Quedó presente en esta junta">
            Sale en el acta como «alta en la junta».
          </Paso>
          <Paso icono="cheque" titulo="Quedó en el directorio">
            La próxima vez se agrega con un toque.
          </Paso>
          <Paso icono="persona" titulo="Opcional: que cree su cuenta" tenue>
            Que escanee el código con su teléfono. Si no lo hace, igual cuenta como presente.
          </Paso>
          <QrRegistro listo={listo} hoja={hoja} />
        </div>
      </Hoja>
    );

  return (
    <Hoja
      abierto={abierta}
      alCerrar={alCerrar}
      titulo="Agregar persona nueva"
      descripcion="Para quien no está en el directorio. Queda presente al guardar."
      tamano="mediano"
      cerrarConGesto={!nombre}
      acciones={
        <>
          <Boton variante="gris" onClick={alVolver} ancho="movil">
            Cancelar
          </Boton>
          <Boton
            onClick={() => void guardar()}
            disabled={!completo}
            cargando={guardando}
            textoCargando="Guardando…"
            ancho="movil"
            data-guardar-alta=""
          >
            Guardar y marcar presente
          </Boton>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        data-alta-en-junta=""
        onSubmit={(e) => {
          e.preventDefault();
          void guardar();
        }}
      >
        <Etiquetado texto="Nombre completo">
          <input
            value={nombre}
            onChange={(e) => setNombre(e.target.value.slice(0, 200))}
            autoComplete="off"
            placeholder="Dra. Laura Chi Pool"
            className="min-h-11 rounded-[12px] bg-relleno-suave px-3 text-cuerpo text-texto placeholder:text-texto-terciario"
            data-campo="nombre"
          />
        </Etiquetado>
        <Etiquetado texto="Servicio del hospital">
          <select
            value={servicio}
            onChange={(e) => setServicio(e.target.value)}
            className="min-h-11 rounded-[12px] bg-relleno-suave px-3 text-cuerpo text-texto"
            data-campo="servicio"
          >
            <option value="">Elige su servicio</option>
            {servicios.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
            <option value={OTRO}>Otro…</option>
          </select>
        </Etiquetado>
        {servicio === OTRO ? (
          <Etiquetado texto="¿Cuál?">
            <input
              value={otro}
              onChange={(e) => setOtro(e.target.value.slice(0, 80))}
              autoComplete="off"
              placeholder="Nutrición clínica"
              className="min-h-11 rounded-[12px] bg-relleno-suave px-3 text-cuerpo text-texto placeholder:text-texto-terciario"
              data-campo="otro"
            />
          </Etiquetado>
        ) : null}
        <Etiquetado texto="Cargo">
          <input
            value={cargo}
            onChange={(e) => setCargo(e.target.value.slice(0, 120))}
            autoComplete="off"
            placeholder="Médica adscrita"
            className="min-h-11 rounded-[12px] bg-relleno-suave px-3 text-cuerpo text-texto placeholder:text-texto-terciario"
            data-campo="cargo"
          />
        </Etiquetado>
        <p className="text-pie text-texto-secundario">
          Al guardar: queda presente en esta junta, entra al directorio y, si quiere, crea su cuenta
          con un código.
          {servicio === OTRO ? " El servicio nuevo se agrega al hospital como «solo asiste»." : ""}
        </p>
        {error ? (
          <p role="alert" className="text-pie font-medium text-rojo-texto">
            {error}
          </p>
        ) : null}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Hoja>
  );
}

function Etiquetado({ texto, children }: { texto: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-pie font-semibold text-texto-secundario">{texto}</span>
      {children}
    </label>
  );
}

function Paso({
  icono,
  titulo,
  tenue,
  children,
}: {
  icono: "cheque" | "persona";
  titulo: string;
  tenue?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <Icono
        nombre={icono}
        tamano={20}
        grosor={2.2}
        className={tenue ? "mt-0.5 text-texto-secundario" : "mt-0.5 text-verde"}
      />
      <span className="flex min-w-0 flex-col gap-0.5">
        <b className="text-subencabezado font-semibold">{titulo}</b>
        <span className="text-pie text-texto-secundario">{children}</span>
      </span>
    </div>
  );
}

/** El QR de su código, el mismo de la hoja de códigos de Acceso (abre directo en «Hola, …»). */
function QrRegistro({ listo, hoja }: { listo: Listo; hoja: DatosHojaRegistro }) {
  const origen = hoja.origen || (typeof window === "undefined" ? "" : window.location.origin);
  const direccion = hoja.codigoHospital ? `${origen}/h/${hoja.codigoHospital}` : null;
  const valor =
    direccion && listo.codigo
      ? `${direccion}${fragmentoDelQr(listo.personaId, listo.codigo)}`
      : null;
  const zona = useZona();
  const qr = useMemo(() => (valor ? trazoQr(valor) : null), [valor]);
  if (!listo.codigo)
    return (
      <p className="rounded-[14px] bg-relleno-suave p-3 text-pie text-texto-secundario">
        Ya estaba en el directorio. Si aún no tiene cuenta, su código está en Personas de la
        colegiada.
      </p>
    );
  if (!qr || !direccion)
    return (
      <p className="rounded-[14px] bg-relleno-suave p-3 text-pie text-texto-secundario">
        Su código para crear su cuenta: <b className="font-mono tracking-wider">{listo.codigo}</b>.
        Pide el QR de registro al jefe del servicio.
      </p>
    );
  const margen = 2;
  const lado = qr.lado + margen * 2;
  const visible = direccion.replace(/^https?:\/\//, "");
  const hoy = fechaEn(new Date(), zona);
  const vence = listo.venceEn && fechaEn(new Date(listo.venceEn), zona);
  return (
    <div
      className="flex flex-wrap items-center gap-4 rounded-[18px] bg-relleno-suave p-4"
      data-qr-registro=""
    >
      <svg
        viewBox={`${-margen} ${-margen} ${lado} ${lado}`}
        role="img"
        aria-label={`QR para que ${listo.nombre} cree su cuenta`}
        shapeRendering="crispEdges"
        className="size-36 shrink-0 rounded-[10px]"
      >
        <rect x={-margen} y={-margen} width={lado} height={lado} fill="#fff" />
        <path d={qr.d} fill="#000" />
      </svg>
      <span className="flex min-w-[12rem] flex-1 flex-col gap-1">
        <b className="text-subencabezado font-semibold">Escanea para crear tu cuenta</b>
        <span className="text-pie text-acento break-words">{visible}</span>
        <span className="text-pie text-texto-secundario">
          Código <b className="font-mono tracking-wider text-texto">{listo.codigo}</b>
          {vence ? ` · vale hasta el ${diaCorto(vence)}` : ""}
          {vence === hoy ? " (hoy)" : ""} · una sola vez
        </span>
        <span className="text-leyenda text-texto-terciario">
          Después, su PIN y sus equipos los ve en Colegiada › Mi acceso.
        </span>
      </span>
    </div>
  );
}
