export async function register() {
  const { validateSlipnoteEnv } = await import("@/lib/env/validate");
  validateSlipnoteEnv();
}