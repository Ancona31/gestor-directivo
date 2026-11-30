import type { Metadata } from "next";
import { Suspense } from "react";
import { Avatar, FilaLista, Lista, Pantalla } from "@/componentes/ui";
import { RUTA_TEMA } from "@/lib/acceso/rutas-acceso";
import { iniciales, periodo } from "@/lib/dominio/plantilla";
import { describirTurnos, leerConfigTurnos } from "@/lib/dominio/turnos";
import { CargandoPantalla, MarcoJefatura } from "./_componentes/MarcoJefatura";
import { AvisosJefatura } from "./_componentes/AvisosJefatura";
import { Salir } from "./_componentes/Salir";
import {
  leerAvisos,
  leerConfiguracion,
  leerDispositivos,
  leerOcupacion,
  leerPlantilla,
  leerRol,
  leerServicio,
  leerTurnosDeHoy,
} from "./datos";

export const metadata: Metadata = { title: "Jefatura · Gestor Directivo" };

export default function PaginaJefatura() {
  return (
    <MarcoJefatura activo="/jefatura">
      <Suspense fallback={<CargandoPantalla titulo="Jefatura" />}>
        <Inicio />
      </Suspense>
    </MarcoJefatura>
  );
}

function Cifra({
  n,
  texto,
  tono = "text-texto",
}: {
  n: number | string;
  texto: string;
  tono?: string;
}) {
  return (
    <div className="esquina-continua flex flex-col rounded-grupo bg-superficie px-4 py-3">
      <span className={`text-titulo-1 tabular-nums ${tono}`}>{n}</span>
      <span className="text-pie text-texto-secundario">{texto}</span>
    </div>
  );
}

async function Inicio() {
  const [
    { jefe, servicio },
    { personas, hoy },
    rol,
    config,
    dispositivos,
    ocupacion,
    turnos,
    avisos,
  ] = await Promise.all([
    leerServicio(),
    leerPlantilla(),
    leerRol(),
    leerConfiguracion(),
    leerDispositivos(),
    leerOcupacion(),
    leerTurnosDeHoy(),
    leerAvisos(),
  ]);
  const activos = personas.filter((p) => p.activo && p.tipo !== "jefe");
  const ausentes = activos.filter((p) => p.ausenteHoy);
  const enRol = rol.filter((r) => r.ordenRol !== null);
  const sigue = rol.find((r) => r.siguiente);
  const configTurnos = leerConfigTurnos(config?.turnos_atencion);
  const anio = Number(hoy.slice(0, 4));

  return (
    <Pantalla titulo="Jefatura" subtitulo={servicio}>
      <div className="flex flex-col gap-8 pb-8">
        <Lista aria-label="Cuenta">
          <FilaLista
            inicio={
              <Avatar
                texto={iniciales(jefe.nombre)}
                semilla={jefe.id}
                tamano="grande"
                className="my-2.5 size-[3.75rem]!"
              />
            }
            titulo={<span className="text-titulo-3">{jefe.nombre}</span>}
            detalle={`Jefe de servicio · ${servicio}`}
          />
          <FilaLista href={RUTA_TEMA} icono="luna" colorIcono="indigo" titulo="Tema" />
        </Lista>

        <div className="grid grid-cols-3 gap-2.5">
          <Cifra n={activos.length} texto="En plantilla" />
          <Cifra n={enRol.length} texto="En el rol" tono="text-acento" />
          <Cifra
            n={ausentes.length}
            texto="Ausentes hoy"
            tono={ausentes.length ? "text-naranja-texto" : "text-texto"}
          />
        </div>

        <AvisosJefatura avisos={avisos} />

        <Lista titulo="Hoy">
          <FilaLista
            href="/jefatura/rol"
            icono="ordenar"
            colorIcono="indigo"
            titulo={sigue?.nombre ?? "Nadie disponible en el rol"}
            detalle="Recibe el siguiente ingreso"
          />
          <FilaLista
            href="/jefatura/turnos"
            icono="reloj"
            colorIcono="naranja"
            titulo="Turnos de atención"
            detalle={describirTurnos(configTurnos)}
            valor={configTurnos ? `${turnos.length} de ${configTurnos.cupo}` : "Apagados"}
          />
          <FilaLista
            href="/jefatura/servicio"
            icono="cama"
            colorIcono="azul"
            titulo="Ocupación"
            detalle={
              ocupacion?.en_cama_ajena
                ? `${ocupacion.en_cama_ajena} en cama de otro servicio`
                : undefined
            }
            valor={
              ocupacion?.camas_censables ? (
                <span
                  data-aviso={(ocupacion.porcentaje ?? 0) > 100 ? "sobreocupacion" : undefined}
                  className={
                    (ocupacion.porcentaje ?? 0) > 100
                      ? "font-semibold text-naranja-texto"
                      : undefined
                  }
                >
                  {`${ocupacion.estancias_activas} de ${ocupacion.camas_censables} · ${ocupacion.porcentaje} %`}
                </span>
              ) : (
                "Sin camas"
              )
            }
          />
          {ausentes.map((p) => (
            <FilaLista
              key={p.id}
              href={`/jefatura/plantilla?persona=${p.id}`}
              icono="calendario"
              colorIcono="gris"
              titulo={p.nombre}
              detalle={`Ausente ${periodo(p.ausenteHoy!.desde, p.ausenteHoy!.hasta, anio)}`}
            />
          ))}
        </Lista>

        <Lista titulo="Administrar">
          <FilaLista
            href="/jefatura/plantilla"
            icono="persona"
            colorIcono="verde"
            titulo="Plantilla"
            valor={String(activos.length)}
          />
          <FilaLista
            href="/jefatura/plantilla/alta"
            transicion="presentar"
            icono="persona-mas"
            colorIcono="verde"
            titulo="Dar de alta a alguien"
          />
          <FilaLista
            href="/jefatura/rol"
            icono="ordenar"
            colorIcono="indigo"
            titulo="Rol de médico tratante"
          />
          <FilaLista
            href="/jefatura/turnos"
            icono="reloj"
            colorIcono="naranja"
            titulo="Turnos de atención"
          />
          <FilaLista
            href="/jefatura/servicio"
            icono="ajustes"
            colorIcono="gris"
            titulo="Configuración del servicio"
          />
          <FilaLista
            href="/jefatura/accesos"
            icono="escudo"
            colorIcono="turquesa"
            titulo="Dispositivos con acceso"
            valor={String(dispositivos.length)}
          />
        </Lista>

        <Salir />
      </div>
    </Pantalla>
  );
}
