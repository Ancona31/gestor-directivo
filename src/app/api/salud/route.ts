import { NextResponse } from "next/server";

export function GET() {
  return NextResponse.json({
    estado: "ok",
    entorno: process.env.VERCEL_ENV ?? "local",
    version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev",
    hora: new Date().toISOString(),
  });
}
