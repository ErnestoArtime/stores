import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.75.1';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

/** Keep hosted Edge Functions on the same transactional API as the VPS. */
export function transactionalHandler(rpc: 'place_order' | 'import_products', status: number) {
  return async (req: Request, deps?: { supabase: SupabaseClient }): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers });
    if (req.method !== 'POST') return Response.json({error:'Metodo no permitido'},{status:405,headers});
    const authorization=req.headers.get('Authorization') || '';
    if(!authorization.startsWith('Bearer ')) return Response.json({error:'Sesion requerida'},{status:401,headers});
    try {
      const client=deps?.supabase || createClient(Deno.env.get('SUPABASE_URL') || '',Deno.env.get('SUPABASE_ANON_KEY') || '',{
        global:{headers:{Authorization:authorization}},auth:{persistSession:false}
      });
      const {data:user,error:authError}=await client.auth.getUser(authorization.slice(7));
      if(authError||!user.user)return Response.json({error:'Sesion invalida'},{status:401,headers});
      let payload;
      try{payload=await req.json();}catch{return Response.json({error:'JSON invalido'},{status:400,headers});}
      const {data,error}=await client.rpc(rpc,{payload});
      if(error)return Response.json({error:error.message},{status:error.code==='42501'?403:400,headers});
      return Response.json(data,{status,headers});
    } catch {
      return Response.json({error:'Servicio temporalmente no disponible'},{status:503,headers});
    }
  };
}
