import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const ignored = new Set([".git", "node_modules", ".wrangler", "artifacts"]);
const htmlFiles = [];

async function collect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!ignored.has(entry.name)) await collect(path.join(directory, entry.name));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".html")) {
      htmlFiles.push(path.join(directory, entry.name));
    }
  }
}

await collect(root);
const failures = [];

for (const file of htmlFiles) {
  const html = await readFile(file, "utf8");
  const openingLinks = html.match(/<link\\b/gi) ?? [];
  const completeLinks = html.match(/<link\\b[^>]*>/gi) ?? [];

  if (openingLinks.length !== completeLinks.length) {
    failures.push(`${path.relative(root, file)}: found ${openingLinks.length} opening <link> tags but only ${completeLinks.length} complete tags`);
  }

  if (/href=["'][^"']+\\.css(?:\\?[^"']*)?["']\\s*>>/i.test(html)) {
    failures.push(`${path.relative(root, file)}: stylesheet link has an extra closing angle bracket`);
  }
}

if (failures.length) {
  console.error("Public HTML stylesheet markup check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`Checked stylesheet link markup in ${htmlFiles.length} HTML files.`);
}
