import {countsVisit} from '@/server/beta/funnel';
import {histogram,log} from '@/server/observability';
import {routeTemplates,vitalNames,type VitalName} from '@/features/observability/routes';
import {readAuthConfig} from '@/config/auth';

// Web vitals from families' browsers (src/components/web-vitals.tsx). Only a metric name, a number and a route
// template are kept, as histograms. Nothing is stored per visitor, and GPC/DNT browsers are ignored.
const ms=[50,100,200,300,500,800,1200,1800,2500,4000,6000,10000];
const histograms:Record<VitalName,ReturnType<typeof histogram>>={
  LCP:histogram('rootnest.web_vitals.lcp','ms',ms,'Largest Contentful Paint in browsers.'),
  INP:histogram('rootnest.web_vitals.inp','ms',[16,50,100,200,300,500,800,1200,2000],'Interaction to Next Paint in browsers.'),
  CLS:histogram('rootnest.web_vitals.cls','',[0.01,0.05,0.1,0.15,0.25,0.4,0.6,1],'Cumulative Layout Shift in browsers.'),
  TTFB:histogram('rootnest.web_vitals.ttfb','ms',ms,'Time to first byte in browsers.'),
  FCP:histogram('rootnest.web_vitals.fcp','ms',ms,'First Contentful Paint in browsers.')
};
// A simple per-process allowance so a flood of fake reports can't do more than skew a chart briefly.
let windowStart=0,used=0;
const accepted=()=>{const now=Date.now();if(now-windowStart>1000){windowStart=now;used=0;}return ++used<=50;};
const noContent=()=>new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});

export async function POST(request:Request){
  try{
    const origin=request.headers.get('origin');
    if(origin&&!readAuthConfig(process.env).trustedOrigins.includes(origin))return noContent();
    if(!countsVisit(request.headers)||!accepted())return noContent();
    const text=await request.text();
    if(text.length>512)return noContent();
    const body=JSON.parse(text) as {name?:unknown;value?:unknown;route?:unknown;navigation?:unknown};
    const name=String(body.name) as VitalName,value=Number(body.value),route=String(body.route);
    if(!vitalNames.includes(name)||!Number.isFinite(value)||value<0||value>(name==='CLS'?10:120000)||!routeTemplates.has(route)){log.debug('vitals.rejected');return noContent();}
    const navigation=['navigate','reload','back-forward','back-forward-cache','prerender','restore'].includes(String(body.navigation))?String(body.navigation):'other';
    histograms[name].record(value,{route,navigation});
  }catch{/* malformed reports are ignored */}
  return noContent();
}
