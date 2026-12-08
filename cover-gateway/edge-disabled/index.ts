// V122 disabled deployment probe. No DB, storage, or auth mutations.
const expected='https://wyghdwjloncxlgynbzhv.supabase.co';
Deno.serve((req: Request) => {
 const valid=Deno.env.get('SUPABASE_URL')===expected;
 return new Response(JSON.stringify({status:'disabled',environment:valid?'test':'invalid',version:122}),{
 status:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
 });
});
