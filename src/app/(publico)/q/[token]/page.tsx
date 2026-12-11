import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { clasesBoton, Esqueleto, IconoRecuadro, MarcaAutoria } from "@/componentes/ui";
import { RUTA_ENTRADA } from "@/lib/acceso/rutas-acceso";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { cirugiaDeTokenCierre, tokenCierreValido } from "@/lib/datos/quirofano/token-cierre";

export const metadata: Metadata = {
  title: "Cierre de la cirugía",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * El QR de la hoja quirúrgica (Q3A): `/q/<token>`. PÁGINA MÍNIMA de Q3A: el formulario de cierre
 * (y el canje que lleva a él) lo construye Q3B; si al integrar ya existe su `/q/[token]`, manda la
 * suya. Aquí solo se reconoce la hoja con la sesión del servicio (`app.cirugia_de_token`, sin
 * consumir el token): sin sesión, a la entrada; con una de otro servicio, de otra unidad, o con la
 * hoja ya cerrada o caducada, no se dice de quién es.
 */
export default function PaginaQr({ params }: PageProps<"/q/[token]">) {
  return (
    <>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 p-gutter py-10">
        <Suspense fallback={<Esqueleto forma="bloque" className="h-64 w-full" />}>
          <Contenido params={params} />
        </Suspense>
      </main>
      <MarcaAutoria lugar="entrada" />
    </>
  );
}

async function Contenido({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const quien = tokenCierreValido(token) ? await capturaVigente() : null;
  const cirugia = quien ? await cirugiaDeTokenCierre(quien.cliente, token) : null;
  const [icono, titulo, texto] = !quien
    ? ([
        "candado",
        "Entra para registrar el cierre",
        "Abre la entrada de tu hospital con tu nombre y PIN; luego vuelve a escanear la hoja.",
      ] as const)
    : cirugia
      ? ([
          "exito",
          "Hoja reconocida",
          "El registro de cómo terminó la cirugía se abre aquí muy pronto. Mientras, regístralo con el jefe del servicio.",
        ] as const)
      : ([
          "atencion",
          "Esta hoja no abre aquí",
          "Es de otro servicio, ya se cerró o caducó.",
        ] as const);
  return (
    <div
      className="flex flex-1 flex-col gap-6"
      data-qr-cierre={cirugia ? "reconocida" : quien ? "no" : "sin-sesion"}
    >
      <div className="flex flex-col items-center gap-3 pt-4 text-center">
        <IconoRecuadro icono={icono} color="gris" className="size-14! rounded-[14px]!" />
        <h1 className="text-titulo-1 text-balance text-texto">{titulo}</h1>
        <p className="text-subencabezado text-pretty text-texto-secundario">{texto}</p>
      </div>
      <div className="mt-auto flex flex-col gap-2.5">
        <Link
          href={quien ? "/quirofano" : RUTA_ENTRADA}
          className={clasesBoton({ tamano: "grande", ancho: "completo" })}
          prefetch={false}
        >
          {quien ? "Ir a Quirófano" : "Ir a la entrada"}
        </Link>
      </div>
    </div>
  );
}
