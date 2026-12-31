# What the NAPIC data shows, 2018 to 2025

Computed on 31 December 2026 from 230,698 rows (111 workbooks). Code: `napic/insights.py`.

## The median and the homes moved differently

| | 2019 | 2025 | Change |
|---|---|---|---|
| Median scheme price | RM 300,000 | RM 375,000 | +25% |
| Same-scheme price index (2018 = 100) | 101.2 | 109.3 | +8% |
| Median scheme rent | RM 700 | RM 900 | +29% |
| Same-scheme rent index | 101.3 | 108.2 | +7% |

The median is taken over whatever NAPIC listed that year. The index compares each scheme with itself one year earlier, using the two columns printed side by side in each report. Most of the rise in the median comes from a change in which schemes are listed. Quoting the median as "house price inflation" would overstate it about three times.

## By home type

| Type | Price index 2025 | Median 2019 to 2025 | Rent index 2025 |
|---|---|---|---|
| Terrace | 112.2 | RM 270,000 to RM 340,000 | 109.4 |
| Flat and condominium | 105.0 | RM 269,750 to RM 300,000 | 106.7 |
| Semi-detached | 109.2 | RM 460,000 to RM 500,000 | 106.1 |
| Detached | 105.2 | RM 514,000 to RM 515,000 | 104.3 |

Year on year, 57% of matched scheme prices rose, 35% fell and 8% did not change.

## Affordability

- Of 12,725 schemes with a 2025 price, 35% are at or below RM 300,000 and 71% at or below RM 500,000.
- Price-to-income multiple, 2019 (median scheme price divided by 12 times average household income, DOSM): 80 areas can be compared. The middle one is 3.3. 51 are above 3, the level Khazanah Research Institute uses as the limit of affordable, and 9 are above 5.
- Highest: Sarikei 7.2, Sibu 6.6, Miri 6.4, Bintulu 6.2 (all Sarawak), Penampang 5.8, Kota Kinabalu 5.7.
- Lowest: Batang Padang 1.7, Alor Gajah 2.0.

Average income is higher than median income, so a multiple based on median income would be higher.

## Buy or rent

1,632 schemes have both a 2025 price and a 2025 rent. With 10% deposit over 35 years, the monthly instalment is at or below the rent for:

| Interest rate | Share of schemes |
|---|---|
| 3% | 16% |
| 4% | 9% |
| 5% | 4% |

Deposit, legal fees, stamp duty, maintenance and tax are not counted, and all of them add to the cost of buying.

## Spatial

- Typical gross rental yield is highest in Cameron Highlands (5.2%), Semporna (5.1%), Putrajaya and Kuala Kangsar (4.7%), and lowest in Bachok (2.1%) and Tumpat (2.3%).
- Same-scheme price index 2025 is highest in Perlis (141.7), Kulim (120.2), Kluang (119.6) and Sibu (119.3). Penampang (97.9) and Kuala Lumpur (99.1) are below their 2018 level.
- Perlis rests on 34 matched schemes in 2025. Read it with caution.

## Limits

- One row is one scheme, not one sale. 57% of 2025 price rows rest on a single transaction.
- NAPIC lists schemes that had transactions or observed rents. It is not a list of homes for sale.
- Sarawak is reported by division. Its divisions are mapped to DOSM districts in `napic/insights.py`.
- Income is from 2019, the only district series in DOSM data-open.

## Ways the public can use this

| Who | Question | Tool |
|---|---|---|
| First-home buyer | Where can my household afford? | Dashboard, "Can I afford it?" |
| Tenant | Is this rent high for the area? | Dashboard, "Is this fair?" |
| Young worker | Keep renting or buy? | Dashboard, "Buy or rent?" |
| Journalist | Did prices rise, or did the mix change? | Same-homes index |
| Council, developer of affordable homes | Where are typical prices far above income? | Multiple by district |
| Developer, student | Build on the data | API tab, CSV download |

Possible next steps, not built: a WhatsApp or Telegram rent check, a yearly email when NAPIC publishes, scheme-level coordinates for a point map, and a newer district income series.
