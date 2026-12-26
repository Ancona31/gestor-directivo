import http from "node:http";
const A={"access-control-allow-origin":"*","access-control-allow-headers":"*, authorization, apikey, content-type, x-client-info, content-profile, accept-profile, prefer, x-supabase-api-version","access-control-allow-methods":"*","access-control-expose-headers":"*"};
http.createServer((q,s)=>{
 if(q.method==="OPTIONS"){s.writeHead(204,A);return s.end()}
 const r=q.url.startsWith("/rest/v1")?[+process.env.REST,q.url.slice(8)||"/"]:q.url.startsWith("/auth/v1")?[+process.env.AUTH,q.url.slice(8)]:null;
 if(!r){s.writeHead(404,A);return s.end("{}")}
 const h={...q.headers}; if(!h.authorization&&h.apikey)h.authorization="Bearer "+h.apikey;
 const p=http.request({port:r[0],host:"127.0.0.1",path:r[1],method:q.method,headers:h},t=>{if(t.statusCode>=400)console.log(t.statusCode,q.method,q.url);s.writeHead(t.statusCode,{...t.headers,...A});t.pipe(s)});
 p.on("error",e=>{s.writeHead(502,A);s.end(String(e))}); q.pipe(p);
}).listen(+process.env.PUERTA,"127.0.0.1");
