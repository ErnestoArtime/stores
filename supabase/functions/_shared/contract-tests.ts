import assert from 'node:assert/strict';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.75.1';
type Handler=(req:Request,deps?:{supabase:SupabaseClient})=>Promise<Response>;
export function registerContractTests(handler:Handler,rpc:string,status:number):void{
  const request=(body:string,token='valid')=>new Request('http://localhost/function',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body});
  const mock=(options:{deny?:boolean;error?:string}={})=>({
    auth:{getUser:()=>Promise.resolve({data:{user:options.deny?null:{id:'customer'}},error:options.deny?{message:'Denied'}:null})},
    rpc:(name:string,args:unknown)=>{assert.equal(name,rpc);assert.deepEqual(args,{payload:{tenant_id:'tenant'}});return Promise.resolve({data:{id:'order',total:100},error:options.error?{message:options.error,code:'P0001'}:null});}
  } as unknown as SupabaseClient);
  Deno.test(`${rpc}: authentication required`,async()=>assert.equal((await handler(request('{}',''))).status,401));
  Deno.test(`${rpc}: invalid token rejected`,async()=>assert.equal((await handler(request('{}'),{supabase:mock({deny:true})})).status,401));
  Deno.test(`${rpc}: malformed JSON rejected`,async()=>assert.equal((await handler(request('{'),{supabase:mock()})).status,400));
  Deno.test(`${rpc}: delegates to the transactional database API`,async()=>{
    const result=await handler(request('{"tenant_id":"tenant"}'),{supabase:mock()});assert.equal(result.status,status);assert.equal((await result.json()).total,100);
  });
  Deno.test(`${rpc}: business validation errors preserved`,async()=>{
    const result=await handler(request('{"tenant_id":"tenant"}'),{supabase:mock({error:'Stock insuficiente'})});assert.equal(result.status,400);assert.equal((await result.json()).error,'Stock insuficiente');
  });
  Deno.test(`${rpc}: method rejected`,async()=>assert.equal((await handler(new Request('http://local'))).status,405));
}
