import { readFileSync } from "node:fs";

/** What the API's own description says a request may ask for. The mocked API answers anything, so
 * without this a page can ask for more than the API gives and still pass its tests. */

interface Schema {
  $ref?: string;
  anyOf?: Schema[];
  type?: string;
  enum?: unknown[];
  items?: Schema;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
}
interface Parameter {
  name: string;
  in: string;
  required?: boolean;
  schema: Schema;
}
interface Description {
  paths: Record<string, Record<string, { parameters?: Parameter[] }>>;
  components: { schemas: Record<string, Schema> };
}

const api = JSON.parse(readFileSync("../../docs/api/openapi.json", "utf8")) as Description;

const operations = Object.entries(api.paths)
  .map(([path, methods]) => ({
    methods,
    names: path.split("{").length, // "/products/compare" before "/products/{slug}"
    matches: new RegExp("^" + path.replace(/\{[^}]+\}/g, "[^/]+") + "$"),
  }))
  .sort((a, b) => a.names - b.names);

const between = (n: number, low = -Infinity, high = Infinity) => n >= low && n <= high;

function allows(schema: Schema, value: string): boolean {
  if (schema.$ref) return allows(api.components.schemas[schema.$ref.split("/").at(-1)!]!, value);
  if (schema.anyOf) return schema.anyOf.some((one) => allows(one, value));
  if (schema.enum) return schema.enum.includes(value);
  switch (schema.type) {
    case "integer":
      return /^-?\d+$/.test(value) && between(Number(value), schema.minimum, schema.maximum);
    case "string":
      return between(value.length, schema.minLength, schema.maxLength);
    case "boolean":
      return value === "true" || value === "false";
    case "array":
      return allows(schema.items!, value);
    default:
      return false;
  }
}

/** What the API would refuse in this request's address; empty when it is fine. */
export function refusals(request: Request): string[] {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/")) return []; // a file of the website, not a question to the API
  const method = request.method.toLowerCase();
  const operation = operations.find((o) => o.matches.test(url.pathname) && o.methods[method]);
  if (!operation) return [`${request.method} ${url.pathname} is not in the API`];
  const known = (operation.methods[method]!.parameters ?? []).filter((p) => p.in === "query");
  const given = [...url.searchParams].flatMap(([name, value]) => {
    const parameter = known.find((p) => p.name === name);
    return parameter && allows(parameter.schema, value) ? [] : [`${name}=${value}`];
  });
  const missing = known.filter((p) => p.required && !url.searchParams.has(p.name));
  return [...given, ...missing.map((p) => `${p.name} is missing`)];
}
