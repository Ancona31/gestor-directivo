"use client";

import { ErrorRuta } from "../_piso/ErrorRuta";

export default function ErrorCenso(props: { error: unknown; retry: () => void }) {
  return <ErrorRuta {...props} />;
}
