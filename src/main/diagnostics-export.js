const fs = require('node:fs');
const { randomUUID } = require('node:crypto');

/** Write a file the person chose in a save dialog: complete or not at all,
 * so a failed export never leaves half a file or damages the one it replaces. */
async function writeExportFile(file, text, { fileSystem = fs.promises, nonce = randomUUID } = {}) {
  const temporary = `${file}.${nonce()}.tmp`;
  try {
    await fileSystem.writeFile(temporary, text, {
      encoding: 'utf8',
      mode: 0o600,
    });
    await fileSystem.rename(temporary, file);
  } finally {
    try { await fileSystem.unlink(temporary); } catch { /* best effort */ }
  }
}

async function writeDiagnosticsFile(file, report, options) {
  if (typeof file !== 'string' || !file || !report || typeof report !== 'object') {
    throw new TypeError('a destination and diagnostics report are required');
  }
  await writeExportFile(file, `${JSON.stringify(report, null, 2)}\n`, options);
}

module.exports = { writeDiagnosticsFile, writeExportFile };
