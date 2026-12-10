import { transactionalHandler } from '../_shared/transactional-handler.ts';

export const handleRequest = transactionalHandler('import_products',200);
if(import.meta.main) Deno.serve(req=>handleRequest(req));
