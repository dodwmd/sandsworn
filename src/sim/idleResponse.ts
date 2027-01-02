import type { IdleResponseRules } from "../data/rules";
import type { CombatTable } from "./combatTable";
import { EntityKind } from "./defs";
import { ONE, THOUSANDTHS_PER_TILE, toInt } from "./fixed";
import { isGroundBody, type GroundView } from "./fliers";
import { FoeSearch } from "./foeSearch";
import { assignDistinctGoals } from "./goals";
import { GuardPosts } from "./guardPosts";
import { Order } from "./orderState";
import { issueMove, resetOrder } from "./orders";
import type { Sim } from "./tick";
import type { World } from "./world";

function isArmedIdleWalker(
  world: World,
  table: CombatTable,
  ground: GroundView,
  id: number,
): boolean {
  const { store } = world;
  return (
    store.kind[id] === EntityKind.unit &&
    store.owner[id] >= 0 &&
    !world.players[store.owner[id]].isAI &&
    store.order[id] === Order.Idle &&
    table.cooldown[store.def[id]] > 0 &&
    isGroundBody(store, ground.isFlier, id)
  );
}

interface ResponseSetup {
  readonly table: CombatTable;
  readonly ground: GroundView;
  readonly posts: GuardPosts;
  readonly rules: IdleResponseRules;
}

class IdleResponsePass {
  private readonly range: number;
  private readonly search: FoeSearch;
  private readonly table: CombatTable;
  private readonly ground: GroundView;
  private readonly posts: GuardPosts;

  constructor(
    private readonly world: World,
    setup: ResponseSetup,
  ) {
    ({ table: this.table, ground: this.ground, posts: this.posts } = setup);
    this.range = Math.floor((setup.rules.range * ONE) / THOUSANDTHS_PER_TILE);
    this.search = new FoeSearch(world, this.table);
  }

  run(): void {
    this.posts.dropOverridden(this.world.store);
    const responders = new Map<number, number[]>();
    for (const id of this.world.store.alive()) {
      if (!isArmedIdleWalker(this.world, this.table, this.ground, id)) continue;
      const foe = this.foeFor(id);
      if (foe >= 0) responders.set(foe, [...(responders.get(foe) ?? []), id]);
      else this.goBack(id);
    }
    for (const [foe, ids] of responders) this.sendTo(foe, ids);
  }

  private foeFor(id: number): number {
    const { store } = this.world;
    const post = this.posts.get(id);
    const centre = post ?? { x: store.x[id], y: store.y[id] };
    return this.search.nearestThreat(id, centre, this.range);
  }

  private goBack(id: number): void {
    const post = this.posts.get(id);
    if (!post) return;
    this.posts.clear(id);
    issueMove(this.world, id, toInt(post.x), toInt(post.y));
  }

  private sendTo(foe: number, ids: readonly number[]): void {
    const { store } = this.world;
    const spot = { x: toInt(store.x[foe]), y: toInt(store.y[foe]) };
    const posts = new Map(ids.map((id) => [id, { x: store.x[id], y: store.y[id] }]));
    for (const id of ids) {
      resetOrder(this.world, id, Order.AttackMove);
      store.destX[id] = spot.x;
      store.destY[id] = spot.y;
    }
    assignDistinctGoals(this.world, ids, spot, this.ground.footprints);
    for (const [id, at] of posts) this.posts.record(store, id, at);
  }
}

export function installIdleResponse(
  sim: Sim,
  table: CombatTable,
  rules: IdleResponseRules,
  ground: GroundView,
): void {
  const posts = new GuardPosts();
  sim.systems.push((current: World) => {
    if (current.tick % rules.scanTicks !== 0) return;
    new IdleResponsePass(current, { table, ground, posts, rules }).run();
  });
}
