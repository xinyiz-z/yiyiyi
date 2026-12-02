import { cp, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const source = join(projectRoot, 'web');
const destination = join(projectRoot, 'dist', 'web');
await mkdir(destination, { recursive: true });
await cp(source, destination, { recursive: true });