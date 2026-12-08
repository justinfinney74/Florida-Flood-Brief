import { alabama } from "./alabama";
import { alaska } from "./alaska";
import { arkansas } from "./arkansas";
import { arizona } from "./arizona";
import { california } from "./california";
import { colorado } from "./colorado";
import { connecticut } from "./connecticut";
import { delaware } from "./delaware";
import { districtOfColumbia } from "./district-of-columbia";
import { federalOnlyStates } from "./federal-only";
import { florida } from "./florida";
import { georgia } from "./georgia";
import { guam } from "./guam";
import { hawaii } from "./hawaii";
import { idaho } from "./idaho";
import { illinois } from "./illinois";
import { iowa } from "./iowa";
import { kansas } from "./kansas";
import { louisiana } from "./louisiana";
import { maine } from "./maine";
import { maryland } from "./maryland";
import { massachusetts } from "./massachusetts";
import { michigan } from "./michigan";
import { minnesota } from "./minnesota";
import { mississippi } from "./mississippi";
import { missouri } from "./missouri";
import { montana } from "./montana";
import { nebraska } from "./nebraska";
import { newHampshire } from "./new-hampshire";
import { newJersey } from "./new-jersey";
import { newMexico } from "./new-mexico";
import { newYork } from "./new-york";
import { northCarolina } from "./north-carolina";
import { northernMarianaIslands } from "./northern-mariana-islands";
import { ohio } from "./ohio";
import { oregon } from "./oregon";
import { pennsylvania } from "./pennsylvania";
import { tennessee } from "./tennessee";
import { utah } from "./utah";
import { wisconsin } from "./wisconsin";
import { wyoming } from "./wyoming";
import { puertoRico } from "./puerto-rico";
import { rhodeIsland } from "./rhode-island";
import { southCarolina } from "./south-carolina";
import { texas } from "./texas";
import { virginia } from "./virginia";
import { virginIslands } from "./virgin-islands";
import { washington } from "./washington";
import { westVirginia } from "./west-virginia";
import type { NationalConfig, StateConfig } from "./types";

export type { BBox, StateConfig } from "./types";

/**
 * Registry of markets. Only `enabled: true` states enter geocode/report routing.
 * Coastal adapters override federal-only entries for the same code when both exist.
 * End goal: all 56 markets (50 + DC + PR/GU/VI/AS/MP).
 */
export const nationalConfig: NationalConfig = {
  defaultStateCode: "FL",
  states: {
    ...federalOnlyStates,
    // Explicit coastal / Gulf adapters win over federal-only spreads
    FL: florida,
    GA: georgia,
    VA: virginia,
    MD: maryland,
    TX: texas,
    NC: northCarolina,
    SC: southCarolina,
    LA: louisiana,
    AL: alabama,
    AR: arkansas,
    MS: mississippi,
    CA: california,
    OR: oregon,
    WA: washington,
    WV: westVirginia,
    MA: massachusetts,
    NJ: newJersey,
    CT: connecticut,
    NY: newYork,
    RI: rhodeIsland,
    DE: delaware,
    HI: hawaii,
    AK: alaska,
    AZ: arizona,
    CO: colorado,
    ID: idaho,
    IL: illinois,
    IA: iowa,
    KS: kansas,
    MI: michigan,
    MO: missouri,
    MT: montana,
    NE: nebraska,
    NM: newMexico,
    NH: newHampshire,
    OH: ohio,
    PA: pennsylvania,
    TN: tennessee,
    UT: utah,
    WI: wisconsin,
    WY: wyoming,
    DC: districtOfColumbia,
    PR: puertoRico,
    GU: guam,
    VI: virginIslands,
    MP: northernMarianaIslands,
    ME: maine,
    MN: minnesota,
  },
};

export function getEnabledStates(): StateConfig[] {
  return Object.values(nationalConfig.states).filter((s) => s.enabled);
}

export function getStateByCode(code: string): StateConfig | undefined {
  return nationalConfig.states[code.toUpperCase()];
}

function bboxArea(s: StateConfig): number {
  return (s.bbox.maxLng - s.bbox.minLng) * (s.bbox.maxLat - s.bbox.minLat);
}

function pointInBbox(lat: number, lng: number, state: StateConfig): boolean {
  const { bbox } = state;
  return (
    lng >= bbox.minLng &&
    lng <= bbox.maxLng &&
    lat >= bbox.minLat &&
    lat <= bbox.maxLat
  );
}

/**
 * Resolve market for a lat/lng. When Census/Mapbox provides a state code, prefer
 * that enabled config (avoids FL/GA bbox collisions). Otherwise pick the smallest
 * enabled bbox containing the point.
 */
export function resolveStateForPoint(
  lat: number,
  lng: number,
  preferredCode?: string | null,
): StateConfig | null {
  const preferred = preferredCode?.trim().toUpperCase() || null;
  if (preferred) {
    const byCode = getStateByCode(preferred);
    if (byCode?.enabled) return byCode;
  }

  const hits = getEnabledStates().filter((s) => pointInBbox(lat, lng, s));
  if (hits.length === 0) return null;
  if (hits.length === 1) return hits[0];
  return [...hits].sort((a, b) => bboxArea(a) - bboxArea(b))[0] ?? null;
}

/** Match USPS state codes as whole tokens — never ", GA" inside ", GALVESTON". */
function addressMentionsStateCode(upper: string, code: string): boolean {
  const re = new RegExp(`(?:^|[,\\s])${code}(?=,|\\s|$)`);
  return re.test(upper);
}

function addressMentionsState(addressUpper: string, state: StateConfig): boolean {
  return (
    addressMentionsStateCode(addressUpper, state.code) ||
    addressUpper.includes(state.name.toUpperCase())
  );
}

export function resolveStateForHint(address: string): StateConfig {
  const upper = address.toUpperCase();
  for (const state of getEnabledStates()) {
    if (addressMentionsState(upper, state)) {
      return state;
    }
  }
  // Also match disabled-but-registered names so users get a clear market error later
  for (const state of Object.values(nationalConfig.states)) {
    if (addressMentionsState(upper, state)) {
      return state.enabled ? state : nationalConfig.states[nationalConfig.defaultStateCode];
    }
  }
  return nationalConfig.states[nationalConfig.defaultStateCode];
}
