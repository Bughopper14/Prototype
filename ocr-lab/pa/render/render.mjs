// node render.mjs <form.json> <out.html>   (form.json = {form, masters?, today?})
import {build} from '../../../node_modules/.pnpm/esbuild@0.25.12/node_modules/esbuild/lib/main.js';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const outfile = path.join(here, '_bundle.mjs');
await build({
  entryPoints: [path.join(here, 'harness.tsx')], outfile, bundle: true, platform: 'node', format: 'esm', jsx: 'automatic', logLevel: 'error', nodePaths: [path.join(root, 'apps/frontend/node_modules'), path.join(root, 'node_modules')],
  alias: {'@': path.join(root, 'apps/frontend/src'), '@liugong/shared': path.join(root, 'packages/shared/src/index.ts')},
  loader: {'.css': 'empty', '.png': 'dataurl', '.svg': 'dataurl'},
  banner: {js: "import {createRequire as __cr} from 'node:module'; const require = __cr(import.meta.url); globalThis.window = globalThis.window || {addEventListener(){}, removeEventListener(){}, dispatchEvent(){return true}, matchMedia(){return {matches:false,addEventListener(){},removeEventListener(){}}}, location:{origin:'',href:''}, localStorage:{getItem(){return null},setItem(){}}}; globalThis.localStorage = window.localStorage; globalThis.document = globalThis.document || {};"},
});
const {render} = await import(pathToFileURL(outfile).href);
const input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const html = render(input.form, input.masters, input.today || '2026-12-04');
fs.writeFileSync(process.argv[3], html);
console.log('rendered', html.length, 'chars');
