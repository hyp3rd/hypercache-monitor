import { z } from "zod";

// Environment for the browser bundle: only NEXT_PUBLIC_* variables reach
// it. There are none, because the browser talks only to this app and
// never needs the cache's address or a token. Server settings must not be
// added here.

const schema = z.object({});

const parsed = schema.safeParse({});

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
    .join("\n");
  throw new Error(`Invalid client environment:\n${issues}`);
}

export const clientEnv = parsed.data;
