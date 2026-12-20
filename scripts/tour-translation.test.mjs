import test from "node:test";
import assert from "node:assert/strict";
import { createTourTranslationDrafts, validateTourTranslationSource } from "../functions/_shared/tour-translations.js";

const languages = ["ar","ru","pl","fr","es","de"];
const source = {
  name: "Blue Hole Test Expedition",
  slug: "blue-hole-test-expedition",
  description: "08:30 departure. Return at 17:00. Includes lunch, hotel transfers, mask and life jacket. Price €35 per person.",
  price: "€35",
  duration: "08:30–17:00 (8.5 hours)",
  category: "sea"
};
const pageKey = "tour-blue-hole-test-expedition";
const validPageKey = value => /^tour-[a-z0-9-]+$/.test(value);
const digest = async value => {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
};
const rowHash = row => digest(JSON.stringify({
  title: row.title, description: row.description, intro: row.intro, body: row.body
}));

function fakeDb(seedRows = [], seedMeta = [], beforeBatch = null) {
  const rows = new Map(seedRows.map(row => [row.language, { page_key: pageKey, ...structuredClone(row) }]));
  const meta = new Map(seedMeta.map(row => [row.language, structuredClone(row)]));
  const db = {
    prepare(sql) {
      return {
        sql,
        args: [],
        bind(...args) { this.args = args; return this; },
        async all() {
          if (sql.includes("FROM page_content")) return { results: [...rows.values()].map(row => structuredClone(row)) };
          if (sql.includes("FROM tour_translation_meta")) return { results: [...meta.values()].map(row => structuredClone(row)) };
          throw new Error("Unexpected SELECT: " + sql);
        }
      };
    },
    async batch(statements) {
      if (beforeBatch) await beforeBatch(rows, meta);
      for (const statement of statements) {
        if (statement.sql.includes("INSERT INTO page_content")) {
          const [key, language, title, description, intro, body, oldTitle, oldDescription, oldIntro, oldBody] = statement.args;
          const previous = rows.get(language);
          const snapshotMatches = previous
            ? previous.title === oldTitle && previous.description === oldDescription &&
              previous.intro === oldIntro && previous.body === oldBody
            : oldTitle === null && oldDescription === null && oldIntro === null && oldBody === null;
          if (snapshotMatches && (!previous || previous.status === "draft")) rows.set(language, {
            page_key: key, language, title, description, intro, body, status: "draft"
          });
        } else if (statement.sql.includes("INSERT INTO tour_translation_meta")) {
          const [key, language, sourceHash, generatedHash, checkKey, checkLanguage, title, description, intro, body] = statement.args;
          const current = rows.get(language);
          if (current && current.page_key === checkKey && current.language === checkLanguage &&
              current.status === "draft" && current.title === title && current.description === description &&
              current.intro === intro && current.body === body) {
            meta.set(language, { page_key:key, language, source_hash:sourceHash, generated_hash:generatedHash });
          }
        } else throw new Error("Unexpected batch statement: " + statement.sql);
      }
      return statements.map(() => ({ success: true }));
    }
  };
  return { db, rows, meta };
}
function fakeAi({ omit = null, badPrice = false } = {}) {
  const calls = [];
  return {
    calls,
    async run(model, options) {
      assert.ok(["@cf/google/gemma-4-26b-a4b-it", "@cf/qwen/qwen3.8-27b"].includes(model));
      const prompt = JSON.parse(options.messages[1].content);
      calls.push(prompt.target_languages);
      return {
        response: JSON.stringify(Object.fromEntries(prompt.target_languages
          .filter(language => language !== omit)
          .map(language => [language, {
            title: language + " Blue Hole",
            description: language + " includes lunch and transfers",
            intro: language + " introduction",
            body: language + " €" + (badPrice ? "99" : "35") + " · " + source.duration +
              " · 08:30 · 17:00 · lunch · hotel transfers · mask · life jacket"
          }])
        ))
      };
    }
  };
}

test("falls back to a second Workers AI model when the primary returns an empty response", async () => {
  const { db, rows, meta } = fakeDb();
  const models = [];
  const ai = {
    async run(model, options) {
      models.push(model);
      if (model === "@cf/google/gemma-4-26b-a4b-it") {
        return { choices: [{ finish_reason: "stop", message: { content: null, refusal: null } }] };
      }
      const prompt = JSON.parse(options.messages[1].content);
      return {
        response: JSON.stringify(Object.fromEntries(prompt.target_languages.map(language => [language, {
          title: language + " Blue Hole",
          description: language + " includes lunch and transfers",
          intro: language + " introduction",
          body: language + " €35 · " + source.duration + " · 08:30 · 17:00 · lunch · hotel transfers · mask · life jacket"
        }])))
      };
    }
  };
  const result = await createTourTranslationDrafts(db, ai, source, validPageKey);
  assert.equal(result.generated, 6);
  assert.equal(rows.size, 6);
  assert.equal(meta.size, 6);
  assert.ok(models.includes("@cf/google/gemma-4-26b-a4b-it"));
  assert.ok(models.includes("@cf/qwen/qwen3.8-27b"));
});

test("creates all six supported non-English languages as drafts only", async () => {
  const { db, rows, meta } = fakeDb();
  const ai = fakeAi();
  const result = await createTourTranslationDrafts(db, ai, source, validPageKey);
  assert.equal(result.generated, 6);
  assert.deepEqual(new Set(result.languages), new Set(languages));
  assert.equal(rows.size, 6);
  assert.ok([...rows.values()].every(row => row.status === "draft"));
  assert.equal(meta.size, 6);
  assert.ok(ai.calls.length >= 1);
});

test("preserves published, legacy and manually edited translations", async () => {
  const published = { language: "ar", status: "published", title: "Human Arabic", description: "Human description", intro: "Human intro", body: "Human body" };
  const legacy = { language: "ru", status: "draft", title: "Legacy Russian", description: "Legacy description", intro: "Legacy intro", body: "Legacy body" };
  const manual = { language: "fr", status: "draft", title: "Edited French", description: "Edited description", intro: "Edited intro", body: "Edited by a human" };
  const autoOriginal = { title: "Old Italian", description: "Old description", intro: "Old intro", body: "Old body" };
  const auto = { language: "it", status: "draft", ...autoOriginal };
  const { db, rows } = fakeDb([published, legacy, manual, auto], [
    { language: "fr", source_hash: "old", generated_hash: "not-the-manual-content" },
    { language: "it", source_hash: "old", generated_hash: await rowHash(autoOriginal) }
  ]);
  const ai = fakeAi();
  const result = await createTourTranslationDrafts(db, ai, source, validPageKey);
  assert.equal(rows.get("ar").title, "Human Arabic");
  assert.equal(rows.get("ru").title, "Legacy Russian");
  assert.equal(rows.get("fr").body, "Edited by a human");
  assert.equal(rows.get("it").status, "draft");
  assert.equal(rows.get("it").title, "Old Italian"); // Unsupported legacy locale is left untouched.
  assert.equal(result.preserved_manual, 3);
});

test("retranslates only tracked generated drafts after source changes", async () => {
  const previous = { title: "Old German", description: "Old", intro: "Old", body: "Old €35 08:30–17:00 (8.5 hours)" };
  const generated = { language: "de", status: "draft", ...previous };
  const { db, rows } = fakeDb([generated], [{
    language: "de", source_hash: "old-source", generated_hash: await rowHash(previous)
  }]);
  const changedSource = { ...source, description: source.description + " Free drinking water included." };
  const result = await createTourTranslationDrafts(db, fakeAi(), changedSource, validPageKey);
  assert.equal(result.generated, 6);
  assert.notEqual(rows.get("de").title, "Old German");
  assert.equal(rows.get("de").status, "draft");
});

test("saves nothing when any language field is missing", async () => {
  const { db, rows, meta } = fakeDb();
  await assert.rejects(
    createTourTranslationDrafts(db, fakeAi({ omit: "es" }), source, validPageKey),
    /AI response for es failed JSON\/schema validation/
  );
  assert.equal(rows.size, 0);
  assert.equal(meta.size, 0);
});

test("rejects changed prices before writing any draft", async () => {
  const { db, rows, meta } = fakeDb();
  await assert.rejects(
    createTourTranslationDrafts(db, fakeAi({ badPrice: true }), source, validPageKey),
    /Price or duration changed/
  );
  assert.equal(rows.size, 0);
  assert.equal(meta.size, 0);
});

test("does not create translations without an AI binding or a valid slug", async () => {
  const { db, rows } = fakeDb();
  await assert.rejects(createTourTranslationDrafts(db, null, source, validPageKey), /binding is not configured/);
  await assert.rejects(createTourTranslationDrafts(db, fakeAi(), { ...source, slug: "رحلة" }, validPageKey), /Valid English tour slug/);
  assert.equal(rows.size, 0);
});


test("compare-and-swap preserves a human edit made while AI generation is running", async () => {
  const original = { language:"de", status:"draft", title:"AI old title", description:"AI old description", intro:"AI old intro", body:"AI old body" };
  const originalContent = { title:original.title, description:original.description, intro:original.intro, body:original.body };
  const { db, rows, meta } = fakeDb([original], [{
    language:"de", source_hash:"old-source", generated_hash:await rowHash(originalContent)
  }], async currentRows => {
    const current = currentRows.get("de");
    current.title = "Human changed title during generation";
    current.body = "Human revised body; preserve this";
  });
  const result = await createTourTranslationDrafts(db, fakeAi(), source, validPageKey);
  assert.equal(rows.get("de").title, "Human changed title during generation");
  assert.equal(rows.get("de").body, "Human revised body; preserve this");
  assert.equal(meta.get("de").generated_hash, await rowHash(originalContent));
  assert.equal(meta.get("de").source_hash, "old-source");
  assert.equal(result.generated, 5);
  assert.equal(result.skipped_concurrent, 1);
  assert.ok(!result.languages.includes("de"));
});

test("validates translation source field lengths and total input size", () => {
  assert.equal(validateTourTranslationSource(source).title, source.name);
  assert.throws(() => validateTourTranslationSource({ ...source, name: "x".repeat(181) }), /name exceeds/);
  assert.throws(() => validateTourTranslationSource({ ...source, description: "x".repeat(6001) }), /description exceeds/);
  assert.throws(() => validateTourTranslationSource({ ...source, price: "€".repeat(81) }), /price exceeds/);
  assert.throws(() => validateTourTranslationSource({ ...source, duration: "x".repeat(121) }), /duration exceeds/);
  assert.throws(() => validateTourTranslationSource({ ...source, category: "x".repeat(81) }), /category exceeds/);
  assert.throws(() => validateTourTranslationSource(null), /must be an object/);
});
