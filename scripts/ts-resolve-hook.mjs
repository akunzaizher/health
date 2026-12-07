import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function resolve(specifier, context, nextResolve) {
  if (specifier.endsWith('?raw') && context.parentURL) {
    const cleanRel = specifier.slice(0, -4);
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const abs = path.resolve(parentDir, cleanRel);
    return {
      url: `${pathToFileURL(abs).href}?raw`,
      shortCircuit: true,
    };
  }

  try {
    return await nextResolve(specifier, context);
  } catch (err) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      context.parentURL &&
      !path.extname(specifier)
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidates = [
        `${specifier}.ts`,
        `${specifier}.tsx`,
        `${specifier}/index.ts`,
        `${specifier}/index.tsx`,
      ];
      for (const candidate of candidates) {
        const abs = path.resolve(parentDir, candidate);
        if (fs.existsSync(abs)) {
          return nextResolve(pathToFileURL(abs).href, context);
        }
      }
    }
    throw err;
  }
}

export async function load(url, context, nextLoad) {
  if (url.endsWith('?raw')) {
    const fileUrl = url.slice(0, -4);
    const absPath = fileURLToPath(fileUrl);
    const text = fs.readFileSync(absPath, 'utf8');
    return {
      format: 'module',
      shortCircuit: true,
      source: `export default ${JSON.stringify(text)};`,
    };
  }
  return nextLoad(url, context);
}
