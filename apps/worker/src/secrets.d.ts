// Secrets are not in wrangler.jsonc, so `wrangler types` does not see them in
// CI. Set them with `wrangler secret put` and locally in `.dev.vars` (D-58).
interface Env {
  GITHUB_CLIENT_ID: string;
  GITHUB_CLIENT_SECRET: string;
}
declare namespace Cloudflare {
  interface Env {
    GITHUB_CLIENT_ID: string;
    GITHUB_CLIENT_SECRET: string;
  }
}
