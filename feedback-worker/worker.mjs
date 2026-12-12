import { EmailMessage } from "cloudflare:email";
import { handle } from "./handler.mjs";

export default {
  fetch: (request, env) => handle(request, env, (from, to, raw) => env.MAIL.send(new EmailMessage(from, to, raw))),
};
