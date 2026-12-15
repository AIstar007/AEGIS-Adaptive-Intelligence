import {lookup} from './lookup.ts';
Deno.serve(req=>lookup(req,key=>Deno.env.get(key)));
