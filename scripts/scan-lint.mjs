// Runs the lint of n8n's community package scanner (the check n8n's review runs) on this repo
// before publishing. The scanner itself only treats errors as failures; here warnings fail too,
// because the review rejects packages for them.
// The scanner is installed into .scanner/ (see `npm run scan`), apart from the project's own
// dependencies: installing it into node_modules lets npm upgrade TypeScript and break the build.
const { lintDirectory, SOURCE_FILE_PATTERNS } = await import(
  new URL('../.scanner/node_modules/@n8n/scan-community-package/dist/scanner.js', import.meta.url)
);

const result = await lintDirectory(process.cwd(), SOURCE_FILE_PATTERNS);
const problems = [...(result.findings ?? []), ...(result.warnings ?? [])];
for (const p of problems) console.error(`${p.file}:${p.line}:${p.column}  ${p.message}  (${p.rule})`);
if (!result.passed || problems.length > 0) {
  console.error(result.message ?? `${problems.length} problem(s) from the n8n scanner lint`);
  process.exit(1);
}
console.log('n8n scanner lint: no errors or warnings');
