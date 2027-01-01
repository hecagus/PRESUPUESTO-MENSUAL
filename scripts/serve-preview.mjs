import http from 'node:http';
import { readFile,stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../.preview-os/site/',import.meta.url)),port=Number(process.env.PORT||8769);
const types={'.js':'application/javascript; charset=utf-8','.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.webmanifest':'application/manifest+json; charset=utf-8','.png':'image/png','.gz':'application/octet-stream','.txt':'text/plain'};
const csp="default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
http.createServer(async(req,res)=>{
 try{let url=new URL(req.url,'http://127.0.0.1');const file=path.resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));if(!file.startsWith(root)||!(await stat(file)).isFile())throw Error('not-found');
 const headers={'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':url.pathname==='/sw.js'?'no-cache, no-store, must-revalidate':'no-cache','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Content-Security-Policy':csp};
 if(url.pathname==='/sw.js')headers['Service-Worker-Allowed']='/';
 res.writeHead(200,headers);res.end(req.method==='HEAD'?undefined:await readFile(file));
 }catch{res.writeHead(404);res.end('No encontrado');}
}).listen(port,'127.0.0.1',()=>console.log('Preview aislado http://127.0.0.1:'+port));
