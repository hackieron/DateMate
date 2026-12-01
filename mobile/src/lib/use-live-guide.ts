import { useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '@/lib/api';
import { distanceM, progressAlong, stopYouAreAt, type LatLng } from '@/lib/live-guide';
import type { Plan, PlanStop, RouteLeg } from '@/lib/plans';
import { watchPosition, type Fix } from '@/lib/watch-position';
import { toast } from '@/stores/toast';

/** How far off the line, in metres, before asking for a new route. */
const OFF_ROUTE_M = 60;
/** A straight-line estimate follows no street, so being off it means little. */
const ESTIMATE_REDO_M = 300;
/** Routes come from a free daily allowance, so don't ask more often than this. */
const REDO_AFTER_MS = 20_000;

export type Directions = {
  to_stop: number;
  mode: 'drive' | 'walk';
  minutes: number;
  meters: number;
  source: RouteLeg['source'];
  steps: RouteLeg['steps'];
  coordinates: number[][];
  problem_text: string | null;
};

/** The device's position while `enabled` and this screen is in front. */
function useLivePosition(enabled: boolean, onStop: () => void) {
  const [fix, setFix] = useState<Fix | null>(null);
  const stop = useRef(onStop);
  useEffect(() => {
    stop.current = onStop;
  });

  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      const unwatch = watchPosition(setFix, (message) => {
        toast(message, 'error');
        stop.current();
      });
      return () => {
        unwatch();
        setFix(null);
      };
    }, [enabled]),
  );

  return enabled ? fix : null;
}

type Origin = LatLng & { at: number; stopId: number; to: string };

/**
 * Live directions for a plan: your position, the stop you're at, and the way to the next
 * unfinished stop from where you are now.
 */
export function useLiveGuide(plan: Plan, enabled: boolean, onStop: () => void) {
  const me = useLivePosition(enabled, onStop);
  const located = plan.stops.filter((s) => s.place);
  const points = located.map((s) => ({ id: s.id, lat: s.place!.lat, lng: s.place!.lng }));

  const [atId, setAtId] = useState<number | null>(null);
  const nowAt = me ? stopYouAreAt(points, me, atId) : null;
  if (nowAt !== atId) setAtId(nowAt);
  const at: PlanStop | null = located.find((s) => s.id === nowAt) ?? null;

  // The next one still to do. At an unfinished stop there's nowhere to send you yet.
  const next = located.find((s) => !s.completed_at) ?? null;
  const target = at && !at.completed_at ? null : next;
  const to = target ? `${target.place!.lat},${target.place!.lng},${plan.transport}` : '';

  // Where the current route was asked from. It only moves when a new route is needed.
  const [origin, setOrigin] = useState<Origin | null>(null);
  const wanted = origin && target && origin.stopId === target.id && origin.to === to ? origin : null;

  const query = useQuery({
    queryKey: ['directions', plan.id, wanted?.stopId, wanted?.to, wanted?.at],
    enabled: !!me && !!wanted,
    queryFn: () =>
      api<{ directions: Directions }>(`/plans/${plan.id}/directions`, {
        body: { lat: wanted!.lat, lng: wanted!.lng, stop_id: wanted!.stopId },
      }).then((r) => r.directions),
    // While a new route to the same stop loads, keep showing the old one.
    placeholderData: (previous) => (previous && previous.to_stop === target?.id ? previous : undefined),
    staleTime: Infinity,
    // Positions aren't worth keeping once they're out of date.
    gcTime: 0,
    retry: false,
  });

  const directions = me && target && query.data?.to_stop === target.id ? query.data : null;
  const progress = directions && me ? progressAlong(directions.coordinates, me) : null;

  if (me && target) {
    let redo = !wanted;
    if (wanted && me.at - wanted.at >= REDO_AFTER_MS && !query.isFetching) {
      if (query.isError) redo = true;
      else if (directions?.source === 'estimate') redo = distanceM(me, wanted) > ESTIMATE_REDO_M;
      else if (progress) redo = progress.offM > Math.max(OFF_ROUTE_M, me.accuracy) && distanceM(me, wanted) > OFF_ROUTE_M;
    }
    if (redo) setOrigin({ lat: me.lat, lng: me.lng, at: me.at, stopId: target.id, to });
  }

  // How much of the trip is left, as a share of the whole route.
  const share = progress && progress.totalM ? Math.min(1, progress.leftM / progress.totalM) : 1;

  return {
    me,
    at,
    next,
    target,
    directions,
    /** The line still ahead of you. */
    ahead: progress?.ahead ?? null,
    minutesLeft: directions ? Math.max(1, Math.ceil(directions.minutes * share)) : null,
    metersLeft: directions ? Math.round(directions.meters * share) : null,
    error: query.error,
    retry: () => void query.refetch(),
  };
}
