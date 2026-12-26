import { existsSync } from "node:fs";
if(existsSync(".env.local"))process.loadEnvFile(".env.local");
async function main(){
  const { syncCalendar }=await import("../lib/google");
  const interval=Math.max(5,Number(process.env.CALENDAR_SYNC_INTERVAL_MINUTES||60))*60_000;
  async function run(){const result=await syncCalendar(true);console.log(`[calendar sync] ${new Date().toISOString()} ${result.fresh?"fresh":result.reason||"failed"}`);}
  await run();
  setInterval(()=>void run(),interval);
}
void main();
