# Cartmandu · Implementation and evaluation

BIT Honours · Phoenix College of Management · Lincoln University College<br>
Working draft · 30 December 2026

## Abstract

Cartmandu is a multi-seller marketplace for Nepal. A buyer can compare offers for the same product and see the delivery charge before committing to an order. The order connects four workspaces. A seller prepares the parcel, a rider confirms handover, and an administrator investigates exceptions. The design separates what the buyer owes at the door from the total value of the order. Local tests examine those decisions and the isolation of each account. Buyers can also use an Android app with the same account, cart and orders. Field usability and live payment outcomes remain unmeasured.

![Cartmandu storefront](screens/home1366.jpg)

## Problem and design decisions

A single purchase can involve several sellers, a deposit and a cash balance. A single order total on a general storefront can mislead a returning buyer. Cartmandu keeps the storefront focused on discovery. Buyers access tracking through Orders, where each shipment has its own state and payment details.

| Question | Interface decision | Acceptance check |
| --- | --- | --- |
| Which offer should I choose? | Group offers by product and show seller and price information | Compare two offers before adding one |
| Can this amount still change? | Separate the cart estimate from the checkout quote | Hold a coupon request and check that placement is disabled |
| What should I pay the rider? | Show the remaining amount after a deposit | Compare buyer and rider views for the same shipment |
| What needs attention? | Put active orders and operational queues first | Find a matching order beyond the first page |
| Who can see my history? | Scope order queries to the buyer and clear private client state on account changes | Switch accounts and inspect cached conversations and reviews |

## Implementation

The React client supports English and Nepali. FastAPI applies access checks and coordinates domain services. PostgreSQL stores the catalogue, orders and ledger. A separate Python service provides recommendations, risk estimates, review screening and forecasts. The [architecture](../architecture.md) and [entity relationships](../erd.md) document the boundaries.

The checkout client sends the expected total and an idempotency key when placing an order. It disables placement during a new quote. Payment adapters support cash on delivery and sandbox payment demonstrations. Handover uses a delivery code with an expiry time. The rider can request a replacement when it expires. The [state diagrams](../state-machines.md) describe transitions and exceptions.

Buyers have a second client, an Android app written in Kotlin with Jetpack Compose. It uses the same API, texts and rules as the website, so prices, delivery dates and error messages match. It offers cash on delivery only; sellers, riders and administrators work on the website. The app is installed from a file and brings its own new versions from the shop. The reasons are in [ADR 0051](../adr/0051-android-app-with-its-own-screens.md) and [ADR 0053](../adr/0053-the-shop-brings-new-versions-of-the-app.md).

Order search and status filtering run before pagination. Existing callers can omit the new parameters. The seller workspace separates orders, sales and payout figures. The admin dashboard distinguishes period activity from current queues. See the [requirements matrix](../requirements-traceability.md) for links between requirements and implementation.

## Evaluation

The local checks cover web components, API integration, role journeys, automated accessibility rules and the screens of the Android app. The app has been tried on emulators with Android 11 and 17; a [first run on a real phone](../phone-test.md) found two small faults, and five of its 20 points are still open. A browser review at 360 and 1366 CSS pixels checked horizontal overflow and page errors. Those checks cannot establish how easily a first-time buyer understands the deposit or finds a delivery code. The [participant plan](../usability.md) records the tasks still requiring observation.

The [performance notes](../performance.md) record a local search p95 of 319 ms with 20 clients on 10 December, with ML disabled. This historical measurement does not establish capacity for a public deployment.

### Offline model comparisons

> Synthetic data: shows the method works, not real-world accuracy

| Task | Metric | Baseline | Candidate |
| --- | --- | --- | --- |
| [COD risk](../../services/ml/reports/cod_risk/cod_risk-1.0.0-b6090544.json) | Flag recall | Logistic regression 0.7955 | Random forest 0.8291 |
| [Recommendations](../../services/ml/reports/recommender/recommender-1.1.0-e2caf71c.json) | Precision at 10 | Subcategory popularity 0.0720 | Hybrid 0.0780 |
| [Review screening](../../services/ml/reports/review_fraud/review_fraud-1.0.0-9aa7ac69.json) | F1 | Baseline 0.8000 | Detector 0.8583 |
| [Demand forecast](../../services/ml/reports/forecast/forecast-1.0.0-c6480c80.json) | Mean absolute error | Seasonal naive 1.9174 | Holt-Winters 1.4900 |

Higher scores are preferable for the first three measures. Lower forecast error is preferable. The forest recorded a lower error of 1.421, but its tendency to underpredict matters for replenishment. See the [forecast analysis](../ml/forecast.md). Before deploying these models, evaluate them on representative transactions and examine the cost of incorrect flags and missed demand.

### Limits of these results

- **The data follows our own rules.** Orders, shoppers, reviews and sales were generated by written rules. The shop has no real history yet, no open data on refused cash-on-delivery orders in Nepal was found, and the public review and shopping datasets we looked at did not fit ([data sources](../../data/data_sources.md)). A model can only find the patterns that were put in. The results show that the method works; they predict nothing about real buyers.
- **No field test.** No model has been measured on real shoppers, sellers or orders in Nepal.
- **COD risk: more recall, less precision.** The forest finds more risky orders (recall 0.7955 to 0.8291), but fewer of its flags are right (precision 0.4411 to 0.4267). F1 is slightly lower (0.5676 to 0.5634). More than half of the flagged orders would have been delivered. Only the high level asks for a deposit; of those orders, 0.6385 really failed. On five more generated datasets its recall was better in three.
- **Recommendations: a small gain.** The hybrid reaches a precision at 10 of 0.0780 against 0.0720 for the baseline. Shoppers' behaviour alone reaches 0.0764, so the text part adds very little precision. It is there for new products that nobody has bought yet. This is version 1.1.0, trained on all 759 products. Version 1.0.0, with 695 products and other made-up shoppers, reached 0.0831 against 0.0740; the two were not tested on the same data.
- **Review screening misses careful fakes.** It found every careless fake in the test set, but only 0.4769 of the carefully written promotional ones. The test set held no careful attack on a rival, so nothing is known about those.
- **Forecast: the lowest error was not chosen.** The forest's error is lower (1.4210), but it forecasts too few units, and restocking from it would run out of stock.
- **Only the forecaster met real sales.** On UCI Online Retail II, a UK gift wholesaler from 2009 to 2011, Holt-Winters had a mean absolute error of 29.78 against 36.20 for the baseline. The forest was lower there too (25.45), but again forecast too few units. That is real data, but not a Nepali shop.

The [model cards](../ml/) hold the full tables and the failure cases.

## Conclusion and remaining work

The local implementation connects discovery, checkout, fulfilment and oversight. The next evaluation should record whether participants can explain delivery charges, identify the cash balance and complete handover without prompting. Review the [deployment checklist](../deployment.md) before a public release. Academic submission still requires the college format, author and supervisor review, and the actual participant results. Completed payments on the eSewa and Khalti test servers are recorded in [payment-demo.md](../payment-demo.md) once they have been made.
