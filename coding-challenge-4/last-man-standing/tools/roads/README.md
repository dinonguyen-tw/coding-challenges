# Our own road map for the 63 old provinces

`roads.json` here joins all 63 provinces of `provinces.json`, in the format the engine reads (brief 3.3).

## Where the values come from

| Value | Source |
| --- | --- |
| Capital of each province (`capitals.json`) | listed by the AI assistant and checked against what each geocoded to |
| Coordinates (`coordinates.json`) | OpenStreetMap through Nominatim; each entry keeps the name it matched |
| `km` | driving distance between the capitals from the OSRM public server, mean of both directions, whole km |
| National border | OpenStreetMap through Nominatim, fetched when the map is built |
| `effective_from`, `motorbike_max_km`, `extra_day_km` | copied from the challenge's example `roads.json`; they are rules, not geography |

Map data © OpenStreetMap contributors, ODbL. Fetched on 13 December 2026.

## Which pairs become roads

Pairs are taken shortest first, up to 450 km. A pair becomes a road when its driving route stays in Vietnam and the
roads chosen so far do not already get there within 3%. Longer trips are therefore made of several roads.

## Rebuild

    node tools/roads/geocode.mjs   # only asks for provinces missing from coordinates.json
    node tools/roads/build.mjs     # about one request per road, a few minutes

## Try it

Run from the team folder. It copies the example data and swaps in this map:

    d=$(mktemp -d) && cp ../data/* "$d" && cp tools/roads/roads.json "$d" && ./run.sh "$d" < orders.jsonl

## Limits

- One point per province (its capital), and the route OSRM finds fastest by car, not necessarily the shortest.
- Orders still need a hub in `capacity.json`; the example data lists hubs for only some provinces.
- The public OSRM and Nominatim servers may change their data, so a rebuild can differ by a few kilometres.

## A mistake we caught

The first build gave 1,505 km from Hà Nội to Hồ Chí Minh: OSRM took Route 13S in Laos and Route 7 in Cambodia.
Our first test allowed anything above 1,500 km, so it passed. The assistant noticed the number was well under
Highway 1 (about 1,700 km), printed the route, raised the bound to 1,600 km in a failing test, then added the border check.
