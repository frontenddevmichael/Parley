import { RateLimiter, MINUTE, HOUR } from "@convex-dev/rate-limiter";
import { components } from "../_generated/api";

export const rateLimiter = new RateLimiter(components.rateLimiter, {
  widgetSession: { kind: "token bucket", rate: 20, period: MINUTE, capacity: 10 },
  widgetSend: { kind: "token bucket", rate: 30, period: MINUTE, capacity: 10 },
  widgetSendByBot: { kind: "fixed window", rate: 600, period: MINUTE },
  answerByWorkspace: { kind: "fixed window", rate: 500, period: HOUR },
  ingestByWorkspace: { kind: "token bucket", rate: 10, period: MINUTE, capacity: 5 },
});

export { MINUTE, HOUR };
