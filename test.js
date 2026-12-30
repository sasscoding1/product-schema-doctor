// node test.js
const doctor = require("./product-schema-doctor.js");
let ok = 0, bad = 0;
const is = (name, pass, seen) => { pass ? ok++ : (bad++, console.log("FAILED", name, seen ? JSON.stringify(seen) : "")); };
const today = new Date("2026-12-30T12:00:00");
const good = () => ({ "@context": "https://schema.org", "@type": "Product", name: "Mug", image: "https://example.com/m.jpg", description: "A mug", brand: { "@type": "Brand", name: "Demo" }, sku: "M1",
  offers: { "@type": "Offer", price: "24.00", priceCurrency: "EUR", availability: "https://schema.org/InStock", shippingDetails: {}, hasMerchantReturnPolicy: {} } });
const wrap = (...x) => "<html><head>" + x.map((d) => `<script type="application/ld+json">${typeof d === "string" ? d : JSON.stringify(d)}</script>`).join("\n") + "</head></html>";
const run = (d) => doctor(typeof d === "string" ? d : JSON.stringify(d), today);
const offer = (change) => { const p = good(); Object.assign(p.offers, change); return p; };
const says = (name, input, level, text) => { const r = run(input); is(name, r.issues.some((i) => i.level === level && (i.what + " " + i.fix).includes(text)), r.issues); };
const clean = (name, input) => { const r = run(input); is(name, r.ok && r.issues.length === 0, r.issues); };

// nothing wrong
clean("complete product", good());
clean("inside a page", wrap(good()));
clean("price as a number", offer({ price: 24.5 }));
clean("short stock name", offer({ availability: "OutOfStock" }));
clean("http address", offer({ availability: "http://schema.org/InStock" }));
clean("price inside priceSpecification", offer({ price: undefined, priceCurrency: undefined, priceSpecification: { "@type": "UnitPriceSpecification", price: "9.50", priceCurrency: "GBP" } }));
clean("future end date", offer({ priceValidUntil: "2027-06-30" }));
clean("ends today", offer({ priceValidUntil: "2026-12-30" }));
clean("in @graph with other data", { "@context": "https://schema.org", "@graph": [{ "@type": "WebSite", name: "Shop" }, good()] });
clean("type as a list", { ...good(), "@type": ["Product", "Car"] });
clean("offer linked with @id", { "@graph": [{ ...good(), offers: { "@id": "#o" } }, { "@id": "#o", ...good().offers }] });
clean("valid barcode", { ...good(), gtin13: "4006381333931" });
clean("commented-out block is ignored", `<!-- ${wrap(offer({ price: "" }))} -->` + wrap(good()));

// price
for (const [text, want] of [["€24,00", "24.00"], ["1.299,00", "1299.00"], ["1,299.00", "1299.00"], ["1,299", "1299"], ["24,5", "24.5"], ["24.00 EUR", "24.00"], ["£1 299.00", "1299.00"], ["1.299.000", "1299000"], ["Rs. 500", null], ["24,-", null]])
  want ? says(`price ${text}`, offer({ price: text }), "error", `"price": "${want}"`) : says(`price ${text}`, offer({ price: text }), "error", "The price is written as");
says("price missing", offer({ price: undefined }), "error", "price is missing");
says("price empty", offer({ price: "" }), "error", "price is missing");
says("price zero", offer({ price: "0.00" }), "error", "price is 0");
says("three decimals", offer({ price: "1.299" }), "warning", "1299");
says("no offer", { ...good(), offers: undefined }, "error", "no offer");
says("range", { ...good(), offers: { "@type": "AggregateOffer", lowPrice: "10", highPrice: "20", priceCurrency: "EUR" } }, "warning", "AggregateOffer");
is("range keeps the low price", run({ ...good(), offers: { "@type": "AggregateOffer", lowPrice: "10", priceCurrency: "EUR" } }).products[0].price === "10");

// currency, stock, dates, barcode
says("currency missing", offer({ priceCurrency: undefined }), "error", "currency is missing");
says("currency sign", offer({ priceCurrency: "€" }), "error", ": EUR");
says("currency small letters", offer({ priceCurrency: "gbp" }), "error", ": GBP");
says("stock in words", offer({ availability: "In stock" }), "warning", "schema.org/InStock");
says("stock in another language", offer({ availability: "Op voorraad" }), "warning", "not a stock status");
says("stock missing", offer({ availability: undefined }), "tip", "stock status is missing");
says("date passed", offer({ priceValidUntil: "2025-12-31" }), "error", "ran out on 2025-12-31");
says("date written wrong", offer({ priceValidUntil: "31/12/2027" }), "warning", "year-month-day");
says("wrong barcode", { ...good(), gtin13: "4006381333930" }, "warning", "not valid");

// name and picture
says("name missing", { ...good(), name: "" }, "error", "name is missing");
says("picture missing", { ...good(), image: [] }, "error", "picture is missing");
says("recommended", { ...good(), brand: undefined }, "tip", "brand");

// broken code: the named mistake must be the real one
const j = JSON.stringify(good(), null, 1);
says("comma at the end", j.replace(/\}\s*$/, ",}"), "error", "comma after the last");
says("curly quotes", j.replace('"Mug"', "\u201CMug\u201D"), "error", "curly quotes");
says("HTML codes", j.replace(/"/g, "&quot;"), "error", "HTML codes");
says("line break in a text", j.replace("A mug", "A\nmug"), "error", "line break");
says("missing comma", j.replace('"Mug",', '"Mug"'), "error", "comma is missing");
says("quote inside a text", j.replace("A mug", 'A 10" mug'), "error", "not valid JSON");
is("broken code still shows the rest", run(j.replace(/\}\s*$/, ",}")).products[0]?.price === "24.00");

// the page
says("twice, same price", wrap(good(), good()), "warning", "described 2 times");
says("twice, two prices", wrap(good(), offer({ price: "29.00" })), "error", "24 and 29");
says("two products", wrap(good(), { ...good(), name: "Plate" }), "warning", "2 different products");
says("category page", { "@type": "ItemList", itemListElement: [{ "@type": "ListItem", item: good() }] }, "warning", "category page");
says("no data", "<html><body>Hello</body></html>", "error", "no JSON-LD");
says("other data", { "@type": "Organization", name: "Shop" }, "error", "no product in it");
says("microdata", '<div itemscope itemtype="https://schema.org/Product">', "warning", "microdata");
says("empty", "", "error", "nothing to check");
for (const odd of ["[]", "{}", "[null]", '{"@type":"Product"}', '{"@type":"Product","offers":"x"}', '{"@type":"ProductGroup","hasVariant":[null]}', "{", "<script type=application/ld+json></script>"]) {
  let fine = true; try { fine = !run(odd).ok || run(odd).issues.length > 0; } catch { fine = false; }
  is("odd input " + odd, fine);
}

is("the same remark comes once", run(wrap(offer({ price: "" }), offer({ price: "" }))).issues.filter((i) => i.what.includes("price is missing")).length === 1);

// variants
const group = (...v) => ({ "@type": "ProductGroup", name: "Shirt", image: "https://example.com/s.jpg", description: "d", brand: "b", productGroupID: "S", hasVariant: v });
const size = (n, change = {}) => ({ "@type": "Product", name: "Shirt " + n, sku: "S-" + n, offers: { ...good().offers, ...change } });
clean("variants", group(size("S"), size("M", { price: "26.00" })));
is("variants are counted", run(group(size("S"), size("M"))).products[0].variants === 2);
{ const r = run(group(size("S"), size("M", { price: "" }))); is("names the wrong variant", r.issues.some((i) => i.where === "Shirt M" && i.what.includes("missing")), r.issues); }
says("variant without a number", group({ ...size("S"), sku: "" }), "warning", "no number of its own");
says("group without variants", { "@type": "ProductGroup", name: "Shirt" }, "warning", "no variants");

console.log(`${ok} passed, ${bad} failed`);
process.exitCode = bad ? 1 : 0;
