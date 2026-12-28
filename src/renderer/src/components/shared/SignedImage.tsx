import { useState, type ComponentProps, type ReactNode } from "react";

type SignedImageProps = Omit<ComponentProps<"img">, "src" | "onError"> & {
  /** Null while the slot has no processed image; the fallback shows then too. */
  src: string | null | undefined;
  /** Rendered in place of the image when there is no `src` or it fails to load. */
  fallback: ReactNode;
};

/**
 * An image from a Halo signed URL (TD-140). Halo signs for 900 seconds but a
 * cached record can outlive that, so an expired URL falls back rather than
 * showing a broken image. The failure is remembered per `src`, so the fresh
 * URL a refetch brings is tried again.
 */
export default function SignedImage({ src, fallback, ...imgProps }: SignedImageProps): ReactNode {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) return fallback;

  function handleError() {
    setFailedSrc(src ?? null);
  }

  return <img {...imgProps} src={src} onError={handleError} />;
}
