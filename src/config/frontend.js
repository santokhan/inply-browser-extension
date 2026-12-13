// VITE_DOMAIN in .env may hold a bare domain (tenddoo.netlify.app) or a full
// origin (https://tenddoo.netlify.app). A bare domain is served over https.
export function frontendOrigin(value = import.meta.env?.VITE_DOMAIN) {
  const raw = String(value ?? "").trim();
  if (!raw) throw new Error("Set VITE_DOMAIN in .env to the frontend domain.");
  return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).origin;
}

// Link to a feature guide page on the frontend, e.g. featureGuideUrl("award").
export function featureGuideUrl(feature) {
  return `${frontendOrigin()}/features/${feature}`;
}
