import { describe, expect, it } from "vitest";
import { everywhere, rig } from "./support/stormRig";

describe("storm hit events", () => {
  it("names each unit the storm damages, once per tick, in entity id order", () => {
    const r = rig([everywhere]);
    const first = r.unit(5, 5);
    const second = r.unit(6, 5, 100, 1);
    const events = r.run(11).filter((event) => event.type === "unitStormed");
    expect(events).toEqual([
      { type: "unitStormed", id: first, owner: 0 },
      { type: "unitStormed", id: second, owner: 1 },
    ]);
  });

  it("stays silent before the storm and for a sheltered unit", () => {
    const r = rig([everywhere], [[5, 5]]);
    r.unit(5, 5);
    const exposed = r.unit(8, 8);
    expect(r.run(9)).toEqual([]);
    const events = r.run(3).filter((event) => event.type === "unitStormed");
    expect(events.map((event) => ("id" in event ? event.id : -1))).toEqual([exposed, exposed]);
  });

  it("reports a lethal hit as unitStormed before unitDied", () => {
    const r = rig([everywhere]);
    r.unit(5, 5, 1);
    const types = r.run(11).map((event) => event.type);
    expect(types).toEqual(["unitStormed", "unitDied"]);
  });
});
