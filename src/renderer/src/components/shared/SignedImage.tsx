import { useState, type ComponentProps, type ReactNode } from "react";

type SignedImageProps = Omit<ComponentProps<"img">, "src" | "onError"> & {
  src: string;
  /** Rendered in place of the image once `src` fails to load. */
  fallback: ReactNode;
};

/**
 * An image from a Halo signed URL (TD-140). Halo signs for 900 seconds but a
 * cached record can outlive that, so an expired URL falls back rather than
 * showing a broken image. The failure is remembered per `src`, so the fresh
 * URL a refetch brings is tried again.
 */
export default function SignedImage({ src, fallback, ...imgProps }: SignedImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  function handleError() {
    setFailedSrc(src);
  }

  if (failedSrc === src) return fallback;
  return <img {...imgProps} src={src} onError={handleError} />;
}
