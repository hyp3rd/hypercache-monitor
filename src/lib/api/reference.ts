// Turns an OpenAPI document into what the API screen shows: operations
// grouped by tag, with their parameters, request body and responses, and
// every `$ref` followed. It reads the document loosely, because it comes
// from whatever cache version the monitor is pointed at.

export interface SchemaField {
  name: string;
  type: string;
  required: boolean;
  description: string;
}

export interface SchemaView {
  /** The schema's name under `components.schemas`, if it has one. */
  name: string | null;
  type: string;
  /** The properties of an object schema. */
  fields: SchemaField[];
}

export interface ApiParameter {
  name: string;
  in: string;
  required: boolean;
  type: string;
  description: string;
}

export interface ApiResponse {
  status: string;
  description: string;
  schema: SchemaView | null;
  /** An example body, as indented JSON. */
  example: string | null;
}

export interface ApiOperation {
  /** Unique among the operations; usable as an element ID. */
  id: string;
  method: string;
  path: string;
  summary: string;
  description: string;
  parameters: ApiParameter[];
  body: {
    required: boolean;
    description: string;
    contentTypes: string[];
    schema: SchemaView | null;
  } | null;
  responses: ApiResponse[];
}

export interface ApiGroup {
  name: string;
  description: string;
  operations: ApiOperation[];
}

export interface ApiSecurityScheme {
  name: string;
  type: string;
  scheme?: string;
  bearerFormat?: string;
  description: string;
}

export interface ApiReference {
  title: string;
  version: string;
  summary: string;
  description: string;
  securitySchemes: ApiSecurityScheme[];
  groups: ApiGroup[];
}

type Json = Record<string, unknown>;

const METHODS = ["get", "head", "put", "post", "patch", "delete"] as const;
const UNTAGGED = "other";

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

/** Text as one line: YAML block scalars carry their line breaks. */
const oneLine = (value: unknown): string =>
  text(value).replace(/\s+/g, " ").trim();

export function buildReference(document: unknown): ApiReference {
  if (!isObject(document) || typeof document["openapi"] !== "string") {
    throw new Error("Not an OpenAPI document: it has no openapi version.");
  }

  // Follows `#/components/...` references; anything else is left alone.
  const resolve = (value: unknown): { node: Json; name: string | null } => {
    let node = value;
    let name: string | null = null;
    for (let depth = 0; depth < 8 && isObject(node); depth++) {
      const ref = node["$ref"];
      if (typeof ref !== "string" || !ref.startsWith("#/")) break;
      const segments = ref.slice(2).split("/");
      name = segments[segments.length - 1] ?? null;
      node = segments.reduce<unknown>(
        (at, segment) => (isObject(at) ? at[segment] : undefined),
        document,
      );
    }
    return { node: isObject(node) ? node : {}, name };
  };

  const typeOf = (value: unknown): string => {
    const { node, name } = resolve(value);
    if (name !== null) return name;
    if (Array.isArray(node["enum"])) {
      return node["enum"].map((option) => JSON.stringify(option)).join(" | ");
    }
    const type = node["type"];
    if (type === "array") return `array of ${typeOf(node["items"])}`;
    if (type === "string" && node["format"] === "binary") return "binary";
    if (Array.isArray(type)) return type.join(" or ");
    return typeof type === "string" ? type : "any";
  };

  const schemaView = (value: unknown): SchemaView | null => {
    if (!isObject(value)) return null;
    const { node, name } = resolve(value);
    const required = Array.isArray(node["required"]) ? node["required"] : [];
    const properties = isObject(node["properties"]) ? node["properties"] : {};
    return {
      name,
      type: name === null ? typeOf(node) : text(node["type"]) || "object",
      fields: Object.entries(properties).map(([field, schema]) => ({
        name: field,
        type: typeOf(schema),
        required: required.includes(field),
        description: oneLine(resolve(schema).node["description"]),
      })),
    };
  };

  // The schema and example of the first content type, JSON preferred.
  const content = (value: unknown) => {
    const types = isObject(value) ? value : {};
    const media = types["application/json"] ?? Object.values(types)[0];
    const node = isObject(media) ? media : {};
    const examples = isObject(node["examples"])
      ? Object.values(node["examples"])
      : [];
    const first = resolve(examples[0]).node["value"] ?? node["example"];
    return {
      contentTypes: Object.keys(types),
      schema: schemaView(node["schema"]),
      example: first === undefined ? null : JSON.stringify(first, null, 2),
    };
  };

  const parameters = (list: unknown): ApiParameter[] =>
    (Array.isArray(list) ? list : []).map((item) => {
      const { node } = resolve(item);
      return {
        name: text(node["name"]),
        in: text(node["in"]),
        required: node["required"] === true,
        type: typeOf(node["schema"]),
        description: oneLine(node["description"]),
      };
    });

  const groups = new Map<string, ApiGroup>();
  for (const tag of Array.isArray(document["tags"]) ? document["tags"] : []) {
    if (isObject(tag) && typeof tag["name"] === "string") {
      groups.set(tag["name"], {
        name: tag["name"],
        description: oneLine(tag["description"]),
        operations: [],
      });
    }
  }

  const paths = isObject(document["paths"]) ? document["paths"] : {};
  for (const [path, item] of Object.entries(paths)) {
    if (!isObject(item)) continue;
    const shared = parameters(item["parameters"]);

    for (const method of METHODS) {
      const operation = item[method];
      if (!isObject(operation)) continue;

      const body = isObject(operation["requestBody"])
        ? resolve(operation["requestBody"]).node
        : null;
      const responses = isObject(operation["responses"])
        ? operation["responses"]
        : {};
      const tag =
        (Array.isArray(operation["tags"]) ? text(operation["tags"][0]) : "") ||
        UNTAGGED;

      if (!groups.has(tag)) {
        groups.set(tag, { name: tag, description: "", operations: [] });
      }
      groups.get(tag)!.operations.push({
        id:
          text(operation["operationId"]) ||
          `${method}${path.replace(/[^a-zA-Z0-9]+/g, "-")}`,
        method: method.toUpperCase(),
        path,
        summary: oneLine(operation["summary"]),
        description: oneLine(operation["description"]),
        parameters: [...shared, ...parameters(operation["parameters"])],
        body:
          body === null
            ? null
            : {
                required: body["required"] === true,
                description: oneLine(body["description"]),
                ...(({ contentTypes, schema }) => ({ contentTypes, schema }))(
                  content(body["content"]),
                ),
              },
        responses: Object.entries(responses)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([status, response]) => {
            const { node } = resolve(response);
            const { schema, example } = content(node["content"]);
            return {
              status,
              description: oneLine(node["description"]),
              schema,
              example,
            };
          }),
      });
    }
  }

  const info = isObject(document["info"]) ? document["info"] : {};
  const components = isObject(document["components"])
    ? document["components"]
    : {};
  const schemes = isObject(components["securitySchemes"])
    ? components["securitySchemes"]
    : {};

  return {
    title: text(info["title"]) || "API",
    version: text(info["version"]),
    summary: oneLine(info["summary"]),
    description: oneLine(text(info["description"]).split(/\n\s*\n/)[0]),
    securitySchemes: Object.entries(schemes).map(([name, scheme]) => {
      const node = isObject(scheme) ? scheme : {};
      return {
        name,
        type: text(node["type"]),
        ...(typeof node["scheme"] === "string"
          ? { scheme: node["scheme"] }
          : {}),
        ...(typeof node["bearerFormat"] === "string"
          ? { bearerFormat: node["bearerFormat"] }
          : {}),
        description: oneLine(node["description"]),
      };
    }),
    groups: [...groups.values()].filter((g) => g.operations.length > 0),
  };
}
