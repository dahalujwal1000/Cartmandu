# Synthetic COD orders: the rules

> **Synthetic data: shows the method works, not real-world accuracy.**

`services/ml/training/synthetic/cod_orders.py` builds the training data for the COD risk scorer
(`docs/ml/cod-risk.md`). No public data on cash-on-delivery refusals in Nepal was found
(`data/data_sources.md` row 5), so the data comes from the rules below. They are **assumptions
chosen to be plausible and easy to read, not measurements**. All of them live in one dataclass,
`Rules`, so a change is a one-line diff and shows up in the report (`data.rules`).

## Who orders, and when

| Rule | Value |
| --- | --- |
| Buyers, orders | 6,000 buyers, 30,000 orders, over 365 days, seed `42` |
| Guests | 30% of buyers never make an account (account age 0, phone not verified) |
| Verified phone | Half of the account holders |
| How often a buyer orders | Lognormal "activity" per buyer: a few buyers place many orders |
| Account age | Accounts were made on average 120 days (exponential) before their first order |
| Order value | Lognormal, median Rs 2,200, spread 0.8, clipped to Rs 150 to Rs 150,000 |
| Items | 1 + Poisson(0.6) |
| Zone | local 55%, city 30%, hill 15% (remote has no COD) |
| Address warnings | Each of the API's 3 checks (ward, tole, landmark) fails with 15% chance for guests, 8% for account holders |
| Night orders | 12% |

## What makes an order fail

Each order fails (refused or not delivered) with probability `1 / (1 + e^-z)` where `z` is the
sum of:

| Term | Weight | Why it is plausible |
| --- | --- | --- |
| Base | −3.0 | Most COD orders are delivered |
| Hidden buyer trait, normal(0, 1) | × 0.9 | Some people refuse more; the features only partly reveal this |
| Guest | +0.55 | No account to lose |
| `log(value / Rs 2,000)` | × 0.45 | More money to hand over at the door |
| City zone / hill zone | +0.35 / +0.7 | Longer wait, more time to change one's mind |
| Each address warning | +0.35 | The rider may not find the place |
| Night order by a guest or an account under 14 days | +0.5 | Impulse orders |
| Account under 14 days and order over Rs 6,000 | +1.0 | A known fraud pattern: new account, big order |
| Verified phone | −0.35 | Reachable buyer |
| `log(1 + earlier completed orders)` | × −0.3 | A track record |
| Earlier failed orders (at most 3 counted) | × +0.9 | Past refusals predict future ones |
| Each item beyond the first | +0.15 | Bulk COD orders are refused more |
| Noise, normal(0, 0.3) | | Things nobody can know |

Orders are made in time order, and a buyer's `prior_completed` and `prior_failed` count only
their earlier orders, so the features never peek at the future (tested in
`services/ml/tests/test_synthetic.py`).

## What comes out

16% of orders fail overall: 26% of guest orders against 12% for account holders, 37% for buyers
with an earlier failure, 20% in hill districts against 15% local, 24% above Rs 6,000. The rate
rises over the year (15% in the training months, 20% in the test months) because buyers who
refuse keep ordering; a time-ordered split makes the model face that drift.

## Changing a rule

Edit `Rules` in `cod_orders.py`, run `make train`, and say in the commit which rule changed and
why. The run id in the report changes with the data.
