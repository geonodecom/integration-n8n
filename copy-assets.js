// Copies icons and codex files next to the compiled code (tsc copies only .ts output).
const { cpSync, statSync } = require('fs');
const copy = (from, to, ext) =>
  cpSync(from, to, { recursive: true, filter: (p) => statSync(p).isDirectory() || ext.test(p) });
copy('nodes', 'dist/nodes', /\.(png|svg|json)$/);
copy('credentials', 'dist/credentials', /\.(png|svg)$/);
