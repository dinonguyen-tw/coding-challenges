# Rules in words

Source: `coding-challenge-4/README.md` (the brief). Section numbers point to it. Every value in *italics* comes from the
data folder at run time. Plain numbers are fixed by the brief.

## AC-01 Lane and names (2.2.1)
- Lane: different province → same *region* ? SAME_REGION : CROSS_REGION (truck). Same province → same district ? LOCAL : SAME_PROVINCE (motorbike).
- From the merger date: LOCAL = same province and same **ward** (2.4.2).
- One function normalises every name: NFC → trim and collapse spaces → ignore case → drop one leading prefix
  (Tỉnh, Thành phố, TP, Quận, Q, Huyện, H, Thị xã, TX, Phường, P, Xã, X, Thị trấn, TT) only when a dot, a space or both follow it
  ("TP . X" counts as both).
  "Quận 1" = "Q.1" = "Q. 1" = "q 1". "HCM" ≠ Hồ Chí Minh. Only one prefix is dropped; a name is never stripped to empty; no diacritic removal.
- Effective date of the ward-level LOCAL rule: `effective_from` in mapping.csv, order date >= it. Everything else in AC-01 applies on all dates.

## AC-02 Chargeable weight and base fee (2.2.2)
- volume_g = ceil(L × W × H / 5). chargeable = max(weight_g, volume_g); no dimensions → weight_g.
- base = lane *first_block* for the first *first_block_g*, plus lane *per_extra_block* for every started *extra_block_g* after it.

## AC-03 Fuel surcharge and total (2.2.3-4)
- Vehicle fuel: motorbike → *petrol*, truck → *diesel*. Price = latest fuel board on or before the **order date**.
- steps = floor((price − *reference_price*) / 1000) if above reference, else 0.
- surcharge = floor(base × min(steps × *surcharge_percent_per_step*, *cap_percent*) / 100).
- total = base + surcharge rounded to the nearest 1000, half up.
- Exactly three roundings: volume up (gram), surcharge down (dong), total half up (1000 VND). Everything else is whole numbers.

## AC-04 Input checks (2.2.5, 2.7)
Order: NO_PRICE_BOARD → UNKNOWN_PROVINCE → MISSING_DISTRICT (before merger only) → BAD_WEIGHT → BAD_DIMENSIONS.
Each check looks at both addresses before the next check runs. First failure wins.
Whole number = JSON number with no fraction (1500.0 ok; "1500", true, null, 1.5, missing are not).
Dimensions: none given is fine; one or two, or any not a positive whole number → BAD_DIMENSIONS. A null dimension counts as missing.

## AC-05 Dispatch (2.3)
- Hub: motorbike → origin province hub (from the merger: the province's hub **on the pickup day**); truck → origin region hub.
- Capacity = latest *capacity board* on or before the **pickup day**.
- Pickup day = first day from the order date with room for the chargeable weight. Per hub, per day, arrival order. Exact fill allowed. Rejected orders take no room.
- promised = pickup + lane *transit_days* (+ distance days, AC-10).
- TOO_HEAVY: heavier than the hub's daily capacity on the **order date**. Last check.

## AC-06 Merger day (2.4)
- Merger date = *effective_from* in mapping.csv. Order date ≥ merger → convert both addresses before the lane.
- Address with district = old format (must be a mapping row, else UNKNOWN_WARD). No district = new format (province + ward must be a new address in the mapping, else UNKNOWN_NEW_ADDRESS). One order may mix formats.
- Mapping checks run after the input checks: `from` first, then `to`.
- Before the merger: no conversion, district required, ward unused.

## AC-07 Backward compatibility (2.4)
1. Before the merger an order keeps addresses, lane, base, surcharge, total, vehicle and transit days exactly as with no mapping. Only dispatch looks ahead (a slipping order uses the hub of its pickup day).
2. After the merger the old and the new address of a place give the same quote except order_id (compare in two runs from the same state).

## AC-08 Duplicates (2.8.1)
Seen order_id (quoted or rejected) → print its first output again with duplicate=true, even if the order differs. No capacity used.

## AC-09 Scale (2.8.2)
1,000,000 orders < 60 s. Stream line by line, load data once, cache the distance per depot pair.

## AC-10 Distance (2.5)
- From *roads.effective_from*. Depot: old-format address → its province; new-format → the old province of its ward (mapping).
- Distance = shortest route between depots (both directions, same depot = 0). No route, or a depot not in roads.json → NO_ROUTE (after mapping checks).
- Vehicle: distance ≤ *motorbike_max_km* → motorbike, else truck. Lane and base fee unchanged; motorbike hub is still the new province.
- promised += floor(distance / *extra_day_km*).
- Before the rule date: vehicle by lane, no extra days, distance_km null, whenever picked up.

## Rule changes
Each change from `/rule-change` adds its rule under the AC it affects, with its effective date source, and a row in `spec/CHANGELOG.md`.
