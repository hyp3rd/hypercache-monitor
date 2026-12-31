import type { ItemEnvelope } from "@/lib/api/keys";
import { remainingAsGoDuration } from "@/lib/duration";
import { decodeBase64, decodeUtf8 } from "@/lib/value-decode";

export interface EditorDefaults {
  /** The current value as text; empty for a new key or a binary value. */
  text: string;
  /** The bytes of a value that is not text, kept to be stored again. */
  original: Uint8Array | null;
  /** The time the key has left, as a TTL; empty when it does not expire. */
  ttl: string;
}

/**
 * What the key editor starts with. The time left comes from `ttl_ms`, a
 * span the cache measured, and not from `expires_at` against the
 * browser's clock: a clock that runs ahead would make a live key look
 * expired, and saving would then silently remove its expiry.
 */
export function editorDefaults(item: ItemEnvelope | undefined): EditorDefaults {
  if (item === undefined) return { text: "", original: null, ttl: "" };

  const bytes = decodeBase64(item.value);
  const text = decodeUtf8(bytes);
  return {
    text: text ?? "",
    original: text === null ? bytes : null,
    ttl:
      item.ttl_ms !== undefined && item.ttl_ms > 0
        ? remainingAsGoDuration(item.ttl_ms)
        : "",
  };
}

/**
 * The value to send. A binary value that nothing replaces is sent again
 * as it is, so that changing only the time to live does not empty it.
 */
export function bodyToStore({
  file,
  text,
  original,
}: {
  file: File | null;
  text: string;
  original: Uint8Array | null;
}): string | Blob | ArrayBuffer {
  if (file !== null) return file;
  if (text === "" && original !== null) {
    return original.slice().buffer;
  }
  return text;
}
