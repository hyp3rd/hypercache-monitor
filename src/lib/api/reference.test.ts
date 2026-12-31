import { describe, expect, it } from "vitest";
import { buildReference } from "./reference";

// A cut of the cache's OpenAPI document with one of each construct it uses.
const spec = {
  openapi: "3.1.0",
  info: {
    title: "HyperCache HTTP API",
    version: "1.0.0",
    summary: "Client REST API.",
    description: "First paragraph\nstill the first.\n\nSecond paragraph.",
  },
  tags: [
    { name: "cache", description: "Single keys." },
    { name: "meta", description: "Probes." },
  ],
  paths: {
    "/healthz": {
      get: {
        tags: ["meta"],
        summary: "Liveness probe.",
        responses: { "200": { description: "Alive." } },
      },
    },
    "/v1/cache/{key}": {
      parameters: [{ $ref: "#/components/parameters/PathKey" }],
      put: {
        operationId: "putCacheItem",
        tags: ["cache"],
        summary: "Store a value.",
        description: "Body is the raw value.\n",
        parameters: [
          {
            name: "ttl",
            in: "query",
            description: "Go duration.",
            schema: { type: "string" },
          },
        ],
        requestBody: {
          required: true,
          description: "Raw value bytes.",
          content: {
            "application/octet-stream": {
              schema: { type: "string", format: "binary" },
            },
            "text/plain": { schema: { type: "string" } },
          },
        },
        responses: {
          "200": {
            description: "Stored.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/PutResponse" },
                examples: { stored: { value: { key: "greeting", bytes: 5 } } },
              },
            },
          },
          "400": { $ref: "#/components/responses/BadRequest" },
        },
      },
      get: {
        tags: ["cache"],
        summary: "Retrieve a value.",
        responses: { "200": { description: "The value." } },
      },
    },
    "/v1/untagged": { post: { summary: "No tag.", responses: {} } },
  },
  components: {
    parameters: {
      PathKey: {
        name: "key",
        in: "path",
        required: true,
        description: "The cache key.",
        schema: { type: "string" },
      },
    },
    responses: {
      BadRequest: {
        description: "The request is malformed.",
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/ErrorResponse" },
          },
        },
      },
    },
    schemas: {
      PutResponse: {
        type: "object",
        required: ["key", "bytes"],
        properties: {
          key: { type: "string", description: "The key\nthat was stored." },
          bytes: { type: "integer" },
          owners: { type: "array", items: { type: "string" } },
          origin: { $ref: "#/components/schemas/ErrorResponse" },
          state: { type: "string", enum: ["alive", "dead"] },
        },
      },
      ErrorResponse: {
        type: "object",
        properties: { error: { type: "string" }, code: { type: "string" } },
      },
    },
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "opaque-token",
        description: "Every request carries a token.\n",
      },
    },
  },
};

describe("buildReference", () => {
  const reference = buildReference(spec);

  it("reads the title, version and the first paragraph of the description", () => {
    expect(reference.title).toBe("HyperCache HTTP API");
    expect(reference.version).toBe("1.0.0");
    expect(reference.summary).toBe("Client REST API.");
    expect(reference.description).toBe("First paragraph still the first.");
  });

  it("groups operations by tag, in the order the tags are declared", () => {
    expect(reference.groups.map((g) => [g.name, g.operations.length])).toEqual([
      ["cache", 2],
      ["meta", 1],
      ["other", 1],
    ]);
    expect(reference.groups[0]!.description).toBe("Single keys.");
  });

  it("lists the operations of a path in a fixed method order", () => {
    expect(
      reference.groups[0]!.operations.map((o) => `${o.method} ${o.path}`),
    ).toEqual(["GET /v1/cache/{key}", "PUT /v1/cache/{key}"]);
  });

  const put = reference.groups[0]!.operations[1]!;

  it("merges the parameters of the path and of the operation, references resolved", () => {
    expect(put.parameters).toEqual([
      {
        name: "key",
        in: "path",
        required: true,
        type: "string",
        description: "The cache key.",
      },
      {
        name: "ttl",
        in: "query",
        required: false,
        type: "string",
        description: "Go duration.",
      },
    ]);
  });

  it("describes the request body", () => {
    expect(put.body).toEqual({
      required: true,
      description: "Raw value bytes.",
      contentTypes: ["application/octet-stream", "text/plain"],
      schema: { name: null, type: "binary", fields: [] },
    });
  });

  it("describes each response with its schema and example", () => {
    expect(put.responses.map((r) => r.status)).toEqual(["200", "400"]);

    const ok = put.responses[0]!;
    expect(ok.description).toBe("Stored.");
    expect(ok.schema?.name).toBe("PutResponse");
    expect(ok.schema?.fields).toEqual([
      {
        name: "key",
        type: "string",
        required: true,
        description: "The key that was stored.",
      },
      { name: "bytes", type: "integer", required: true, description: "" },
      {
        name: "owners",
        type: "array of string",
        required: false,
        description: "",
      },
      {
        name: "origin",
        type: "ErrorResponse",
        required: false,
        description: "",
      },
      {
        name: "state",
        type: '"alive" | "dead"',
        required: false,
        description: "",
      },
    ]);
    expect(ok.example).toBe('{\n  "key": "greeting",\n  "bytes": 5\n}');

    const bad = put.responses[1]!;
    expect(bad.description).toBe("The request is malformed.");
    expect(bad.schema?.name).toBe("ErrorResponse");
    expect(bad.example).toBeNull();
  });

  it("gives every operation an ID that is unique on the page", () => {
    const ids = reference.groups.flatMap((g) => g.operations.map((o) => o.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(put.id).toBe("putCacheItem");
  });

  it("lists the security schemes", () => {
    expect(reference.securitySchemes).toEqual([
      {
        name: "bearerAuth",
        type: "http",
        scheme: "bearer",
        bearerFormat: "opaque-token",
        description: "Every request carries a token.",
      },
    ]);
  });

  it("makes do with a document that has little in it", () => {
    const bare = buildReference({ openapi: "3.1.0" });
    expect(bare.title).toBe("API");
    expect(bare.groups).toEqual([]);
    expect(bare.securitySchemes).toEqual([]);
  });

  it("refuses something that is not an OpenAPI document", () => {
    expect(() => buildReference(null)).toThrow();
    expect(() => buildReference({ swagger: "2.0" })).toThrow(/openapi/i);
  });
});
