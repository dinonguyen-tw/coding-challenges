// Addresses by date (AC-06): before the merger no conversion; from it, every address becomes a new address.
import { addrKey, type Data, isMerged } from "./data.js";
import { hasText, textOf } from "./input.js";
import { normalise } from "./names.js";
import type { Address, Reason } from "./types.js";

/** An address after the merger-day conversion: what the lane, hub and depot need. */
export interface Place { province: string; local: string; depot: string }

export function toPlace(data: Data, a: Address, day: number): Place | Reason {
  const province = data.provinces.get(normalise(a.province))!;
  if (!isMerged(data, day)) return { province, local: normalise(textOf(a.district)), depot: province };
  if (hasText(a.district)) {
    const row = data.oldAddresses.get(addrKey(province, a.district, textOf(a.ward)));
    if (!row) return "UNKNOWN_WARD";
    return { province: row.newProvince, local: normalise(row.newWard), depot: row.oldProvince };
  }
  const neu = data.newAddresses.get(addrKey(province, textOf(a.ward)));
  if (!neu) return "UNKNOWN_NEW_ADDRESS";
  return { province: neu.province, local: neu.wardKey, depot: neu.depot };
}
