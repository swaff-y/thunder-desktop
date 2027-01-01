import { describe, expect, it } from "vitest";
import {
  initialLeasedSource,
  initialResumingSource,
  MIN_SWAP_INTERVAL_MS,
  nextLeasedSource,
  type LeasedSourceCommand,
  type LeasedSourceEvent,
} from "../leasedVideoSource";

const A = "https://s3.test/a";
const B = "https://s3.test/b";
const C = "https://s3.test/c";
const D = "https://s3.test/d";
const playing = (time: number) => ({ time, paused: false });
const paused = (time: number) => ({ time, paused: true });

/** Runs every event from a fresh source and returns the commands of the last one. */
function commandsAfter(events: readonly LeasedSourceEvent[]): readonly LeasedSourceCommand[] {
  let source = initialLeasedSource;
  let commands: readonly LeasedSourceCommand[] = [];
  for (const event of events) {
    ({ source, commands } = nextLeasedSource(source, event));
  }
  return commands;
}

// The first URL is loaded at t=0 and ready.
const firstLoad: LeasedSourceEvent[] = [
  { type: "urlArrived", url: A, now: 0 },
  { type: "swapped", url: A, now: 0, playback: null },
  { type: "metadata", currentTime: 0 },
  { type: "settled", via: "canPlay" },
];
// Then a refresh at t=1000 swaps B in while playing at 30 s.
const afterInterval = 1000 + MIN_SWAP_INTERVAL_MS;
const refreshed: LeasedSourceEvent[] = [
  ...firstLoad,
  { type: "urlArrived", url: B, now: 1000 },
  { type: "swapped", url: B, now: 1000, playback: playing(30) },
];
const settledOnB: LeasedSourceEvent[] = [
  ...refreshed,
  { type: "metadata", currentTime: 0 },
  { type: "settled", via: "canPlay" },
];

type Row = {
  rule: string;
  events: readonly LeasedSourceEvent[];
  commands: readonly LeasedSourceCommand[];
};

const table: Row[] = [
  // Interval
  {
    rule: "the first URL swaps in at once",
    events: [{ type: "urlArrived", url: A, now: 0 }],
    commands: [{ type: "swapNow", url: A }],
  },
  {
    rule: "the first swap loads with autoplay and holds no frame",
    events: [
      { type: "urlArrived", url: A, now: 0 },
      { type: "swapped", url: A, now: 0, playback: null },
    ],
    commands: [{ type: "load", url: A, autoplay: true }],
  },
  {
    rule: "the first swap starts no interval",
    events: [...firstLoad, { type: "urlArrived", url: B, now: 1 }],
    commands: [{ type: "swapNow", url: B }],
  },
  {
    rule: "a refresh within the interval after a refresh swap waits out the rest of it",
    events: [...settledOnB, { type: "urlArrived", url: C, now: 4000 }],
    commands: [{ type: "swapIn", url: C, ms: MIN_SWAP_INTERVAL_MS - 3000 }],
  },
  {
    rule: "a refresh once the interval has passed swaps in at once",
    events: [...settledOnB, { type: "urlArrived", url: C, now: afterInterval }],
    commands: [{ type: "swapNow", url: C }],
  },
  // Burst
  {
    rule: "a burst of refreshes keeps only the latest URL waiting",
    events: [
      ...settledOnB,
      { type: "urlArrived", url: C, now: 2000 },
      { type: "urlArrived", url: D, now: 3000 },
    ],
    commands: [{ type: "swapIn", url: D, ms: MIN_SWAP_INTERVAL_MS - 2000 }],
  },
  {
    rule: "a recovery during a burst applies the latest waiting URL",
    events: [
      ...settledOnB,
      { type: "urlArrived", url: C, now: 2000 },
      { type: "urlArrived", url: D, now: 3000 },
      { type: "recoverRequested" },
    ],
    commands: [{ type: "swapNow", url: D }],
  },
  {
    rule: "a refresh swap holds the frame before it loads",
    events: refreshed,
    commands: [{ type: "holdFrame" }, { type: "load", url: B, autoplay: true }],
  },
  // Recovery bypass
  {
    rule: "a recovery with nothing waiting refetches the lease",
    events: [...settledOnB, { type: "recoverRequested" }],
    commands: [{ type: "refetch" }],
  },
  {
    rule: "the URL a recovery refetched swaps in at once, inside the interval",
    events: [
      ...settledOnB,
      { type: "recoverRequested" },
      { type: "urlArrived", url: C, now: 2000 },
    ],
    commands: [{ type: "swapNow", url: C }],
  },
  {
    rule: "the bypass is spent by the swap it allowed",
    events: [
      ...settledOnB,
      { type: "recoverRequested" },
      { type: "urlArrived", url: C, now: 2000 },
      { type: "swapped", url: C, now: 2000, playback: playing(31) },
      { type: "urlArrived", url: D, now: 3000 },
    ],
    commands: [{ type: "swapIn", url: D, ms: MIN_SWAP_INTERVAL_MS - 1000 }],
  },
  {
    rule: "a fault while a URL waits applies it at once, without asking the recovery policy",
    events: [
      ...refreshed,
      { type: "urlArrived", url: C, now: 2000 },
      { type: "fault", currentTime: 0, leaseEnabled: true },
    ],
    commands: [{ type: "releaseFrame" }, { type: "swapNow", url: C }],
  },
  {
    rule: "a fault on a URL that played re-resolves through the refetch bypass",
    events: [...settledOnB, { type: "fault", currentTime: 40, leaseEnabled: true }],
    commands: [{ type: "releaseFrame" }, { type: "refetch" }],
  },
  {
    rule: "a fault on a URL that never played shows the fault",
    events: [
      { type: "urlArrived", url: A, now: 0 },
      { type: "swapped", url: A, now: 0, playback: null },
      { type: "fault", currentTime: 0, leaseEnabled: true },
    ],
    commands: [{ type: "releaseFrame" }, { type: "showFault" }],
  },
  {
    rule: "a fault without a lease to refetch shows the fault",
    events: [...settledOnB, { type: "fault", currentTime: 40, leaseEnabled: false }],
    commands: [{ type: "releaseFrame" }, { type: "showFault" }],
  },
  {
    rule: "a second fault before the re-resolved URL moved on shows the fault",
    events: [
      ...settledOnB,
      { type: "fault", currentTime: 40, leaseEnabled: true },
      { type: "urlArrived", url: C, now: 2000 },
      { type: "swapped", url: C, now: 2000, playback: playing(40) },
      { type: "metadata", currentTime: 0 },
      { type: "settled", via: "canPlay" },
      { type: "fault", currentTime: 31, leaseEnabled: true },
    ],
    commands: [{ type: "releaseFrame" }, { type: "showFault" }],
  },
  // Resume
  {
    rule: "a playing resume seeks to its position at metadata",
    events: [...refreshed, { type: "metadata", currentTime: 0 }],
    commands: [{ type: "seek", time: 30 }],
  },
  {
    rule: "a paused resume loads without autoplay",
    events: [
      ...firstLoad,
      { type: "urlArrived", url: B, now: 1000 },
      { type: "swapped", url: B, now: 1000, playback: paused(42) },
    ],
    commands: [{ type: "holdFrame" }, { type: "load", url: B, autoplay: false }],
  },
  {
    rule: "the resume is read when the swap goes in, not when its URL arrived",
    events: [
      ...settledOnB,
      { type: "urlArrived", url: C, now: 2000 },
      { type: "swapped", url: C, now: afterInterval, playback: paused(50) },
    ],
    commands: [{ type: "holdFrame" }, { type: "load", url: C, autoplay: false }],
  },
  {
    rule: "a swap before the previous load settled keeps that load's resume",
    events: [
      ...refreshed,
      { type: "metadata", currentTime: 0 },
      { type: "urlArrived", url: C, now: afterInterval },
      { type: "swapped", url: C, now: afterInterval, playback: paused(0) },
      { type: "metadata", currentTime: 0 },
    ],
    commands: [{ type: "seek", time: 30 }],
  },
  {
    rule: "a swap before the previous load settled keeps it playing",
    events: [
      ...refreshed,
      { type: "urlArrived", url: C, now: afterInterval },
      { type: "swapped", url: C, now: afterInterval, playback: paused(0) },
    ],
    commands: [{ type: "holdFrame" }, { type: "load", url: C, autoplay: true }],
  },
  {
    rule: "a swap before the element reached metadata keeps the previous load's resume",
    events: [
      ...refreshed,
      { type: "urlArrived", url: C, now: afterInterval },
      { type: "swapped", url: C, now: afterInterval, playback: null },
      { type: "metadata", currentTime: 0 },
    ],
    commands: [{ type: "seek", time: 30 }],
  },
  {
    rule: "a swap before the element reached metadata has no resume and autoplays",
    events: [
      { type: "urlArrived", url: A, now: 0 },
      { type: "swapped", url: A, now: 0, playback: null },
      { type: "recoverRequested" },
      { type: "urlArrived", url: B, now: 100 },
      { type: "swapped", url: B, now: 100, playback: null },
    ],
    commands: [{ type: "holdFrame" }, { type: "load", url: B, autoplay: true }],
  },
  {
    rule: "metadata with no resume seeks nowhere",
    events: [
      { type: "urlArrived", url: A, now: 0 },
      { type: "swapped", url: A, now: 0, playback: null },
      { type: "metadata", currentTime: 0 },
    ],
    commands: [],
  },
  {
    rule: "canplay settles the load and releases the frame",
    events: [
      ...refreshed,
      { type: "metadata", currentTime: 0 },
      { type: "settled", via: "canPlay" },
    ],
    commands: [{ type: "releaseFrame" }],
  },
  {
    rule: "a seek settles a paused resume",
    events: [
      ...firstLoad,
      { type: "urlArrived", url: B, now: 1000 },
      { type: "swapped", url: B, now: 1000, playback: paused(42) },
      { type: "metadata", currentTime: 0 },
      { type: "settled", via: "seeked" },
    ],
    commands: [{ type: "releaseFrame" }],
  },
  {
    rule: "a seek does not settle a playing resume",
    events: [
      ...refreshed,
      { type: "metadata", currentTime: 0 },
      { type: "settled", via: "seeked" },
    ],
    commands: [],
  },
  {
    rule: "a settled paused resume is not resumed again by the next swap",
    events: [
      ...firstLoad,
      { type: "urlArrived", url: B, now: 1000 },
      { type: "swapped", url: B, now: 1000, playback: paused(42) },
      { type: "metadata", currentTime: 0 },
      { type: "settled", via: "seeked" },
      { type: "urlArrived", url: C, now: afterInterval },
      { type: "swapped", url: C, now: afterInterval, playback: paused(60) },
      { type: "metadata", currentTime: 0 },
    ],
    commands: [{ type: "seek", time: 60 }],
  },
  // Stop
  {
    rule: "stop releases the frame and tears the element down",
    events: [...refreshed, { type: "stop" }],
    commands: [{ type: "releaseFrame" }, { type: "teardown" }],
  },
  {
    rule: "a URL that arrives after stop is ignored",
    events: [...settledOnB, { type: "stop" }, { type: "urlArrived", url: C, now: afterInterval }],
    commands: [],
  },
  {
    rule: "a waiting swap that fires after stop loads nothing",
    events: [
      ...settledOnB,
      { type: "urlArrived", url: C, now: 2000 },
      { type: "stop" },
      { type: "swapped", url: C, now: afterInterval, playback: playing(35) },
    ],
    commands: [],
  },
  {
    rule: "a fault after stop only releases the frame",
    events: [
      ...settledOnB,
      { type: "stop" },
      { type: "fault", currentTime: 40, leaseEnabled: true },
    ],
    commands: [{ type: "releaseFrame" }],
  },
];

describe("nextLeasedSource", () => {
  it.each(table)("$rule", ({ events, commands }) => {
    expect(commandsAfter(events)).toEqual(commands);
  });
});

describe("nextLeasedSource, resuming a saved position", () => {
  function run(events: readonly LeasedSourceEvent[]) {
    let source = initialResumingSource;
    let commands: readonly LeasedSourceCommand[] = [];
    for (const event of events) {
      ({ source, commands } = nextLeasedSource(source, event));
    }
    return { source, commands };
  }

  const urlFirst: LeasedSourceEvent[] = [{ type: "urlArrived", url: A, now: 0 }];
  const resumedLoad: LeasedSourceEvent[] = [
    ...urlFirst,
    { type: "resumeRead", time: 120 },
    { type: "swapped", url: A, now: 0, playback: null },
  ];

  it("keeps the first URL waiting until the position is read", () => {
    const { source, commands } = run(urlFirst);
    expect(commands).toEqual([]);
    expect(source.waitingUrl).toBe(A);
  });

  it("loads the waiting URL when the position arrives second, and seeks to it", () => {
    expect(run([...urlFirst, { type: "resumeRead", time: 120 }]).commands).toEqual([
      { type: "swapNow", url: A },
    ]);
    expect(run(resumedLoad).commands).toEqual([{ type: "load", url: A, autoplay: true }]);
    expect(run([...resumedLoad, { type: "metadata", currentTime: 0 }]).commands).toEqual([
      { type: "seek", time: 120 },
    ]);
  });

  it("loads the URL the moment it arrives when the position was read first", () => {
    expect(
      run([{ type: "resumeRead", time: 120 }, { type: "urlArrived", url: A, now: 0 }]).commands
    ).toEqual([{ type: "swapNow", url: A }]);
  });

  it("starts from the beginning when nothing was saved", () => {
    const events: LeasedSourceEvent[] = [
      ...urlFirst,
      { type: "resumeRead", time: null },
      { type: "swapped", url: A, now: 0, playback: null },
      { type: "metadata", currentTime: 0 },
    ];
    expect(run(events).commands).toEqual([]);
  });

  it("does not load on a recovery or a fault before the position is known", () => {
    expect(run([...urlFirst, { type: "recoverRequested" }]).commands).toEqual([]);
    expect(
      run([...urlFirst, { type: "fault", currentTime: 0, leaseEnabled: true }]).commands
    ).toEqual([{ type: "releaseFrame" }]);
  });

  it("lets stop win over a late position", () => {
    const { source, commands } = run([
      ...urlFirst,
      { type: "stop" },
      { type: "resumeRead", time: 120 },
    ]);
    expect(commands).toEqual([]);
    expect(source.waitingUrl).toBeNull();
  });

  it("ignores a second position", () => {
    expect(
      run([...resumedLoad, { type: "resumeRead", time: 5 }, { type: "metadata", currentTime: 0 }])
        .commands
    ).toEqual([{ type: "seek", time: 120 }]);
  });

  it("keeps the resume point when a URL refreshes before the load settles", () => {
    const events: LeasedSourceEvent[] = [
      ...resumedLoad,
      { type: "urlArrived", url: B, now: 1000 },
      { type: "swapped", url: B, now: 1000, playback: { time: 0, paused: true } },
      { type: "metadata", currentTime: 0 },
    ];
    expect(run(events).commands).toEqual([{ type: "seek", time: 120 }]);
  });

  it("keeps the live position when a URL refreshes after the load settles", () => {
    const events: LeasedSourceEvent[] = [
      ...resumedLoad,
      { type: "metadata", currentTime: 120 },
      { type: "settled", via: "canPlay" },
      { type: "urlArrived", url: B, now: 1000 },
      { type: "swapped", url: B, now: 1000, playback: playing(187) },
      { type: "metadata", currentTime: 0 },
    ];
    expect(run(events).commands).toEqual([{ type: "seek", time: 187 }]);
  });
});
