import { florida } from "./florida";
import { louisiana } from "./louisiana";
import { northCarolina } from "./north-carolina";
import { southCarolina } from "./south-carolina";
import { texas } from "./texas";
import type { NationalConfig, StateConfig } from "./types";

export type { BBox, StateConfig } from "./types";

/**
 * Registry of markets. Only `enabled: true` states enter geocode/report routing.
 * LA remains disabled until a parish/coastal evacuation polygon layer is wired.
 * TX/NC/SC are enabled with public ArcGIS adapters — do not fork the report pipeline.
 */
export const nationalConfig: NationalConfig = {
  defaultStateCode: "FL",
  states: {
    FL: florida,
    TX: texas,
    LA: louisiana,
    NC: northCarolina,
    SC: southCarolina,
  },
};

export function getEnabledStates(): StateConfig[] {
  return Object.values(nationalConfig.states).filter((s) => s.enabled);
}

export function getStateByCode(code: string): StateConfig | undefined {
  return nationalConfig.states[code.toUpperCase()];
}

export function resolveStateForPoint(lat: number, lng: number): StateConfig | null {
  for (const state of getEnabledStates()) {
    const { bbox } = state;
    if (
      lng >= bbox.minLng &&
      lng <= bbox.maxLng &&
      lat >= bbox.minLat &&
      lat <= bbox.maxLat
    ) {
      return state;
    }
  }
  return null;
}

export function resolveStateForHint(address: string): StateConfig {
  const upper = address.toUpperCase();
  for (const state of getEnabledStates()) {
    if (
      upper.includes(`, ${state.code}`) ||
      upper.endsWith(` ${state.code}`) ||
      upper.includes(state.name.toUpperCase())
    ) {
      return state;
    }
  }
  return nationalConfig.states[nationalConfig.defaultStateCode];
}
