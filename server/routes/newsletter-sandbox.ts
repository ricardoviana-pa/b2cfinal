import express from "express";
import rateLimit from "express-rate-limit";
import { visitorRateLimitKey } from "../lib/rate-limit-key";
import { createNewsletterSandbox } from "../lib/newsletter-sandbox";

const HOST = "https://b2c-dev.onrender.com";
export function isNewsletterSandboxEnabled(env: NodeJS.ProcessEnv = process.env) {
  return env.APP_ENV === "preview" && env.RENDER_SERVICE_ID === "srv-d7b7d7qdbo4c73b1st8g" && env.RENDER_GIT_BRANCH === "dev";
}

/** Separate, bounded synthetic-only sandbox, never an exception to real lead writes.
 * No database, external provider, live mail, GA credentials or production imports. */
export function newsletterSandboxRouter() {
  const router = express.Router();
  const sessions = new Map<string,{created:number; sandbox:ReturnType<typeof createNewsletterSandbox>}>();
  router.use((req,res,next)=>{
    res.setHeader("Cache-Control","no-store");
    if (!isNewsletterSandboxEnabled()) return res.sendStatus(404);
    if (req.method !== "POST" || req.get("origin") !== HOST || !req.is("application/json") || !/^[0-9a-f-]{36}$/i.test(req.get("x-newsletter-sandbox") || "")) return res.sendStatus(403);
    next();
  });
  router.use(rateLimit({keyGenerator:visitorRateLimitKey,windowMs:60000,max:40,standardHeaders:true,legacyHeaders:false}));
  router.use(express.json({limit:"4kb",strict:true}));
  router.post("/:action",(req,res)=>{
    const action = req.params.action;
    if (!["subscribe","confirm","retry","status"].includes(action)) return res.sendStatus(404);
    const key = req.get("x-newsletter-sandbox")!;
    const now = Date.now();
    for (const [id,s] of sessions) if (now-s.created>2*60*60*1000) sessions.delete(id);
    if (!sessions.has(key)) {
      if(sessions.size>=500) return res.sendStatus(429);
      sessions.set(key,{created:now,sandbox:createNewsletterSandbox()});
    }
    const s = sessions.get(key)!.sandbox;
    if(action==="subscribe") return res.json(s.signup(req.body));
    if(action==="confirm") return res.json(s.confirm(req.body?.token));
    if(action==="retry") return res.json({stats:s.retry()});
    return res.json({stats:s.snapshot()});
  });
  router.use((_req,res)=>{res.sendStatus(404);});
  return router;
}
