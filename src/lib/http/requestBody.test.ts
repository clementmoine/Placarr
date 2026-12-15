import { NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  INVALID_BODY_ERROR,
  readJsonBody,
  requiredText,
  requiredTextList,
} from "./requestBody";

const schema = z.object({
  name: requiredText("Name is required"),
  count: z.number().nullish(),
});

function request(body?: string) {
  return new Request("http://localhost/api/x", { method: "POST", body });
}

async function refusal(result: unknown) {
  expect(result).toBeInstanceOf(NextResponse);
  const response = result as NextResponse;
  return { status: response.status, body: await response.json() };
}

describe("readJsonBody", () => {
  it("rend le corps validé, sans les champs inconnus", async () => {
    const body = await readJsonBody(
      request(JSON.stringify({ name: " Inari ", count: 2, autre: true })),
      schema,
    );
    expect(body).toEqual({ name: "Inari", count: 2 });
  });

  it("n'invente pas de clé absente : un PATCH distingue absent et null", async () => {
    const body = await readJsonBody(request('{"name":"a"}'), schema);
    expect("count" in (body as object)).toBe(false);
  });

  it("refuse en 400 avec le message déclaré par le champ", async () => {
    for (const raw of ['{"name":"  "}', '{"name":3}', "{}"]) {
      expect(await refusal(await readJsonBody(request(raw), schema))).toEqual({
        status: 400,
        body: { error: "Name is required", field: "name" },
      });
    }
  });

  it("donne le message commun quand le champ n'en déclare pas", async () => {
    const raw = '{"name":"a","count":"deux"}';
    expect(await refusal(await readJsonBody(request(raw), schema))).toEqual({
      status: 400,
      body: { error: INVALID_BODY_ERROR, field: "count" },
    });
  });

  it("refuse un JSON illisible, vide ou qui n'est pas un objet", async () => {
    for (const raw of ["pas du json", undefined, "", "null", "[]"]) {
      expect(await refusal(await readJsonBody(request(raw), schema))).toEqual({
        status: 400,
        body: { error: INVALID_BODY_ERROR },
      });
    }
  });

  it("lit un corps vide comme un objet vide quand la route l'accepte", async () => {
    const optional = z.object({ reset: z.boolean().nullish() });
    const options = { allowEmpty: true };
    expect(await readJsonBody(request(), optional, options)).toEqual({});
    expect(await readJsonBody(request("  "), optional, options)).toEqual({});
    const broken = await readJsonBody(request("{"), optional, options);
    expect((await refusal(broken)).status).toBe(400);
  });

  it("garde la forme d'erreur propre à la route", async () => {
    const result = await readJsonBody(request("{}"), schema, {
      errorBody: (message) => ({ ok: false, reason: message }),
    });
    expect(await refusal(result)).toEqual({
      status: 400,
      body: { ok: false, reason: "Name is required" },
    });
  });
});

describe("requiredTextList", () => {
  const listed = z.object({ names: requiredTextList("Provide a name") });

  it("rogne et écarte les vides", async () => {
    const raw = '{"names":[" a ",""," "]}';
    expect(await readJsonBody(request(raw), listed)).toEqual({ names: ["a"] });
  });

  it("refuse une liste absente, vide ou qui contient autre chose", async () => {
    for (const raw of ["{}", '{"names":[" "]}', '{"names":["a",3]}']) {
      const result = await refusal(await readJsonBody(request(raw), listed));
      expect(result.status).toBe(400);
      expect(result.body.error).toBe("Provide a name");
    }
  });
});
