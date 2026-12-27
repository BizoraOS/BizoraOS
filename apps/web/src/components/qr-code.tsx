"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";

/**
 * A QR code for `value` (e.g. a SEP-7 payment link), drawn as an SVG image. Dark
 * modules on a white background in both themes, so every camera can read it.
 */
export function QrCode({
  value,
  label,
  size = 192,
  className,
}: {
  value: string;
  /** Alt text, e.g. "QR code to pay INV-0042". */
  label: string;
  size?: number;
  className?: string;
}) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    QRCode.toString(value, {
      type: "svg",
      margin: 2,
      errorCorrectionLevel: "M",
    })
      .then((svg) => {
        if (!cancelled) {
          setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
        }
      })
      .catch(() => {
        if (!cancelled) setSrc(null);
      });
    return () => {
      cancelled = true;
    };
  }, [value]);

  return src === null ? (
    <div
      className={`animate-pulse rounded-md bg-muted ${className ?? ""}`}
      style={{ width: size, height: size }}
      aria-hidden
    />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element -- a data URI, nothing to optimise
    <img
      src={src}
      alt={label}
      width={size}
      height={size}
      className={`rounded-md border bg-white ${className ?? ""}`}
    />
  );
}
