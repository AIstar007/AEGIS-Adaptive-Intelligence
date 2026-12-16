import {receive} from './receive.ts';
Deno.serve(req=>receive(req,name=>Deno.env.get(name)));
