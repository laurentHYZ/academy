/**
 * Writes the committed contract artifacts and fails if they differ from disk.
 * CI runs this with --check; local runs without it regenerate the files.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildOpenApi } from '../contract/openapi';
import { ops } from '../contract/ops';

const root = process.cwd();
const tools = JSON.stringify(
  ops.map((op) => ({
    name: op.id,
    description: op.description,
    method: op.method,
    path: op.path,
    scope: op.scope,
    write: op.write,
    cli: `train ${op.id.replace(/_/g, '-')}`,
  })),
  null,
  2,
) + '\n';

const files: Record<string, string> = {
  'contract/openapi.json': JSON.stringify(buildOpenApi(), null, 2) + '\n',
  'contract/tools.json': tools,
  // Same artifact inside the CLI package, so a global install ships its own copy.
  'cli/tools.json': tools,
};

async function main() {
  const check = process.argv.includes('--check');
  let drift = false;

  for (const [file, content] of Object.entries(files)) {
    const full = path.join(root, file);
    if (check) {
      const current = await readFile(full, 'utf8').catch(() => null);
      if (current !== content) {
        console.error(`[contract] drift: ${file} is stale — run npm run contract:dump`);
        drift = true;
      }
    } else {
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, content);
      console.log(`[contract] wrote ${file}`);
    }
  }

  if (drift) process.exit(1);
  if (check) console.log('[contract] in sync');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
