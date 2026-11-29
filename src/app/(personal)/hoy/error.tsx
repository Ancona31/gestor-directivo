"use client";

import { ErrorRuta } from "../_piso/ErrorRuta";

export default function ErrorHoy(props: { error: unknown; retry: () => void }) {
  return <ErrorRuta {...props} />;
}
