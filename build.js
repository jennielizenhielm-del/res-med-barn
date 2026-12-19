#!/usr/bin/env node
/* Res med Barn — static site generator.
   Usage: node build.js  →  writes the full site to ./dist
   Content lives in content.json. Templates live below. */

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DIST = path.join(ROOT, 'dist');
const C = JSON.parse(fs.readFileSync(path.join(ROOT, 'content.json'), 'utf8'));
const DOMAIN = C.site.domain.replace(/\/$/, '');

// Dagens datum (ISO) — används som sista utväg om en sida saknar eget
// updated/published-fält i content.json, och för sitemapens fallback-lastmod.
const TODAY = new Date().toISOString().slice(0, 10);
// Svensk chartersäsong: oktober–mars räknas som "vinter" (Kanarieöarna/Thailand/
// Egypten-säsong — bokningen drar igång redan kring höstlovet i slutet av oktober),
// april–september som "sommar" (Medelhavet). Används för att välja vilka resmål som
// visas i "Populära resmål" och hero-bildkollaget på startsidan — samma logik
// speglas client-side i templates/home.html så den håller sig aktuell även mellan
// builds (se getSeason() där).
const SEASON = (() => {
  const m = new Date().getMonth(); // 0=jan … 11=dec
  return (m >= 9 || m <= 2) ? 'vinter' : 'sommar';
})();
// Svensk visningsversion av ett ISO-datum ("2026-09-28" -> "28 september 2026"),
// för synliga "Uppdaterad"-etiketter på sidan. Strukturerad data behåller ISO.
const svDate = iso => {
  try {
    return new Date(`${iso}T00:00:00`).toLocaleDateString('sv-SE', { day: 'numeric', month: 'long', year: 'numeric' });
  } catch (e) { return iso; }
};
// Samlar in <lastmod> per URL i takt med att sidorna byggs, så sitemapen
// speglar verkliga per-sidesdatum i stället för ett enda globalt byggdatum.
const URL_DATES = {};
// Author-identitet (pseudonym) som återanvänds i strukturerad data på varje sida.
const personLd = () => ({ '@type': 'Person', name: C.site.author.name, description: C.site.author.bio, url: `${DOMAIN}/om-oss/` });
// Organization-schema för Article.publisher — Google rekommenderar ett publisher-fält
// skilt från author (author = pseudonymen som skrivit texten, publisher = sajten).
const publisherLd = () => ({ '@type': 'Organization', name: C.site.name, url: `${DOMAIN}/`, logo: { '@type': 'ImageObject', url: `${DOMAIN}/logo.png` } });
// Löser en meta.img (Unsplash-foto-id, egen /static/-fil eller redan absolut URL) till en
// absolut bild-URL för strukturerad data/og:image. Faller alltid tillbaka till den egna
// logotypen istället för att gissa ett nytt Unsplash-foto-id (se ways-of-working: foto-id:n
// måste verifieras genom att faktiskt öppna sidan, aldrig gissas fram).
function resolveImg(img, w) {
  if (!img) return { url: `${DOMAIN}/logo.png`, w: null, h: null };
  if (/^https?:\/\//.test(img)) return { url: img, w: null, h: null };
  if (img.startsWith('/')) return { url: `${DOMAIN}${img}`, w: null, h: null };
  const base = img.startsWith('premium_photo-') ? 'plus' : 'images';
  const h = Math.round(w * 9 / 16);
  return { url: `https://${base}.unsplash.com/${img}?q=80&w=${w}&h=${h}&fit=crop&auto=format`, w, h };
}
// Bygger dateModified/datePublished/author-schema för en sida. type styr
// schema.org-typen (Article för redaktionellt innehåll, annars WebPage/etc).
function pageLd(meta, url, updated, published, type) {
  const t = type || 'WebPage';
  const ld = {
    '@context': 'https://schema.org', '@type': t,
    name: meta.h1 || meta.title,
    url: DOMAIN + url,
    datePublished: published,
    dateModified: updated,
    author: personLd()
  };
  if (t === 'Article') {
    ld.headline = meta.h1 || meta.title;
    ld.image = resolveImg(meta.img, 1200).url;
    ld.publisher = publisherLd();
  }
  return ld;
}

/* ---------- helpers ---------- */
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Plockar ut ett numeriskt kronvärde ur en pris-sträng ("2 039 kr", "Från 299 kr") för
// data-value på köpknappar — ett pris-baserat proxyvärde för Google Ads-konverteringen
// (inte exakt provision, se areas/google-ads-campaign.md) istället för det tidigare
// hårdkodade 1,0 kr-värdet på varje klick oavsett produkt.
const priceValue = s => {
  if (!s) return null;
  const m = String(s).replace(/\s| /g, '').match(/[\d.,]+/);
  if (!m) return null;
  const n = parseFloat(m[0].replace(/\.(?=\d{3})/g, '').replace(',', '.'));
  return isNaN(n) || n <= 0 ? null : n;
};

// --- Custom line-icon set (replaces emoji site-wide). Falls back to the raw
// emoji character for anything not in the map, so nothing silently disappears. ---
const ICON_MAP = {
  "✈️": "<svg class=\"ico ico-plane\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><line x1=\"21\" y1=\"3\" x2=\"10.5\" y2=\"13.5\"/><polygon points=\"21 3 14.5 21 10.5 13.5 3 9.5 21 3\"/></svg>",
  "✈": "<svg class=\"ico ico-plane\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><line x1=\"21\" y1=\"3\" x2=\"10.5\" y2=\"13.5\"/><polygon points=\"21 3 14.5 21 10.5 13.5 3 9.5 21 3\"/></svg>",
  "🧭": "<svg class=\"ico ico-compass\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><polygon points=\"15.5 8.5 12.8 12.8 8.5 15.5 11.2 11.2 15.5 8.5\"/></svg>",
  "🏖️": "<svg class=\"ico ico-beach\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 3a9 9 0 0 1 9 9H3a9 9 0 0 1 9-9Z\"/><line x1=\"12\" y1=\"12\" x2=\"12\" y2=\"21\"/><line x1=\"7\" y1=\"21\" x2=\"17\" y2=\"21\"/></svg>",
  "🏖": "<svg class=\"ico ico-beach\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 3a9 9 0 0 1 9 9H3a9 9 0 0 1 9-9Z\"/><line x1=\"12\" y1=\"12\" x2=\"12\" y2=\"21\"/><line x1=\"7\" y1=\"21\" x2=\"17\" y2=\"21\"/></svg>",
  "🎢": "<svg class=\"ico ico-rollercoaster\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M3 17c2-6 4-9 6-9s3 6 5 6 3-9 6-9\"/><circle cx=\"9\" cy=\"8.3\" r=\"1.3\"/></svg>",
  "🏙️": "<svg class=\"ico ico-city\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"3\" y=\"11\" width=\"4\" height=\"10\"/><rect x=\"10\" y=\"6\" width=\"4\" height=\"15\"/><rect x=\"17\" y=\"13\" width=\"4\" height=\"8\"/></svg>",
  "🏙": "<svg class=\"ico ico-city\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"3\" y=\"11\" width=\"4\" height=\"10\"/><rect x=\"10\" y=\"6\" width=\"4\" height=\"15\"/><rect x=\"17\" y=\"13\" width=\"4\" height=\"8\"/></svg>",
  "🇸🇪": "<svg class=\"ico ico-house\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M4 11 12 4l8 7\"/><path d=\"M6 10v10h12V10\"/><line x1=\"12\" y1=\"14\" x2=\"12\" y2=\"20\"/></svg>",
  "🏛️": "<svg class=\"ico ico-museum\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M3 9 12 3 21 9\"/><line x1=\"4\" y1=\"9\" x2=\"20\" y2=\"9\"/><line x1=\"5\" y1=\"9\" x2=\"5\" y2=\"19\"/><line x1=\"9\" y1=\"9\" x2=\"9\" y2=\"19\"/><line x1=\"15\" y1=\"9\" x2=\"15\" y2=\"19\"/><line x1=\"19\" y1=\"9\" x2=\"19\" y2=\"19\"/><line x1=\"3\" y1=\"19\" x2=\"21\" y2=\"19\"/><line x1=\"3\" y1=\"21\" x2=\"21\" y2=\"21\"/></svg>",
  "🏛": "<svg class=\"ico ico-museum\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M3 9 12 3 21 9\"/><line x1=\"4\" y1=\"9\" x2=\"20\" y2=\"9\"/><line x1=\"5\" y1=\"9\" x2=\"5\" y2=\"19\"/><line x1=\"9\" y1=\"9\" x2=\"9\" y2=\"19\"/><line x1=\"15\" y1=\"9\" x2=\"15\" y2=\"19\"/><line x1=\"19\" y1=\"9\" x2=\"19\" y2=\"19\"/><line x1=\"3\" y1=\"19\" x2=\"21\" y2=\"19\"/><line x1=\"3\" y1=\"21\" x2=\"21\" y2=\"21\"/></svg>",
  "♥": "<svg class=\"ico ico-heart\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 20s-7-4.5-9.5-9A5 5 0 0 1 12 6a5 5 0 0 1 9.5 5c-2.5 4.5-9.5 9-9.5 9Z\"/></svg>",
  "❤️": "<svg class=\"ico ico-heart\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 20s-7-4.5-9.5-9A5 5 0 0 1 12 6a5 5 0 0 1 9.5 5c-2.5 4.5-9.5 9-9.5 9Z\"/></svg>",
  "❤": "<svg class=\"ico ico-heart\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 20s-7-4.5-9.5-9A5 5 0 0 1 12 6a5 5 0 0 1 9.5 5c-2.5 4.5-9.5 9-9.5 9Z\"/></svg>",
  "🛝": "<svg class=\"ico ico-slide\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M4 21 12 4l8 17\"/><line x1=\"8\" y1=\"14\" x2=\"16\" y2=\"14\"/></svg>",
  "☀️": "<svg class=\"ico ico-sun\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"12\" r=\"4.3\"/><line x1=\"12\" y1=\"2\" x2=\"12\" y2=\"5\"/><line x1=\"12\" y1=\"19\" x2=\"12\" y2=\"22\"/><line x1=\"2\" y1=\"12\" x2=\"5\" y2=\"12\"/><line x1=\"19\" y1=\"12\" x2=\"22\" y2=\"12\"/><line x1=\"4.6\" y1=\"4.6\" x2=\"6.7\" y2=\"6.7\"/><line x1=\"17.3\" y1=\"17.3\" x2=\"19.4\" y2=\"19.4\"/><line x1=\"4.6\" y1=\"19.4\" x2=\"6.7\" y2=\"17.3\"/><line x1=\"17.3\" y1=\"6.7\" x2=\"19.4\" y2=\"4.6\"/></svg>",
  "☀": "<svg class=\"ico ico-sun\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"12\" r=\"4.3\"/><line x1=\"12\" y1=\"2\" x2=\"12\" y2=\"5\"/><line x1=\"12\" y1=\"19\" x2=\"12\" y2=\"22\"/><line x1=\"2\" y1=\"12\" x2=\"5\" y2=\"12\"/><line x1=\"19\" y1=\"12\" x2=\"22\" y2=\"12\"/><line x1=\"4.6\" y1=\"4.6\" x2=\"6.7\" y2=\"6.7\"/><line x1=\"17.3\" y1=\"17.3\" x2=\"19.4\" y2=\"19.4\"/><line x1=\"4.6\" y1=\"19.4\" x2=\"6.7\" y2=\"17.3\"/><line x1=\"17.3\" y1=\"6.7\" x2=\"19.4\" y2=\"4.6\"/></svg>",
  "🎄": "<svg class=\"ico ico-tree\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 3 5 13h4l-3 5h12l-3-5h4Z\"/><line x1=\"12\" y1=\"18\" x2=\"12\" y2=\"21\"/></svg>",
  "🍂": "<svg class=\"ico ico-leaf\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M5 19C5 10 10 5 19 5c0 9-5 14-14 14Z\"/><path d=\"M8.5 15.5 15.5 8.5\"/></svg>",
  "👶": "<svg class=\"ico ico-person\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"7.2\" r=\"3.2\"/><path d=\"M6 21c0-4 2.5-6.5 6-6.5s6 2.5 6 6.5\"/></svg>",
  "🧒": "<svg class=\"ico ico-person\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"7.2\" r=\"3.2\"/><path d=\"M6 21c0-4 2.5-6.5 6-6.5s6 2.5 6 6.5\"/></svg>",
  "🧑": "<svg class=\"ico ico-person\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"7.2\" r=\"3.2\"/><path d=\"M6 21c0-4 2.5-6.5 6-6.5s6 2.5 6 6.5\"/></svg>",
  "🧑‍🦱": "<svg class=\"ico ico-person\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"7.2\" r=\"3.2\"/><path d=\"M6 21c0-4 2.5-6.5 6-6.5s6 2.5 6 6.5\"/></svg>",
  "🤱": "<svg class=\"ico ico-person\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"7.2\" r=\"3.2\"/><path d=\"M6 21c0-4 2.5-6.5 6-6.5s6 2.5 6 6.5\"/></svg>",
  "👯": "<svg class=\"ico ico-person\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"7.2\" r=\"3.2\"/><path d=\"M6 21c0-4 2.5-6.5 6-6.5s6 2.5 6 6.5\"/></svg>",
  "📅": "<svg class=\"ico ico-calendar\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2\"/><line x1=\"3\" y1=\"10\" x2=\"21\" y2=\"10\"/><line x1=\"8\" y1=\"3\" x2=\"8\" y2=\"7\"/><line x1=\"16\" y1=\"3\" x2=\"16\" y2=\"7\"/></svg>",
  "💰": "<svg class=\"ico ico-money\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"2.5\" y=\"7\" width=\"19\" height=\"12\" rx=\"2\"/><circle cx=\"12\" cy=\"13\" r=\"2.6\"/><line x1=\"5.5\" y1=\"10\" x2=\"5.5\" y2=\"16\"/><line x1=\"18.5\" y1=\"10\" x2=\"18.5\" y2=\"16\"/></svg>",
  "⭐": "<svg class=\"ico ico-star\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 3.5 14.6 9 20.5 9.8 16.2 13.8 17.3 19.7 12 16.8 6.7 19.7 7.8 13.8 3.5 9.8 9.4 9Z\"/></svg>",
  "🎒": "<svg class=\"ico ico-backpack\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M8 8V6a4 4 0 0 1 8 0v2\"/><rect x=\"5\" y=\"8\" width=\"14\" height=\"13\" rx=\"2\"/><line x1=\"9\" y1=\"13\" x2=\"15\" y2=\"13\"/></svg>",
  "🌍": "<svg class=\"ico ico-globe\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><ellipse cx=\"12\" cy=\"12\" rx=\"4\" ry=\"9\"/><line x1=\"3\" y1=\"12\" x2=\"21\" y2=\"12\"/></svg>",
  "✍️": "<svg class=\"ico ico-pen\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 20h9\"/><path d=\"M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z\"/></svg>",
  "✍": "<svg class=\"ico ico-pen\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 20h9\"/><path d=\"M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z\"/></svg>",
  "🍼": "<svg class=\"ico ico-bottle\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M9 3h6\"/><path d=\"M10 3v3l-2 2v11a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V8l-2-2V3\"/><line x1=\"8\" y1=\"13\" x2=\"16\" y2=\"13\"/></svg>",
  "🪺": "<svg class=\"ico ico-bottle\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M9 3h6\"/><path d=\"M10 3v3l-2 2v11a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V8l-2-2V3\"/><line x1=\"8\" y1=\"13\" x2=\"16\" y2=\"13\"/></svg>",
  "🚗": "<svg class=\"ico ico-car\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M4 16V12l2-5h12l2 5v4\"/><path d=\"M4 16h16\"/><circle cx=\"8\" cy=\"17.5\" r=\"1.5\"/><circle cx=\"16\" cy=\"17.5\" r=\"1.5\"/></svg>",
  "🚆": "<svg class=\"ico ico-train\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"6\" y=\"4\" width=\"12\" height=\"13\" rx=\"3\"/><line x1=\"6\" y1=\"10\" x2=\"18\" y2=\"10\"/><circle cx=\"9.5\" cy=\"14\" r=\"1\"/><circle cx=\"14.5\" cy=\"14\" r=\"1\"/><line x1=\"8\" y1=\"20\" x2=\"6\" y2=\"22\"/><line x1=\"16\" y1=\"20\" x2=\"18\" y2=\"22\"/></svg>",
  "🧸": "<svg class=\"ico ico-teddy\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"13\" r=\"7\"/><circle cx=\"6.5\" cy=\"6.5\" r=\"2.3\"/><circle cx=\"17.5\" cy=\"6.5\" r=\"2.3\"/><circle cx=\"9.3\" cy=\"12\" r=\"0.8\"/><circle cx=\"14.7\" cy=\"12\" r=\"0.8\"/><path d=\"M9.5 16c1 1 4 1 5 0\"/></svg>",
  "🧣": "<svg class=\"ico ico-scarf\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M3 7c4 2 14 2 18 0\"/><path d=\"M3 7v3\"/><path d=\"M21 7v9a2 2 0 0 1-2 2h-2v-5\"/></svg>",
  "🌙": "<svg class=\"ico ico-moon\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M16 3a9 9 0 1 0 5 16 9 9 0 0 1-5-16Z\"/></svg>",
  "🎲": "<svg class=\"ico ico-dice\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"4\" y=\"4\" width=\"16\" height=\"16\" rx=\"3\"/><circle cx=\"9\" cy=\"9\" r=\"1\"/><circle cx=\"15\" cy=\"9\" r=\"1\"/><circle cx=\"9\" cy=\"15\" r=\"1\"/><circle cx=\"15\" cy=\"15\" r=\"1\"/><circle cx=\"12\" cy=\"12\" r=\"1\"/></svg>",
  "🧥": "<svg class=\"ico ico-jacket\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M9 4 7 6 4 8v12h5v-7l3 3 3-3v7h5V8l-3-2-2-2\"/><line x1=\"12\" y1=\"9\" x2=\"12\" y2=\"20\"/></svg>",
  "🏰": "<svg class=\"ico ico-castle\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M4 21V11h3V8h2v3h2V6h2v5h2V8h2v3h3v10Z\"/><line x1=\"4\" y1=\"21\" x2=\"20\" y2=\"21\"/></svg>",
  "🧳": "<svg class=\"ico ico-suitcase\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"3\" y=\"8\" width=\"18\" height=\"12\" rx=\"2\"/><path d=\"M9 8V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2\"/><line x1=\"3\" y1=\"13\" x2=\"21\" y2=\"13\"/></svg>",
  "🚌": "<svg class=\"ico ico-bus\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"4\" y=\"5\" width=\"16\" height=\"12\" rx=\"2\"/><line x1=\"4\" y1=\"11\" x2=\"20\" y2=\"11\"/><circle cx=\"8\" cy=\"19.5\" r=\"1.5\"/><circle cx=\"16\" cy=\"19.5\" r=\"1.5\"/></svg>",
  "🎧": "<svg class=\"ico ico-headphones\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M4 15v-3a8 8 0 0 1 16 0v3\"/><rect x=\"3\" y=\"14\" width=\"4\" height=\"6\" rx=\"1.5\"/><rect x=\"17\" y=\"14\" width=\"4\" height=\"6\" rx=\"1.5\"/></svg>",
  "🛒": "<svg class=\"ico ico-cart\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"9\" cy=\"20\" r=\"1.3\"/><circle cx=\"17\" cy=\"20\" r=\"1.3\"/><path d=\"M3 4h2l2.4 11.5a2 2 0 0 0 2 1.5h7.6a2 2 0 0 0 2-1.6L21 8H6\"/></svg>",
  "🛏️": "<svg class=\"ico ico-bed\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M3 18v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6\"/><path d=\"M3 18v2\"/><path d=\"M21 18v2\"/><path d=\"M3 13V8a1 1 0 0 1 1-1h7v5\"/></svg>",
  "🛏": "<svg class=\"ico ico-bed\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M3 18v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6\"/><path d=\"M3 18v2\"/><path d=\"M21 18v2\"/><path d=\"M3 13V8a1 1 0 0 1 1-1h7v5\"/></svg>",
  "📹": "<svg class=\"ico ico-camera\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"3\" y=\"7\" width=\"18\" height=\"13\" rx=\"2\"/><circle cx=\"12\" cy=\"13.5\" r=\"3.5\"/><path d=\"M8 7l1.5-2h5L16 7\"/></svg>",
  "☔": "<svg class=\"ico ico-rain-umbrella\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M3 11a9 9 0 0 1 18 0Z\"/><line x1=\"12\" y1=\"11\" x2=\"12\" y2=\"19\"/><path d=\"M9 19a3 3 0 0 0 6 0\"/></svg>",
  "☔️": "<svg class=\"ico ico-rain-umbrella\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M3 11a9 9 0 0 1 18 0Z\"/><line x1=\"12\" y1=\"11\" x2=\"12\" y2=\"19\"/><path d=\"M9 19a3 3 0 0 0 6 0\"/></svg>",
  "🥾": "<svg class=\"ico ico-boot\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M6 3v9l-3 3v3a1 1 0 0 0 1 1h15a1 1 0 0 0 1-1c0-2-2-3-4-3H9v-4h4V3Z\"/></svg>",
  "🌧️": "<svg class=\"ico ico-rain-cloud\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M7 15a4 4 0 0 1 .7-7.9 5.5 5.5 0 0 1 10.6 1.9A3.5 3.5 0 0 1 17 15Z\"/><line x1=\"9\" y1=\"18\" x2=\"9\" y2=\"21\"/><line x1=\"13\" y1=\"18\" x2=\"13\" y2=\"21\"/><line x1=\"17\" y1=\"18\" x2=\"17\" y2=\"21\"/></svg>",
  "🌧": "<svg class=\"ico ico-rain-cloud\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M7 15a4 4 0 0 1 .7-7.9 5.5 5.5 0 0 1 10.6 1.9A3.5 3.5 0 0 1 17 15Z\"/><line x1=\"9\" y1=\"18\" x2=\"9\" y2=\"21\"/><line x1=\"13\" y1=\"18\" x2=\"13\" y2=\"21\"/><line x1=\"17\" y1=\"18\" x2=\"17\" y2=\"21\"/></svg>",
  "💧": "<svg class=\"ico ico-droplet\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 3c3 4.5 6 8 6 11.5a6 6 0 0 1-12 0C6 11 9 7.5 12 3Z\"/></svg>",
  "🍽️": "<svg class=\"ico ico-dining\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"16\" cy=\"12\" r=\"7\"/><path d=\"M5 3v6a2 2 0 0 0 2 2 2 2 0 0 0 2-2V3\"/><line x1=\"7\" y1=\"11\" x2=\"7\" y2=\"21\"/></svg>",
  "🍽": "<svg class=\"ico ico-dining\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"16\" cy=\"12\" r=\"7\"/><path d=\"M5 3v6a2 2 0 0 0 2 2 2 2 0 0 0 2-2V3\"/><line x1=\"7\" y1=\"11\" x2=\"7\" y2=\"21\"/></svg>",
  "☕": "<svg class=\"ico ico-coffee\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4Z\"/><path d=\"M16 10h1.5a2.5 2.5 0 0 1 0 5H16\"/><line x1=\"7\" y1=\"3\" x2=\"7\" y2=\"6\"/><line x1=\"11\" y1=\"3\" x2=\"11\" y2=\"6\"/></svg>",
  "☕️": "<svg class=\"ico ico-coffee\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4Z\"/><path d=\"M16 10h1.5a2.5 2.5 0 0 1 0 5H16\"/><line x1=\"7\" y1=\"3\" x2=\"7\" y2=\"6\"/><line x1=\"11\" y1=\"3\" x2=\"11\" y2=\"6\"/></svg>",
  "⚓": "<svg class=\"ico ico-anchor\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"5\" r=\"2\"/><line x1=\"12\" y1=\"7\" x2=\"12\" y2=\"19\"/><path d=\"M6 13a6 6 0 0 0 12 0\"/><line x1=\"4\" y1=\"13\" x2=\"8\" y2=\"13\"/><line x1=\"16\" y1=\"13\" x2=\"20\" y2=\"13\"/></svg>",
  "⚓️": "<svg class=\"ico ico-anchor\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"5\" r=\"2\"/><line x1=\"12\" y1=\"7\" x2=\"12\" y2=\"19\"/><path d=\"M6 13a6 6 0 0 0 12 0\"/><line x1=\"4\" y1=\"13\" x2=\"8\" y2=\"13\"/><line x1=\"16\" y1=\"13\" x2=\"20\" y2=\"13\"/></svg>",
  "🌉": "<svg class=\"ico ico-bridge\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M2 17a10 10 0 0 1 20 0\"/><line x1=\"2\" y1=\"17\" x2=\"2\" y2=\"21\"/><line x1=\"22\" y1=\"17\" x2=\"22\" y2=\"21\"/><line x1=\"6\" y1=\"14\" x2=\"6\" y2=\"21\"/><line x1=\"12\" y1=\"12\" x2=\"12\" y2=\"21\"/><line x1=\"18\" y1=\"14\" x2=\"18\" y2=\"21\"/></svg>",
  "🎓": "<svg class=\"ico ico-graduation\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 4 2 9l10 5 10-5Z\"/><path d=\"M6 11.5V17c0 1.5 3 3 6 3s6-1.5 6-3v-5.5\"/></svg>",
  "🌲": "<svg class=\"ico ico-tree\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 3 5 13h4l-3 5h12l-3-5h4Z\"/><line x1=\"12\" y1=\"18\" x2=\"12\" y2=\"21\"/></svg>",
  "🌊": "<svg class=\"ico ico-wave\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M2 16c2-2 4-2 6 0s4 2 6 0 4-2 6 0\"/><path d=\"M2 20c2-2 4-2 6 0s4 2 6 0 4-2 6 0\"/></svg>",
  "🦌": "<svg class=\"ico ico-deer\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"13\" r=\"4\"/><path d=\"M9 10 7 5m0 0 2 1m-2-1-2 1\"/><path d=\"M15 10l2-5m0 0-2 1m2-1 2 1\"/></svg>",
  "🐒": "<svg class=\"ico ico-paw\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"16.5\" r=\"3.3\"/><circle cx=\"6.5\" cy=\"12\" r=\"1.7\"/><circle cx=\"9.5\" cy=\"7\" r=\"1.6\"/><circle cx=\"14.5\" cy=\"7\" r=\"1.6\"/><circle cx=\"17.5\" cy=\"12\" r=\"1.7\"/></svg>",
  "🦁": "<svg class=\"ico ico-paw\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"16.5\" r=\"3.3\"/><circle cx=\"6.5\" cy=\"12\" r=\"1.7\"/><circle cx=\"9.5\" cy=\"7\" r=\"1.6\"/><circle cx=\"14.5\" cy=\"7\" r=\"1.6\"/><circle cx=\"17.5\" cy=\"12\" r=\"1.7\"/></svg>",
  "🐅": "<svg class=\"ico ico-paw\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"16.5\" r=\"3.3\"/><circle cx=\"6.5\" cy=\"12\" r=\"1.7\"/><circle cx=\"9.5\" cy=\"7\" r=\"1.6\"/><circle cx=\"14.5\" cy=\"7\" r=\"1.6\"/><circle cx=\"17.5\" cy=\"12\" r=\"1.7\"/></svg>",
  "📄": "<svg class=\"ico ico-doc\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"5\" y=\"3\" width=\"14\" height=\"18\" rx=\"2\"/><line x1=\"8\" y1=\"8\" x2=\"16\" y2=\"8\"/><line x1=\"8\" y1=\"12\" x2=\"16\" y2=\"12\"/><line x1=\"8\" y1=\"16\" x2=\"13\" y2=\"16\"/></svg>",
  "📝": "<svg class=\"ico ico-doc\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"5\" y=\"3\" width=\"14\" height=\"18\" rx=\"2\"/><line x1=\"8\" y1=\"8\" x2=\"16\" y2=\"8\"/><line x1=\"8\" y1=\"12\" x2=\"16\" y2=\"12\"/><line x1=\"8\" y1=\"16\" x2=\"13\" y2=\"16\"/></svg>",
  "📋": "<svg class=\"ico ico-doc\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"5\" y=\"3\" width=\"14\" height=\"18\" rx=\"2\"/><line x1=\"8\" y1=\"8\" x2=\"16\" y2=\"8\"/><line x1=\"8\" y1=\"12\" x2=\"16\" y2=\"12\"/><line x1=\"8\" y1=\"16\" x2=\"13\" y2=\"16\"/></svg>",
  "🧰": "<svg class=\"ico ico-toolbox\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M3 10h18v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z\"/><path d=\"M8 10V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v4\"/><line x1=\"3\" y1=\"14\" x2=\"21\" y2=\"14\"/><line x1=\"10\" y1=\"14\" x2=\"10\" y2=\"16\"/><line x1=\"14\" y1=\"14\" x2=\"14\" y2=\"16\"/></svg>",
  "📚": "<svg class=\"ico ico-books\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"4\" y=\"4\" width=\"4.5\" height=\"16\" rx=\"1\"/><rect x=\"9.5\" y=\"4\" width=\"4.5\" height=\"16\" rx=\"1\"/><path d=\"M16 5.3 20 6v14l-4-.7Z\"/></svg>",
  "📍": "<svg class=\"ico ico-pin\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 21s-7-6.5-7-11.5a7 7 0 0 1 14 0C19 14.5 12 21 12 21Z\"/><circle cx=\"12\" cy=\"9.5\" r=\"2.4\"/></svg>",
  "⛽": "<svg class=\"ico ico-fuel\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M4 21V6a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v15\"/><line x1=\"3\" y1=\"21\" x2=\"14\" y2=\"21\"/><path d=\"M13 10h2l3 3v5a1.5 1.5 0 0 1-3 0v-1a1 1 0 0 0-1-1h-1\"/><line x1=\"6\" y1=\"9\" x2=\"11\" y2=\"9\"/></svg>",
  "⛽️": "<svg class=\"ico ico-fuel\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M4 21V6a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v15\"/><line x1=\"3\" y1=\"21\" x2=\"14\" y2=\"21\"/><path d=\"M13 10h2l3 3v5a1.5 1.5 0 0 1-3 0v-1a1 1 0 0 0-1-1h-1\"/><line x1=\"6\" y1=\"9\" x2=\"11\" y2=\"9\"/></svg>",
  "🖨": "<svg class=\"ico ico-printer\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"5\" y=\"8\" width=\"14\" height=\"8\" rx=\"1\"/><path d=\"M7 8V4h10v4\"/><path d=\"M7 16v4h10v-4\"/></svg>",
  "🖨️": "<svg class=\"ico ico-printer\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"5\" y=\"8\" width=\"14\" height=\"8\" rx=\"1\"/><path d=\"M7 8V4h10v4\"/><path d=\"M7 16v4h10v-4\"/></svg>",
  "📏": "<svg class=\"ico ico-ruler\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"3\" y=\"7\" width=\"18\" height=\"10\" rx=\"1.5\"/><line x1=\"7\" y1=\"7\" x2=\"7\" y2=\"10\"/><line x1=\"11\" y1=\"7\" x2=\"11\" y2=\"10\"/><line x1=\"15\" y1=\"7\" x2=\"15\" y2=\"10\"/></svg>",
  "👕": "<svg class=\"ico ico-shirt\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M8 4 4 7l2 3 2-1.5V20h8V8.5L18 10l2-3-4-3-2 2h-4Z\"/></svg>",
  "🍎": "<svg class=\"ico ico-food\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 3c3 2 4 5 4 7a4 4 0 1 1-8 0c0-2 1-5 4-7Z\"/><line x1=\"12\" y1=\"14\" x2=\"12\" y2=\"21\"/></svg>",
  "🥐": "<svg class=\"ico ico-food\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 3c3 2 4 5 4 7a4 4 0 1 1-8 0c0-2 1-5 4-7Z\"/><line x1=\"12\" y1=\"14\" x2=\"12\" y2=\"21\"/></svg>",
  "🍳": "<svg class=\"ico ico-food\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 3c3 2 4 5 4 7a4 4 0 1 1-8 0c0-2 1-5 4-7Z\"/><line x1=\"12\" y1=\"14\" x2=\"12\" y2=\"21\"/></svg>",
  "🧴": "<svg class=\"ico ico-toiletries\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"9\" y=\"8\" width=\"6\" height=\"12\" rx=\"1.5\"/><path d=\"M10.5 8V5a1.5 1.5 0 0 1 3 0v3\"/><line x1=\"9\" y1=\"12\" x2=\"15\" y2=\"12\"/></svg>",
  "🧩": "<svg class=\"ico ico-puzzle\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M9 4h3v2.3a1.8 1.8 0 1 0 0 3.4V12h3a1.8 1.8 0 1 1 0 3.6V18h-3v-2.3a1.8 1.8 0 1 0-3.6 0V18H6v-3h2.3a1.8 1.8 0 1 0 0-3.6H6V8h3Z\"/></svg>",
  "🆕": "<svg class=\"ico ico-sparkle\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><line x1=\"12\" y1=\"8\" x2=\"12\" y2=\"16\"/><line x1=\"8\" y1=\"12\" x2=\"16\" y2=\"12\"/></svg>",
  "🏠": "<svg class=\"ico ico-house\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M4 11 12 4l8 7\"/><path d=\"M6 10v10h12V10\"/><line x1=\"12\" y1=\"14\" x2=\"12\" y2=\"20\"/></svg>",
  "🌳": "<svg class=\"ico ico-tree\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 3 5 13h4l-3 5h12l-3-5h4Z\"/><line x1=\"12\" y1=\"18\" x2=\"12\" y2=\"21\"/></svg>",
  "🌐": "<svg class=\"ico ico-globe\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><ellipse cx=\"12\" cy=\"12\" rx=\"4\" ry=\"9\"/><line x1=\"3\" y1=\"12\" x2=\"21\" y2=\"12\"/></svg>",
  "🧡": "<svg class=\"ico ico-heart\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 20s-7-4.5-9.5-9A5 5 0 0 1 12 6a5 5 0 0 1 9.5 5c-2.5 4.5-9.5 9-9.5 9Z\"/></svg>",
  "📷": "<svg class=\"ico ico-camera\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"3\" y=\"7\" width=\"18\" height=\"13\" rx=\"2\"/><circle cx=\"12\" cy=\"13.5\" r=\"3.5\"/><path d=\"M8 7l1.5-2h5L16 7\"/></svg>",
  "👨": "<svg class=\"ico ico-person\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"7.2\" r=\"3.2\"/><path d=\"M6 21c0-4 2.5-6.5 6-6.5s6 2.5 6 6.5\"/></svg>",
  "👩": "<svg class=\"ico ico-person\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"7.2\" r=\"3.2\"/><path d=\"M6 21c0-4 2.5-6.5 6-6.5s6 2.5 6 6.5\"/></svg>",
  "👧": "<svg class=\"ico ico-person\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"7.2\" r=\"3.2\"/><path d=\"M6 21c0-4 2.5-6.5 6-6.5s6 2.5 6 6.5\"/></svg>",
  "👦": "<svg class=\"ico ico-person\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"7.2\" r=\"3.2\"/><path d=\"M6 21c0-4 2.5-6.5 6-6.5s6 2.5 6 6.5\"/></svg>",
  "👨‍👩‍👧‍👦": "<svg class=\"ico ico-family\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"8\" cy=\"7\" r=\"2.2\"/><path d=\"M4 20c0-3 1.8-5 4-5s4 2 4 5\"/><circle cx=\"16.5\" cy=\"8.3\" r=\"1.7\"/><path d=\"M13.7 20c0-2.4 1.2-4 2.8-4s2.8 1.6 2.8 4\"/></svg>",
  "📘": "<svg class=\"ico ico-globe\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><ellipse cx=\"12\" cy=\"12\" rx=\"4\" ry=\"9\"/><line x1=\"3\" y1=\"12\" x2=\"21\" y2=\"12\"/></svg>",
  "🫶": "<svg class=\"ico ico-heart\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 20s-7-4.5-9.5-9A5 5 0 0 1 12 6a5 5 0 0 1 9.5 5c-2.5 4.5-9.5 9-9.5 9Z\"/></svg>",
  "🔒": "<svg class=\"ico ico-lock\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"5\" y=\"11\" width=\"14\" height=\"10\" rx=\"2\"/><path d=\"M8 11V7a4 4 0 0 1 8 0v4\"/></svg>",
  "🔒️": "<svg class=\"ico ico-lock\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"5\" y=\"11\" width=\"14\" height=\"10\" rx=\"2\"/><path d=\"M8 11V7a4 4 0 0 1 8 0v4\"/></svg>",
  "⬇️": "<svg class=\"ico ico-download\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 3v12\"/><path d=\"M7 11l5 5 5-5\"/><path d=\"M4 20h16\"/></svg>",
  "⬇": "<svg class=\"ico ico-download\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 3v12\"/><path d=\"M7 11l5 5 5-5\"/><path d=\"M4 20h16\"/></svg>",
  "📤": "<svg class=\"ico ico-share\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 3v10\"/><path d=\"M8 7l4-4 4 4\"/><path d=\"M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7\"/></svg>",
  "📧": "<svg class=\"ico ico-mail\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\"/><path d=\"M3 7l9 6 9-6\"/></svg>",
  "⚠️": "<svg class=\"ico ico-warning\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 3 22 20H2Z\"/><line x1=\"12\" y1=\"9.5\" x2=\"12\" y2=\"14\"/><circle cx=\"12\" cy=\"16.8\" r=\"0.7\" fill=\"currentColor\" stroke=\"none\"/></svg>",
  "⚠": "<svg class=\"ico ico-warning\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 3 22 20H2Z\"/><line x1=\"12\" y1=\"9.5\" x2=\"12\" y2=\"14\"/><circle cx=\"12\" cy=\"16.8\" r=\"0.7\" fill=\"currentColor\" stroke=\"none\"/></svg>",
  "🔌": "<svg class=\"ico ico-bolt\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M13 2 4 14h6l-1 8 9-12h-6Z\"/></svg>",
  "💰💰": "<svg class=\"ico ico-money\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"2.5\" y=\"7\" width=\"19\" height=\"12\" rx=\"2\"/><circle cx=\"12\" cy=\"13\" r=\"2.6\"/><line x1=\"5.5\" y1=\"10\" x2=\"5.5\" y2=\"16\"/><line x1=\"18.5\" y1=\"10\" x2=\"18.5\" y2=\"16\"/></svg><svg class=\"ico ico-money\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"2.5\" y=\"7\" width=\"19\" height=\"12\" rx=\"2\"/><circle cx=\"12\" cy=\"13\" r=\"2.6\"/><line x1=\"5.5\" y1=\"10\" x2=\"5.5\" y2=\"16\"/><line x1=\"18.5\" y1=\"10\" x2=\"18.5\" y2=\"16\"/></svg>",
  "💰💰💰": "<svg class=\"ico ico-money\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"2.5\" y=\"7\" width=\"19\" height=\"12\" rx=\"2\"/><circle cx=\"12\" cy=\"13\" r=\"2.6\"/><line x1=\"5.5\" y1=\"10\" x2=\"5.5\" y2=\"16\"/><line x1=\"18.5\" y1=\"10\" x2=\"18.5\" y2=\"16\"/></svg><svg class=\"ico ico-money\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"2.5\" y=\"7\" width=\"19\" height=\"12\" rx=\"2\"/><circle cx=\"12\" cy=\"13\" r=\"2.6\"/><line x1=\"5.5\" y1=\"10\" x2=\"5.5\" y2=\"16\"/><line x1=\"18.5\" y1=\"10\" x2=\"18.5\" y2=\"16\"/></svg><svg class=\"ico ico-money\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><rect x=\"2.5\" y=\"7\" width=\"19\" height=\"12\" rx=\"2\"/><circle cx=\"12\" cy=\"13\" r=\"2.6\"/><line x1=\"5.5\" y1=\"10\" x2=\"5.5\" y2=\"16\"/><line x1=\"18.5\" y1=\"10\" x2=\"18.5\" y2=\"16\"/></svg>"
};
function icon(e) { return (e && ICON_MAP[e]) || e; }
function iconLabel(label) {
  label = String(label);
  const sp = label.indexOf(' ');
  if (sp === -1 || !ICON_MAP[label.slice(0, sp)]) return esc(label);
  return icon(label.slice(0, sp)) + ' ' + esc(label.slice(sp + 1));
}

// Som esc(), men tillåter enkla Markdown-länkar i brödtext, t.ex.
// "prova vår [bränslekalkylator](/branslekalkylator/)" — texten escapas
// först (så inga riktiga HTML-taggar kan smygas in), sedan omvandlas bara
// den specifika [text](url)-syntaxen till en riktig länk.
const escLinks = s => esc(s).replace(/\[([^\]]+)\]\(([^)]+)\)/g, (m, text, url) =>
  `<a href="${url}"${/^https?:\/\//.test(url) ? ' target="_blank" rel="nofollow noopener"' : ''}>${text}</a>`)
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
const write = (rel, html) => {
  const file = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
  console.log('  ✓', rel);
};
const warnLen = (page, field, value, max) => {
  if (value.length > max) console.warn(`  ${icon('⚠')} ${page}: ${field} är ${value.length} tecken (max ${max})`);
};

/* ---------- layout ---------- */
function head(meta, url) {
  warnLen(url, 'meta title', meta.title, 60);
  warnLen(url, 'meta description', meta.description, 155);
  const og = resolveImg(meta.img, 1200);
  return `<!DOCTYPE html>
<html lang="sv">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="p:domain_verify" content="350bdcc610d2337a2f10d885396bd489"/>
<title>${esc(meta.title)}</title>
<meta name="description" content="${esc(meta.description)}">
${meta.noindex ? '<meta name="robots" content="noindex,follow">\n' : ''}<link rel="canonical" href="${DOMAIN}${url}">
<meta property="og:title" content="${esc(meta.title)}">
<meta property="og:description" content="${esc(meta.description)}">
<meta property="og:url" content="${DOMAIN}${url}">
<meta property="og:type" content="${meta.ogType || 'website'}">
<meta property="og:image" content="${og.url}">
${og.w ? `<meta property="og:image:width" content="${og.w}">\n<meta property="og:image:height" content="${og.h}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(meta.title)}">
<meta name="twitter:description" content="${esc(meta.description)}">
<meta name="twitter:image" content="${og.url}">
<meta property="og:site_name" content="${esc(C.site.name)}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="preload" as="style" href="https://fonts.googleapis.com/css2?family=Newsreader:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400;1,500;1,700&family=Archivo:wght@300;400;500;600;700&display=swap">
<link href="https://fonts.googleapis.com/css2?family=Newsreader:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400;1,500;1,700&family=Archivo:wght@300;400;500;600;700&display=swap" rel="stylesheet" media="print" onload="this.media='all';this.onload=null;">
<noscript><link href="https://fonts.googleapis.com/css2?family=Newsreader:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400;1,500;1,700&family=Archivo:wght@300;400;500;600;700&display=swap" rel="stylesheet"></noscript>
<link rel="stylesheet" href="/styles.css">
<link rel="icon" type="image/x-icon" href="/favicon.ico">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="icon" type="image/png" sizes="192x192" href="/android-chrome-192x192.png">
<!-- Google tag (gtag.js) -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-8F9VYNYZRM"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  // Consent Mode v2: allt är nekat som standard tills besökaren väljer i cookie-bannern
  // (se footer()). Ett tidigare "Acceptera alla"-val läses tillbaka direkt, så att
  // taggarna får rätt samtycke redan vid första sidvisningen.
  gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied', wait_for_update: 500 });
  gtag('set', 'ads_data_redaction', true);
  try { if (localStorage.getItem('rmb_cookie_consent') === 'all') { gtag('consent', 'update', { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted', analytics_storage: 'granted' }); } } catch (err) {}
  gtag('js', new Date());
  gtag('config', 'G-8F9VYNYZRM');
  gtag('config', 'AW-18385738907');
  // CTA click-spårning: alla utgående affiliate-/bokningslänkar har rel="sponsored",
  // så en enda delegerad lyssnare fångar dem allihopa (köpknappar på topplistor,
  // Sembo/Nazar-knappar på resmål, m.fl.) utan att varje länk-mall behöver egen kod.
  // Samma klick driver även Google Ads "Purchase"-konverteringen, eftersom sajten
  // själv aldrig har en egen tack-sida — det riktiga köpet sker hos partnern.
  document.addEventListener('click', function(e) {
    var a = e.target.closest('a[rel~="sponsored"]');
    if (!a) return;
    var dest = '';
    try { dest = new URL(a.href, location.href).hostname; } catch (err) {}
    // data-value = produktens pris (proxyvärde, inte exakt provision) när knappen har
    // ett känt pris — annars faller vi tillbaka på 1,0 kr som tidigare (t.ex. Sembo/Nazar-
    // bokningsknappar på resmål, som inte har ett produktpris att utgå från).
    var val = parseFloat(a.dataset.value);
    if (!val || isNaN(val)) val = 1.0;
    gtag('event', 'cta_click', {
      cta_label: (a.textContent || '').trim(),
      cta_destination: a.href,
      cta_domain: dest,
      page_path: location.pathname,
      value: val
    });
    gtag('event', 'conversion', {
      'send_to': 'AW-18385738907/vdVDCMrMreAcEJu5gL9E',
      'value': val,
      'currency': 'SEK'
    });
  });
</script>
${meta.jsonld ? `<script type="application/ld+json">${JSON.stringify(meta.jsonld)}</script>` : ''}
</head>
<body>`;
}

// Toppmenyn grupperar Guider/Packlista/Artiklar under en "Resetips"-dropdown
// på desktop för att hålla nere antalet synliga toppval (5 istället för 7).
// Mobilmenyn förblir en platt lista — en dropdown ger ingen vinst i en redan
// vertikal overlay-meny, så där listas alla sidor rakt av.
const NAV_DROPDOWN = {
  label: 'Resetips', href: '/guider/',
  items: [['/guider/', 'Guider'], ['/presenttips/', 'Presenttips'], ['/packlista/', 'Packlista'], ['/artiklar/', 'Artiklar']]
};
function nav(active) {
  const before = [['/resmal/', 'Resmål']];
  const after = [['/topplistor/', 'Topplistor'], ['/stader/', 'Städer'], ['/om-oss/', 'Om oss']];
  const flatLinks = [...before, ...NAV_DROPDOWN.items, ...after];
  const dropdownActive = NAV_DROPDOWN.items.some(([href]) => href === active);
  const li = ([href, label]) => `<li><a href="${href}"${href === active ? ' class="active"' : ''}>${label}</a></li>`;
  const dropdownLi = `
    <li class="nav-dropdown">
      <a href="${NAV_DROPDOWN.href}"${dropdownActive ? ' class="active"' : ''}>${NAV_DROPDOWN.label} <span class="nav-caret">▾</span></a>
      <div class="nav-dropdown-menu">
        <div class="nav-dropdown-menu-inner">
          ${NAV_DROPDOWN.items.map(([href, label]) => `<a href="${href}"${href === active ? ' class="active"' : ''}>${label}</a>`).join('\n          ')}
        </div>
      </div>
    </li>`;
  return `
<nav class="nav" aria-label="Huvudmeny">
  <a href="/" class="nav-brand"><img src="/logo.png" alt="Res med Barn" class="nav-logo" width="88" height="34" loading="eager">Res med <span>Barn</span></a>
  <ul class="nav-links">
    ${before.map(li).join('\n    ')}
    ${dropdownLi}
    ${after.map(li).join('\n    ')}
  </ul>
  <button class="hamburger" aria-label="Meny" onclick="document.getElementById('mm').classList.toggle('open');this.classList.toggle('open')"><span></span><span></span><span></span></button>
</nav>
<div class="mobile-menu" id="mm">
  ${flatLinks.map(([href, label]) => `<a href="${href}">${label}</a>`).join('\n  ')}
</div>`;
}

function footer() {
  return `
<footer class="footer">
  <div class="footer-inner">
    <div class="footer-about">
      <img src="/logo.png" alt="Res med Barn" width="88" height="34" loading="lazy" style="height: 90px; width: auto; margin-bottom: 0.75rem; display: block;">
      <p class="footer-brand">Res med <span>Barn</span></p>
      <p>${esc(C.site.footerText)}</p>
    </div>
    <div class="footer-col">
      <p class="footer-col-label">Guider</p>
      ${C.ages.map(a => `<a href="/guider/${a.slug}/">${icon(a.emoji)} ${esc(a.name)}</a>`).join('\n      ')}
    </div>
    <div class="footer-col">
      <p class="footer-col-label">Topplistor</p>
      ${C.topplistor.lists.filter(l => !l.paused).map(l => `<a href="/topplistor/${l.slug}/">${esc(l.name)}</a>`).join('\n      ')}
    </div>
    <div class="footer-col">
      <p class="footer-col-label">Städer</p>
      ${C.stader.cities.map(s => `<a href="/stader/${s.slug}/">${icon(s.emoji)} ${esc(s.name)}</a>`).join('\n      ')}
    </div>
    <div class="footer-col">
      <p class="footer-col-label">Om sajten</p>
      <a href="/packlista/">Smart packlista</a>
      <a href="/presenttips/">${icon('🎁')} Presenttips</a>
      <a href="/foraldramedgivande/">Föräldramedgivande</a>
      <a href="/verktyg/">${icon('🧰')} Alla verktyg</a>
      <a href="/resmal/">Alla resmål</a>
      <a href="/artiklar/">${icon('📝')} Alla artiklar</a>
      <a href="/om-oss/">Om oss</a>
      <a href="/kontakt/">Kontakt</a>
      <a href="/cookies/">Cookies och integritet</a>
    </div>
  </div>
  <div class="footer-bottom">
    <span>&copy; 2024–${new Date().getFullYear()} ${esc(C.site.name)}</span>
    <span>Gjord med ${icon('❤️')} för barnfamiljer i Sverige</span>
    <span>Innehåller annonslänkar från Adtraction, TradeDoubler och Addrevenue</span>
    <span><button type="button" class="cookie-settings-link" data-cookie-settings>Cookie-inställningar</button></span>
  </div>
</footer>
<div class="cookie-banner" id="cookie-banner" role="dialog" aria-live="polite" aria-label="Cookies" hidden>
  <div class="cookie-banner-text">
    <p>Vi använder cookies för statistik och annonser. <a href="/cookies/">Läs mer</a>.</p>
  </div>
  <div class="cookie-banner-actions">
    <button type="button" class="cookie-btn" data-consent="necessary">Endast nödvändiga</button>
    <button type="button" class="cookie-btn" data-consent="all">Acceptera alla</button>
  </div>
</div>
<script>
(function () {
  var KEY = 'rmb_cookie_consent';
  var el = document.getElementById('cookie-banner');
  if (!el) return;
  function get() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function save(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }
  function apply(v) {
    var g = v === 'all' ? 'granted' : 'denied';
    if (typeof gtag === 'function') gtag('consent', 'update', { ad_storage: g, ad_user_data: g, ad_personalization: g, analytics_storage: g });
  }
  function show() { el.hidden = false; }
  if (!get()) show();
  el.addEventListener('click', function (e) {
    var b = e.target.closest('[data-consent]');
    if (!b) return;
    var v = b.getAttribute('data-consent');
    save(v); apply(v); el.hidden = true;
  });
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-cookie-settings]')) { e.preventDefault(); show(); }
  });
})();
</script>
</body>
</html>`;
}

function breadcrumbs(items) {
  // items: [[label, url], ...] last one has no url
  const jsonld = {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: items.map(([label, url], i) => ({
      '@type': 'ListItem', position: i + 1, name: label,
      ...(url ? { item: DOMAIN + url } : {})
    }))
  };
  const html = `<nav class="breadcrumbs" aria-label="Brödsmulor">${
    items.map(([label, url]) => url ? `<a href="${url}">${esc(label)}</a>` : `<span>${esc(label)}</span>`).join('<span class="bc-sep">/</span>')
  }</nav>`;
  return { html, jsonld };
}

const paras = arr => arr.map(p => `<p>${escLinks(p)}</p>`).join('\n');

/* ---------- images ---------- */
const IMG = (id, w) => `https://${id.startsWith('premium_photo-') ? 'plus' : 'images'}.unsplash.com/${id}?q=80&w=${w}&auto=format&fit=crop`;
// img kan vara ett Unsplash-foto-id ("photo-...") eller en egen bild som
// ligger platt i static/ och kopieras till dist/ (t.ex. "/akpase-barn.jpg",
// samma mönster som logo.png) — den senare serveras som den är, ingen
// Unsplash-URL byggs. aspect (valfri) sätter en egen
// aspect-ratio på hero-boxen istället för CSS-standarden, för bilder som
// inte passar det vanliga 21:9-formatet.
// sectionImg: fristående inline-bild för artikelsektioner (t.ex. a.sections[].img).
// Använder bara inline-styles (ingen CSS-klass som kan kollidera med card-media/
// hub-media-reglerna, som är gjorda för de mindre rutnäts-korten och förvrängde
// bilden när den återanvändes i en bredare artikel-kontext).
function sectionImg(img, alt) {
  if (!img) return '';
  const src = img.startsWith('/') || /^https?:\/\//.test(img) ? img : IMG(img, 1200);
  return `<figure style="margin:20px 0;border-radius:12px;overflow:hidden;background:#eee;aspect-ratio:16/9;">
    <img src="${src}" alt="${esc(alt || '')}" loading="lazy" style="display:block;width:100%;height:100%;object-fit:cover;" onerror="this.parentElement.remove();">
  </figure>`;
}

function media(img, emoji, cls, w, aspect, pos, alt) {
  if (!img) return '';
  const src = img.startsWith('/') || /^https?:\/\//.test(img) ? img : IMG(img, w);
  const style = aspect ? ` style="aspect-ratio:${aspect}"` : '';
  const imgStyle = pos ? ` style="object-position:${esc(pos)}"` : '';
  // page-hero (sidans egen hero, ovanför vikningen) ska laddas eagerly med hög
  // prioritet och ett riktigt alt-attribut (bildsök + LCP) — hub-media (korten i
  // rutnäten under) förblir lazy, de syns sällan direkt vid sidladdning.
  const isHero = cls === 'page-hero';
  const [rw, rh] = (aspect || (isHero ? '21/9' : '16/9')).split('/').map(Number);
  const h = Math.round(w * rh / rw);
  const loadAttrs = isHero ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"';
  return `<div class="card-media ${cls}" data-emoji="${emoji || '🌍'}"${style}>
    <img src="${src}" alt="${esc(alt || '')}" width="${w}" height="${h}" ${loadAttrs}${imgStyle} onerror="this.parentElement.classList.add('img-fallback');this.remove();">
  </div>`;
}


// slugifyArea: gör om ett områdesnamn (t.ex. "Nacka/Värmdö/Lidingö & skärgården") till en
// url-säker ankar-id-sträng, för hoppknapparna högst upp på guide-sidor med flera områden.
function slugifyArea(s) {
  return s.toLowerCase()
    .replace(/å/g, 'a').replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/é/g, 'e')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/* ---------- FAQ ---------- */
function faqHtml(faq) {
  if (!faq || !faq.length) return '';
  return `
<h2 class="section-title">Vanliga fr\u00e5gor</h2>
<div class="faq">
  ${faq.map(f => `<details class="faq-item"><summary>${esc(f.q)}</summary><p>${escLinks(f.a)}</p></details>`).join('\n  ')}
</div>`;
}
function faqLd(faq) {
  return {
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: faq.map(f => ({
      '@type': 'Question', name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a }
    }))
  };
}

// Renderar ett kläd-listobjekt. Objekt som markerats "QTY:xxx" i content.json
// blir en <li class="qty-item"> med ett redigerbart antal-fält vars startvärde
// räknas ut för DEFAULT_PACKLIST_DAYS vid build, och som sedan uppdateras live i
// webbläsaren när man ändrar "Antal dagar" — såvida inte besökaren själv skrivit
// in ett eget värde (då respekteras det istället, se qty-num/touched i scriptet).
const DEFAULT_PACKLIST_DAYS = 7;
function qtyCalc(rule, days) {
  return Math.min(rule.max, Math.max(rule.min, Math.ceil(days * rule.perDay)));
}
function kladerLi(x, ageKey, qtyRules) {
  if (typeof x === 'string' && x.startsWith('QTY:')) {
    const key = x.slice(4);
    const rule = (qtyRules && qtyRules[ageKey] && qtyRules[ageKey][key]) || { perDay: 1, min: 1, max: 10, label: key };
    const n = qtyCalc(rule, DEFAULT_PACKLIST_DAYS);
    return `<li class="qty-item" data-qty="${key}" data-age="${ageKey}" data-perday="${rule.perDay}" data-min="${rule.min}" data-max="${rule.max}"><input type="number" class="qty-num" min="0" max="30" step="1" value="${n}" aria-label="Antal ${esc(rule.label)}"> <span class="qty-label">${esc(rule.label)}</span></li>`;
  }
  return `<li>${esc(x)}</li>`;
}
// Wrappar en kläd-checklista med ett dolt "lägg till eget plagg"-fält längst
// ned. Listan får ett data-store-attribut (t.ex. "barn|sol") som JS använder
// för att spara/läsa egna tillägg i localStorage — delat mellan alla sidor
// och transportvarianter som visar samma åldersgrupp/resetyp.
function kladerChecklist(items, ageKey, tripKey, qtyRules) {
  const store = `${ageKey}|${tripKey}`;
  const li = items.map(x => kladerLi(x, ageKey, qtyRules)).join('');
  const addRow = `<li class="add-item-row"><input type="text" class="add-item-input" placeholder="Lägg till eget plagg…" aria-label="Lägg till eget plagg"><button type="button" class="add-item-btn" aria-label="Lägg till plagg">+</button></li>`;
  return `<ul class="checklist" data-store="${store}">${li}${addRow}</ul>`;
}

// Delad klientlogik för packlist-sidorna: (1) uppdaterar antal-fälten när
// "Antal dagar" ändras, om inte besökaren själv redan skrivit in ett eget
// värde i just det fältet, och (2) sköter "lägg till eget plagg" inklusive
// sparning i localStorage per åldersgrupp/resetyp (data-store), så tillägg
// syns oavsett vilket transportsätt eller vilken sida man tittar på.
function packlistDaysAndCustomScript() {
  return `
  var daysInput = document.getElementById('packlistDays');

  function updateQty() {
    var days = parseInt(daysInput.value, 10) || ${DEFAULT_PACKLIST_DAYS};
    document.querySelectorAll('.qty-item').forEach(function(li) {
      var input = li.querySelector('.qty-num');
      if (!input || input.dataset.touched === '1') return;
      var perDay = parseFloat(li.dataset.perday);
      var min = parseInt(li.dataset.min, 10);
      var max = parseInt(li.dataset.max, 10);
      var n = Math.min(max, Math.max(min, Math.ceil(days * perDay)));
      input.value = n;
    });
  }
  document.querySelectorAll('.qty-num').forEach(function(input) {
    input.addEventListener('input', function() { input.dataset.touched = '1'; });
  });
  daysInput.addEventListener('input', updateQty);

  function customKey(store) { return 'packlist_custom::' + store; }
  function getCustom(store) {
    try { return JSON.parse(localStorage.getItem(customKey(store)) || '[]'); } catch (e) { return []; }
  }
  function setCustom(store, items) {
    try { localStorage.setItem(customKey(store), JSON.stringify(items)); } catch (e) {}
  }
  function makeCustomLi(text, store) {
    var li = document.createElement('li');
    li.className = 'custom-item';
    var span = document.createElement('span');
    span.textContent = text;
    var rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'remove-item-btn';
    rm.setAttribute('aria-label', 'Ta bort ' + text);
    rm.innerHTML = '&times;';
    rm.addEventListener('click', function() {
      var items = getCustom(store).filter(function(t) { return t !== text; });
      setCustom(store, items);
      renderCustomForStore(store);
    });
    li.appendChild(span);
    li.appendChild(rm);
    return li;
  }
  function renderCustomForStore(store) {
    var items = getCustom(store);
    document.querySelectorAll('.checklist[data-store="' + store + '"]').forEach(function(ul) {
      Array.prototype.slice.call(ul.querySelectorAll('.custom-item')).forEach(function(n) { n.remove(); });
      var addRow = ul.querySelector('.add-item-row');
      items.forEach(function(text) {
        var li = makeCustomLi(text, store);
        if (addRow) ul.insertBefore(li, addRow); else ul.appendChild(li);
      });
    });
  }
  var stores = {};
  document.querySelectorAll('.checklist[data-store]').forEach(function(ul) { stores[ul.dataset.store] = true; });
  Object.keys(stores).forEach(renderCustomForStore);

  document.querySelectorAll('.add-item-row').forEach(function(row) {
    var ul = row.parentNode;
    var store = ul.dataset.store;
    var input = row.querySelector('.add-item-input');
    var btn = row.querySelector('.add-item-btn');
    function addItem() {
      var val = input.value.trim();
      if (!val) return;
      var items = getCustom(store);
      if (items.indexOf(val) === -1) items.push(val);
      setCustom(store, items);
      renderCustomForStore(store);
      input.value = '';
    }
    btn.addEventListener('click', addItem);
    input.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); addItem(); } });
  });
  `;
}

// Synlig byline som matchar JSON-LD:s author-fält (se personLd()) — annars har
// Googles structured-data-riktlinjer inget emot att du "markerar upp" ett
// author-objekt som aldrig syns för en faktisk läsare, men det är ett svagt
// E-E-A-T-signal om det bara finns i dold markup. Injiceras automatiskt i
// varje sida med ldType 'Article' som har en vanlig <header class="page-header">
// (dvs. alla utom resmål-detaljsidorna, som har sin egen bylinerad inline i
// buildResmal() eftersom de har ett helt annat header-layout).
function authorByline() {
  return `<p class="author-byline">${icon('✍️')} Skrivet av <a href="/om-oss/">${esc(C.site.author.name)}</a></p>`;
}

function page(url, meta, active, inner, extraJsonld, ldType) {
  const updated = meta.updated || TODAY;
  const published = meta.published || updated;
  URL_DATES[url] = updated;
  const ld = extraJsonld ? (Array.isArray(extraJsonld) ? extraJsonld.slice() : [extraJsonld]) : [];
  ld.push(pageLd(meta, url, updated, published, ldType));
  meta = { ...meta, jsonld: ld, ogType: ldType === 'Article' ? 'article' : 'website' };
  // Topplistor lägger själva in authorByline() längre ner på sidan (efter
  // sista produkten, inte i headern — Jennie ville ha mindre "bloggkänsla"
  // för besökare som kommer från annonser och vill se produkterna direkt).
  // inner.includes('author-byline') signalerar att det redan är gjort, så
  // vi inte dubblerar den här.
  if (ldType === 'Article' && inner.includes('</header>') && !inner.includes('author-byline')) {
    inner = inner.replace('</header>', `  ${authorByline()}\n</header>`);
  }
  return head(meta, url) + nav(active) + `<main class="page">` + inner + `</main>` + footer();
}

/* ---------- HOME ---------- */
const IMG_CARD = id => `https://${id.startsWith('premium_photo-') ? 'plus' : 'images'}.unsplash.com/${id}?q=80&w=900&auto=format&fit=crop`;
const HEART_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="heart-path" d="M12 21s-7.5-4.9-9.8-9.2C.7 8.9 2.2 5.4 5.5 4.6c2-.5 4 .3 5.2 2 .3.4.9.4 1.2 0 1.2-1.7 3.2-2.5 5.2-2 3.3.8 4.8 4.3 3.3 7.2C18.1 16.1 12 21 12 21z"/></svg>`;
function cardMediaSSR(d) {
  return `<div class="card-media" data-cat="${d.cat}" data-emoji="${d.emoji}">
    <img src="${IMG_CARD(d.img)}" alt="${esc(d.name)}" width="700" height="240" loading="lazy" onerror="this.parentElement.classList.add('img-fallback'); this.remove();">
  </div>`;
}
function featCardSSR(d) {
  return `
    <a class="feat-card reveal visible" href="${resmalUrl(d)}" onclick="return handleCardClick(event, '${resmalSlug(d)}')">
      ${cardMediaSSR(d)}
      <span class="feat-badge">${icon(d.emoji)} ${esc(d.catLabel)}</span>
      <button class="fav-heart" data-fav="${esc(d.name)}" aria-label="Spara ${esc(d.name)} som favorit" onclick="toggleFav('${esc(d.name)}', event)">${HEART_SVG}</button>
      <div class="feat-card-inner">
        <h3>${esc(d.name)}</h3>
        <p class="feat-country">${esc(d.country)}</p>
        <p class="feat-desc">${esc(d.desc)}</p>
        <div class="feat-meta">
          <span class="feat-meta-item">${icon('👶')} <strong>${esc(d.age)}</strong></span>
          <span class="feat-meta-item">${icon('📅')} <strong>${esc(d.season)}</strong></span>
          <span class="feat-meta-item">${icon('💰')} <strong>${esc(d.budget)}</strong></span>
          <span class="feat-meta-item">${icon('⭐')} <strong>${d.rating}</strong></span>
        </div>
      </div>
    </a>`;
}
function destCardSSR(d) {
  return `
    <a class="dest-card reveal visible" data-cat="${d.cat}" href="${resmalUrl(d)}" onclick="return handleCardClick(event, '${resmalSlug(d)}')">
      <div class="card-media" data-cat="${d.cat}" data-emoji="${d.emoji}">
        <img src="${IMG_CARD(d.img)}" alt="${esc(d.name)}" width="400" height="185" loading="lazy" onerror="this.parentElement.classList.add('img-fallback'); this.remove();">
        <span class="dest-cat-chip" data-cat="${d.cat}">${esc(d.catLabel)}</span>
        <span class="rating-badge">${icon('⭐')} ${String(d.rating).replace('.', ',')}</span>
      </div>
      <button class="fav-heart" data-fav="${esc(d.name)}" aria-label="Spara ${esc(d.name)} som favorit" onclick="toggleFav('${esc(d.name)}', event)">${HEART_SVG}</button>
      <div class="dest-card-body">
        <div class="dest-card-top">
          <h3>${esc(d.name)}</h3>
          <span class="dest-card-budget">${esc(d.budget)}</span>
        </div>
        <p class="dest-country">${esc(d.country)}</p>
        <p class="dest-desc">${esc(d.desc)}</p>
        <div class="dest-card-meta">
          <span class="meta-chip">✓ Bäst ${esc(d.age)}</span>
          <span class="meta-chip">${icon('✈️')} ${esc(d.flight)}</span>
          <span class="meta-chip">${icon('📅')} ${esc(d.season)}</span>
        </div>
      </div>
    </a>`;
}

// Samlar ihop de redaktionella sidtyper som har ett äkta, satt "updated"-datum
// (INTE resmål, som alltid faller tillbaka på TODAY och skulle dominera listan)
// och plockar ut de 3 senast uppdaterade för "Senast uppdaterat"-sektionen på
// startsidan. Helt datadrivet — nästa gång något uppdateras hamnar det här
// automatiskt, ingen hårdkodning.
function recentCardSSR(item) {
  return `
  <a class="hub-card has-media" href="${item.url}">
    ${media(item.img, item.emoji, 'hub-media', 640, null, null, item.title)}
    <span class="hub-emoji">${icon(item.emoji || '🆕')}</span>
    <h2>${esc(item.title)}</h2>
    <p>${esc(item.summary || '')}</p>
    <span class="hub-link">Läs mer →</span>
  </a>`;
}
function collectLatestPages() {
  // group: varje kandidat har en "group"-nyckel. Innan sortering behålls bara den
  // senast uppdaterade posten PER GRUPP — annars kan en enda innehållstyp som
  // uppdateras i bulk samma dag (t.ex. 9 julmarknadssidor, eller 9 höstlovssidor)
  // svälja alla 4 platserna. Varje unik guide/artikel/stad är sin egen grupp (de
  // uppdateras sällan i klump), medan lov-typ, stadsguide-typ och ALLA topplistor
  // är grupperade ihop till en enda gemensam plats var, så "Senast uppdaterat"
  // alltid blandar olika innehållstyper istället för att en enda dominerar.
  const items = [];
  for (const a of C.ages) {
    for (const t of C.transports) {
      const g = C.guides[a.slug + '/' + t.slug];
      if (g && g.updated) items.push({ group: `guide:${a.slug}/${t.slug}`, url: `/guider/${a.slug}/${t.slug}/`, emoji: t.emoji, img: g.img, title: g.h1 || g.title, summary: g.cardText, updated: g.updated });
    }
  }
  for (const a of C.artiklar.list) {
    if (a.updated) items.push({ group: `artikel:${a.slug}`, url: `/artiklar/${a.slug}/`, emoji: a.emoji, img: a.img, title: a.h1 || a.name, summary: a.cardText, updated: a.updated });
  }
  for (const s of C.stader.cities) {
    if (s.updated) items.push({ group: `stad:${s.slug}`, url: `/stader/${s.slug}/`, emoji: s.emoji, img: s.img, title: s.h1 || s.name, summary: s.cardText, updated: s.updated });
    for (const l of (s.lov || [])) {
      if (l.updated) items.push({ group: `lov-typ:${l.lovSlug}`, url: `/stader/${s.slug}/${l.lovSlug}/`, emoji: l.emoji, img: l.img || s.img, title: l.h1 || `${l.lovName} i ${s.name}`, summary: `${l.lovName}stips för ${s.name}`, updated: l.updated });
    }
    for (const g of (s.guider || [])) {
      if (g.updated) items.push({ group: `guide-typ:${g.guideSlug}`, url: `/stader/${s.slug}/${g.guideSlug}/`, emoji: g.emoji, img: g.img, title: g.h1 || g.guideName, summary: g.description, updated: g.updated });
    }
  }
  // Presenttips: varje ålderssida är sin egen grupp (precis som artiklar) eftersom
  // varje sida är genuint nytt redaktionellt innehåll när den byggs/utökas, inte
  // rutinunderhåll — ska kunna ta en egen plats i "Senast uppdaterat", inte delad.
  if (C.presenttips && C.presenttips.list) {
    for (const a of C.presenttips.list) {
      if (a.updated) items.push({ group: `presenttips:${a.slug}`, url: `/presenttips/${a.slug}/`, emoji: a.emoji, img: a.img, title: a.h1 || a.name, summary: a.cardText, updated: a.updated });
    }
  }
  // Topplistor: en enda gemensam grupp (bara den senast uppdaterade av alla visas) —
  // de uppdateras ofta bara med nya adtraction-länkar (rutinunderhåll snarare än nytt
  // redaktionellt innehåll), så de ska aldrig ta mer än en enda plats i "Senast uppdaterat".
  for (const l of C.topplistor.lists) {
    if (l.updated && !l.paused && !l.subPages) items.push({ group: 'topplistor', url: `/topplistor/${l.slug}/`, emoji: l.emoji, img: l.img, title: l.h1 || l.name, summary: l.cardText, updated: l.updated });
  }
  const bestPerGroup = new Map();
  for (const it of items) {
    const existing = bestPerGroup.get(it.group);
    if (!existing || (it.updated || '') > (existing.updated || '')) bestPerGroup.set(it.group, it);
  }
  const deduped = [...bestPerGroup.values()];
  deduped.sort((x, y) => (y.updated || '').localeCompare(x.updated || ''));
  return deduped.slice(0, 4);
}

// "Aktuellt nu" — en liten, handplockad lista (content.json: pages.home.aktuellt)
// som blandar innehållstyper (resmål, topplistor, stadsguider) och visar bara de
// poster vars season matchar dagens SEASON (eller "alltid"). Till skillnad från
// "Senast uppdaterat" ovan (automatisk, datadriven på updated-datum) är det här
// fältet ett redaktionellt/kommersiellt val — vad vi vill lyfta just nu, oavsett
// när det senast redigerades. Uppdatera listan i content.json när säsongen växlar
// eller ett nytt samarbete/innehåll ska lyftas fram.
function resolveAktuelltItems() {
  const DESTINATIONS = loadDestinations();
  const out = [];
  for (const entry of (C.pages.home.aktuellt || [])) {
    if (entry.type === 'resmal') {
      const d = DESTINATIONS.find(x => x.name === entry.ref);
      if (!d) { console.warn(`⚠️  Aktuellt nu: resmål "${entry.ref}" hittades inte i DESTINATIONS`); continue; }
      out.push({
        kind: 'resmal', season: entry.season, url: resmalUrl(d), slug: resmalSlug(d), name: d.name,
        title: d.name, country: d.country, desc: d.desc, img: d.img, emoji: d.emoji, cat: d.cat,
        catLabel: d.catLabel, age: d.age, seasonText: d.season, budget: d.budget, rating: d.rating,
      });
    } else if (entry.type === 'topplista') {
      const t = C.topplistor.lists.find(x => x.slug === entry.ref);
      if (!t) { console.warn(`⚠️  Aktuellt nu: topplista "${entry.ref}" hittades inte`); continue; }
      out.push({
        kind: 'topplista', season: entry.season, url: `/topplistor/${t.slug}/`,
        title: t.h1 || t.name, desc: t.cardText, img: t.img, emoji: t.emoji,
        catLabel: 'Topplista', updated: t.updated,
      });
    } else if (entry.type === 'guide') {
      const city = C.stader.cities.find(x => x.slug === entry.citySlug);
      const g = city && city.guider.find(x => x.guideSlug === entry.guideSlug);
      if (!g) { console.warn(`⚠️  Aktuellt nu: guide "${entry.citySlug}/${entry.guideSlug}" hittades inte`); continue; }
      out.push({
        kind: 'guide', season: entry.season, url: `/stader/${city.slug}/${g.guideSlug}/`,
        title: g.h1 || g.guideName, desc: g.description, img: g.img, emoji: g.emoji,
        catLabel: 'Guide', updated: g.updated,
      });
    } else if (entry.type === 'artikel') {
      const a = C.artiklar.list.find(x => x.slug === entry.ref);
      if (!a) { console.warn(`⚠️  Aktuellt nu: artikel "${entry.ref}" hittades inte`); continue; }
      out.push({
        kind: 'artikel', season: entry.season, url: `/artiklar/${a.slug}/`,
        title: a.h1 || a.name, desc: a.cardText, img: a.img, emoji: a.emoji,
        catLabel: 'Artikel', updated: a.updated,
      });
    } else if (entry.type === 'aldersguide') {
      const t = C.transports.find(x => x.slug === entry.transportSlug);
      const g2 = C.guides[entry.ageSlug + '/' + entry.transportSlug];
      if (!g2) { console.warn(`⚠️  Aktuellt nu: åldersguide "${entry.ageSlug}/${entry.transportSlug}" hittades inte`); continue; }
      out.push({
        kind: 'aldersguide', season: entry.season, url: `/guider/${entry.ageSlug}/${entry.transportSlug}/`,
        title: g2.h1 || g2.title, desc: g2.cardText, img: g2.img, emoji: (t && t.emoji) || '🧭',
        catLabel: 'Guide', updated: g2.updated,
      });
    } else {
      console.warn(`⚠️  Aktuellt nu: okänd typ "${entry.type}"`);
    }
  }
  return out;
}

// Sajtsökning (header-sökrutan + /sok/). Till skillnad från AKTUELLT_ITEMS
// (handplockat) och DESTINATIONS (bara resmål) bygger det här en platt,
// sökbar lista av ALLT indexerbart innehåll — resmål, topplistor, artiklar,
// städer (inkl. lov-/guide-undersidor) och ålder/transport-guider — så att
// sökrutan på startsidan kan hitta mer än bara resmål. Jennie flaggade att
// sökningen bara sökte resmål tidigare; det här fixar det.
function buildSearchIndex() {
  const DESTINATIONS = loadDestinations();
  const out = [];
  for (const d of DESTINATIONS) {
    out.push({ t: d.name, u: resmalUrl(d), e: d.emoji, k: 'resmal', kl: 'Resmål', s: `${d.name} ${d.country} ${d.catLabel}`.toLowerCase() });
  }
  for (const l of C.topplistor.lists) {
    if (l.paused) continue;
    out.push({ t: l.h1 || l.name, u: `/topplistor/${l.slug}/`, e: l.emoji, k: 'topplista', kl: 'Topplista', s: `${l.name} ${l.h1 || ''} ${l.cardText || ''}`.toLowerCase() });
  }
  for (const a of C.artiklar.list) {
    out.push({ t: a.h1 || a.name, u: `/artiklar/${a.slug}/`, e: a.emoji, k: 'artikel', kl: 'Artikel', s: `${a.name} ${a.h1 || ''} ${a.cardText || ''}`.toLowerCase() });
  }
  for (const s of C.stader.cities) {
    out.push({ t: s.h1 || s.name, u: `/stader/${s.slug}/`, e: s.emoji, k: 'stad', kl: 'Stad', s: `${s.name} ${s.h1 || ''} ${s.cardText || ''}`.toLowerCase() });
    for (const l of (s.lov || [])) {
      out.push({ t: l.h1 || `${l.lovName} i ${s.name}`, u: `/stader/${s.slug}/${l.lovSlug}/`, e: l.emoji || s.emoji, k: 'guide', kl: 'Guide', s: `${l.h1 || ''} ${l.lovName || ''} ${s.name}`.toLowerCase() });
    }
    for (const g of (s.guider || [])) {
      out.push({ t: g.h1 || g.guideName, u: `/stader/${s.slug}/${g.guideSlug}/`, e: g.emoji, k: 'guide', kl: 'Guide', s: `${g.h1 || ''} ${g.guideName || ''} ${s.name}`.toLowerCase() });
    }
  }
  for (const a of C.ages) {
    for (const t of C.transports) {
      const g = C.guides[a.slug + '/' + t.slug];
      if (!g) continue;
      out.push({ t: g.h1 || g.title, u: `/guider/${a.slug}/${t.slug}/`, e: t.emoji, k: 'guide', kl: 'Guide', s: `${g.h1 || ''} ${a.name} ${t.name}`.toLowerCase() });
    }
  }
  return out;
}

// /sok/ — enkel, statisk sökresultatsida. Filtrerar klientsidan mot samma
// index som header-sökrutan; noindex eftersom innehållet bara är dubbletter
// av riktiga sidor (sökresultat ska inte tävla med originalsidorna i Google).
function buildSearchPage() {
  const index = buildSearchIndex();
  const meta = {
    title: `Sök | ${C.site.name}`,
    description: 'Sök bland alla resmål, topplistor, guider, artiklar och städer på Res med Barn.',
    h1: 'Sök',
    noindex: true,
  };
  const bc = breadcrumbs([['Hem', '/'], ['Sök', null]]);
  const inner = `
<header class="page-header">
  ${bc.html}
  <h1>Sök</h1>
  <p class="page-intro">Sök bland alla resmål, topplistor, guider, artiklar och städer.</p>
</header>
<div class="search-page-box">
  <input type="text" id="sokInput" placeholder="Sök resmål, produkter, städer eller guider …" aria-label="Sök" autocomplete="off">
</div>
<div id="sokResultCount" class="search-page-count" aria-live="polite"></div>
<div id="sokResults" class="search-page-results"></div>
<script>
(function () {
  var INDEX = ${JSON.stringify(index)};
  var KL_ICON = { resmal: '🧭', topplista: '🏆', artikel: '📝', stad: '🏙️', guide: '🗺️' };
  var input = document.getElementById('sokInput');
  var results = document.getElementById('sokResults');
  var count = document.getElementById('sokResultCount');
  function esc(s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
  function render(q) {
    q = (q || '').trim().toLowerCase();
    if (!q) { results.innerHTML = ''; count.textContent = ''; return; }
    var matches = INDEX.filter(function (it) { return it.s.indexOf(q) !== -1; }).slice(0, 40);
    count.textContent = matches.length ? (matches.length + (matches.length === 1 ? ' träff' : ' träffar') + ' för "' + q + '"') : 'Inga träffar för "' + q + '" — testa ett annat sökord.';
    results.innerHTML = matches.map(function (it) {
      return '<a class="search-result-card" href="' + it.u + '">' +
        '<span class="search-result-emoji">' + (it.e || KL_ICON[it.k] || '🔎') + '</span>' +
        '<span><span class="search-result-title">' + esc(it.t) + '</span><br>' +
        '<span class="search-result-type">' + esc(it.kl) + '</span></span></a>';
    }).join('');
  }
  var params = new URLSearchParams(location.search);
  var initial = params.get('q') || '';
  input.value = initial;
  render(initial);
  input.addEventListener('input', function () {
    var url = new URL(location.href);
    if (input.value.trim()) url.searchParams.set('q', input.value.trim()); else url.searchParams.delete('q');
    history.replaceState(null, '', url);
    render(input.value);
  });
})();
</script>`;
  write('sok/index.html', page('/sok/', meta, null, inner, bc.jsonld, 'WebPage'));
}

function aktuelltMediaSSR(item) {
  const img = item.img;
  const catAttr = item.cat ? ` data-cat="${item.cat}"` : '';
  if (!img) return `<div class="card-media img-fallback"${catAttr} data-emoji="${item.emoji}"></div>`;
  const src = img.startsWith('/') || /^https?:\/\//.test(img) ? img : IMG_CARD(img);
  return `<div class="card-media"${catAttr} data-emoji="${item.emoji}">
    <img src="${src}" alt="${esc(item.title)}" width="700" height="240" loading="lazy" onerror="this.parentElement.classList.add('img-fallback'); this.remove();">
  </div>`;
}
function aktuelltCardSSR(item) {
  const isResmal = item.kind === 'resmal';
  const onclick = isResmal ? ` onclick="return handleCardClick(event, '${item.slug}')"` : '';
  const favHeart = isResmal
    ? `<button class="fav-heart" data-fav="${esc(item.name)}" aria-label="Spara ${esc(item.name)} som favorit" onclick="toggleFav('${esc(item.name)}', event)">${HEART_SVG}</button>`
    : '';
  const metaRow = isResmal
    ? `<div class="feat-meta">
        <span class="feat-meta-item">${icon('👶')} <strong>${esc(item.age)}</strong></span>
        <span class="feat-meta-item">${icon('📅')} <strong>${esc(item.seasonText)}</strong></span>
        <span class="feat-meta-item">${icon('💰')} <strong>${esc(item.budget)}</strong></span>
        <span class="feat-meta-item">${icon('⭐')} <strong>${item.rating}</strong></span>
      </div>`
    : `<div class="feat-meta"><span class="feat-meta-item">${icon('🔄')} <strong>Uppdaterad ${esc(svDate(item.updated))}</strong></span></div>`;
  return `
    <a class="feat-card reveal visible" href="${item.url}"${onclick}>
      ${aktuelltMediaSSR(item)}
      <span class="feat-badge">${icon(item.emoji)} ${esc(item.catLabel)}</span>
      ${favHeart}
      <div class="feat-card-inner">
        <h3>${esc(item.title)}</h3>
        ${isResmal ? `<p class="feat-country">${esc(item.country)}</p>` : ''}
        <p class="feat-desc">${esc(item.desc || '')}</p>
        ${metaRow}
      </div>
    </a>`;
}

function buildHome() {
  let html = fs.readFileSync(path.join(ROOT, 'templates', 'home.html'), 'utf8');
  const m = C.pages.home;
  const updated = m.updated || TODAY;
  const published = m.published || updated;
  URL_DATES['/'] = updated;
  const DESTINATIONS = loadDestinations();
  const allAktuellt = resolveAktuelltItems();
  const aktuellt = allAktuellt.filter(it => it.season === 'alltid' || it.season === SEASON);
  const latest = collectLatestPages();
  warnLen('/', 'meta title', m.title, 60);
  warnLen('/', 'meta description', m.description, 155);
  html = html
    .replace(/<title>.*?<\/title>/, `<title>${esc(m.title)}</title>`)
    .replace(/<meta name="description" content=".*?">/, `<meta name="description" content="${esc(m.description)}">`)
    .replace('<!--FAQ_PLACEHOLDER-->', m.faq ? faqHtml(m.faq) : '')
    .replace('<!--FEATURED_GRID_PLACEHOLDER-->', aktuellt.map(aktuelltCardSSR).join(''))
    .replace('<!--LATEST_GRID_PLACEHOLDER-->', latest.map(recentCardSSR).join(''))
    .replace('<!--DEST_GRID_PLACEHOLDER-->', DESTINATIONS.map(destCardSSR).join(''))
    .replace('<!--DEST_COUNT_PLACEHOLDER-->', String(DESTINATIONS.length))
    .replace('/*AKTUELLT_ITEMS_PLACEHOLDER*/[]', JSON.stringify(allAktuellt))
    .replace('/*SEARCH_INDEX_PLACEHOLDER*/[]', JSON.stringify(buildSearchIndex()))
    .replace('</head>', (() => {
      const homeOg = resolveImg(aktuellt[0] && aktuellt[0].img, 1200);
      return `<link rel="canonical" href="${DOMAIN}/">
<meta property="og:title" content="${esc(m.title)}">
<meta property="og:description" content="${esc(m.description)}">
<meta property="og:url" content="${DOMAIN}/">
<meta property="og:type" content="website">
<meta property="og:image" content="${homeOg.url}">
${homeOg.w ? `<meta property="og:image:width" content="${homeOg.w}">\n<meta property="og:image:height" content="${homeOg.h}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(m.title)}">
<meta name="twitter:description" content="${esc(m.description)}">
<meta name="twitter:image" content="${homeOg.url}">
<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org', '@type': 'WebSite',
      name: C.site.name, url: DOMAIN + '/',
      datePublished: published, dateModified: updated,
      author: personLd()
    })}</script>
${m.faq ? `<script type="application/ld+json">${JSON.stringify(faqLd(m.faq))}</script>` : ''}
</head>`;
    })());
  write('index.html', html);
}

/* ---------- GUIDER HUB ---------- */
// Hub-sidornas eget "updated"-datum i content.json frystes vid lanseringen (2026-09-23)
// och rördes aldrig sen, trots att barnsidorna (ages/guides/listor/städer) uppdateras
// löpande — SEO-auditen 2026-11-13 flaggade att lastmod stod still. Räknar istället ut
// det dynamiskt som det senaste av barnens egna updated-datum, varje gång sajten byggs.
const maxDate = (...dates) => dates.filter(Boolean).sort().slice(-1)[0];

function buildGuiderHub() {
  const m = C.pages.guider;
  const childDates = [...C.ages.map(a => a.updated), ...Object.values(C.guides).map(g => g.updated)];
  const metaHub = { ...m, updated: maxDate(m.updated, ...childDates) };
  const bc = breadcrumbs([['Hem', '/'], ['Guider', null]]);
  const inner = `
<header class="page-header">
  ${bc.html}
  <h1>${esc(m.h1)}</h1>
  <div class="page-intro">${paras(m.intro)}</div>
</header>
<div class="card-grid">
  ${C.ages.map(a => `
  <a class="hub-card has-media" href="/guider/${a.slug}/">
    ${media(a.img, a.emoji, 'hub-media', 640, null, null, a.name)}
    <span class="hub-emoji">${icon(a.emoji)}</span>
    <h2>${esc(a.name)}</h2>
    <p class="hub-age">${esc(a.ageRange)}</p>
    <p>${esc(a.cardText)}</p>
    <span class="hub-link">Till guiderna →</span>
  </a>`).join('')}
</div>
${faqHtml(m.faq)}`;
  write('guider/index.html', page('/guider/', metaHub, '/guider/', inner, m.faq ? [bc.jsonld, faqLd(m.faq)] : bc.jsonld));
}

/* ---------- AGE HUBS ---------- */
function buildAgeHubs() {
  for (const a of C.ages) {
    const url = `/guider/${a.slug}/`;
    const bc = breadcrumbs([['Hem', '/'], ['Guider', '/guider/'], [a.name, null]]);
    const inner = `
<header class="page-header">
  ${bc.html}
  <p class="kicker">${icon(a.emoji)} ${esc(a.ageRange)}</p>
  <h1>${esc(a.h1)}</h1>
  <div class="page-intro">${paras(a.intro)}</div>
</header>
${media(a.img, a.emoji, 'page-hero', 1400, null, null, a.h1)}
<h2 class="section-title">Välj färdsätt</h2>
<div class="card-grid transport-grid">
  ${C.transports.map(t => `
  <a class="hub-card has-media" href="/guider/${a.slug}/${t.slug}/">
    ${media(C.guides[a.slug + '/' + t.slug].img, t.emoji, 'hub-media', 640, null, null, `${a.name} – ${t.name || t.slug}`)}
    <span class="hub-emoji">${icon(t.emoji)}</span>
    <h3>${esc(t.name)}</h3>
    <p>${esc(C.guides[a.slug + '/' + t.slug].cardText)}</p>
    <span class="hub-link">Läs guiden →</span>
  </a>`).join('')}
</div>
<h2 class="section-title">${esc(a.tipsTitle)}</h2>
<div class="tips-list">
  ${a.tips.map((t, i) => `
  <div class="tip-item">
    <span class="tip-number">${i + 1}</span>
    <div class="tip-content"><h3>${esc(t.h)}</h3><p>${esc(t.t)}</p></div>
  </div>`).join('')}
</div>
<div class="checklist-box">
  <h2>${esc(a.checklistTitle)}</h2>
  <ul class="checklist">${a.checklist.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
</div>`;
    write(`guider/${a.slug}/index.html`, page(url, a, '/guider/', inner, bc.jsonld));
  }
}

/* ---------- TRANSPORT GUIDES ---------- */
function buildGuides() {
  for (const a of C.ages) {
    for (const t of C.transports) {
      const key = `${a.slug}/${t.slug}`;
      const g = C.guides[key];
      const url = `/guider/${key}/`;
      const bc = breadcrumbs([['Hem', '/'], ['Guider', '/guider/'], [a.name, `/guider/${a.slug}/`], [t.name, null]]);
      const others = C.transports.filter(x => x.slug !== t.slug);
      const inner = `
<header class="page-header">
  ${bc.html}
  <p class="kicker">${icon(t.emoji)} ${esc(a.name)} · ${esc(a.ageRange)} · Uppdaterad ${svDate(g.updated)}</p>
  <h1>${esc(g.h1)}</h1>
  <div class="page-intro">${paras(g.intro)}</div>
</header>
${media(g.img, t.emoji, 'page-hero', 1400, null, null, g.h1)}
<article class="article">
  ${g.sections.map(s => `<h2>${esc(s.h2)}</h2>\n<p>${escLinks(s.text)}</p>`).join('\n')}
</article>
<div class="quicktips-box">
  <h2>Snabbtips</h2>
  <ul class="checklist">${g.quicktips.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
</div>
${g.packlista ? `
<div class="packlist-box">
  <h2>${esc(g.packlista.title)}</h2>
  <div class="packlist-grid">
    ${g.packlista.categories.map(cat => `
    <div class="packlist-col">
      <h3>${esc(cat.name)}</h3>
      <ul class="checklist">${cat.items.map(x => typeof x === 'string'
        ? `<li>${esc(x)}</li>`
        : `<li>${esc(x.text)} — <a href="${esc(x.url)}" target="_blank" rel="noopener nofollow">se exempel →</a></li>`
      ).join('')}</ul>
    </div>`).join('')}
  </div>
  <p class="packlist-cta"><a href="/packlista/">${icon('🧳')} Prova vår interaktiva packlista — anpassad efter ålder, resmål och transportsätt →</a></p>
</div>` : ''}
${t.slug === 'bil' ? `<p class="packlist-cta"><a href="/branslekalkylator/">${icon('⛽')} Räkna ut vad bilresan kostar i bränsle — prova vår bränslekalkylator →</a></p>` : ''}
${!g.packlista ? `<p class="packlist-cta"><a href="/packlista/">${icon('🧳')} Packa rätt för resan — prova vår anpassade packlista →</a></p>` : ''}
${faqHtml(g.faq)}
<h2 class="section-title">Fler guider för ${esc(a.name.toLowerCase())}</h2>
<div class="related-links">
  ${others.map(x => `<a href="/guider/${a.slug}/${x.slug}/">${icon(x.emoji)} ${esc(C.guides[a.slug + '/' + x.slug].h1)}</a>`).join('\n  ')}
  <a href="/guider/${a.slug}/">← Alla guider för ${esc(a.name.toLowerCase())}</a>
</div>`;
      write(`guider/${key}/index.html`, page(url, g, '/guider/', inner, g.faq ? [bc.jsonld, faqLd(g.faq)] : bc.jsonld, 'Article'));
    }
  }
}

/* ---------- TOPPLISTOR ---------- */
const TOPPLISTOR_RELATED = {
  vagnar: ['resevagnar', 'syskonvagn', 'tillbehor'],
  resevagnar: ['vagnar', 'syskonvagn', 'barsele'],
  bilbarnstol: ['vagnar', 'tillbehor', 'resebilbarnstol'],
  'bilbarnstol/bakatvand': ['babyskydd', 'bilbarnstol/framatvand', 'resebilbarnstol'],
  'bilbarnstol/framatvand': ['bilbarnstol/bakatvand', 'resebilbarnstol', 'tillbehor'],
  babyskydd: ['bilbarnstol/bakatvand', 'resebilbarnstol', 'resevagnar'],
  resebilbarnstol: ['bilbarnstol/bakatvand', 'bilbarnstol/framatvand', 'babyskydd'],
  tillbehor: ['vagnar', 'akpase', 'bilbarnstol'],
  akpase: ['tillbehor', 'vagnar', 'resevagnar'],
  syskonvagn: ['vagnar', 'resevagnar', 'tillbehor'],
  barsele: ['barsjal', 'sleep-carrier', 'resevagnar'],
  amningskudde: ['brostpump', 'nappflaska', 'sleep-carrier'],
  'sleep-carrier': ['klassiska-babynest', 'amningskudde', 'barsele'],
  'klassiska-babynest': ['sleep-carrier', 'amningskudde', 'barsele'],
  nappar: ['nappflaska', 'amningskudde', 'brostpump'],
  brostpump: ['nappflaska', 'amningskudde', 'nappar'],
  nappflaska: ['nappar', 'brostpump', 'amningskudde'],
  babymonitor: ['sleep-carrier', 'bilbarnstol', 'vagnar'],
  barsjal: ['barsele', 'sleep-carrier', 'amningskudde'],
  'uv-badklader': ['regnstall', 'vinterskor', 'tillbehor'],
  regnstall: ['fodrat-regnstall', 'vinterskor', 'vinteroverall', 'vinterjacka'],
  vinterskor: ['vinteroverall', 'fodrat-regnstall', 'regnstall', 'vinterjacka'],
  vinteroverall: ['fodrat-regnstall', 'vinterskor', 'regnstall', 'vinterjacka'],
  'fodrat-regnstall': ['vinteroverall', 'regnstall', 'vinterskor', 'vinterjacka'],
  vinterjacka: ['vinteroverall', 'vinterskor', 'fodrat-regnstall'],
  vattenflaska: ['tillbehor', 'akpase', 'reseunderhallning'],
  reseunderhallning: ['tillbehor', 'akpase', 'vagnar'],
  solkram: ['uv-badklader', 'reseunderhallning', 'akpase'],
  matstol: ['nappflaska', 'vattenflaska', 'tillbehor'],
  sovpase: ['babymonitor', 'klassiska-babynest', 'sleep-carrier']
};

function buildTopplistor() {
  const hub = C.pages.topplistor;
  const hubMeta = { ...hub, updated: maxDate(hub.updated, ...C.topplistor.lists.filter(l => !l.paused).map(l => l.updated)) };
  const bcHub = breadcrumbs([['Hem', '/'], ['Topplistor', null]]);
  const hubInner = `
<header class="page-header">
  ${bcHub.html}
  <h1>${esc(hub.h1)}</h1>
  <div class="page-intro">${paras(hub.intro)}</div>
</header>
<div class="card-grid">
  ${C.topplistor.lists.filter(l => !l.subPages && !l.paused).sort((a, b) => (b.updated || '').localeCompare(a.updated || '')).map(l => `
  <a class="hub-card has-media" href="/topplistor/${l.slug}/">
    ${media(l.img, l.emoji, 'hub-media', 640, null, null, l.name)}
    <span class="hub-emoji">${icon(l.emoji)}</span>
    <h2>${esc(l.name)}</h2>
    <p>${esc(l.cardText)}</p>
    <span class="hub-link">Se listan →</span>
  </a>`).join('')}
</div>
${faqHtml(hub.faq)}`;
  write('topplistor/index.html', page('/topplistor/', hubMeta, '/topplistor/', hubInner, hub.faq ? [bcHub.jsonld, faqLd(hub.faq)] : bcHub.jsonld));

  for (const l of C.topplistor.lists) {
    if (l.paused) continue; // Pausad lista — bygg inte sidan, visa ingen kort/länk
    if (l.subPages) {
      // Hubb-sida (t.ex. bilbarnstol) — länkar bara vidare till sina undersidor
      const url = `/topplistor/${l.slug}/`;
      const bc = breadcrumbs([['Hem', '/'], ['Topplistor', '/topplistor/'], [l.name, null]]);
      const inner = `
<header class="page-header">
  ${bc.html}
  <h1>${esc(l.h1)}</h1>
  <div class="page-intro">${paras(l.intro)}</div>
</header>
<div class="card-grid">
  ${l.subPages.map(sp => {
    const target = C.topplistor.lists.find(t => t.slug === sp.slug);
    return `
  <a class="hub-card has-media" href="/topplistor/${sp.slug}/">
    ${media(target ? target.img : l.img, sp.emoji, 'hub-media', 640, null, null, target ? target.name : sp.label)}
    <span class="hub-emoji">${icon(sp.emoji)}</span>
    <h2>${esc(sp.label)}</h2>
    <p>${esc(sp.desc)}</p>
    <span class="hub-link">Se listan →</span>
  </a>`;
  }).join('')}
</div>
<h2 class="section-title">Fler topplistor</h2>
<div class="related-links">
  ${(TOPPLISTOR_RELATED[l.slug] || []).map(slug => {
    const x = C.topplistor.lists.find(t => t.slug === slug);
    // x.paused: pausade listor (t.ex. vattenflaska) byggs aldrig till en egen sida
    // (se buildTopplistor()/footer()), så en länk hit utan detta villkor blir en
    // riktig 404 — måste filtreras bort här också (SEO-auditen 2026-11-13).
    return x && !x.paused ? `<a href="/topplistor/${x.slug}/">${icon(x.emoji)} ${esc(x.h1)}</a>` : '';
  }).join('\n  ')}
  <a href="/topplistor/" class="related-links-all">Alla topplistor →</a>
</div>`;
      write(`topplistor/${l.slug}/index.html`, page(url, l, '/topplistor/', inner, [bc.jsonld]));
      continue;
    }
    const url = `/topplistor/${l.slug}/`;
    const bc = breadcrumbs([['Hem', '/'], ['Topplistor', '/topplistor/'], [l.name, null]]);
    const itemList = {
      '@context': 'https://schema.org', '@type': 'ItemList',
      name: l.h1, itemListElement: l.products.map((p, i) => ({
        '@type': 'ListItem', position: i + 1, name: p.name
      }))
    };
    const topplistaDisclosure = topplistaDisclosureHtml(l);
    const inner = `
<header class="page-header">
  ${bc.html}
  <p class="kicker">${icon(l.emoji)} Uppdaterad ${svDate(l.updated)}</p>
  <h1>${esc(l.h1)}</h1>
  <div class="page-intro">${paras(l.intro)}</div>
  ${topplistaDisclosure}
</header>
${media(l.img, l.emoji, 'page-hero', 1400, l.heroAspect, l.imgPos, l.h1)}
${l.handbagageNote ? `<div class="handbagage-note">${icon('✈️')} <strong>Handbagage på flyget:</strong> ${esc(l.handbagageNote)}</div>` : ''}
${topplistaDisclosure}
<div class="products">
  ${l.products.map((p, i) => `
  <article class="product-card${p.img ? '' : ' no-img'}">
    <div class="product-rank">${i + 1}</div>
    ${p.img ? `<div class="product-img"><img src="${esc(p.img)}" alt="${esc(p.name)}" width="300" height="300" loading="lazy" onerror="this.closest('.product-img').remove();this.closest('.product-card').classList.add('no-img')"></div>` : ''}
    <div class="product-body">
      <div class="product-top">
        <h2>${esc(p.name)}</h2>
        <span class="product-badge">${esc(p.badge)}</span>
      </div>
      <p class="product-price">${esc(p.price)}</p>
      <p>${esc(p.text)}</p>
      ${p.handbagage ? `<p class="handbagage-badge">${icon('✈️')} <strong>Godkänd som handbagage:</strong> ${esc(p.handbagage)}</p>` : ''}
      ${p.sizeTip ? `<p class="handbagage-badge">${icon('📏')} <strong>Tips för rätt storlek:</strong> ${esc(p.sizeTip.text)} <a href="${esc(p.sizeTip.url)}" target="_blank" rel="nofollow noopener">${esc(p.sizeTip.linkText || 'Se storleksguide →')}</a></p>` : ''}
      <div class="pros-cons">
        <ul class="pros">${p.pros.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        <ul class="cons">${p.cons.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      </div>
      ${p.buyUrl
        ? `<a class="btn-compare" href="${esc(p.buyUrl)}" target="_blank" rel="sponsored noopener"${priceValue(p.price) ? ` data-value="${priceValue(p.price)}"` : ''}>${icon('🛒')} Köp hos ${esc(p.buyStore || 'butik')} →</a>`
        : (p.priceRunnerUrl ? `<a class="btn-compare" href="${esc(p.priceRunnerUrl)}" target="_blank" rel="sponsored noopener">Jämför pris hos PriceRunner →</a>` : '')}
    </div>
  </article>`).join('')}
</div>
${l.accessories ? `
<h2 class="section-title">Tillbehör värt att komplettera med</h2>
${topplistaDisclosure}
<div class="accessories">
  ${l.accessories.map(a => `
  <article class="accessory-card${a.img ? '' : ' no-img'}">
    ${a.img ? `<div class="accessory-img"><img src="${esc(a.img)}" alt="${esc(a.name)}" width="200" height="200" loading="lazy" onerror="this.closest('.accessory-img').remove();this.closest('.accessory-card').classList.add('no-img')"></div>` : ''}
    <div class="accessory-body">
      <h3>${esc(a.name)}</h3>
      <p class="accessory-price">${esc(a.price)}</p>
      <p>${esc(a.text)}</p>
      ${a.buyUrl ? `<a class="btn-compare" href="${esc(a.buyUrl)}" target="_blank" rel="sponsored noopener"${priceValue(a.price) ? ` data-value="${priceValue(a.price)}"` : ''}>${icon('🛒')} Köp hos ${esc(a.buyStore || 'butik')} →</a>` : ''}
    </div>
  </article>`).join('')}
</div>` : ''}
${authorByline()}
<article class="article">
  ${l.sections.map(s => {
    if (s.statusGrid) {
      const g = s.statusGrid;
      const cardsHtml = g.rows.map(row => `
        <div class="status-card">
          <div class="status-card-name">${esc(row.name)}</div>
          <div class="status-card-grid">
            ${row.statuses.map((st, i) => `
              <div class="status-chip status-${st.state}">
                <div class="status-chip-label">${esc(g.columns[i])}</div>
                <div class="status-chip-value">${esc(st.text)}</div>
              </div>`).join('')}
          </div>
        </div>`).join('');
      return `<h2>${esc(s.h2)}</h2>\n${s.intro ? `<p class="table-intro">${esc(s.intro)}</p>\n` : ''}<div class="status-grid">${cardsHtml}</div>${s.note ? `\n<p class="table-note">${esc(s.note)}</p>` : ''}`;
    }
    if (s.table) {
      const tableHtml = `<table class="data-table"><thead><tr>${s.table.headers.map((h, i) => `<th${i > 0 && !(s.table.leftCols || []).includes(i) ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${s.table.rows.map(row => `<tr>${row.map((cell, i) => `<td${i > 0 && !(s.table.leftCols || []).includes(i) ? ' class="num"' : ''}>${cell === true ? '<span class="check-yes">✓</span>' : cell === false ? '<span class="check-no">–</span>' : esc(String(cell))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      return `<h2>${esc(s.h2)}</h2>\n${s.intro ? `<p class="table-intro">${esc(s.intro)}</p>\n` : ''}${tableHtml}${s.note ? `\n<p class="table-note">${esc(s.note)}</p>` : ''}`;
    }
    return `<h2>${esc(s.h2)}</h2>\n<p>${escLinks(s.text)}</p>`;
  }).join('\n')}
</article>
${faqHtml(l.faq)}
<h2 class="section-title">Fler topplistor</h2>
<div class="related-links">
  ${(TOPPLISTOR_RELATED[l.slug] || []).map(slug => {
    const x = C.topplistor.lists.find(t => t.slug === slug);
    // x.paused: pausade listor (t.ex. vattenflaska) byggs aldrig till en egen sida
    // (se buildTopplistor()/footer()), så en länk hit utan detta villkor blir en
    // riktig 404 — måste filtreras bort här också (SEO-auditen 2026-11-13).
    return x && !x.paused ? `<a href="/topplistor/${x.slug}/">${icon(x.emoji)} ${esc(x.h1)}</a>` : '';
  }).join('\n  ')}
  <a href="/topplistor/" class="related-links-all">Alla topplistor →</a>
</div>`;
    write(`topplistor/${l.slug}/index.html`, page(url, l, '/topplistor/', inner, l.faq ? [bc.jsonld, itemList, faqLd(l.faq)] : [bc.jsonld, itemList], 'Article'));
  }
}

/* ---------- STÄDER ---------- */
// act.dateInfo (valfri) och act.link (valfri) används av lov-sidorna
// (buildLovSidor) för att visa säsongstajming och länka ut till en
// arrangörs egen sida — vanliga activityCard-anrop från buildStader()
// sätter aldrig dessa fält, så kortet ser likadant ut som förut då.
function activityCard(act) {
  const ageLabel = act.ageMin === act.ageMax ? `${act.ageMin} år` : `${act.ageMin}–${act.ageMax} år`;
  return `
  <article class="activity-card" data-type="${act.type}" data-indoor="${act.indoor}" data-age-min="${act.ageMin}" data-age-max="${act.ageMax}">
    <div class="activity-top">
      <h3>${act.link ? `<a href="${esc(act.link)}" rel="nofollow noopener" target="_blank">${esc(act.name)}</a>` : esc(act.name)}</h3>
      <span class="activity-badge activity-badge-${act.type}">${act.type === 'free' ? 'Gratis' : 'Kostar'}</span>
    </div>
    <p class="activity-price">${esc(act.price)}</p>
    <p class="activity-desc">${esc(act.desc)}</p>
    <div class="activity-meta">
      <span class="meta-chip">${icon('👶')} ${ageLabel}</span>
      <span class="meta-chip">${act.indoor ? icon('🏠') + ' Inomhus' : icon('🌳') + ' Utomhus'}</span>
      <span class="meta-chip">${icon('📍')} ${esc(act.area)}</span>
      ${act.dateInfo ? `<span class="meta-chip">${icon('📅')} ${esc(act.dateInfo)}</span>` : ''}
      ${act.note ? `<span class="meta-chip meta-chip-note">${icon('⚠️')} ${esc(act.note)}</span>` : ''}
    </div>
    ${act.familyCost ? `<p class="activity-family-cost">${icon('👨‍👩‍👧‍👦')} ${esc(act.familyCost)}</p>` : ''}
  </article>`;
}

function buildStaderHub() {
  const m = C.pages.stader;
  const cityChildDates = C.stader.cities.flatMap(s => [s.updated, ...(s.lov || []).map(l => l.updated), ...(s.guider || []).map(g => g.updated)]);
  const metaHub = { ...m, updated: maxDate(m.updated, ...cityChildDates) };
  const bc = breadcrumbs([['Hem', '/'], ['Städer', null]]);
  // Julmarknadssidorna hade bara en enda intern länk var (från sin egen stadssida) —
  // en samlad genväg här på hub-sidan ger dem ett andra, oberoende inlänk-ställe
  // (SEO-auditen 2026-11-13, se även korslänkningen mellan städerna i buildStadsGuider()).
  const julCities = C.stader.cities.filter(s => (s.guider || []).some(g => g.guideSlug === 'julmarknader'));
  const inner = `
<header class="page-header">
  ${bc.html}
  <h1>${esc(m.h1)}</h1>
  <div class="page-intro">${paras(m.intro)}</div>
</header>
<div class="card-grid">
  ${C.stader.cities.map(s => `
  <a class="hub-card has-media" href="/stader/${s.slug}/">
    ${media(s.img, s.emoji, 'hub-media', 640, null, null, s.name)}
    <span class="hub-emoji">${icon(s.emoji)}</span>
    <h2>${esc(s.name)}</h2>
    <p>${esc(s.cardText)}</p>
    <span class="hub-link">Till stadsguiden →</span>
  </a>`).join('')}
</div>
${julCities.length ? `
<h2 class="section-title">${icon('🎄')} Julmarknader just nu</h2>
<div class="related-links">
  ${julCities.map(s => `<a href="/stader/${s.slug}/julmarknader/">${icon(s.emoji)} ${esc(s.name)}</a>`).join('\n  ')}
</div>` : ''}
${faqHtml(m.faq)}`;
  write('stader/index.html', page('/stader/', metaHub, '/stader/', inner, m.faq ? [bc.jsonld, faqLd(m.faq)] : bc.jsonld));
}

function buildStader() {
  for (const s of C.stader.cities) {
    const url = `/stader/${s.slug}/`;
    const bc = breadcrumbs([['Hem', '/'], ['Städer', '/stader/'], [s.name, null]]);
    const itemList = {
      '@context': 'https://schema.org', '@type': 'ItemList',
      name: `${s.name} med barn`, itemListElement: s.activities.map((a, i) => ({
        '@type': 'ListItem', position: i + 1, name: a.name
      }))
    };
    const inner = `
<header class="page-header">
  ${bc.html}
  <p class="kicker">${icon(s.emoji)} Uppdaterad ${svDate(s.updated)}</p>
  <h1>${esc(s.h1)}</h1>
  <div class="page-intro">${paras(s.intro)}</div>
</header>
${media(s.img, s.emoji, 'page-hero', 1400, null, s.imgPos, s.h1)}

${(s.lov || []).filter(l => l.lovName !== 'Höstlov').map(l => `
<a class="lov-cta" href="/stader/${s.slug}/${l.lovSlug}/">
  <span class="lov-cta-emoji">${icon(l.emoji)}</span>
  <span class="lov-cta-text">
    <strong>${esc(l.lovName)}stips för ${esc(s.name)}</strong>
    <span>${esc(l.dateLabel)}</span>
  </span>
  <span class="lov-cta-arrow">→</span>
</a>`).join('\n')}

${(s.guider || []).length ? `<div class="guide-cta-row">
  ${s.guider.map(g => `
  <a class="guide-cta" href="/stader/${s.slug}/${g.guideSlug}/">
    <span class="guide-cta-emoji">${icon(g.emoji)}</span>
    <span class="guide-cta-text">
      <strong>${esc(g.guideName)}</strong>
      <span>${g.venues.length} ställen i ${esc(s.name)}s innerstad</span>
    </span>
    <span class="guide-cta-arrow">→</span>
  </a>`).join('\n')}
</div>` : ''}

<h2 class="section-title">Aktiviteter i ${esc(s.name)}</h2>
<div class="stader-filters" role="group" aria-label="Filtrera aktiviteter">
  <div class="filter-group">
    <span class="filter-label">Pris</span>
    <button class="filter-btn active" data-filter="type" data-value="all">Alla</button>
    <button class="filter-btn" data-filter="type" data-value="free">Gratis</button>
    <button class="filter-btn" data-filter="type" data-value="paid">Kostar pengar</button>
  </div>
  <div class="filter-group">
    <span class="filter-label">Väder</span>
    <button class="filter-btn active" data-filter="indoor" data-value="all">Alla</button>
    <button class="filter-btn" data-filter="indoor" data-value="true">Inomhus</button>
    <button class="filter-btn" data-filter="indoor" data-value="false">Utomhus</button>
  </div>
  <div class="filter-group">
    <span class="filter-label">Ålder</span>
    <button class="filter-btn active" data-filter="age" data-value="all">Alla</button>
    <button class="filter-btn" data-filter="age" data-value="0-3">0–3 år</button>
    <button class="filter-btn" data-filter="age" data-value="4-7">4–7 år</button>
    <button class="filter-btn" data-filter="age" data-value="8-16">8–16 år</button>
  </div>
</div>
<p class="stader-count" id="staderCount">${s.activities.length} aktiviteter</p>
<div class="activity-grid" id="activityGrid">
  ${s.activities.map(activityCard).join('')}
</div>
<p class="stader-empty" id="staderEmpty" hidden>Inga aktiviteter matchar just de filtren — testa att ta bort ett filter.</p>

${faqHtml(s.faq)}
<h2 class="section-title">Fler städer</h2>
<div class="related-links">
  ${C.stader.cities.filter(x => x.slug !== s.slug).map(x => `<a href="/stader/${x.slug}/">${icon(x.emoji)} ${esc(x.name)} med barn</a>`).join('\n  ')}
</div>

<script>
(function() {
  var active = { type: 'all', indoor: 'all', age: 'all' };
  var cards = Array.prototype.slice.call(document.querySelectorAll('.activity-card'));
  var buttons = Array.prototype.slice.call(document.querySelectorAll('.filter-btn'));
  var countEl = document.getElementById('staderCount');
  var emptyEl = document.getElementById('staderEmpty');

  function ageMatches(card, range) {
    if (range === 'all') return true;
    var parts = range.split('-').map(Number);
    var cardMin = Number(card.dataset.ageMin), cardMax = Number(card.dataset.ageMax);
    return cardMax >= parts[0] && cardMin <= parts[1];
  }

  function apply() {
    var visible = 0;
    cards.forEach(function(card) {
      var ok = (active.type === 'all' || card.dataset.type === active.type)
        && (active.indoor === 'all' || card.dataset.indoor === active.indoor)
        && ageMatches(card, active.age);
      card.hidden = !ok;
      if (ok) visible++;
    });
    countEl.textContent = visible + ' aktivitet' + (visible === 1 ? '' : 'er');
    emptyEl.hidden = visible !== 0;
  }

  buttons.forEach(function(btn) {
    btn.addEventListener('click', function() {
      var group = btn.dataset.filter;
      active[group] = btn.dataset.value;
      buttons.forEach(function(b) { if (b.dataset.filter === group) b.classList.toggle('active', b === btn); });
      apply();
    });
  });
})();
</script>`;
    write(`stader/${s.slug}/index.html`, page(url, s, '/stader/', inner, s.faq ? [bc.jsonld, itemList, faqLd(s.faq)] : [bc.jsonld, itemList], 'Article'));
  }
}

// Lovsidor per stad (höstlov/jullov/sportlov) — data-driven via s.lov (array
// per stad i content.json, ett objekt per lovtyp). Byggs bara för städer som
// faktiskt har en lov-array; en stad utan lov-data (t.ex. Uppsala just nu)
// genererar helt enkelt inga lovsidor. Datum/vecka ligger i content.json så
// att nästa läsårs uppdatering är en datarevision, inte en kodändring.
function buildLovSidor() {
  for (const s of C.stader.cities) {
    for (const l of (s.lov || [])) {
      const url = `/stader/${s.slug}/${l.lovSlug}/`;
      const bc = breadcrumbs([['Hem', '/'], ['Städer', '/stader/'], [s.name, `/stader/${s.slug}/`], [l.lovName, null]]);
      const meta = { title: l.title, description: l.description, h1: l.h1, img: l.img || s.img, updated: l.updated, published: l.published };
      const itemList = {
        '@context': 'https://schema.org', '@type': 'ItemList',
        name: `${l.lovName} i ${s.name}`, itemListElement: l.tips.map((a, i) => ({
          '@type': 'ListItem', position: i + 1, name: a.name
        }))
      };
      const others = (s.lov || []).filter(x => x.lovSlug !== l.lovSlug);
      const inner = `
<header class="page-header">
  ${bc.html}
  <p class="kicker">${icon(l.emoji)} ${esc(l.dateLabel)} · vecka ${l.week}</p>
  <h1>${esc(l.h1)}</h1>
  <div class="page-intro">${paras(l.intro)}</div>
</header>
${media(l.img, l.emoji, 'page-hero', 1400, null, l.imgPos, l.h1)}
<h2 class="section-title">${esc(l.lovName)}stips</h2>
<div class="activity-grid">
  ${l.tips.map(activityCard).join('')}
</div>
${l.totalCost ? `<p class="lov-total-cost">${icon('💰')} ${esc(l.totalCost)}</p>` : ''}
${faqHtml(l.faq)}
<h2 class="section-title">${esc(l.lovName)} i andra städer</h2>
<div class="related-links">
  ${C.stader.cities.filter(x => x.slug !== s.slug && (x.lov || []).some(y => y.lovSlug === l.lovSlug)).map(x => `<a href="/stader/${x.slug}/${l.lovSlug}/">${icon(x.emoji)} ${esc(x.name)}</a>`).join('\n  ')}
  <a href="/stader/${s.slug}/">${icon(s.emoji)} Alla aktiviteter i ${esc(s.name)} →</a>
  ${others.map(x => `<a href="/stader/${s.slug}/${x.lovSlug}/">${icon(x.emoji)} ${esc(x.lovName)} i ${esc(s.name)}</a>`).join('\n  ')}
</div>`;
      write(`stader/${s.slug}/${l.lovSlug}/index.html`, page(url, meta, '/stader/', inner, l.faq ? [bc.jsonld, itemList, faqLd(l.faq)] : [bc.jsonld, itemList], 'Article'));
    }
  }
}

// Stadsguider per stad (t.ex. barnvagnsvänliga caféer/restauranger) —
// data-driven via s.guider (array per stad i content.json, ett objekt per
// guide). Återanvänder activity-card-mönstret från buildStader() istället
// för att bygga nya CSS-klasser; "meta-chip"-raden visar vilka måltider
// stället faktiskt serverar (bara bekräftade, inga gissningar), och
// "activity-badge" återanvänds till "Ring innan"-flaggan där det gäller.
function venueCard(v) {
  const meals = v.meals || {};
  const mealChips = [
    meals.frukost ? icon('🥐') + ' Frukost' : null,
    meals.brunch ? icon('🍳') + ' Brunch' : null,
    meals.lunch ? icon('🍽️') + ' Lunch' : null,
    meals.middag ? icon('🌙') + ' Middag' : null,
    meals.fika ? icon('☕') + ' Fika' : null,
  ].filter(Boolean);
  return `
  <article class="activity-card">
    ${v.img ? `<div class="venue-media">${v.favorite ? `<span class="venue-visited-badge">${icon('🧡')} Favorit hos oss</span>` : ''}<img src="${esc(v.img)}" alt="${esc(v.name)}" width="400" height="300" loading="lazy"></div>` : ''}
    <div class="activity-top">
      <h3>${esc(v.name)}</h3>
      ${(v.favorite && !v.img) ? `<span class="activity-badge activity-badge-favorite">${icon('🧡')} Favorit hos oss</span>` : ''}
      ${v.ringAhead ? `<span class="activity-badge activity-badge-paid">Ring innan</span>` : ''}
    </div>
    <p class="activity-price">${icon('📍')} ${esc(v.address)}${v.address && v.area ? ', ' : ''}${esc(v.area || '')}</p>
    ${v.note ? `<p class="activity-desc">${esc(v.note)}</p>` : ''}
    ${mealChips.length ? `<div class="activity-meta">${mealChips.map(c => `<span class="meta-chip">${c}</span>`).join('')}</div>` : ''}
    ${v.link ? `<a class="venue-link" href="${esc(v.link)}" rel="nofollow noopener" target="_blank">${icon(/instagram\.com/.test(v.link) ? '📷' : '🌐')} ${esc(v.linkLabel || 'hemsidan')}</a>` : ''}
  </article>`;
}

function buildStadsGuider() {
  for (const s of C.stader.cities) {
    for (const g of (s.guider || [])) {
      const url = `/stader/${s.slug}/${g.guideSlug}/`;
      const bc = breadcrumbs([['Hem', '/'], ['Städer', '/stader/'], [s.name, `/stader/${s.slug}/`], [g.guideName, null]]);
      const meta = { title: g.title, description: g.description, h1: g.h1, img: g.img || s.img, updated: g.updated, published: g.published };
      const itemList = {
        '@context': 'https://schema.org', '@type': 'ItemList',
        name: `${g.guideName} i ${s.name}`, itemListElement: g.venues.map((v, i) => ({
          '@type': 'ListItem', position: i + 1, name: v.name
        }))
      };
      // Gruppering sker på v.region om satt (bredare geografisk kategori, t.ex. "Norra Stockholm"),
      // annars faller den tillbaka på v.area (den specifika platsen/stadsdelen) som tidigare — bakåtkompatibelt
      // för guider som inte har region-fältet. v.area visas fortfarande på det enskilda kortet oavsett.
      const groupKey = v => v.region || v.area;
      const areas = (g.areaOrder && g.areaOrder.length) ? g.areaOrder : [...new Set(g.venues.map(groupKey))];
      const others = (s.guider || []).filter(x => x.guideSlug !== g.guideSlug);
      // Samma guidetyp i andra städer (t.ex. julmarknader finns i alla 9 städer) —
      // tidigare länkade bara varje stads egen sida HIT, sidorna länkade aldrig till
      // varandra (SEO-auditen 2026-11-13 flaggade att 8/9 julmarknadssidor bara hade
      // en enda intern länk, från sin egen stadssida). Generellt för alla guideSlug
      // som förekommer i fler än en stad, inte hårdkodat till julmarknader.
      const sameTypeElsewhere = C.stader.cities
        .filter(c2 => c2.slug !== s.slug)
        .map(c2 => ({ city: c2, guide: (c2.guider || []).find(x => x.guideSlug === g.guideSlug) }))
        .filter(x => x.guide);
      // g.cardType === 'activity' reuses activityCard() (price/ålder/datum/familyCost/note) instead of
      // venueCard() (måltider/ring-innan) — för guider som inte är restaurang/café-typ, t.ex. julmarknader.
      // g.flatList hoppar över area-grupperingen (en H2 per unik grupp) och renderar allt i ett enda grid —
      // relevant när varje "ställe" ändå har ett eget unikt område och grupperingen bara skulle ge en rubrik per kort.
      const cardFn = g.cardType === 'activity' ? activityCard : venueCard;
      // region-nav: hoppknappar till varje områdesrubrik, bara när guiden faktiskt är
      // uppdelad i fler än ett område — annars är det bara brus på en redan kort sida.
      const showRegionNav = !g.flatList && areas.filter(a => g.venues.some(v => groupKey(v) === a)).length > 1;
      const regionNav = showRegionNav ? `
<nav class="region-nav" aria-label="Hoppa till område">
  ${areas.filter(a => g.venues.some(v => groupKey(v) === a)).map(a => `<a href="#${slugifyArea(a)}">${esc(a)}</a>`).join('\n  ')}
</nav>` : '';
      const inner = `
<header class="page-header">
  ${bc.html}
  <p class="kicker">${icon(g.emoji)} Uppdaterad ${svDate(g.updated)}</p>
  <h1>${esc(g.h1)}</h1>
  <div class="page-intro">${paras(g.intro)}</div>
</header>
${media(g.img, g.emoji, 'page-hero', 1400, null, null, g.h1)}
${regionNav}
${g.flatList ? `
<h2 class="section-title">${esc(g.guideName)}</h2>
<div class="activity-grid">
  ${g.venues.map(cardFn).join('')}
</div>` : areas.map(area => {
  const inArea = g.venues.filter(v => groupKey(v) === area);
  if (!inArea.length) return '';
  return `
<h2 class="section-title" id="${slugifyArea(area)}">${esc(area)}</h2>
<div class="activity-grid">
  ${inArea.map(cardFn).join('')}
</div>`;
}).join('')}
${faqHtml(g.faq)}
<h2 class="section-title">Mer i ${esc(s.name)}</h2>
<div class="related-links">
  <a href="/stader/${s.slug}/">${icon(s.emoji)} Alla aktiviteter i ${esc(s.name)} →</a>
  ${others.map(x => `<a href="/stader/${s.slug}/${x.guideSlug}/">${icon(x.emoji)} ${esc(x.guideName)}</a>`).join('\n  ')}
</div>
${sameTypeElsewhere.length ? `
<h2 class="section-title">${esc(g.guideName)} i andra städer</h2>
<div class="related-links">
  ${sameTypeElsewhere.map(x => `<a href="/stader/${x.city.slug}/${g.guideSlug}/">${icon(x.city.emoji)} ${esc(x.city.name)}</a>`).join('\n  ')}
</div>` : ''}`;
      write(`stader/${s.slug}/${g.guideSlug}/index.html`, page(url, meta, '/stader/', inner, g.faq ? [bc.jsonld, itemList, faqLd(g.faq)] : [bc.jsonld, itemList], 'Article'));
    }
  }
}

/* ---------- ARTIKLAR ---------- */
function buildArtiklarHub() {
  const m = C.pages.artiklar;
  const bc = breadcrumbs([['Hem', '/'], ['Artiklar', null]]);
  const inner = `
<header class="page-header">
  ${bc.html}
  <h1>${esc(m.h1)}</h1>
  <div class="page-intro">${paras(m.intro)}</div>
</header>
<div class="card-grid">
  ${C.artiklar.list.map(a => `
  <a class="hub-card has-media" href="/artiklar/${a.slug}/">
    ${media(a.img, a.emoji, 'hub-media', 640, null, null, a.name)}
    <span class="hub-emoji">${icon(a.emoji)}</span>
    <h2>${esc(a.name)}</h2>
    <p>${esc(a.cardText)}</p>
    <span class="hub-link">Läs artikeln →</span>
  </a>`).join('')}
</div>
${faqHtml(m.faq)}`;
  write('artiklar/index.html', page('/artiklar/', m, '/artiklar/', inner, m.faq ? [bc.jsonld, faqLd(m.faq)] : bc.jsonld));
}

// featured: sätts när kortet är ensamt i sin grid (en enda produktrekommendation) — då
// används ett bredare, mer "ombord"-känt kort istället för det smala grid-kortet som annars
// blir halvtomt och tappar kraft när det bara är ett enda alternativ.
function productCardHtml(p, featured) {
  return `
    <div class="product-mini-card${featured ? ' product-mini-card--featured' : ''}">
      ${p.img ? `<div class="product-mini-img"><img src="${esc(p.img)}" alt="${esc(p.name)}" width="200" height="200" loading="lazy" onerror="this.closest('.product-mini-img').remove()"></div>` : ''}
      <div class="product-mini-body">
        ${featured ? `<span class="product-mini-kicker">${icon('⭐')} Vårt tips</span>` : ''}
        <h3>${esc(p.name)}</h3>
        ${p.price ? `<div class="product-mini-pricebox">
          <div class="product-mini-priceline">
            <p class="product-mini-price">${esc(p.price)}</p>
            ${p.priceWas ? `<p class="product-mini-pricewas"><span class="visually-hidden">Tidigare pris </span><s>${esc(p.priceWas)}</s></p>` : ''}
          </div>
          ${p.priceTag ? `<span class="product-mini-pricetag">${esc(p.priceTag)}</span>` : ''}
        </div>` : ''}
        <p class="product-mini-note">${esc(p.note)}</p>
        <a class="btn-compare" href="${esc(p.url)}" target="_blank" rel="sponsored noopener"${priceValue(p.price) ? ` data-value="${priceValue(p.price)}"` : ''}>${icon('🛒')} Köp hos ${esc(p.store)} →</a>
      </div>
    </div>`;
}

// Artikel-produkter stöder nu även det "rika" topplista-kortformatet (rank/badge/
// pros/cons/buyUrl/buyStore) — se richProductCardHtml(). isRichProduct avgör vilket
// kortformat en artikels a.products ska renderas med; adStoreNames läser därför
// både store (enkla mini-kort) och buyStore (rika kort) för annonsmärkningen.
const isRichProduct = p => !!(p.badge || p.pros || p.cons);
function richProductCardHtml(p, i) {
  return `
  <article class="product-card${p.img ? '' : ' no-img'}">
    <div class="product-rank">${i + 1}</div>
    ${p.img ? `<div class="product-img"><img src="${esc(p.img)}" alt="${esc(p.name)}" width="300" height="300" loading="lazy" onerror="this.closest('.product-img').remove();this.closest('.product-card').classList.add('no-img')"></div>` : ''}
    <div class="product-body">
      <div class="product-top">
        <h2>${esc(p.name)}</h2>
        ${p.badge ? `<span class="product-badge">${esc(p.badge)}</span>` : ''}
      </div>
      ${p.price ? `<p class="product-price">${esc(p.price)}</p>` : ''}
      ${p.text ? `<p>${escLinks(p.text)}</p>` : ''}
      ${p.pros || p.cons ? `
      <div class="pros-cons">
        <ul class="pros">${(p.pros || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        <ul class="cons">${(p.cons || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      </div>` : ''}
      ${p.buyUrl ? `<a class="btn-compare" href="${esc(p.buyUrl)}" target="_blank" rel="sponsored noopener"${priceValue(p.price) ? ` data-value="${priceValue(p.price)}"` : ''}>${icon('🛒')} Köp hos ${esc(p.buyStore || 'butik')} →</a>` : ''}
    </div>
  </article>`;
}

function adStoreNames(a) {
  const names = new Set();
  (a.products || []).forEach(p => (p.store || p.buyStore) && names.add(p.store || p.buyStore));
  (a.sections || []).forEach(s => (s.products || []).forEach(p => (p.store || p.buyStore) && names.add(p.store || p.buyStore)));
  return Array.from(names);
}
function adDisclosureHtml(a) {
  const stores = adStoreNames(a);
  if (!stores.length) return '';
  return `<p class="ad-disclosure">${icon('📢')} Inlägget innehåller reklam genom annonslänkar för ${esc(stores.join(', '))}.</p>`;
}

// Topplistor: produkter har buyStore/buyUrl (inte store/url) — priceRunnerUrl räknas inte
// som annonslänk (PriceRunner tjänar vi inget på, bara jämförelse).
function topplistaAdStores(l) {
  const names = new Set();
  (l.products || []).forEach(p => p.buyUrl && p.buyStore && names.add(p.buyStore));
  (l.accessories || []).forEach(a => a.buyUrl && a.buyStore && names.add(a.buyStore));
  return Array.from(names);
}
function topplistaDisclosureHtml(l) {
  const stores = topplistaAdStores(l);
  if (!stores.length) return '';
  return `<p class="ad-disclosure">${icon('📢')} Inlägget innehåller reklam genom annonslänkar för ${esc(stores.join(', '))}.</p>`;
}

// Resmål: bokningsknappar via Sembo (adtr.co-länkar, oavsett om de ligger i semboUrl,
// bookingUrl eller altUrl — bekräftat att alla adtr.co-länkar på DESTINATIONS-arrayen
// hör till Sembo-rollouten) eller Nazar (nazar.se/visit.nazar.se). Övriga bookingUrl/altUrl
// är direktlänkar till officiella sajter (Legoland, Liseberg, Gröna Lund, etc.) — inte
// annonslänkar via Adtraction/TradeDoubler, räknas inte in här.
function resmalAdStores(d) {
  const names = new Set();
  [d.semboUrl, d.bookingUrl, d.altUrl].forEach(u => {
    if (!u) return;
    if (/adtr\.co/i.test(u)) names.add('Sembo');
    else if (/nazar\.se/i.test(u)) names.add('Nazar');
  });
  return Array.from(names);
}
function resmalDisclosureHtml(d) {
  const stores = resmalAdStores(d);
  if (!stores.length) return '';
  return `<p class="ad-disclosure">${icon('📢')} Inlägget innehåller reklam genom annonslänkar för ${esc(stores.join(', '))}.</p>`;
}

function buildArtiklar() {
  for (const a of C.artiklar.list) {
    const url = `/artiklar/${a.slug}/`;
    const bc = breadcrumbs([['Hem', '/'], ['Artiklar', '/artiklar/'], [a.name, null]]);
    const others = C.artiklar.list.filter(x => x.slug !== a.slug);
    const disclosure = adDisclosureHtml(a);
    const inner = `
<header class="page-header">
  ${bc.html}
  <p class="kicker">${icon(a.emoji)} ${esc(a.kicker || '')} · Uppdaterad ${svDate(a.updated)}</p>
  <h1>${esc(a.h1)}</h1>
  <div class="page-intro">${paras(a.intro)}</div>
  ${disclosure}
</header>
${media(a.img, a.emoji, 'page-hero', 1400, a.heroAspect || null, a.imgPos || null, a.h1)}
${a.stats && a.stats.length ? `
<div class="detail-facts article-facts">
  ${a.stats.map(st => `<div class="fact"><div class="f-label">${esc(st.label)}</div><div class="f-value">${esc(st.value)}</div></div>`).join('')}
</div>` : ''}
<article class="article${a.sections.some(s => s.step) ? ' article-timeline' : ''}">
  ${a.sections.map(s => `${s.step ? `<div class="timeline-item">
  <span class="timeline-badge">${icon(s.icon || '')}<i>${s.step}</i></span>` : ''}
  <h2${s.step ? ' class="step-h2"' : ''}>${esc(s.h2)}</h2>\n<p>${escLinks(s.text)}</p>${s.img ? sectionImg(s.img, s.h2) : ''}${s.list && s.list.length ? `
  <ul class="section-list">${s.list.map(x => `<li>${escLinks(x)}</li>`).join('')}</ul>` : ''}${s.products && s.products.length ? `
  <div class="section-products">
    <p class="ad-disclosure">${icon('📢')} Inlägget innehåller reklam genom annonslänkar för ${esc(s.products.map(p => p.store).filter((v,i,arr)=>v&&arr.indexOf(v)===i).join(', '))}.</p>
    <div class="product-mini-grid">${s.products.map(p => productCardHtml(p, s.products.length === 1)).join('')}</div>
  </div>` : ''}${s.step ? `</div>` : ''}`).join('\n')}
</article>
${a.quicktips ? `
<div class="quicktips-box">
  <h2>${esc(a.quicktipsTitle || 'Snabbtips')}</h2>
  <ul class="checklist${a.quicktipsGrid ? ' checklist--grid' : ''}">${a.quicktips.map(x => `<li>${escLinks(x)}</li>`).join('')}</ul>
</div>` : ''}
${a.products && a.products.length ? (
  a.products.some(isRichProduct) ? `
<h2 class="section-title">${esc(a.productsTitle || 'Våra val')}</h2>
${disclosure}
<div class="products">
  ${a.products.map((p, i) => richProductCardHtml(p, i)).join('')}
</div>` : `
<div class="product-recs">
  <h2>Produkter som kan hjälpa</h2>
  ${disclosure}
  <div class="product-mini-grid">
    ${a.products.map(p => productCardHtml(p, a.products.length === 1)).join('')}
  </div>
</div>`
) : ''}
${faqHtml(a.faq)}
<h2 class="section-title">Fler artiklar</h2>
<div class="related-links">
  ${others.map(x => `<a href="/artiklar/${x.slug}/">${icon(x.emoji)} ${esc(x.name)}</a>`).join('\n  ')}
  <a href="/artiklar/">← Alla artiklar</a>
</div>`;
    write(`artiklar/${a.slug}/index.html`, page(url, a, '/artiklar/', inner, a.faq ? [bc.jsonld, faqLd(a.faq)] : bc.jsonld, 'Article'));
  }
}

/* ---------- PRESENTTIPS (efter ålder) ---------- */
// age-pills: klickbar ålderswidget (riktiga <a>-länkar, ingen JS) som ger samma
// "klicka i ålder"-känsla som en filtrerad sida skulle, men varje ålder har sin
// egen riktiga URL/titel/innehåll så den kan ranka separat i Google.
function presenttipsPillsHtml(currentSlug) {
  return `
<div class="age-pills">
  ${C.presenttips.list.map(a => `<a class="age-pill${a.slug === currentSlug ? ' is-current' : ''}" href="/presenttips/${a.slug}/">${icon(a.emoji)} ${esc(a.ageLabel)}</a>`).join('')}
</div>`;
}

function buildPresenttipsHub() {
  const m = C.pages.presenttips;
  const childDates = C.presenttips.list.map(a => a.updated);
  const metaHub = { ...m, updated: maxDate(m.updated, ...childDates) };
  const bc = breadcrumbs([['Hem', '/'], ['Presenttips', null]]);
  const inner = `
<header class="page-header">
  ${bc.html}
  <h1>${esc(m.h1)}</h1>
  <div class="page-intro">${paras(m.intro)}</div>
</header>
${presenttipsPillsHtml(null)}
<div class="card-grid">
  ${C.presenttips.list.map(a => `
  <a class="hub-card has-media" href="/presenttips/${a.slug}/">
    ${media(a.img, a.emoji, 'hub-media', 640, null, null, a.name)}
    <span class="hub-emoji">${icon(a.emoji)}</span>
    <h2>${esc(a.name)}</h2>
    <p class="hub-age">${esc(a.ageLabel)}</p>
    <p>${esc(a.cardText)}</p>
    <span class="hub-link">Se presenttips →</span>
  </a>`).join('')}
</div>
${faqHtml(m.faq)}`;
  write('presenttips/index.html', page('/presenttips/', metaHub, '/presenttips/', inner, m.faq ? [bc.jsonld, faqLd(m.faq)] : bc.jsonld));
}

function buildPresenttips() {
  for (const a of C.presenttips.list) {
    const url = `/presenttips/${a.slug}/`;
    const bc = breadcrumbs([['Hem', '/'], ['Presenttips', '/presenttips/'], [a.name, null]]);
    const disclosure = adDisclosureHtml(a);
    const inner = `
<header class="page-header">
  ${bc.html}
  <p class="kicker">${icon(a.emoji)} ${esc(a.kicker || '')} · Uppdaterad ${svDate(a.updated)}</p>
  <h1>${esc(a.h1)}</h1>
  <div class="page-intro">${paras(a.intro)}</div>
  ${disclosure}
</header>
${media(a.img, a.emoji, 'page-hero', 1400, a.heroAspect || null, a.imgPos || null, a.h1)}
${presenttipsPillsHtml(a.slug)}
<article class="article">
  ${a.sections.map(s => `<h2>${esc(s.h2)}</h2>\n<p>${escLinks(s.text)}</p>${s.products && s.products.length ? `
  <div class="section-products">
    <div class="product-mini-grid">${s.products.map(p => productCardHtml(p, s.products.length === 1)).join('')}</div>
  </div>` : ''}`).join('\n')}
</article>
${a.quicktips ? `
<div class="quicktips-box">
  <h2>${esc(a.quicktipsTitle || 'Snabbtips')}</h2>
  <ul class="checklist">${a.quicktips.map(x => `<li>${escLinks(x)}</li>`).join('')}</ul>
</div>` : ''}
${faqHtml(a.faq)}
${presenttipsPillsHtml(a.slug)}
<p class="related-links"><a href="/presenttips/">← Alla presenttips efter ålder</a></p>`;
    write(`presenttips/${a.slug}/index.html`, page(url, a, '/presenttips/', inner, a.faq ? [bc.jsonld, faqLd(a.faq)] : bc.jsonld, 'Article'));
  }
}

/* ---------- RESMÅL (extraherade från templates/home.html) ---------- */
const CAT_LABELS = { beach: 'Strand & Sol', parks: 'Nöjesparker', cities: 'Storstäder', sweden: 'Sverige', museums: 'Museer' };
const destSlug = s => s.toLowerCase().replace(/å|ä/g, 'a').replace(/ö/g, 'o').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// Länder med 3+ resmål får en egen landshubb och nästlad URL (/resmal/{land}/{resmål}/)
// i stället för den gamla platta /resmal/{resmål}/ — beslutat 2026-09-30 medan sajten
// ännu inte rankar på något, så omflyttningen är billig att göra nu. Länder med bara
// ett resmål (t.ex. Turkiet, Cypern) förblir platta.
const NESTED_COUNTRIES = { 'Grekland': 'grekland', 'Spanien': 'spanien', 'Frankrike': 'frankrike', 'Thailand': 'thailand' };

// Grov regionindelning för "Liknande resmål" — avgör bara vilka länder som räknas som
// geografiska grannar när vi inte har tillräckligt många resmål i exakt samma land.
const COUNTRY_REGION = {
  'Thailand': 'Sydostasien',
  'Japan': 'Fjärran Östern',
  'Turkiet': 'Medelhavet', 'Cypern': 'Medelhavet', 'Grekland': 'Medelhavet',
  'Kroatien': 'Medelhavet', 'Spanien': 'Medelhavet', 'Portugal': 'Medelhavet',
  'Italien': 'Medelhavet', 'Frankrike': 'Medelhavet',
  'Egypten': 'Nordafrika',
  'England': 'Europa', 'Nederländerna': 'Europa', 'Tyskland': 'Europa',
  'Danmark': 'Norden',
  'USA': 'Nordamerika',
};
const regionOf = country => /Sverige/.test(country) ? 'Norden' : (COUNTRY_REGION[country] || 'Övrigt');
// Flaggemoji för landshubbarna (pillren på /resmal/ och H1 på varje landssida) —
// samma grepp som redan fanns för Sverige-kategorin i filtret ("${icon('🇸🇪')} Sverige").
const COUNTRY_FLAGS = { 'Grekland': '🇬🇷', 'Spanien': '🇪🇸', 'Frankrike': '🇫🇷', 'Thailand': '🇹🇭' };
const resmalSlug = d => (NESTED_COUNTRIES[d.country] ? `${NESTED_COUNTRIES[d.country]}/${destSlug(d.name)}` : destSlug(d.name));
const resmalUrl = d => `/resmal/${resmalSlug(d)}/`;
const IMG_RESMAL = id => `https://${id.startsWith('premium_photo-') ? 'plus' : 'images'}.unsplash.com/${id}?q=80&w=1400&auto=format&fit=crop`;

function loadDestinations() {
  const homeSrc = fs.readFileSync(path.join(ROOT, 'templates', 'home.html'), 'utf8');
  const start = homeSrc.indexOf('const DESTINATIONS = [');
  const end = homeSrc.indexOf('\n];', start) + 3;
  if (start === -1 || end === 2) throw new Error('Kunde inte hitta DESTINATIONS-arrayen i home.html');
  const arrText = homeSrc.slice(start, end).replace('const DESTINATIONS = ', 'module.exports = ');
  const tmpFile = path.join(ROOT, '.dest-extract-tmp.js');
  fs.writeFileSync(tmpFile, arrText);
  delete require.cache[require.resolve(tmpFile)];
  const dests = require(tmpFile);
  fs.unlinkSync(tmpFile);
  return dests;
}

const RESMAL_CATS = [
  ['all', '🌍', 'Alla'], ['beach', '🏖️', 'Strand & Sol'], ['parks', '🎢', 'Nöjesparker'],
  ['cities', '🏙️', 'Storstäder'], ['sweden', '🇸🇪', 'Sverige'], ['museums', '🏛️', 'Museer']
];

function buildResmalHub() {
  const DESTINATIONS = loadDestinations();
  const bc = breadcrumbs([['Hem', '/'], ['Resmål', null]]);
  const exampleNames = [...DESTINATIONS].sort((a, b) => a.name.localeCompare(b.name, 'sv'));
  const meta = {
    title: `Resmål för barnfamiljer — ${DESTINATIONS.length} st, filtrerbara | Res med Barn`,
    description: `Alla våra ${DESTINATIONS.length} resmål för barnfamiljer — filtrera på kategori, ålder och budget. Handplockade och testade med barn, från ${exampleNames[0].name} till ${exampleNames[exampleNames.length - 1].name}.`,
    updated: '2026-09-30', published: '2026-09-23'
  };
  const itemList = {
    '@context': 'https://schema.org', '@type': 'ItemList',
    name: 'Resmål för barnfamiljer', itemListElement: DESTINATIONS.map((d, i) => ({
      '@type': 'ListItem', position: i + 1, name: d.name
    }))
  };
  const inner = `
<header class="page-header">
  ${bc.html}
  <h1>Resmål för barnfamiljer</h1>
  <div class="page-intro"><p>Alla våra ${DESTINATIONS.length} resmål på ett ställe. Filtrera på kategori nedan, eller sök på namn eller land.</p></div>
</header>

<h2 class="section-title">Alla resmål</h2>
<div class="stader-filters" role="group" aria-label="Filtrera resmål">
  <div class="filter-group">
    <span class="filter-label">Kategori</span>
    ${RESMAL_CATS.map(([val, emoji, label], i) => `<button class="filter-btn${i === 0 ? ' active' : ''}" data-filter="cat" data-value="${val}">${icon(emoji)} ${label}</button>`).join('')}
    <button class="filter-btn" data-filter="cat" data-value="favs">${icon('♥')} Mina favoriter</button>
  </div>
  <div class="filter-group">
    <input type="text" id="resmalSearch" placeholder="Sök namn eller land…" class="resmal-search-input" aria-label="Sök resmål">
  </div>
</div>
<div class="filter-group" style="margin-top:-0.5rem">
  <span class="filter-label">Bläddra per land</span>
  ${Object.entries(NESTED_COUNTRIES).map(([country, slug]) => `<a class="filter-btn" href="/resmal/${slug}/">${COUNTRY_FLAGS[country] || ''} ${esc(country)} →</a>`).join('')}
</div>
<p class="stader-count" id="staderCount">${DESTINATIONS.length} resmål</p>
<div class="activity-grid resmal-grid" id="activityGrid">
  ${DESTINATIONS.map(d => `
  <a class="resmal-card" data-cat="${d.cat}" data-name="${esc(d.name)}" data-search="${esc((d.name + ' ' + d.country).toLowerCase())}" href="${resmalUrl(d)}">
    <div class="card-media" data-cat="${d.cat}" data-emoji="${d.emoji}">
      <img src="${IMG_CARD(d.img)}" alt="${esc(d.name)}" width="400" height="170" loading="lazy" onerror="this.parentElement.classList.add('img-fallback'); this.remove();">
      <span class="dest-cat-chip" data-cat="${d.cat}">${esc(d.catLabel)}</span>
      <span class="rating-badge">${icon('⭐')} ${String(d.rating).replace('.', ',')}</span>
    </div>
    <button class="fav-heart" data-fav="${esc(d.name)}" aria-label="Spara ${esc(d.name)} som favorit" onclick="event.preventDefault(); event.stopPropagation(); toggleResmalFav('${esc(d.name)}', this);">${HEART_SVG}</button>
    <div class="resmal-card-body">
      <h3>${esc(d.name)}</h3>
      <p class="dest-country">${esc(d.country)}</p>
      <p class="activity-desc">${esc(d.desc)}</p>
    </div>
  </a>`).join('')}
</div>
<p class="stader-empty" id="staderEmpty" hidden>Inga resmål matchar just de filtren — testa att ta bort ett filter eller ändra sökningen.</p>

<script>
(function() {
  var favs = [];
  try { favs = JSON.parse(localStorage.getItem('rmb-favs') || '[]'); } catch (e) {}
  function isFav(name) { return favs.indexOf(name) !== -1; }
  function paintFavs() {
    document.querySelectorAll('.fav-heart').forEach(function(btn) {
      btn.classList.toggle('faved', isFav(btn.dataset.fav));
    });
  }
  window.toggleResmalFav = function(name, btn) {
    var i = favs.indexOf(name);
    if (i === -1) favs.push(name); else favs.splice(i, 1);
    try { localStorage.setItem('rmb-favs', JSON.stringify(favs)); } catch (e) {}
    btn.classList.toggle('faved', isFav(name));
    if (activeCatGlobal === 'favs') apply();
  };
  paintFavs();

  var activeCatGlobal = new URLSearchParams(location.search).get('cat') || (new URLSearchParams(location.search).get('filter') === 'favs' ? 'favs' : 'all');
  var query = new URLSearchParams(location.search).get('q') || '';
  var cards = Array.prototype.slice.call(document.querySelectorAll('.resmal-card'));
  var buttons = Array.prototype.slice.call(document.querySelectorAll('.filter-btn'));
  var countEl = document.getElementById('staderCount');
  var emptyEl = document.getElementById('staderEmpty');
  var searchInput = document.getElementById('resmalSearch');
  if (query) searchInput.value = query;
  buttons.forEach(function(b) { b.classList.toggle('active', b.dataset.value === activeCatGlobal); });

  function apply() {
    var q = searchInput.value.trim().toLowerCase();
    var visible = 0;
    cards.forEach(function(card) {
      var matchesCat = activeCatGlobal === 'all' || (activeCatGlobal === 'favs' ? isFav(card.dataset.name) : card.dataset.cat === activeCatGlobal);
      var ok = matchesCat && (!q || card.dataset.search.indexOf(q) !== -1);
      card.hidden = !ok;
      if (ok) visible++;
    });
    countEl.textContent = visible + ' resmål';
    emptyEl.hidden = visible !== 0;
  }

  buttons.forEach(function(btn) {
    btn.addEventListener('click', function() {
      activeCatGlobal = btn.dataset.value;
      buttons.forEach(function(b) { b.classList.toggle('active', b === btn); });
      apply();
    });
  });
  searchInput.addEventListener('input', apply);
  apply();
})();
</script>`;
  write('resmal/index.html', page('/resmal/', meta, '/resmal/', inner, [bc.jsonld, itemList]));
}

// Landshubbar för länder med 3+ resmål (Grekland, Spanien, Frankrike, Thailand) —
// nya sidor 2026-09-30, se NESTED_COUNTRIES-kommentaren ovan.
function buildResmalCountryHubs() {
  const DESTINATIONS = loadDestinations();
  const COUNTRY_DATE = '2026-09-30';
  for (const [country, slug] of Object.entries(NESTED_COUNTRIES)) {
    const inCountry = DESTINATIONS.filter(d => d.country === country);
    if (!inCountry.length) continue;
    const url = `/resmal/${slug}/`;
    const bc = breadcrumbs([['Hem', '/'], ['Resmål', '/resmal/'], [country, null]]);
    const hub = (C.countryHubs || {})[country]; // valfritt redaktionellt innehåll (intro, jämförelse, sektioner, FAQ)
    const meta = {
      title: `${country} med barn — ${inCountry.length} resmål | Res med Barn`,
      description: hub && hub.description
        ? hub.description
        : `Våra ${inCountry.length} resmål i ${country} för barnfamiljer, samlade på ett ställe — ${inCountry.map(d => d.name).join(', ')}.`,
      img: inCountry[0].img,
      updated: hub ? (hub.updated || '2026-11-12') : COUNTRY_DATE, published: COUNTRY_DATE
    };
    const itemList = {
      '@context': 'https://schema.org', '@type': 'ItemList',
      name: `Resmål i ${country} för barnfamiljer`, itemListElement: inCountry.map((d, i) => ({
        '@type': 'ListItem', position: i + 1, name: d.name
      }))
    };
    const inner = `
<header class="page-header">
  ${bc.html}
  <h1>${COUNTRY_FLAGS[country] || ''} ${esc(country)} med barn</h1>
  <div class="page-intro">${hub && hub.intro ? paras(hub.intro) : `<p>Våra ${inCountry.length} resmål i ${esc(country)} — handplockade och testade med barn.</p>`}</div>
</header>
<h2 class="section-title">Resmål i ${esc(country)}</h2>
<div class="activity-grid resmal-grid">
  ${inCountry.map(d => `
  <a class="resmal-card" data-cat="${d.cat}" href="${resmalUrl(d)}">
    <div class="card-media" data-cat="${d.cat}" data-emoji="${d.emoji}">
      <img src="${IMG_CARD(d.img)}" alt="${esc(d.name)}" width="400" height="170" loading="lazy" onerror="this.parentElement.classList.add('img-fallback'); this.remove();">
      <span class="dest-cat-chip" data-cat="${d.cat}">${esc(d.catLabel)}</span>
      <span class="rating-badge">${icon('⭐')} ${String(d.rating).replace('.', ',')}</span>
    </div>
    <div class="resmal-card-body">
      <h3>${esc(d.name)}</h3>
      <p class="dest-country">${esc(d.country)}</p>
      <p class="activity-desc">${esc(d.desc)}</p>
    </div>
  </a>`).join('')}
</div>
${hub ? `
<h2 class="section-title">Jämför resmålen i ${esc(country)}</h2>
<div class="table-scroll"><table class="data-table hub-compare">
  <thead><tr><th>Resmål</th><th>Ålder</th><th>Säsong</th><th>Budget</th><th>Flygtid</th></tr></thead>
  <tbody>${inCountry.map(d => `<tr><td><a href="${resmalUrl(d)}">${esc(d.name)}</a></td><td>${esc(d.age)}</td><td>${esc(d.season)}</td><td>${esc(d.budget)}</td><td>${esc(d.flight)}</td></tr>`).join('')}</tbody>
</table></div>
<article class="article">
  ${(hub.sections || []).map(s => `<h2>${esc(s.h2)}</h2>\n<p>${escLinks(s.text)}</p>${s.list && s.list.length ? `
  <ul class="section-list">${s.list.map(x => `<li>${escLinks(x)}</li>`).join('')}</ul>` : ''}`).join('\n')}
</article>
${faqHtml(hub.faq)}` : ''}
<p><a href="/resmal/">← Alla resmål i alla länder</a></p>`;
    write(`resmal/${slug}/index.html`, page(url, meta, '/resmal/', inner, [bc.jsonld, itemList].concat(hub && hub.faq ? [faqLd(hub.faq)] : [])));
  }
  console.log(`  ✓ ${Object.keys(NESTED_COUNTRIES).length} landshubbar genererade`);
}

function medgivandeNoteForDestination(d) {
  const entry = C.medgivande.countries.find(c => c.resmalCountry === d.country && (c.level === 'yes' || c.level === 'warn'));
  if (!entry) return '';
  return `
  <div class="detail-medgivande-note">
    <div class="t-label">${icon('📄')} ${entry.flag} Reser ni utan båda vårdnadshavarna?</div>
    <p>${esc(entry.levelLabel)} — ${esc(d.country)} är ett av länderna där vi rekommenderar att ha ett skriftligt medgivandebrev med er, t.ex. om en förälder reser med barnen själv eller vid delad vårdnad. <a href="/foraldramedgivande/">Läs mer & skapa ett brev gratis →</a></p>
  </div>`;
}

function subPlaceLink(url) {
  if (!url) return '';
  let emoji = '🌐';
  let label;
  if (/instagram\.com/.test(url)) { emoji = '📷'; label = 'Instagram'; }
  else if (/facebook\.com/.test(url)) { emoji = '📘'; label = 'Facebook'; }
  else if (/tripadvisor\./.test(url)) { emoji = '📝'; label = 'Tripadvisor'; }
  else if (/google\.[a-z.]+\/maps|maps\.google\.|google\.com\/maps/.test(url)) { emoji = '📍'; label = 'Visa på Google Maps'; }
  else {
    try { label = new URL(url).hostname.replace(/^www\./, ''); } catch { label = 'hemsidan'; }
  }
  return `<a class="venue-link" href="${esc(url)}" rel="nofollow noopener" target="_blank">${icon(emoji)} ${esc(label)}</a>`;
}

function subPlaces(title, items) {
  if (!items || !items.length) return '';
  return `
<h2 class="section-title">${esc(title)}</h2>
<div class="subplaces">
  ${items.map(it => `
  <div class="subplace">${it.img ? `
    <div class="subplace-media" data-emoji="📍">
      <img src="https://images.unsplash.com/${it.img}?q=80&w=900&auto=format&fit=crop" alt="${esc(it.name)}" width="380" height="285" loading="lazy" onerror="this.parentElement.classList.add('img-fallback');this.remove();">
    </div>` : ''}
    <div class="subplace-body">
      <h3>${esc(it.name)}${it.area ? ` <span class="subplace-area">— ${esc(it.area)}</span>` : ''}</h3>
      <p>${esc(it.text)}</p>
      ${subPlaceLink(it.url)}
    </div>
  </div>`).join('')}
</div>`;
}

function prosConsCard(d) {
  if (!d.considerations || !d.considerations.length) return '';
  const checkIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
  const cautionIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="8" x2="12" y2="13.5"/><circle cx="12" cy="16.7" r="0.6" fill="currentColor" stroke="none"/></svg>';
  const good = (d.highlights || []).slice(0, 3);
  return `
  <div class="proscons-card">
    <div class="proscons-split">
      <div class="proscons-pane pc-good">
        <span class="pc-label"><span class="pc-badge">${checkIcon}</span>Fördelar</span>
        <ul class="pc-list">
          ${good.map(h => `
          <li><span class="pc-dot">${checkIcon}</span><span class="pc-plain">${esc(h)}</span></li>`).join('')}
        </ul>
      </div>
      <div class="proscons-pane pc-caution">
        <span class="pc-label"><span class="pc-badge">${cautionIcon}</span>Tänk på</span>
        <ul class="pc-list">
          ${d.considerations.map(c => `
          <li><span class="pc-dot">${cautionIcon}</span><span class="pc-body"><span class="pc-title">${esc(c.title)}</span><span class="pc-text">${esc(c.text)}</span></span></li>`).join('')}
        </ul>
      </div>
    </div>
  </div>`;
}

function buildResmal() {
  const DESTINATIONS = loadDestinations();

  for (const d of DESTINATIONS) {
    const slug = resmalSlug(d);
    const url = `/resmal/${slug}/`;
    const isAttraction = d.cat === 'parks' || d.cat === 'museums';
    const countrySlug = NESTED_COUNTRIES[d.country];
    const bc = breadcrumbs(countrySlug
      ? [['Hem', '/'], ['Resmål', '/resmal/'], [d.country, `/resmal/${countrySlug}/`], [d.name, null]]
      : [['Hem', '/'], ['Resmål', '/resmal/'], [d.name, null]]);
    const simPool = DESTINATIONS.filter(x => x.cat === d.cat && x.name !== d.name);
    const dRegion = regionOf(d.country);
    const sameCountry = simPool.filter(x => x.country === d.country);
    const sameRegion = simPool.filter(x => x.country !== d.country && regionOf(x.country) === dRegion);
    const restOfCat = simPool.filter(x => x.country !== d.country && regionOf(x.country) !== dRegion);
    const similar = [...sameCountry, ...sameRegion, ...restOfCat].slice(0, 4);

    const schema = {
      '@context': 'https://schema.org',
      '@type': isAttraction ? 'TouristAttraction' : 'TouristDestination',
      name: d.name,
      description: d.desc,
      image: IMG_RESMAL(d.img),
      address: { '@type': 'PostalAddress', addressCountry: d.country },
      url: DOMAIN + url
    };

    const resmalDisclosure = resmalDisclosureHtml(d);

    // Kortaste resmålsnamnen (Kreta/Korfu/Tokyo m.fl.) gav en title under 30 tecken
    // med standardmallen — lägger till ett ortsnamn när det händer, istället för att
    // byta mall för alla 57 (vilket gör långa museinamn > 60 tecken istället, se
    // audit). Svenska attraktioner har ett sammansatt country-fält ("Stockholm,
    // Sverige") — tar bara första delen före kommat så det inte blir för långt.
    const baseTitlePart = `${d.name} med barn`;
    const shortPlace = d.country.split(',')[0];
    const longTitle = `${baseTitlePart} — ${shortPlace} | Res med Barn`;
    const meta = {
      title: baseTitlePart.length < 30 && longTitle.length <= 60 ? longTitle : `${baseTitlePart} | Res med Barn`,
      h1: d.name,
      img: d.img,
      description: d.desc.length > 150 ? d.desc.slice(0, 147) + '…' : d.desc,
      updated: d.updated, published: d.published
    };

    const inner = `
<div class="detail-hero">
  <div class="card-media" data-emoji="${d.emoji}">
    <img src="${IMG_RESMAL(d.img)}" alt="${esc(d.name)}" width="1600" height="400" loading="eager" fetchpriority="high" onerror="this.parentElement.classList.add('img-fallback');this.remove();">
  </div>
  <a href="/resmal/" class="detail-back">← Alla resmål</a>
  <div class="detail-title-wrap">
    <span class="d-chip" style="background: var(--cat-${d.cat}, var(--accent))">${icon(d.emoji)} ${esc(CAT_LABELS[d.cat] || d.catLabel)}</span>
    <h1>${esc(d.name)}</h1>
    <p class="d-country">${esc(d.country)} · ${icon('⭐')} ${d.rating} i familjebetyg · Uppdaterad ${svDate(d.updated)} · ${icon('✍️')} <a href="/om-oss/">${esc(C.site.author.name)}</a></p>
  </div>
</div>
<div class="detail-body">
  ${bc.html}
  ${resmalDisclosure}
  <div class="detail-facts">
    <div class="fact"><div class="f-label">Passar åldrar</div><div class="f-value">${esc(d.age)}</div></div>
    <div class="fact"><div class="f-label">Bästa säsong</div><div class="f-value">${esc(d.season)}</div></div>
    <div class="fact"><div class="f-label">Restid</div><div class="f-value">${esc(d.flight)}</div></div>
    <div class="fact"><div class="f-label">Budget</div><div class="f-value">${esc(d.budget)}</div></div>
  </div>
  <p class="detail-desc">${esc(d.desc)}</p>
  ${prosConsCard(d)}
  ${subPlaces('Olika delar av ' + d.name, d.areas)}
  ${subPlaces('Toppaktiviteter', d.topActivities)}
  ${subPlaces('Stränder', d.beaches)}
  ${subPlaces('Populära restauranger', d.restaurants)}
  <div class="detail-tip">
    <div class="t-label">Förälder till förälder</div>
    <p>${esc(d.tip)}</p>
  </div>
  ${faqHtml(d.faq)}
  ${d.cat === 'beach' ? `<p class="packlist-solkram-cta">${icon('☀️')} Ska ni sola mycket på ${esc(d.name)}? Räkna ut hur mycket solkräm ni behöver packa med <a href="/solkramskalkylator/">solkrämskalkylatorn →</a></p>` : ''}
  ${d.cat !== 'museums' ? `<p class="packlist-solkram-cta">${icon('🧳')} Packa rätt för resan till ${esc(d.name)} — prova vår anpassade <a href="/packlista/">packlista →</a></p>` : ''}
  ${d.country === 'Thailand' ? `<p class="packlist-solkram-cta">${icon('🚗')} Ska ni åka taxi, transfer eller tuk-tuk med barn på ${esc(d.name)}? Läs vår guide om <a href="/artiklar/bilbarnstol-utomlands/">bilbarnstol och babyskydd på resan →</a></p>` : ''}
  ${d.country === 'Thailand' ? `<p class="packlist-solkram-cta">${icon('✅')} Har ni koll på pass, visum, TDAC och vaccin inför resan till ${esc(d.name)}? Vår <a href="/artiklar/thailand-checklista-barn/">checklista inför Thailandsresan med barn →</a> går igenom allt, uppdaterad efter 2026 års nya 30-dagarsregel.</p>` : ''}
  ${d.country === 'Thailand' ? `<p class="packlist-solkram-cta">${icon('🍜')} Nyfiken på vad som är säkert att äta och vad ni gör om magen strular i ${esc(d.name)}? Läs vår guide om <a href="/artiklar/thailand-mat-mage-barn/">mat, allergier och mage i Thailand med barn →</a></p>` : ''}
  ${d.country === 'Thailand' ? `<p class="packlist-solkram-cta">${icon('💰')} Undrar ni vad en resa hit ungefär kostar? Vår genomgång av <a href="/artiklar/thailand-budget-barn/">budget för en Thailandsresa med barn →</a> går igenom flyg, boende, mat och transport.</p>` : ''}
  ${(d.country === 'Grekland' || d.country === 'Spanien') ? `<p class="packlist-solkram-cta">${icon('🚗')} Ska ni hyra bil med barn på ${esc(d.name)}? Läs vår guide om <a href="/artiklar/bilbarnstol-utomlands/">bilbarnstol och babyskydd på resan →</a></p>` : ''}
  ${medgivandeNoteForDestination(d)}
  ${d.prisinfo ? `
  <div class="detail-prisinfo">
    <div class="t-label">${icon('💰')} Pris & rabatter</div>
    <p>${esc(d.prisinfo)}</p>
    <p class="prisinfo-note">Tips: ICA, Coop och Hyresgästföreningen ger ofta roterande medlemsrabatter på svenska parker och museer — kolla era medlemsförmåner innan besöket, det kan sänka priset rejält.</p>
  </div>` : ''}
  ${resmalDisclosure}
  <div class="detail-actions">
    ${d.semboUrl ? `<a class="btn btn-primary" href="${esc(d.semboUrl)}" target="_blank" rel="sponsored noopener">${icon('✈️')} Boka resa via Sembo →</a>` : ''}
    ${d.bookingUrl ? `<a class="btn ${d.semboUrl ? 'btn-ghost' : 'btn-primary'}" href="${esc(d.bookingUrl)}" target="_blank" rel="sponsored noopener">${d.semboUrl ? 'Fler alternativ' : 'Boka / Läs mer'} →</a>` : ''}
    ${d.altUrl && !d.semboUrl ? `<a class="btn btn-ghost" href="${esc(d.altUrl)}" target="_blank" rel="sponsored noopener">Fler alternativ →</a>` : ''}
    <a class="btn btn-ghost" href="/resmal/?cat=${d.cat}">Fler inom ${esc(CAT_LABELS[d.cat] || d.catLabel)} →</a>
  </div>
  ${similar.length ? `
  <h2 class="section-title">Liknande resmål</h2>
  <div class="similar-grid">
    ${similar.map(x => `
    <a class="similar-card" href="${resmalUrl(x)}">
      <div class="card-media" data-emoji="${x.emoji}">
        <img src="${IMG_RESMAL(x.img)}" alt="${esc(x.name)}" width="300" height="110" loading="lazy" onerror="this.parentElement.classList.add('img-fallback');this.remove();">
      </div>
      <div class="sim-body">
        <h3>${esc(x.name)}</h3>
        <p class="sim-country">${esc(x.country)} · ${esc(x.budget)}</p>
      </div>
    </a>`).join('')}
  </div>` : ''}
</div>`;

    write(`resmal/${slug}/index.html`, page(url, meta, null, inner, d.faq ? [bc.jsonld, schema, faqLd(d.faq)] : [bc.jsonld, schema], 'Article'));
  }
  console.log(`  ✓ ${DESTINATIONS.length} resmål-sidor genererade`);
  return DESTINATIONS;
}

/* ---------- OM OSS / KONTAKT ---------- */
function buildSimplePages() {
  for (const slug of ['om-oss', 'kontakt', 'cookies']) {
    const m = C.pages[slug];
    const url = `/${slug}/`;
    const bc = breadcrumbs([['Hem', '/'], [m.h1, null]]);
    const inner = `
<header class="page-header">
  ${bc.html}
  <h1>${esc(m.h1)}</h1>
</header>
<article class="article page-intro">
  ${paras(m.body)}
  ${(m.sections || []).map(x => `<h2>${esc(x.h2)}</h2>${paras(x.paragraphs)}`).join('')}
  ${slug === 'kontakt' ? `<p class="contact-mail">${icon('📧')} <a href="mailto:${esc(m.email)}">${esc(m.email)}</a></p>` : ''}
</article>`;
    write(`${slug}/index.html`, page(url, m, url, inner, bc.jsonld, slug === 'om-oss' ? 'AboutPage' : slug === 'kontakt' ? 'ContactPage' : 'WebPage'));
  }
}

/* ---------- SITEMAP / ROBOTS / STATIC ---------- */
function buildMeta(destinations) {
  const urls = ['/', '/guider/', '/topplistor/', '/om-oss/', '/kontakt/', '/cookies/'];
  for (const a of C.ages) {
    urls.push(`/guider/${a.slug}/`);
    for (const t of C.transports) urls.push(`/guider/${a.slug}/${t.slug}/`);
  }
  for (const l of C.topplistor.lists) if (!l.paused) urls.push(`/topplistor/${l.slug}/`);
  urls.push('/stader/');
  for (const s of C.stader.cities) {
    urls.push(`/stader/${s.slug}/`);
    for (const l of (s.lov || [])) urls.push(`/stader/${s.slug}/${l.lovSlug}/`);
    for (const g of (s.guider || [])) urls.push(`/stader/${s.slug}/${g.guideSlug}/`);
  }
  urls.push('/artiklar/');
  for (const a of C.artiklar.list) urls.push(`/artiklar/${a.slug}/`);
  urls.push('/presenttips/');
  for (const a of C.presenttips.list) urls.push(`/presenttips/${a.slug}/`);
  urls.push('/resmal/');
  for (const slug of Object.values(NESTED_COUNTRIES)) urls.push(`/resmal/${slug}/`);
  urls.push('/packlista/');
  for (const s of (C.smartPacklista.subPages || [])) urls.push(`/packlista/${s.slug}/`);
  urls.push('/branslekalkylator/');
  urls.push('/solkramskalkylator/');
  urls.push('/foraldramedgivande/');
  urls.push('/medgivandebrev/');
  urls.push('/verktyg/');
  for (const d of destinations) urls.push(resmalUrl(d));
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${DOMAIN}${u}</loc><lastmod>${URL_DATES[u] || TODAY}</lastmod></url>`).join('\n')}
</urlset>`);
  write('robots.txt', `User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /content.json\n\nSitemap: ${DOMAIN}/sitemap.xml`);
  fs.copyFileSync(path.join(ROOT, 'static', 'styles.css'), path.join(DIST, 'styles.css'));
  console.log('  ✓ styles.css');
  fs.copyFileSync(path.join(ROOT, 'static', 'logo.png'), path.join(DIST, 'logo.png'));
  console.log('  ✓ logo.png');
  fs.copyFileSync(path.join(ROOT, 'static', 'akpase-barn.jpg'), path.join(DIST, 'akpase-barn.jpg'));
  console.log('  ✓ akpase-barn.jpg');
  fs.copyFileSync(path.join(ROOT, 'static', 'vapiano-barnmeny.jpg'), path.join(DIST, 'vapiano-barnmeny.jpg'));
  console.log('  ✓ vapiano-barnmeny.jpg');
  fs.copyFileSync(path.join(ROOT, 'static', 'bodybuddy-sveavagen.jpg'), path.join(DIST, 'bodybuddy-sveavagen.jpg'));
  fs.copyFileSync(path.join(ROOT, 'static', 'reseforsakring-flygplan-barn.jpg'), path.join(DIST, 'reseforsakring-flygplan-barn.jpg'));
  console.log('  ✓ reseforsakring-flygplan-barn.jpg');
  console.log('  ✓ bodybuddy-sveavagen.jpg');
  fs.copyFileSync(path.join(ROOT, 'static', 'resa-med-barn-familj-spanien.jpg'), path.join(DIST, 'resa-med-barn-familj-spanien.jpg'));
  console.log('  ✓ resa-med-barn-familj-spanien.jpg');
  fs.copyFileSync(path.join(ROOT, 'static', 'babyskydd-doona-familjen.jpg'), path.join(DIST, 'babyskydd-doona-familjen.jpg'));
  console.log('  ✓ babyskydd-doona-familjen.jpg');
  fs.copyFileSync(path.join(ROOT, 'static', 'thailand-checklista-hero.jpg'), path.join(DIST, 'thailand-checklista-hero.jpg'));
  console.log('  ✓ thailand-checklista-hero.jpg');
  fs.copyFileSync(path.join(ROOT, 'static', 'barsele-babybjorn-leopard.jpg'), path.join(DIST, 'barsele-babybjorn-leopard.jpg'));
  console.log('  ✓ barsele-babybjorn-leopard.jpg');
  fs.copyFileSync(path.join(ROOT, 'static', 'ettarskalas-tarta.jpg'), path.join(DIST, 'ettarskalas-tarta.jpg'));
  console.log('  ✓ ettarskalas-tarta.jpg');
  fs.copyFileSync(path.join(ROOT, 'static', 'nyfodd-ljus-tarta.jpg'), path.join(DIST, 'nyfodd-ljus-tarta.jpg'));
  console.log('  ✓ nyfodd-ljus-tarta.jpg');
  for (const f of ['krubbans-lekplats-esso.jpg', 'krubbans-lekplats-tegeltorn.jpg', 'humlegardens-lekplats.jpg', 'olaus-petris-lekplats.jpg', 'olaus-petri-skolgard.jpg', 'lekplatsen-plockepinn.jpg']) {
    fs.copyFileSync(path.join(ROOT, 'static', f), path.join(DIST, f));
  }
  console.log('  ✓ lekplatser-foton (6 st)');
  for (const f of ['favicon.ico', 'favicon-16x16.png', 'favicon-32x32.png', 'apple-touch-icon.png', 'android-chrome-192x192.png', 'android-chrome-512x512.png']) {
    fs.copyFileSync(path.join(ROOT, 'static', f), path.join(DIST, f));
  }
  console.log('  ✓ favicon-filer (6 st)');
  fs.mkdirSync(path.join(DIST, 'admin'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'static', 'admin.html'), path.join(DIST, 'admin', 'index.html'));
  console.log('  ✓ admin/index.html');
  fs.copyFileSync(path.join(ROOT, 'content.json'), path.join(DIST, 'content.json'));
  console.log('  \u2713 content.json');
}

/* ---------- run ---------- */
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
console.log('Bygger Res med Barn \u2026');
buildHome();
buildGuiderHub();
buildAgeHubs();
buildGuides();
buildTopplistor();
buildStaderHub();
buildStader();
buildLovSidor();
buildStadsGuider();
buildArtiklarHub();
buildArtiklar();
buildPresenttipsHub();
buildPresenttips();
function buildSmartPacklista() {
  const P = C.smartPacklista;
  const bc = breadcrumbs([['Hem', '/'], ['Packlista', null]]);
  const faq = [
    { q: 'Kan jag skriva ut eller spara listan som PDF?', a: 'Ja — klicka på "Skriv ut / Spara som PDF"-knappen. Din webbläsares utskriftsfunktion låter dig välja "Spara som PDF" istället för att skriva ut på papper.' },
    { q: 'Varför skiljer sig listan åt beroende på transportsätt?', a: 'Flyg, bil och tåg har olika praktiska utmaningar — på flyget vill ni undvika vätska över 100 ml och ha aktiviteter som inte stör medresenärer, i bilen är paus-lekar och åksjuka viktigare, och på tåget är utrymmet ofta mer begränsat.' }
  ];
  const itemListLd = { '@context': 'https://schema.org', '@type': 'HowTo', name: P.meta.h1, description: P.meta.description };

  const ageBtns = P.ages.map((a, i) => `<button class="filter-btn${i === 1 ? ' active' : ''}" data-group="age" data-value="${a.key}">${icon(a.emoji)} ${esc(a.label)}</button>`).join('');
  const tripBtns = P.tripTypes.map((t, i) => `<button class="filter-btn${i === 0 ? ' active' : ''}" data-group="trip" data-value="${t.key}">${iconLabel(t.label)}</button>`).join('');
  const transBtns = P.transport.map((t, i) => `<button class="filter-btn${i === 0 ? ' active' : ''}" data-group="transport" data-value="${t.key}">${iconLabel(t.label)}</button>`).join('');

  // SSR: bygg ALLA kombinationer, dolda via data-attribut, JS växlar synlighet
  let allBlocks = '';
  for (const age of P.ages) {
    for (const trip of P.tripTypes) {
      const kladerItems = P.klader[`${age.key}|${trip.key}`] || [];
      for (const trans of P.transport) {
        const tillagg = P.tillagg[`${age.key}|${trans.key}`] || {};
        const tripLabel = trip.key === 'sol' ? 'solsemester' : 'en vanlig resa (utomlands eller i Sverige)';
        const comboH2 = `Packlista: ${age.label.toLowerCase()} på ${tripLabel}, ${trans.label.replace(/^[^\s]+\s/, '').toLowerCase()}`;
        allBlocks += `
        <div class="packlist-combo" data-age="${age.key}" data-trip="${trip.key}" data-transport="${trans.key}" hidden>
          <h2 class="packlist-combo-h2">${esc(comboH2)}</h2>
          <div class="packlist-grid packlist-grid-4">
            <div class="packlist-col">
              <h3>${icon('👕')} Kläder & hygien</h3>
              ${kladerChecklist(kladerItems, age.key, trip.key, P.qtyRules)}
            </div>
            ${Object.entries(tillagg).map(([cat, items]) => `
            <div class="packlist-col">
              <h3>${icon(cat === 'Mat & dryck' ? '🍎' : cat === 'Förnödenheter' ? '🧴' : '🧩')} ${esc(cat)}</h3>
              <ul class="checklist">${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
            </div>`).join('')}
          </div>
        </div>`;
      }
    }
  }

  const inner = `
<header class="page-header">
  ${bc.html}
  <h1>${esc(P.meta.h1)}</h1>
  <div class="page-intro"><p>${esc(P.meta.intro)}</p></div>
  <p class="packlist-coverage">Fungerar för: bebis, småbarn, barn eller tonåring · solsemester eller vanlig resa/weekend · flyg, bil eller tåg — <strong>24 färdiga kombinationer</strong>.</p>
</header>

<div class="packlist-subpages-links">
  <p class="packlist-subpages-label">Läs mer om specifika resetyper:</p>
  ${(P.subPages || []).map(s => `<a href="/packlista/${s.slug}/">${esc(s.h1)} →</a>`).join('\n  ')}
</div>

<div class="stader-filters packlist-filters" role="group" aria-label="Anpassa packlistan">
  <div class="filter-group">
    <span class="filter-label">Barnets ålder</span>
    ${ageBtns}
  </div>
  <div class="filter-group">
    <span class="filter-label">Resetyp</span>
    ${tripBtns}
  </div>
  <div class="filter-group">
    <span class="filter-label">Transportsätt</span>
    ${transBtns}
  </div>
  <div class="filter-group">
    <span class="filter-label">Antal dagar</span>
    <input type="number" id="packlistDays" class="packlist-days-input" min="1" max="30" value="${DEFAULT_PACKLIST_DAYS}" aria-label="Antal dagar">
  </div>
</div>

<p class="packlist-solkram-cta">${icon('☀️')} Ska ni sola mycket? Räkna ut hur mycket solkräm ni behöver packa med <a href="/solkramskalkylator/">solkrämskalkylatorn →</a></p>

<div class="packlist-actions">
  <button class="btn btn-primary" onclick="window.print()">${icon('🖨️')} Skriv ut / Spara som PDF</button>
</div>

<div id="packlistCombos">
  ${allBlocks}
</div>

${faqHtml(faq)}

<script>
(function() {
  var state = { age: 'smabarn', trip: 'sol', transport: 'flyg' };
  var buttons = Array.prototype.slice.call(document.querySelectorAll('.packlist-filters .filter-btn'));
  var combos = Array.prototype.slice.call(document.querySelectorAll('.packlist-combo'));

  function apply() {
    combos.forEach(function(c) {
      c.hidden = !(c.dataset.age === state.age && c.dataset.trip === state.trip && c.dataset.transport === state.transport);
    });
  }

  buttons.forEach(function(btn) {
    btn.addEventListener('click', function() {
      var group = btn.dataset.group;
      state[group] = btn.dataset.value;
      buttons.forEach(function(b) {
        if (b.dataset.group === group) b.classList.toggle('active', b === btn);
      });
      apply();
    });
  });
  apply();
${packlistDaysAndCustomScript()}
})();
</script>`;

  write('packlista/index.html', page('/packlista/', P.meta, '/packlista/', inner, [bc.jsonld, itemListLd, faqLd(faq)]));
}

function buildPacklistaSubPages() {
  const P = C.smartPacklista;
  const results = [];

  for (const sub of P.subPages || []) {
    const bc = breadcrumbs([['Hem', '/'], ['Packlista', '/packlista/'], [sub.h1, null]]);
    const meta = { title: sub.title, description: sub.description, h1: sub.h1, updated: sub.updated, published: sub.published };

    // Bygg alla 24 kombinationer (samma data som hubben), men förvalt läge synligt direkt via SSR
    const ageBtns = P.ages.map(a => `<button class="filter-btn${a.key === sub.defaultAge ? ' active' : ''}" data-group="age" data-value="${a.key}">${icon(a.emoji)} ${esc(a.label)}</button>`).join('');
    const tripBtns = P.tripTypes.map(t => `<button class="filter-btn${t.key === sub.defaultTrip ? ' active' : ''}" data-group="trip" data-value="${t.key}">${iconLabel(t.label)}</button>`).join('');
    const transBtns = P.transport.map(t => `<button class="filter-btn${t.key === sub.defaultTransport ? ' active' : ''}" data-group="transport" data-value="${t.key}">${iconLabel(t.label)}</button>`).join('');

    let allBlocks = '';
    for (const age of P.ages) {
      for (const trip of P.tripTypes) {
        const kladerItems = P.klader[`${age.key}|${trip.key}`] || [];
        for (const trans of P.transport) {
          const tillagg = P.tillagg[`${age.key}|${trans.key}`] || {};
          const isDefault = age.key === sub.defaultAge && trip.key === sub.defaultTrip && trans.key === sub.defaultTransport;
          allBlocks += `
          <div class="packlist-combo" data-age="${age.key}" data-trip="${trip.key}" data-transport="${trans.key}"${isDefault ? '' : ' hidden'}>
            <div class="packlist-grid packlist-grid-4">
              <div class="packlist-col">
                <h3>${icon('👕')} Kläder & hygien</h3>
                ${kladerChecklist(kladerItems, age.key, trip.key, P.qtyRules)}
              </div>
              ${Object.entries(tillagg).map(([cat, items]) => `
              <div class="packlist-col">
                <h3>${icon(cat === 'Mat & dryck' ? '🍎' : cat === 'Förnödenheter' ? '🧴' : '🧩')} ${esc(cat)}</h3>
                <ul class="checklist">${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
              </div>`).join('')}
            </div>
          </div>`;
        }
      }
    }

    const inner = `
<header class="page-header">
  ${bc.html}
  <p class="kicker">Uppdaterad ${svDate(sub.updated)}</p>
  <h1>${esc(sub.h1)}</h1>
  <div class="page-intro"><p>${esc(sub.intro)}</p></div>
</header>

${sub.sections.map(s => `<section class="article-section"><h2>${esc(s.h2)}</h2><p>${esc(s.text)}</p></section>`).join('\n')}

<h2 class="section-title">Er anpassade packlista</h2>
<div class="stader-filters packlist-filters" role="group" aria-label="Anpassa packlistan">
  <div class="filter-group"><span class="filter-label">Barnets ålder</span>${ageBtns}</div>
  <div class="filter-group"><span class="filter-label">Resetyp</span>${tripBtns}</div>
  <div class="filter-group"><span class="filter-label">Transportsätt</span>${transBtns}</div>
  <div class="filter-group">
    <span class="filter-label">Antal dagar</span>
    <input type="number" id="packlistDays" class="packlist-days-input" min="1" max="30" value="${DEFAULT_PACKLIST_DAYS}" aria-label="Antal dagar">
  </div>
</div>
<div class="packlist-actions">
  <button class="btn btn-primary" onclick="window.print()">${icon('🖨️')} Skriv ut / Spara som PDF</button>
</div>
<div id="packlistCombos">
  ${allBlocks}
</div>

<p class="packlist-solkram-cta">${icon('☀️')} Ska ni sola mycket? Räkna ut hur mycket solkräm ni behöver packa med <a href="/solkramskalkylator/">solkrämskalkylatorn →</a></p>

<p class="packlist-cta"><a href="/packlista/">${icon('🧳')} Vill du anpassa fler detaljer? Prova hela det interaktiva verktyget →</a></p>

${faqHtml(sub.faq)}

<script>
(function() {
  var state = { age: '${sub.defaultAge}', trip: '${sub.defaultTrip}', transport: '${sub.defaultTransport}' };
  var buttons = Array.prototype.slice.call(document.querySelectorAll('.packlist-filters .filter-btn'));
  var combos = Array.prototype.slice.call(document.querySelectorAll('.packlist-combo'));
  function apply() {
    combos.forEach(function(c) {
      c.hidden = !(c.dataset.age === state.age && c.dataset.trip === state.trip && c.dataset.transport === state.transport);
    });
  }
  buttons.forEach(function(btn) {
    btn.addEventListener('click', function() {
      var group = btn.dataset.group;
      state[group] = btn.dataset.value;
      buttons.forEach(function(b) { if (b.dataset.group === group) b.classList.toggle('active', b === btn); });
      apply();
    });
  });
${packlistDaysAndCustomScript()}
})();
</script>`;

    write(`packlista/${sub.slug}/index.html`, page(`/packlista/${sub.slug}/`, meta, '/packlista/', inner, [bc.jsonld, faqLd(sub.faq)], 'Article'));
    results.push(sub.slug);
  }
  console.log(`  ✓ ${results.length} packlista-undersidor genererade`);
  return results;
}



function buildBranslekalkylator() {
  const B = C.branslekalkylator;
  const bc = breadcrumbs([['Hem', '/'], ['Bränslekalkylator', null]]);

  const fuelBtns = B.fuelTypes.map((f, i) => `<button class="filter-btn${i === 0 ? ' active' : ''}" data-fuel="${f.key}" onclick="selectFuel('${f.key}')">${iconLabel(f.label)}</button>`).join('');

  const inner = `
<header class="page-header">
  ${bc.html}
  <h1>${esc(B.meta.h1)}</h1>
  <p class="page-intro">${esc(B.meta.intro)}</p>
</header>

<div class="fuel-calc">
  <div class="fuel-calc-field">
    <label>Drivmedel</label>
    <div class="filter-group">${fuelBtns}</div>
  </div>

  <div class="fuel-calc-row">
    <div class="fuel-calc-field">
      <label for="fcDistance">Sträcka (km, enkel väg)</label>
      <input type="number" id="fcDistance" value="50" min="0" step="1">
    </div>
    <div class="fuel-calc-field fuel-calc-checkbox">
      <label><input type="checkbox" id="fcRoundtrip" checked> Tur och retur</label>
    </div>
  </div>

  <div class="fuel-calc-row">
    <div class="fuel-calc-field">
      <label id="fcConsumptionLabel" for="fcConsumption">Förbrukning</label>
      <input type="number" id="fcConsumption" step="0.1" min="0">
    </div>
    <div class="fuel-calc-field">
      <label id="fcPriceLabel" for="fcPrice">Pris per enhet (kr)</label>
      <input type="number" id="fcPrice" step="0.01" min="0">
    </div>
  </div>

  <div class="fuel-calc-result" id="fcResult">
    <span class="fuel-calc-result-label">Uppskattad kostnad</span>
    <span class="fuel-calc-result-value" id="fcCost">0 kr</span>
    <span class="fuel-calc-result-sub" id="fcAmount"></span>
  </div>
</div>

<script>
(function() {
  var FUELS = ${JSON.stringify(B.fuelTypes)};
  var currentFuel = FUELS[0];
  var distanceEl = document.getElementById('fcDistance');
  var roundtripEl = document.getElementById('fcRoundtrip');
  var consumptionEl = document.getElementById('fcConsumption');
  var priceEl = document.getElementById('fcPrice');
  var consumptionLabelEl = document.getElementById('fcConsumptionLabel');
  var priceLabelEl = document.getElementById('fcPriceLabel');
  var costEl = document.getElementById('fcCost');
  var amountEl = document.getElementById('fcAmount');

  window.selectFuel = function(key) {
    var fuel = FUELS.filter(function(f) { return f.key === key; })[0];
    if (!fuel) return;
    currentFuel = fuel;
    document.querySelectorAll('.filter-btn[data-fuel]').forEach(function(btn) {
      btn.classList.toggle('active', btn.dataset.fuel === key);
    });
    consumptionEl.value = fuel.defaultConsumption;
    priceEl.value = fuel.defaultPrice;
    consumptionLabelEl.textContent = fuel.consumptionLabel;
    priceLabelEl.textContent = 'Pris per ' + fuel.unitShort + ' (kr)';
    calculate();
  };

  function calculate() {
    var km = parseFloat(distanceEl.value) || 0;
    var totalKm = roundtripEl.checked ? km * 2 : km;
    var consumption = parseFloat(consumptionEl.value) || 0;
    var price = parseFloat(priceEl.value) || 0;
    var amount = (totalKm / 100) * consumption;
    var cost = amount * price;
    costEl.textContent = Math.round(cost).toLocaleString('sv-SE') + ' kr';
    amountEl.textContent = amount.toFixed(1) + ' ' + currentFuel.unitShort + ' · ' + totalKm + ' km totalt';
  }

  [distanceEl, roundtripEl, consumptionEl, priceEl].forEach(function(el) {
    el.addEventListener('input', calculate);
  });

  selectFuel(FUELS[0].key);
})();
</script>

${faqHtml(B.faq)}
<h2 class="section-title">Fler resurser för bilresan</h2>
<div class="related-links">
  <a href="/guider/barn/bil/">${icon('🚗')} Bilresa med barn</a>
  <a href="/guider/smabarn/bil/">${icon('🚗')} Bilresa med småbarn</a>
  <a href="/packlista/">${icon('🧳')} Smart packlista</a>
  <a href="/topplistor/tillbehor/">${icon('🎒')} Tillbehör för bilresan</a>
</div>`;

  write('branslekalkylator/index.html', page('/branslekalkylator/', B.meta, '/branslekalkylator/', inner, [bc.jsonld, faqLd(B.faq)]));
  console.log('  ✓ branslekalkylator/index.html');
}

function buildSolkramskalkylator() {
  const S = C.solkramskalkylator;
  const bc = breadcrumbs([['Hem', '/'], ['Solkrämskalkylator', null]]);

  const ageRows = S.ageGroups.map(a => `
    <div class="sun-calc-row">
      <label for="sun-${a.key}">${icon(a.emoji)} ${esc(a.label)}</label>
      <input type="number" id="sun-${a.key}" class="sun-calc-count" min="0" step="1" value="0" data-ml="${a.mlPerApplication}">
    </div>`).join('');

  const intensityBtns = S.intensities.map((i, idx) => `<button class="filter-btn${idx === 1 ? ' active' : ''}" data-intensity="${i.key}" data-times="${i.timesPerDay}" onclick="selectIntensity('${i.key}')">${esc(i.label)}<br><span class="sun-calc-sub">${esc(i.sub)}</span></button>`).join('');

  const inner = `
<header class="page-header">
  ${bc.html}
  <h1>${esc(S.meta.h1)}</h1>
  <p class="page-intro">${esc(S.meta.intro)}</p>
</header>

<div class="fuel-calc sun-calc">
  <div class="fuel-calc-field">
    <label>Antal personer per åldersgrupp</label>
    <div class="sun-calc-rows">${ageRows}</div>
  </div>

  <div class="fuel-calc-row">
    <div class="fuel-calc-field">
      <label for="sunDays">Antal soldagar</label>
      <input type="number" id="sunDays" value="7" min="1" max="30" step="1">
    </div>
  </div>

  <div class="fuel-calc-field">
    <label>Hur starkt är solen på resmålet?</label>
    <div class="filter-group sun-calc-intensity">${intensityBtns}</div>
  </div>

  <div class="fuel-calc-result" id="sunResult">
    <span class="fuel-calc-result-label">Ni behöver packa ungefär</span>
    <span class="fuel-calc-result-value" id="sunTubes">0 tuber</span>
    <span class="fuel-calc-result-sub" id="sunMl"></span>
  </div>
</div>

<script>
(function() {
  var AGE_KEYS = ${JSON.stringify(S.ageGroups.map(a => a.key))};
  var TUBE_ML = ${S.tubeSizeMl};
  var timesPerDay = ${S.intensities[1].timesPerDay};
  var countEls = AGE_KEYS.map(function(k) { return document.getElementById('sun-' + k); });
  var daysEl = document.getElementById('sunDays');
  var tubesEl = document.getElementById('sunTubes');
  var mlEl = document.getElementById('sunMl');

  window.selectIntensity = function(key) {
    document.querySelectorAll('[data-intensity]').forEach(function(btn) {
      var active = btn.dataset.intensity === key;
      btn.classList.toggle('active', active);
      if (active) timesPerDay = parseInt(btn.dataset.times, 10);
    });
    calculate();
  };

  function calculate() {
    var days = parseInt(daysEl.value, 10) || 0;
    var totalMl = 0;
    countEls.forEach(function(el) {
      var count = parseInt(el.value, 10) || 0;
      var mlPer = parseFloat(el.dataset.ml) || 0;
      totalMl += count * mlPer * timesPerDay * days;
    });
    var tubes = totalMl > 0 ? Math.ceil(totalMl / TUBE_ML) : 0;
    tubesEl.textContent = tubes + (tubes === 1 ? ' tub' : ' tuber');
    mlEl.textContent = Math.round(totalMl).toLocaleString('sv-SE') + ' ml totalt · ' + TUBE_ML + ' ml per tub';
  }

  countEls.concat([daysEl]).forEach(function(el) {
    el.addEventListener('input', calculate);
  });
  calculate();
})();
</script>

${faqHtml(S.faq)}
<h2 class="section-title">Fler resurser för resan</h2>
<div class="related-links">
  <a href="/packlista/">${icon('🧳')} Smart packlista</a>
  <a href="/packlista/solsemester-barn/">${icon('☀️')} Packlista för solsemester med barn</a>
  <a href="/topplistor/">${icon('🛒')} Alla topplistor</a>
</div>`;

  write('solkramskalkylator/index.html', page('/solkramskalkylator/', S.meta, '/solkramskalkylator/', inner, [bc.jsonld, faqLd(S.faq)]));
  console.log('  ✓ solkramskalkylator/index.html');
}

/* ---------- FÖRÄLDRAMEDGIVANDE: guide + generator ----------
   Beslutad 2026-10-01 efter research i primärkällor för 22 länder (se
   projektdokument "claude/foraldramedgivande-research.md"). Mönster som går
   igen: det finns ingen gemensam EU-regel (Your Europe), och flera "krav" i
   sökresultat gäller faktiskt landets EGNA medborgare som reser UT, inte
   svenska turistbarn som reser IN — vi har flaggat det tydligt per land i
   stället för att gissa, eftersom fel info här kan göra att en familj
   nekas ombordstigning. */
function resmalLinksForCountry(country, DESTINATIONS) {
  if (!country) return [];
  if (NESTED_COUNTRIES[country]) {
    return [{ label: `Se resmål i ${country} →`, url: `/resmal/${NESTED_COUNTRIES[country]}/` }];
  }
  return DESTINATIONS.filter(d => d.country === country).map(d => ({ label: `${d.name} →`, url: resmalUrl(d) }));
}
function countryCard(c, DESTINATIONS) {
  const links = resmalLinksForCountry(c.resmalCountry, DESTINATIONS);
  return `
  <div class="country-card">
    <div class="country-card-head">
      <span class="country-card-name">${c.flag} ${esc(c.name)}</span>
      <span class="country-badge status-${c.level}">${esc(c.levelLabel)}</span>
    </div>
    <p class="country-card-note">${escLinks(c.note)}</p>
    <div class="country-card-links">
      <a class="source-link" href="${esc(c.sourceUrl)}" target="_blank" rel="noopener nofollow">Källa: ${esc(c.sourceName)} →</a>
      ${links.map(l => `<a href="${esc(l.url)}">${esc(l.label)}</a>`).join('')}
    </div>
  </div>`;
}
function buildMedgivande() {
  const M = C.medgivande;
  const DESTINATIONS = loadDestinations();
  const bc = breadcrumbs([['Hem', '/'], ['Föräldramedgivande', null]]);
  const inner = `
<header class="page-header">
  ${bc.html}
  <p class="kicker">${icon('✍️')} Uppdaterad ${svDate(M.meta.updated)}</p>
  <h1>${esc(M.meta.h1)}</h1>
  <div class="page-intro">${paras(M.meta.intro)}</div>
</header>
<p class="packlist-cta"><a href="/medgivandebrev/">${icon('✍️')} Skapa ditt medgivandebrev direkt — gratis, klart på två minuter →</a></p>
<h2 class="section-title">Krav land för land — 22 resmål vi grävt i</h2>
<p class="table-intro">Vi har prioriterat primärkällor (ambassader, ländernas egna myndigheter, EU:s Your Europe) framför bloggar och mallsajter. Där vi inte kunnat bekräfta ett krav skriver vi det tydligt i stället för att gissa.</p>
<div class="country-cards">
  ${M.countries.map(c => countryCard(c, DESTINATIONS)).join('')}
</div>
<p class="table-note">Listan uppdateras löpande men regler kan ändras med kort varsel — dubbelkolla alltid med destinationslandets ambassad inför en specifik resa.</p>
<article class="article">
  ${M.sections.map(s => `<h2>${esc(s.h2)}</h2>\n<p>${escLinks(s.text)}</p>`).join('\n')}
</article>
${faqHtml(M.faq)}
<h2 class="section-title">Mer för resan</h2>
<div class="related-links">
  <a href="/medgivandebrev/">${icon('✍️')} Medgivandebrevgenerator</a>
  <a href="/verktyg/">${icon('🧰')} Alla verktyg</a>
  <a href="/resmal/">${icon('🌍')} Alla resmål</a>
</div>`;
  write('foraldramedgivande/index.html', page('/foraldramedgivande/', M.meta, '/foraldramedgivande/', inner, M.faq ? [bc.jsonld, faqLd(M.faq)] : bc.jsonld, 'Article'));
  console.log('  ✓ foraldramedgivande/index.html');
}

function buildMedgivandeGenerator() {
  const G = C.medgivandebrev;
  const countryNames = C.medgivande.countries.map(c => `${c.flag} ${c.name}`);
  const bc = breadcrumbs([['Hem', '/'], ['Medgivandebrevgenerator', null]]);
  const inner = `
<header class="page-header">
  ${bc.html}
  <h1>${esc(G.meta.h1)}</h1>
  <p class="page-intro">${esc(G.meta.intro)}</p>
</header>
<p class="letter-privacy-note">${icon('🔒')} Allt du skriver stannar i din webbläsare — inget skickas till oss eller sparas.</p>

<div class="letter-form">
  <fieldset class="letter-form-fieldset">
    <legend>Barnet</legend>
    <div class="letter-form-row">
      <div class="letter-form-field"><label for="mg-childName">Barnets fullständiga namn</label><input type="text" id="mg-childName" placeholder="T.ex. Alice Andersson"></div>
      <div class="letter-form-field"><label for="mg-childPnr">Personnummer</label><input type="text" id="mg-childPnr" placeholder="ÅÅÅÅMMDD-XXXX"></div>
    </div>
    <div class="letter-form-field"><label for="mg-childPassport">Passnummer (om ni vill ange det)</label><input type="text" id="mg-childPassport"></div>
  </fieldset>

  <fieldset class="letter-form-fieldset">
    <legend>Resan</legend>
    <div class="letter-form-row">
      <div class="letter-form-field"><label for="mg-country">Resmål</label>
        <select id="mg-country">
          <option value="">— Välj land —</option>
          ${countryNames.map(n => `<option>${esc(n)}</option>`).join('')}
          <option>Annat land</option>
        </select>
      </div>
      <div class="letter-form-field"><label for="mg-dates">Resans datum</label><input type="text" id="mg-dates" placeholder="T.ex. 12–26 juli 2026"></div>
    </div>
    <div class="letter-form-field"><label for="mg-flight">Flightnummer / resrutt (frivilligt)</label><input type="text" id="mg-flight" placeholder="T.ex. SK1234 Stockholm–Antalya"></div>
  </fieldset>

  <fieldset class="letter-form-fieldset">
    <legend>Reser med</legend>
    <div class="letter-form-row">
      <div class="letter-form-field"><label for="mg-withName">Namn på medresande vuxen</label><input type="text" id="mg-withName"></div>
      <div class="letter-form-field"><label for="mg-withRelation">Relation till barnet</label><input type="text" id="mg-withRelation" placeholder="T.ex. mamma, mormor, familjevän"></div>
    </div>
  </fieldset>

  <fieldset class="letter-form-fieldset">
    <legend>Vårdnadshavare som INTE reser med</legend>
    <div class="letter-form-row">
      <div class="letter-form-field"><label for="mg-g1Name">Namn</label><input type="text" id="mg-g1Name"></div>
      <div class="letter-form-field"><label for="mg-g1Phone">Telefon</label><input type="text" id="mg-g1Phone"></div>
    </div>
    <div class="letter-form-field"><label for="mg-g1Email">E-post</label><input type="text" id="mg-g1Email"></div>
    <label class="letter-form-check"><input type="checkbox" id="mg-addG2"> Lägg till ytterligare en vårdnadshavare (t.ex. om barnet reser helt ensamt)</label>
    <div id="mg-g2block" hidden>
      <div class="letter-form-row">
        <div class="letter-form-field"><label for="mg-g2Name">Namn</label><input type="text" id="mg-g2Name"></div>
        <div class="letter-form-field"><label for="mg-g2Phone">Telefon</label><input type="text" id="mg-g2Phone"></div>
      </div>
      <div class="letter-form-field"><label for="mg-g2Email">E-post</label><input type="text" id="mg-g2Email"></div>
    </div>
  </fieldset>

  <label class="letter-form-check"><input type="checkbox" id="mg-english" checked> Visa brevet på engelska också (rekommenderas — många länder vill ha det på engelska)</label>
</div>

<div class="letter-preview-wrap">
  <div class="letter-preview" id="mg-preview"></div>
</div>
<div class="letter-actions">
  <button type="button" class="btn-compare" id="mg-download">${icon('⬇️')} Ladda ner som PDF</button>
  <button type="button" class="btn-compare" onclick="window.print()">${icon('🖨️')} Skriv ut</button>
  <button type="button" class="btn-compare" id="mg-share" hidden>${icon('📤')} Dela (mejl, AirDrop, m.m.)</button>
  <button type="button" class="btn-compare" id="mg-copy"><svg class="ico ico-doc" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="5" y="3" width="14" height="18" rx="2"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="16" x2="13" y2="16"/></svg> Kopiera texten</button>
</div>
<p class="letter-send-status" id="mg-shareStatus"></p>

<p class="letter-privacy-note">Det här är en mall för eget bruk, inte juridisk rådgivning. Vissa länder har egna specifika krav — se vår <a href="/foraldramedgivande/">guide om föräldramedgivande land för land</a>.</p>

<script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script>
<script>
(function() {
  var ids = ['childName','childPnr','childPassport','country','dates','flight','withName','withRelation','g1Name','g1Phone','g1Email','g2Name','g2Phone','g2Email'];
  var els = {};
  ids.forEach(function(id) { els[id] = document.getElementById('mg-' + id); });
  var englishEl = document.getElementById('mg-english');
  var addG2 = document.getElementById('mg-addG2');
  var g2block = document.getElementById('mg-g2block');
  var preview = document.getElementById('mg-preview');

  function val(id) { return (els[id] && els[id].value || '').trim(); }
  function ph(v, placeholder) { return v || placeholder; }

  function guardianLines(name, phone, email, lang) {
    if (!name && !phone && !email) return '';
    var label = lang === 'en' ? 'Non-travelling guardian' : 'Vårdnadshavare som inte reser med';
    var phoneLabel = lang === 'en' ? 'Phone' : 'Telefon';
    var emailLabel = lang === 'en' ? 'Email' : 'E-post';
    return label + ': ' + ph(name, '[NAMN]') + '\\n' + phoneLabel + ': ' + ph(phone, '[TELEFON]') + '\\n' + emailLabel + ': ' + ph(email, '[E-POST]') + '\\n\\n';
  }

  function buildLetterSv() {
    var today = new Date().toLocaleDateString('sv-SE');
    var flightLine = val('flight') ? ', ' + val('flight') : '';
    var out = 'MEDGIVANDE TILL RESA\\n\\n';
    out += 'Jag/vi, undertecknad(e) vårdnadshavare, ger härmed mitt/vårt medgivande till att ' + ph(val('childName'), '[BARNETS NAMN]') + ', personnummer ' + ph(val('childPnr'), '[PERSONNUMMER]') + (val('childPassport') ? ', pass nr ' + val('childPassport') : '') + ', reser till ' + ph(val('country'), '[RESMÅL]') + ' under perioden ' + ph(val('dates'), '[RESANS DATUM]') + flightLine + ' tillsammans med ' + ph(val('withName'), '[NAMN PÅ MEDRESANDE]') + ' (' + ph(val('withRelation'), '[RELATION TILL BARNET]') + ').\\n\\n';
    out += guardianLines(val('g1Name'), val('g1Phone'), val('g1Email'), 'sv');
    out += guardianLines(val('g2Name'), val('g2Phone'), val('g2Email'), 'sv');
    out += 'Underskrift vårdnadshavare: _______________________________\\n\\n';
    out += 'Ort och datum: _______________________________, ' + today;
    return out;
  }

  function buildLetterEn() {
    var today = new Date().toLocaleDateString('en-GB');
    var flightLine = val('flight') ? ', ' + val('flight') : '';
    var out = 'TRAVEL CONSENT LETTER\\n\\n';
    out += 'I/we, the undersigned legal guardian(s), hereby give my/our consent for ' + ph(val('childName'), '[CHILD\\'S NAME]') + ', personal identity number ' + ph(val('childPnr'), '[PERSONAL ID NUMBER]') + (val('childPassport') ? ', passport no. ' + val('childPassport') : '') + ', to travel to ' + ph(val('country'), '[DESTINATION]') + ' during the period ' + ph(val('dates'), '[TRAVEL DATES]') + flightLine + ' together with ' + ph(val('withName'), '[NAME OF ACCOMPANYING ADULT]') + ' (' + ph(val('withRelation'), '[RELATION TO CHILD]') + ').\\n\\n';
    out += guardianLines(val('g1Name'), val('g1Phone'), val('g1Email'), 'en');
    out += guardianLines(val('g2Name'), val('g2Phone'), val('g2Email'), 'en');
    out += 'Signature of guardian: _______________________________\\n\\n';
    out += 'Place and date: _______________________________, ' + today;
    return out;
  }

  function render() {
    var text = buildLetterSv();
    if (englishEl.checked) text += '\\n\\n— — — — — — — — — — — — — — — — — —\\n\\n' + buildLetterEn();
    preview.textContent = text;
  }

  addG2.addEventListener('change', function() { g2block.hidden = !addG2.checked; render(); });
  Object.keys(els).forEach(function(id) { if (els[id]) els[id].addEventListener('input', render); });
  englishEl.addEventListener('change', render);
  document.getElementById('mg-country').addEventListener('change', render);

  document.getElementById('mg-copy').addEventListener('click', function() {
    var btn = this;
    var text = preview.textContent;
    function done(ok) { btn.textContent = ok ? '✓ Kopierat!' : '📋 Kopiera texten'; if (ok) setTimeout(function() { btn.textContent = '📋 Kopiera texten'; }, 2000); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function() { done(true); }).catch(function() { done(false); });
    } else {
      done(false);
    }
  });

  // ---- PDF (jsPDF, byggs helt i webbläsaren) ----
  function buildPdf() {
    var jsPDFlib = window.jspdf && window.jspdf.jsPDF;
    if (!jsPDFlib) return null;
    var doc = new jsPDFlib({ unit: 'pt', format: 'a4' });
    var margin = 54, maxWidth = 595 - margin * 2, y = margin;
    var pageH = 842 - margin;

    function ensureSpace(lineHeight) {
      if (y + lineHeight > pageH) { doc.addPage(); y = margin; }
    }
    function writeBlock(text, opts) {
      opts = opts || {};
      doc.setFont('helvetica', opts.bold ? 'bold' : 'normal');
      doc.setFontSize(opts.size || 11);
      var lines = doc.splitTextToSize(text, maxWidth);
      var lh = (opts.size || 11) * 1.4;
      lines.forEach(function(line) {
        ensureSpace(lh);
        doc.text(line, margin, y);
        y += lh;
      });
      y += opts.gapAfter || 6;
    }

    writeBlock('MEDGIVANDE TILL RESA / TRAVEL CONSENT LETTER', { bold: true, size: 14, gapAfter: 14 });
    buildLetterSv().split('\\n\\n').forEach(function(p) { writeBlock(p, { gapAfter: 10 }); });
    if (englishEl.checked) {
      y += 10;
      doc.setDrawColor(180); doc.line(margin, y, 595 - margin, y); y += 20;
      buildLetterEn().split('\\n\\n').forEach(function(p) { writeBlock(p, { gapAfter: 10 }); });
    }
    return doc;
  }

  document.getElementById('mg-download').addEventListener('click', function() {
    var doc = buildPdf();
    if (!doc) { alert('PDF-funktionen kunde inte laddas. Prova att ladda om sidan.'); return; }
    doc.save('medgivandebrev.pdf');
  });

  // ---- Dela (Web Share API — helt klientsidan, inget konto/server behövs) ----
  var shareBtn = document.getElementById('mg-share');
  var shareStatus = document.getElementById('mg-shareStatus');
  function setShareStatus(msg, cls) { shareStatus.textContent = msg; shareStatus.className = 'letter-send-status' + (cls ? ' ' + cls : ''); }

  function canShareFiles() {
    if (!navigator.canShare || !navigator.share) return false;
    try {
      var probe = new File(['x'], 'probe.pdf', { type: 'application/pdf' });
      return navigator.canShare({ files: [probe] });
    } catch (e) { return false; }
  }
  if (canShareFiles()) shareBtn.hidden = false;

  shareBtn.addEventListener('click', function() {
    var doc = buildPdf();
    if (!doc) { setShareStatus('PDF-funktionen kunde inte laddas. Prova att ladda om sidan.', 'err'); return; }
    var blob = doc.output('blob');
    var file = new File([blob], 'medgivandebrev.pdf', { type: 'application/pdf' });
    navigator.share({ files: [file], title: 'Medgivandebrev', text: 'Medgivandebrev från resmedbarn.se' })
      .then(function() { setShareStatus(''); })
      .catch(function(e) {
        if (e && e.name === 'AbortError') { setShareStatus(''); return; } // användaren avbröt, inget fel
        setShareStatus('Kunde inte dela just nu — ladda ner PDF:en i stället och maila den själv.', 'err');
      });
  });

  render();
})();
</script>

${faqHtml(G.faq)}
<h2 class="section-title">Mer för resan</h2>
<div class="related-links">
  <a href="/foraldramedgivande/"><svg class="ico ico-doc" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="5" y="3" width="14" height="18" rx="2"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="16" x2="13" y2="16"/></svg> Guide: föräldramedgivande land för land</a>
  <a href="/verktyg/">${icon('🧰')} Alla verktyg</a>
  <a href="/packlista/">${icon('🧳')} Smart packlista</a>
</div>`;
  write('medgivandebrev/index.html', page('/medgivandebrev/', G.meta, '/medgivandebrev/', inner, G.faq ? [bc.jsonld, faqLd(G.faq)] : bc.jsonld));
  console.log('  ✓ medgivandebrev/index.html');
}

/* ---------- VERKTYG (hubb som samlar alla kalkylatorer/verktyg) ---------- */
function buildVerktygHub() {
  const m = C.pages.verktyg;
  const bc = breadcrumbs([['Hem', '/'], ['Verktyg', null]]);
  const inner = `
<header class="page-header">
  ${bc.html}
  <h1>${esc(m.h1)}</h1>
  <div class="page-intro">${paras(m.intro)}</div>
</header>
<div class="card-grid">
  ${C.verktyg.tools.map(t => `
  <a class="hub-card" href="${t.url}">
    <span class="hub-emoji">${icon(t.emoji)}</span>
    <h2>${esc(t.name)}</h2>
    <p>${esc(t.cardText)}</p>
    <span class="hub-link">Öppna verktyget →</span>
  </a>`).join('')}
</div>
${faqHtml(m.faq)}`;
  write('verktyg/index.html', page('/verktyg/', m, '/verktyg/', inner, m.faq ? [bc.jsonld, faqLd(m.faq)] : bc.jsonld));
}

buildResmalHub();
buildResmalCountryHubs();
buildSmartPacklista();
buildPacklistaSubPages();
buildBranslekalkylator();
buildSolkramskalkylator();
buildMedgivande();
buildMedgivandeGenerator();
buildVerktygHub();
const RESMAL_DESTS = buildResmal();
buildSimplePages();
buildSearchPage();
buildMeta(RESMAL_DESTS);
console.log('Klart. Output i ./dist');
