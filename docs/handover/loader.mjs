import {registerHooks} from 'node:module'
import fs from 'node:fs'
import ts from '../../apps/customer/node_modules/typescript/lib/typescript.js'
registerHooks({
 resolve(id,c,next){if(id.startsWith('@/'))id=new URL('../../apps/'+c.parentURL.split('/apps/')[1].split('/')[0]+'/src/'+id.slice(2),import.meta.url).href;try{return next(id,c)}catch(e){if(id.startsWith('.')||id.startsWith('file:'))for(const ext of ['.tsx','.ts','/index.ts','/index.tsx'])try{return next(id+ext,c)}catch{}throw e}},
 load(url,c,next){if(!/\.tsx?$/.test(url)||url.includes('/node_modules/'))return next(url,c)
 return {shortCircuit:true,format:'module',source:('import.meta.env = {DEV:true, MODE:~test~, VITE_API_BASE_URL:~http://localhost:5000/api/v1~, VITE_ADMIN_USE_FIXTURES:~false~, VITE_ENABLE_PREVIEW_DEMO:~false~, VITE_ENABLE_V1_1_FEATURES:~false~};'.replaceAll('~',String.fromCharCode(34)))+ts.transpileModule(fs.readFileSync(new URL(url),'utf8'),{fileName:url,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText}}
})
// Block network in the frontend unit suites. Test fixtures can replace fetch.
globalThis.fetch = async () => { throw new TypeError('Offline unit test') }
