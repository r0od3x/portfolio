import { createContext, useContext, useEffect } from "react";
import type { World } from "./World";

export const WorldContext = createContext<World | null>(null);
export const useWorld = () => useContext(WorldContext);

/** Subscribes to something the 3D side announces. */
export function useWorldEvent<T>(name: string, fn: (data: T) => void) {
  const world = useWorld();
  useEffect(() => world?.on(name, fn as (d: unknown) => void), [world, name, fn]);
}
