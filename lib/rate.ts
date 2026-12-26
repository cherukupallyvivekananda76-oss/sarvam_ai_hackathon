const state=globalThis as typeof globalThis & {__chiefRates?:Map<string,{count:number;reset:number}>};
export function limited(request:Request,scope:string,limit=60):boolean {
  const rates=state.__chiefRates??=new Map();
  const ip=request.headers.get("cf-connecting-ip")||request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()||"unknown";
  const key=`${scope}:${ip}`,now=Date.now();
  const current=rates.get(key);
  if(!current||current.reset<now){rates.set(key,{count:1,reset:now+60_000});return false;}
  current.count++;
  return current.count>limit;
}
