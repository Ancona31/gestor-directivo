import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { CargandoEmbudo, ErrorAlCargar } from "@/componentes/censo/ingreso/Estados";
import {
  ProgramarSinProtocolo,
  type MarcaSinProtocolo,
} from "@/componentes/censo/salidas/ProgramarSinProtocolo";
import { ProgramarDirecto } from "@/componentes/censo/salidas/ProgramarDirecto";
import { EstadoVacio, clasesBoton } from "@/componentes/ui";
import { leerQuien } from "@/app/(personal)/_piso/datos";
import { leerCensoDelDia, type CensoDeAlgunos } from "@/lib/datos/censo";
import { exigirCaptura } from "@/lib/datos/censo/exigir-captura";
import { verProgramarDirecto } from "@/lib/datos/censo/operaciones";
import { puedeProgramar } from "@/lib/datos/quirofano/programar";
import {
  gravesSinCubrir,
  leyendaLabsAlterados,
  leyendaSinProtocolo,
  motivosDelProtocolo,
  puedeProgramarSinProtocolo,
} from "@/lib/dominio/censo";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { rutaProgramar, rutaUrgenciaDe } from "@/lib/navegacion/programar";

export const metadata: Metadata = { title: "Programar sin protocolo · Censo" };

/**
 * «Programar sin protocolo» (1509; Ángel, 30 dic). Solo jefe y médicos de base (la base lo comprueba
 * desde la sesión; aquí solo no se ofrece a los demás). El paciente grave va directo a «Solicitar
 * urgencia»; los demás, también el operado, ven lo que falta y siguen a «Mi servicio». En protocolo
 * con Hb para transfundir o glucosa no operable (0960; Ángel, 11 dic) es «Programar de todos modos»,
 * con motivo, y queda registrado con el valor.
 */
export default function Pagina({ params }: PageProps<"/censo/[estancia]/sin-protocolo">) {
  return (
    <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col">
      <Suspense fallback={<CargandoEmbudo />}>
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}

async function Contenido({ params }: { params: Promise<{ estancia: string }> }) {
  const { estancia } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(estancia)) notFound();
  const { cliente } = await exigirCaptura();
  let censo: CensoDeAlgunos;
  let quien: Awaited<ReturnType<typeof leerQuien>>;
  try {
    [censo, quien] = await Promise.all([
      leerCensoDelDia(cliente, new Date(), { estancias: [estancia] }),
      leerQuien(),
    ]);
  } catch {
    return (
      <ErrorAlCargar mensaje="No hubo respuesta del servidor. Revisa la conexión e intenta de nuevo." />
    );
  }
  const f = censo.pacientes.find((x) => x.estancia_id === estancia);
  const ficha = (
    <Link href={f ? `/censo?paciente=${f.estancia_id}` : "/censo"} className={clasesBoton({})}>
      {f ? "Ir a la ficha" : "Ir al censo"}
    </Link>
  );
  if (!f)
    return (
      <EstadoVacio
        icono="bandeja"
        titulo="No está en el censo"
        descripcion="El paciente ya egresó o no es de este servicio."
        className="mt-16"
        accion={ficha}
      />
    );
  const j = f.protocolo;
  const rol = quien.tipo ?? (quien.esJefe ? "jefe" : null);
  const labs = {
    hb: f.labs.hb,
    tp: f.labs.tp,
    plaquetas: f.labs.plaquetas,
    glucosa: f.labs.glucosa,
    tsh: f.labs.tsh,
  };
  // Solo en protocolo: en los demás, el valor se dice en la advertencia y no pide motivo.
  const enProtocolo = f.estado === "recien_ingresado" || f.estado === "listo_para_programar";
  // Con una marca puesta, se queda aquí: es donde se deshace.
  const conMarca =
    (enProtocolo || f.estado === "programado") &&
    !!(j?.sin_protocolo_completo || j?.labs_alterados);
  if (f.grave && !conMarca && puedeProgramarSinProtocolo(rol))
    redirect(rutaUrgenciaDe(f.estancia_id));
  const graves = enProtocolo ? gravesSinCubrir(j) : [];
  if (j && graves.length > 0) {
    if (!puedeProgramarSinProtocolo(rol))
      return (
        <EstadoVacio
          icono="candado"
          titulo="Solo el jefe y los médicos de base"
          descripcion={`${graves.map((g) => g.texto).join(" · ")}. Programar de todos modos es una excepción con motivo; pídesela a ellos.`}
          className="mt-16"
          accion={ficha}
        />
      );
    const detienen = motivosDelProtocolo(j, f.estancia_id, labs, censo.config).filter(
      (m) => m.clave !== "estado" && m.clave !== "detencion",
    );
    return (
      <ProgramarSinProtocolo
        estanciaId={f.estancia_id}
        nombre={f.paciente.nombre}
        faltan={detienen.map((m) => ({ texto: m.texto, rojo: m.nivel === "rojo" }))}
        marcas={[]}
      />
    );
  }
  const s = j?.sin_protocolo_completo;
  const la = j?.labs_alterados;
  const marcas: MarcaSinProtocolo[] = [];
  if (la)
    marcas.push({
      tipo: "labs",
      id: la.id,
      leyenda: leyendaLabsAlterados(j) ?? "Programar con labs alterados",
      puedeDeshacer: la.puede_deshacer,
      esUrgenciaAceptada: false,
    });
  if (s)
    marcas.push({
      tipo: "protocolo",
      id: s.id,
      leyenda: leyendaSinProtocolo(j) ?? "Sin protocolo completo",
      puedeDeshacer: s.puede_deshacer,
      esUrgenciaAceptada: s.origen === "urgencia_aceptada",
    });
  if (j && conMarca && marcas.length)
    return (
      <ProgramarSinProtocolo
        estanciaId={f.estancia_id}
        nombre={f.paciente.nombre}
        faltan={motivosDelProtocolo(
          { ...j, motivos: [...(la?.valores ?? []), ...(s?.faltan ?? [])] },
          f.estancia_id,
          labs,
          censo.config,
        ).map((m) => ({ texto: m.texto, rojo: m.nivel === "rojo" }))}
        marcas={marcas}
      />
    );
  if (!puedeProgramarSinProtocolo(rol))
    return (
      <EstadoVacio
        icono="candado"
        titulo="Solo el jefe y los médicos de base"
        descripcion="Programar sin protocolo es de ellos; pídeselo."
        className="mt-16"
        accion={ficha}
      />
    );
  // Sin motivo (1509): la base dice qué falta y si algo no deja.
  let directo: Awaited<ReturnType<typeof verProgramarDirecto>>;
  let daDia: boolean | null;
  try {
    [directo, daDia] = await Promise.all([
      verProgramarDirecto(cliente, f.estancia_id),
      puedeProgramar(cliente),
    ]);
  } catch {
    return (
      <ErrorAlCargar mensaje="No hubo respuesta del servidor. Revisa la conexión e intenta de nuevo." />
    );
  }
  const { impide } = directo;
  if (impide) {
    const enMiServicio = daDia && (impide.clave === "listo" || impide.clave === "programado");
    return (
      <EstadoVacio
        icono={impide.clave === "listo" ? "cheque" : "atencion"}
        titulo={impide.texto}
        descripcion={f.paciente.nombre}
        className="mt-16"
        accion={
          enMiServicio ? (
            <Link
              href={impide.clave === "listo" ? rutaProgramar(f.estancia_id) : RUTA_QUIROFANO}
              className={clasesBoton({})}
            >
              Ir a «Mi servicio»
            </Link>
          ) : (
            ficha
          )
        }
      />
    );
  }
  return (
    <ProgramarDirecto
      estanciaId={f.estancia_id}
      nombre={f.paciente.nombre}
      faltan={directo.faltan.map((m) => ({ texto: m.texto, rojo: m.nivel === "rojo" }))}
      daDia={daDia !== false}
      yaPuesta={!!directo.vigente}
      rutaMiServicio={rutaProgramar(f.estancia_id)}
    />
  );
}
