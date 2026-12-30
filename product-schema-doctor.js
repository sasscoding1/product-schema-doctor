// Product schema doctor: reads the product data (JSON-LD) in a page and says what stops
// Google from using the name, picture, price or stock.
// productSchemaDoctor(text)  text = page source or JSON-LD. In a browser console: productSchemaDoctor()
function productSchemaDoctor(input, today = new Date()) {
  const STOCK = ["BackOrder", "Discontinued", "InStock", "InStoreOnly", "LimitedAvailability", "OnlineOnly", "OutOfStock", "PreOrder", "PreSale", "SoldOut"];
  const issues = [], blocks = [], ids = new Map(), found = [];
  const add = (level, where, what, fix) => { if (!issues.some((x) => x.where === where && x.what === what)) issues.push({ level, where, what, fix }); };
  const list = (v) => (v == null || v === "" ? [] : Array.isArray(v) ? v : [v]);
  const short = (v) => String(v).replace(/^https?:\/\/schema\.org\//i, "").trim();
  const is = (o, ...t) => list(o?.["@type"]).some((x) => t.includes(short(x)));
  const words = (v) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
  const show = (v) => { const s = typeof v === "string" ? v : JSON.stringify(v); return s.length > 60 ? s.slice(0, 57) + "..." : s; };

  // 1. find the JSON-LD
  if (input === undefined && typeof document !== "undefined")
    input = [...document.querySelectorAll('script[type="application/ld+json" i]')].map((s) => `<script type="application/ld+json">${s.textContent}<\/script>`).join("\n") + (document.querySelector('[itemtype*="schema.org/Product" i]') ? '<i itemtype="schema.org/Product">' : "");
  input = String(input ?? "").replace(/^\uFEFF/, "").trim();
  if (/^[[{]/.test(input)) blocks.push(input);
  else for (const m of input.replace(/<!-{2}[\s\S]*?-->/g, "").matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json[^>]*>([\s\S]*?)<\/script\s*>/gi)) blocks.push(m[1].trim());

  // 2. read it, and name the mistake when it cannot be read
  const parse = (s) => { try { return [JSON.parse(s)]; } catch { return null; } };
  const repairs = [
    ["There is a comma after the last item.", "Remove the comma before the closing } or ].", (s) => s.replace(/,(\s*[}\]])/g, "$1")],
    ["It uses curly quotes.", 'Replace them with straight quotes ("). Text editors and page builders often change them.', (s) => s.replace(/[\u201C\u201D\u201E]/g, '"')],
    ["The quotes were turned into HTML codes.", 'Print &quot; as a real quote ("). In Liquid, use the json filter.', (s) => s.replace(/&quot;|&#0?34;/g, '"')],
    ["A text contains a line break or tab.", "Write it as \\n, or let the json filter (Liquid) or wp_json_encode (WordPress) do it.", (s) => s.replace(/"(?:[^"\\]|\\[\s\S])*"/g, (t) => t.replace(/[\n\r\t]+/g, " "))],
    ["A comma is missing between two lines.", "Add a comma at the end of the line before.", (s) => s.replace(/(["\d}\]]|true|false|null)([ \t]*\r?\n\s*")/g, "$1,$2")],
  ];
  const roots = [];
  blocks.forEach((text, i) => {
    const where = blocks.length > 1 ? `Block ${i + 1}` : "The code";
    let data = parse(text);
    if (!data) {
      const hit = repairs.find(([, , mend]) => parse(mend(text)));
      add("error", where, `Google cannot read this block. ${hit ? hit[0] : "It is not valid JSON."}`, hit ? hit[1] : "Check quotes, commas and brackets. A quote inside a text must be written as \\\".");
      data = hit && parse(hit[2](text));                  // keep checking the rest as if it were fixed
    }
    if (data) roots.push(data[0]);
  });

  // 3. collect the products; plugins often link parts together with @id
  const index = (o) => { if (o && typeof o === "object") { if (o["@id"] && Object.keys(o).length > 1 && !ids.has(o["@id"])) ids.set(o["@id"], o); Object.values(o).forEach(index); } };
  roots.forEach(index);
  const real = (o) => (o && typeof o === "object" && o["@id"] && Object.keys(o).length === 1 ? ids.get(o["@id"]) || o : o);
  const seen = new Set();
  let inList = 0;
  const walk = (o, listed) => {
    if (!o || typeof o !== "object" || seen.has(o)) return;
    seen.add(o);
    if (is(o, "Product", "ProductGroup")) return void (listed ? inList++ : found.push(o));
    for (const v of Object.values(o)) walk(v, listed || is(o, "ItemList"));
  };
  roots.forEach((r) => walk(r, false));

  // 4. check one offer
  function checkOffer(offer, where) {
    const spec = list(offer.priceSpecification).map(real).find((s) => s && s.price != null && !s.priceType && !s.validForMemberTier);
    const raw = offer.price ?? spec?.price, currency = words(offer.price != null ? offer.priceCurrency : spec?.priceCurrency ?? offer.priceCurrency);
    const out = { price: null, currency: null, stock: null };
    const price = words(raw);
    if (price === "") add("error", where, "The price is missing.", 'Add "price" to the offer, for example "price": "49.95".');
    else if (!/^\d+(\.\d+)?$/.test(price)) {
      const bare = price.replace(/[^\d.,]/g, ""), cut = Math.max(bare.lastIndexOf("."), bare.lastIndexOf(","));
      const cents = cut >= 0 && bare.length - cut - 1 <= 2 && bare.length - cut - 1 > 0;
      const good = cents ? `${bare.slice(0, cut).replace(/\D/g, "")}.${bare.slice(cut + 1)}` : bare.replace(/\D/g, "");
      add("error", where, `The price is written as "${show(price)}".`, /^\d/.test(good) ? `Write only digits and a point: "price": "${good}". The currency goes in priceCurrency.` : "Write only digits and a point, such as 49.95.");
    } else if (Number(price) === 0) add("error", where, "The price is 0.", "Google shopping listings need a price above 0. A variant without its own price is a common cause.");
    else {
      out.price = price;
      if (/^\d{1,3}\.\d{3}$/.test(price)) add("warning", where, `The price ${price} has three decimals.`, `Google may read it as about ${Math.floor(Number(price))}. If you mean ${price.replace(".", "")}, remove the point.`);
    }
    if (!currency) add("error", where, "The currency is missing.", 'Add "priceCurrency" with a three-letter code, for example "EUR".');
    else if (!/^[A-Z]{3}$/.test(currency)) {
      const code = { "€": "EUR", EURO: "EUR", EUROS: "EUR", "£": "GBP", "KR": "SEK, NOK or DKK", "$": "USD, AUD or CAD" }[currency.toUpperCase()] || (/^[a-z]{3}$/i.test(currency) ? currency.toUpperCase() : "");
      add("error", where, `The currency is written as "${show(currency)}".`, `Use the three-letter code${code ? ": " + code : ", such as EUR or GBP"}.`);
    } else out.currency = currency;

    const stock = short(list(offer.availability)[0] ?? "");
    if (!stock) add("tip", where, "The stock status is missing.", 'Add "availability": "https://schema.org/InStock" or OutOfStock.');
    else if (STOCK.includes(stock)) out.stock = stock;
    else {
      const near = STOCK.find((s) => s.toLowerCase() === stock.toLowerCase().replace(/[^a-z]/g, ""));
      add("warning", where, `"${show(stock)}" is not a stock status Google lists.`, `Use ${near ? `"https://schema.org/${near}"` : "InStock, OutOfStock, PreOrder or BackOrder, with https://schema.org/ in front"}.`);
    }
    const until = words(offer.priceValidUntil);
    if (until) {
      const day = /^\d{4}-\d{2}-\d{2}/.test(until) ? new Date(until.length === 10 ? until + "T23:59:59" : until) : NaN;
      if (isNaN(day)) add("warning", where, `priceValidUntil is "${show(until)}".`, "Write the date as year-month-day, for example 2027-06-30.");
      else if (day < today) add("error", where, `The price ran out on ${until.slice(0, 10)}.`, "Google may hide the listing after this date. Set a future date, or remove priceValidUntil if the price has no end.");
    }
    return out;
  }

  // 5. check one product
  const gtinOk = (g) => /^(\d{8}|\d{12,14})$/.test(g) && [...g].reverse().reduce((sum, d, i) => sum + d * (i % 2 ? 3 : 1), 0) % 10 === 0;
  function checkProduct(p, where, group) {
    const name = words(p.name) || words(group?.name);
    if (!name) add("error", where, "The product name is missing.", 'Add "name".');
    if (!list(p.image).length && !list(group?.image).length) add("error", where, "The picture is missing.", 'Add "image" with the full address of a product photo.');
    const code = ["gtin", "gtin8", "gtin12", "gtin13", "gtin14"].map((k) => words(p[k])).find(Boolean);
    if (code && !gtinOk(code)) add("warning", where, `The barcode number ${show(code)} is not valid.`, "Copy it again from the packaging or your supplier. Leave it out if the product has none.");
    const offers = list(p.offers).map(real).filter((o) => o && typeof o === "object");
    let first = { price: null, currency: null, stock: null };
    if (!offers.length) add("error", where, "There is no offer, so there is no price.", 'Add "offers" with a price and a currency.');
    offers.forEach((o, i) => {
      const at = offers.length > 1 ? `${where}, offer ${i + 1}` : where;
      if (is(o, "AggregateOffer")) {
        const inner = list(o.offers).map(real).filter((x) => x && typeof x === "object");
        add("warning", at, "It gives a price range (AggregateOffer).", "Google's shopping listings need a single Offer. For sizes or colours, use a ProductGroup with one offer per variant.");
        const r = inner.length ? checkOffer(inner[0], `${at}, first price inside the range`) : checkOffer({ ...o, price: o.lowPrice, availability: o.availability ?? "InStock" }, at + ", lowPrice");
        if (!i) first = inner.length || o.availability ? r : { ...r, stock: null };
      } else { const r = checkOffer(o, at); if (!i) first = r; }
    });
    return { name: name || null, image: list(p.image).length + list(group?.image).length > 0, ...first };
  }

  const products = [];
  found.forEach((p, i) => {
    const label = words(p.name) || `Product ${i + 1}`;
    if (is(p, "ProductGroup")) {
      const variants = list(p.hasVariant).map(real).filter((v) => v && typeof v === "object" && (v.offers || v.name || v.sku));
      if (!words(p.name)) add("error", label, "The product group has no name.", 'Add "name" to the ProductGroup.');
      if (!variants.length) { if (!found.some((x) => is(x, "Product"))) add("warning", label, "The product group lists no variants.", 'Add each size or colour under "hasVariant".'); return; }
      const all = variants.map((v, n) => {
        const at = words(v.name) || words(v.sku) || `${label}, variant ${n + 1}`;
        if (!words(v.sku) && !["gtin", "gtin8", "gtin12", "gtin13", "gtin14"].some((k) => words(v[k]))) add("warning", at, "This variant has no number of its own.", 'Add a unique "sku" or "gtin".');
        return checkProduct(v, at, p);
      });
      products.push({ ...all[0], name: words(p.name) || all[0].name, variants: variants.length });
    } else products.push({ ...checkProduct(p, label), variants: 0 });
    const extra = is(p, "ProductGroup") ? list(p.hasVariant).map(real)[0] || {} : p, has = (k) => list(p[k]).length || list(extra[k]).length;
    const offer = real(list(extra.offers)[0]) || {};
    const lack = [["description", has("description")], ["brand", has("brand")], ["sku or gtin", ["sku", "gtin", "gtin8", "gtin12", "gtin13", "gtin14", "mpn"].some(has)], ["shippingDetails", list(offer.shippingDetails).length], ["hasMerchantReturnPolicy", list(offer.hasMerchantReturnPolicy).length]].filter(([, y]) => !y).map(([k]) => k);
    if (lack.length) add("tip", label, `Not filled in: ${lack.join(", ")}.`, "Google recommends these. The product can show without them.");
  });

  // 6. the page as a whole
  const micro = /itemtype\s*=\s*["']?(https?:\/\/)?schema\.org\/Product/i.test(input);
  if (products.length > 1) {
    const same = products.every((p) => p.name && p.name.toLowerCase() === products[0].name?.toLowerCase());
    const prices = new Set(products.map((p) => p.price && Number(p.price)).filter(Boolean));
    if (same) add(prices.size > 1 ? "error" : "warning", "The page", `The same product is described ${products.length} times${prices.size > 1 ? `, with different prices (${[...prices].join(" and ")})` : ""}.`, "Usually the theme and an app or plugin both add it. Keep the complete one and turn the other off.");
    else add("warning", "The page", `The page describes ${products.length} different products.`, "Google shows product results for pages about one product. Related products don't need their own product data here.");
  }
  if (!found.length && !issues.length) {
    if (!input) add("error", "The page", "There is nothing to check yet.", "Paste the source of a product page.");
    else if (inList) add("warning", "The page", `This looks like a category page with ${inList} products in a list.`, "Check the page of one product instead.");
    else if (micro) add("warning", "The page", "The product data is written inside the HTML (microdata).", "This tool reads JSON-LD only. Check the page with Google's Rich Results Test.");
    else add("error", "The page", blocks.length ? "There is structured data, but no product in it." : "There is no JSON-LD product data in this text.", "Check that you copied a product page. If you did, the theme or SEO plugin does not add it, or a script adds it later.");
  }
  const rank = { error: 0, warning: 1, tip: 2 };
  issues.sort((a, b) => rank[a.level] - rank[b.level]);
  const report = { ok: !issues.some((x) => x.level === "error"), products, issues };
  if (arguments.length === 0 && typeof console !== "undefined" && console.table) { console.table(products); console.table(issues); }
  return report;
}
if (typeof module !== "undefined") module.exports = productSchemaDoctor;
