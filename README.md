# Kadai

Local-first Berlin grocery and Indian-store price comparison, installable on the iPhone home screen.

**App:** https://jayabalanvinothkumar.github.io/kadai-master/ (Safari → Share → Add to Home Screen)

## What it does
- Separate Indian and German lists, plans and a combined total
- Exact brand or any brand, per item; English, German, Tamil and Hindi names for common groceries
- Delivery thresholds and frozen fees included, with a "add €x for free delivery" hint
- Another shop is suggested only if it saves more than your minimum (default €3.00)
- Prices by hand, from a photo / PDF, or from the sources below

## Price sources
| Shop | Source |
|---|---|
| Jamoona, Dookan, Spice Village online | Shopify catalog search (read only) |
| Penny, Kaufland, ALDI Nord | Public weekly offer pages (offers only, not the full assortment) |
| REWE, EDEKA, Lidl, Netto, walk-in Indian shops | Typed in or from a photo / receipt |

Automatic sources need your own Cloudflare Worker: see [WORKER-SETUP.md](WORKER-SETUP.md).
Offer pages can change their layout; the app then says "source unavailable" and keeps the last saved price.
No price is ever made up.

## Privacy
Lists and prices stay in the browser on your phone. API keys stay there too and are never part of a backup.
Photos are sent to the AI service you choose.

## Develop
```
npm install
npm test
npm run dev
```
