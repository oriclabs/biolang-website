// The choice of BioLang, as the site keeps it (js/code-tabs.js): on biolang.dev
// the cookie is for every site under it. One for the host alone would stay
// beside the site's own, and win.
export async function showBioLang(context, baseURL) {
  const { hostname } = new URL(baseURL);
  const place = /(^|\.)biolang\.dev$/.test(hostname) ? { domain: ".biolang.dev", path: "/" } : { url: baseURL };
  await context.addCookies([{ name: "biolang_language", value: "biolang", ...place }]);
}
