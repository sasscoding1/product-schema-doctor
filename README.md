# Product schema doctor

Your product page shows a price, but Google doesn't. Google reads the price and stock from hidden product data (JSON-LD) in the page, and one wrong comma or a "€" in the wrong place can hide them.

This script reads that data, names the mistake and tells you what to write instead.

**Try it:** https://codepen.io/shoron-wordpress-shopify-developer/pen/MYogGNa

## Use it on your product page

1. Open the product page in Chrome or Edge and press **F12**, then open **Console**.
2. Copy [`product-schema-doctor.js`](product-schema-doctor.js), paste it there and press Enter.
3. Run:

```js
productSchemaDoctor()
```

You get two tables: what can be read, and what to fix. It sends nothing and changes nothing.

You can also check saved page source in Node:

```js
const productSchemaDoctor = require("./product-schema-doctor.js");
const { ok, products, issues } = productSchemaDoctor(html);
```

## What it finds

| Mistake | Where it often comes from |
|---|---|
| `"price": "€24,00"` or `"1.299,00"` | The theme prints the formatted price instead of the number |
| The same product twice, with two prices | The theme and an app or SEO plugin both add it |
| `priceValidUntil` in the past | An old sale date. Google says the listing may not show after it |
| Code that cannot be read | A comma too many, curly quotes, `&quot;`, or a line break in the description |
| `"availability": "In stock"` | Google lists fixed values, such as `https://schema.org/InStock` |
| `"priceCurrency": "€"` | It has to be a code, such as `EUR` |
| Price missing or 0 | A variant without its own price |
| A price range (`AggregateOffer`) | Google's shopping listings need a single `Offer` |
| A barcode number with a typing mistake | The last digit doesn't match the others |

It reads single products, variants in a `ProductGroup`, `@graph`, and parts linked with `@id`.

## In Shopify

If your theme writes the data by hand, let Liquid do the quotes and the number:

```liquid
"name": {{ product.title | json }},
"price": {{ variant.price | divided_by: 100.0 | json }},
"priceCurrency": {{ cart.currency.iso_code | json }}
```

## Limits

- A clean result doesn't promise a listing. Google decides that. Finish with the [Rich Results Test](https://search.google.com/test/rich-results).
- It reads JSON-LD only, not microdata.
- Page source doesn't include data that a script adds later. Use the console way for that.
- It doesn't compare the data with the price a visitor sees. Check that they match.
- It checks product data only, not ratings, shipping details or your Merchant Center feed.

The rules come from Google's pages on [merchant listings](https://developers.google.com/search/docs/appearance/structured-data/merchant-listing), [product snippets](https://developers.google.com/search/docs/appearance/structured-data/product-snippet) and [variants](https://developers.google.com/search/docs/appearance/structured-data/product-variants), read in December 2026. The number format for prices is the one [schema.org](https://schema.org/price) asks for.

## Tests

`node test.js` runs 71 checks: correct data must pass without a remark, and each mistake must be named.

See also: [per-item-shipping](https://github.com/sasscoding1/per-item-shipping), for charging shipping per item in Shopify.

Made by [Sheikh Abu Sufian Shoron](https://github.com/sasscoding1), WordPress and Shopify developer at [Thecodude](https://thecodude.com/). Built with help from an AI coding assistant.
