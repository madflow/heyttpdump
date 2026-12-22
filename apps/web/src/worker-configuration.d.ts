import type { InferEnv } from "cf/config";

import type config from "../cloudflare.config.ts";

declare global {
  namespace Cloudflare {
    interface Env extends InferEnv<typeof config.worker> {}
  }
}
