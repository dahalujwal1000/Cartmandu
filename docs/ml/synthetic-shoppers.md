# Synthetic shoppers: the rules

> **Synthetic data: shows the method works, not real-world accuracy.**

`services/ml/training/synthetic/shoppers.py` builds the training data for the recommender
(`docs/ml/recommender.md`). The **products are real** (the 695-product catalogue, data sources 6
and 8). The **shoppers and what they do are made up**, because the shop has no shoppers yet. The
rules are assumptions chosen to be plausible and easy to read, not measurements. They live in one
dataclass, `ShopperRules`, so a change is a one-line diff and shows up in the report
(`data.rules`).

The rules use subcategory, brand, price and two hidden numbers per product. They never use the
product text, so the text-similarity model has no unfair head start.

| Rule | Value |
| --- | --- |
| Shoppers, period | 4,000 shoppers over 180 days, seed `42` |
| Visits | Poisson, mean 6 per shopper (at least 1), on random days |
| Favourite subcategories | 1, 2 or 3 per shopper (40/40/20%), picked in proportion to subcategory size |
| Where a visit goes | 65% a favourite subcategory; 20% a subcategory that goes with something they bought before (table below; a favourite if they have bought nothing); 15% a random subcategory |
| Views per visit | 1 + Poisson(1.5), without repeats, within the subcategory |
| Which products are viewed | Chance proportional to exp(appeal − 3 × price gap + 1.2 × brand bought before) |
| Appeal | Hidden per product, normal with spread 1.0: some products are simply more popular |
| Price gap | Distance between the product's price rank in its subcategory (0 cheapest, 1 dearest) and the shopper's taste (uniform 0 to 1) |
| Buying | 30% of visits end with buying one of the viewed products, chosen by the same weights |
| Brand loyalty | A brand bought once gets the 1.2 boost on later visits (unbranded products never do) |
| New products | 15% of products go on sale on a random day of the period and cannot be seen before it |
| Star ratings | 60% of purchases get stars: round(3.9 + quality + 0.8 × (price fit − 0.5) + noise), clipped to 1 to 5; quality is hidden per product (spread 0.6), noise spread 0.7 |

## Subcategories that go together

57 pairs, for example: Mobiles → Mobile Accessories, Power & Cables, Audio, Wearables; Laptops →
Computer Accessories, Power & Cables, Bags & Travel; Televisions → TV Accessories, Audio; Kitchen →
Spices & Masala, Staples, Storage & Cleaning; Baby Care → Diapering, Baby Food, Toys; Men's
Clothing → Footwear, Accessories, Watches. The full table is `COMPLEMENTS` in the generator, and a
test checks every name is a real subcategory of the catalogue.

## What the data looks like (seed 42)

67,700 events: 47,390 before day 125.7 (train), 10,155 to day 153.3 (validation), 10,155 after
(test). 3,839 star ratings in the history and 664 in the test window.

## What this data can and cannot show

- It can show that the pipeline (split, tuning, metrics, reasons, fallback) works and that each
  part does what it should: behaviour finds subcategory pairs, text finds new products.
- Which model wins depends on these rules. Because visits stay mostly within favourite
  subcategories, "popular in your subcategories" is a strong baseline, and the hybrid's margin
  over it is modest. Ratings depend mostly on product quality, which a bias baseline already
  captures, so the neighbour model cannot improve RMSE here.
- Real shoppers browse across categories, follow promotions and seasons, and repeat purchases of
  groceries; none of that is simulated.
