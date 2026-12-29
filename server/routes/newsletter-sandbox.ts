import express from "express";
import rateLimit from "express-rate-limit";
import { visitorRateLimitKey } from "../lib/rate-limit-key";
import { createMailupOAuthDev } from "../lib/newsletter-mailup-oauth-dev";
import { MAILUP_QA_ADDRESS } from "../lib/newsletter-mailup-dev";
import { createNewsletterSandbox } from "../lib/newsletter-sandbox";
import { devGa4Configured, newDevGa4Identity, parseDevGa4Events, transmitDevGa4 } from "../lib/newsletter-ga4-dev";

const HOST = "https://b2c-dev.onrender.com";
export function isNewsletterSandboxEnabled(env: NodeJS.ProcessEnv = process.env) {
  return env.APP_ENV === "preview" && env.RENDER_SERVICE_ID === "srv-d7b7d7qdbo4c73b1st8g" && env.RENDER_GIT_BRANCH === "dev";
}

/** Separate, bounded synthetic-only sandbox, never an exception to real lead writes.
 * No database, live mail, or production imports. Explicit QA batches can reach only DEV GA4. */
export function newsletterSandboxRouter() {
  const router = express.Router();
  const sessions = new Map<string,{created:number; sandbox:ReturnType<typeof createNewsletterSandbox>; ga:ReturnType<typeof newDevGa4Identity>; gaBatches:Set<string>; gaCount:number; gaSignupCount:number}>();
  let gaDay = Math.floor(Date.now()/86400000), gaTotal = 0;
  const mailup = createMailupOAuthDev();
  // Cross-site MailUp callback is the sole exception to same-origin JSON rules.
  // Nonce is one-time, short-lived, and bound to an authorized synthetic signup.
  router.all("/mailup-callback/:nonce",express.urlencoded({extended:false,limit:"16kb"}),express.json({limit:"16kb",strict:true}),async(req,res)=>{
    res.setHeader("Cache-Control","no-store");
    res.setHeader("Referrer-Policy","no-referrer");
    res.setHeader("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    if(!isNewsletterSandboxEnabled()||!["GET","POST"].includes(req.method))return res.sendStatus(404);
    const result=await mailup.callback(req.params.nonce,req.method,req.body,req.query);
    return res.type("text/html").send("<!doctype html><meta charset=utf-8><title>MailUp DEV QA</title><h1>MailUp DEV QA</h1><p>"+result+"</p><p>No commercial email was requested.</p><a href='/es?newsletter-preview=1#newsletter-preview'>Return to DEV preview</a>");
  });
  router.use((req,res,next)=>{
    res.setHeader("Cache-Control","no-store");
    if (!isNewsletterSandboxEnabled()) return res.sendStatus(404);
    if (req.method !== "POST" || req.get("origin") !== HOST || !req.is("application/json") || !/^[0-9a-f-]{36}$/i.test(req.get("x-newsletter-sandbox") || "")) return res.sendStatus(403);
    next();
  });
  router.use(rateLimit({keyGenerator:visitorRateLimitKey,windowMs:60000,max:40,standardHeaders:true,legacyHeaders:false}));
  router.use(express.json({limit:"4kb",strict:true}));
  router.post("/:action",async(req,res)=>{
    const action = req.params.action;
    if (!["subscribe","retry","status","analytics","mailup-start"].includes(action)) return res.sendStatus(404);
    const key = req.get("x-newsletter-sandbox")!;
    const now = Date.now();
    for (const [id,s] of sessions) if (now-s.created>2*60*60*1000) sessions.delete(id);
    if (!sessions.has(key)) {
      if(sessions.size>=500) return res.sendStatus(429);
      sessions.set(key,{created:now,sandbox:createNewsletterSandbox(),ga:newDevGa4Identity(),gaBatches:new Set(),gaCount:0,gaSignupCount:0});
    }
    const state = sessions.get(key)!;
    const s = state.sandbox;
    if(action==="mailup-start"){
      const url=mailup.start(req.body?.qaKey,s.hasAccepted(MAILUP_QA_ADDRESS));
      return url?res.json({mailupAuthorizationUrl:url}):res.status(403).json({code:"mailup_qa_unavailable"});
    }
    if(action==="analytics") {
      if(!devGa4Configured())return res.json({ga4:"disabled"});
      const batch=parseDevGa4Events(req.body);
      if(!batch)return res.status(400).json({ga4:"invalid"});
      if(state.gaBatches.has(batch.batchId))return res.status(409).json({ga4:"duplicate_batch"});
      const signupCount=batch.events.filter(e=>e.name==="newsletter_signup").length;
      if(state.gaSignupCount+signupCount>s.snapshot().subscribed)return res.status(400).json({ga4:"invalid_signup_count"});
      const day=Math.floor(now/86400000); if(day!==gaDay){gaDay=day;gaTotal=0;}
      if(state.gaCount+batch.events.length>40 || gaTotal+batch.events.length>200)return res.status(429).json({ga4:"qa_limit"});
      state.gaBatches.add(batch.batchId); state.gaCount+=batch.events.length; state.gaSignupCount+=signupCount; gaTotal+=batch.events.length;
      const ga4=await transmitDevGa4(batch.events,state.ga);
      return res.json({ga4,count:batch.events.length});
    }
    if(action==="subscribe") return res.json(s.signup(req.body));
    if(action==="retry") return res.json({stats:s.retry()});
    return res.json({stats:s.snapshot()});
  });
  router.use((_req,res)=>{res.sendStatus(404);});
  return router;
}

