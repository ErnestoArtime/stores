import { transactionalHandler } from '../_shared/transactional-handler.ts';

export const handleRequest = transactionalHandler('place_order',201);
if(import.meta.main) Deno.serve(req=>handleRequest(req));
