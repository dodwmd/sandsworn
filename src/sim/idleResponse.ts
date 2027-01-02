import type { IdleResponseRules } from "../data/rules";
import type { CombatTable } from "./combatTable";
import { EntityKind } from "./defs";
import { ONE, THOUSANDTHS_PER_TILE, toInt } from "./fixed";
import { isGroundBody, type GroundView } from "./fliers";
import { FoeSearch, type SeenBy } from "./foeSearch";
import { assignDistinctGoals } from "./goals";
import { GuardPosts } from "./guardPosts";
import { Order } from "./orderState";
import { issueMove, resetOrder } from "./orders";
import type { Sim } from "./tick";
import type { World } from "./world";

function isIdleWalker(world: World, ground: GroundView, id: number): boolean {
  const { store } = world;
  return (
    store.kind[id] === EntityKind.unit &&
    store.owner[id] >= 0 &&
    !world.players[store.owner[id]].isAI &&
    store.order[id] === Order.Idle &&
    world.orderQueue.lengthOf(id) === 0 &&
    isGroundBody(store, ground.isFlier, id)
  );
}

interface ResponseSetup {
  readonly table: CombatTable;
  readonly ground: GroundView;
  readonly posts: GuardPosts;
  readonly rules: IdleResponseRules;
  readonly isSeenBy: SeenBy;
}

class IdleResponsePass {
  private readonly range: number;
  private readonly search: FoeSearch;
  private readonly ground: GroundView;
  private readonly posts: GuardPosts;

  constructor(
    private readonly world: World,
    private readonly walkers: readonly number[],
    setup: ResponseSetup,
  ) {
    ({ ground: this.ground, posts: this.posts } = setup);
    this.range = Math.floor((setup.rules.range * ONE) / THOUSANDTHS_PER_TILE);
    this.search = new FoeSearch(world, setup.table, setup.isSeenBy);
  }

  run(): void {
    const responders = new Map<number, number[]>();
    for (const id of this.walkers) {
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
  const isSeenBy: SeenBy = (seat, x, y) => sim.fog?.isVisible(seat, x, y) ?? true;
  sim.handlers.push((_world, _player, command) => {
    if (command.type === "stop") posts.forget(command.unitIds);
    return null;
  });
  sim.systems.push((world: World) => {
    if (world.tick % rules.scanTicks !== 0) return;
    posts.dropOverridden(world.store);
    const walkers = [...world.store.alive()].filter((id) => isIdleWalker(world, ground, id));
    if (walkers.length === 0) return;
    new IdleResponsePass(world, walkers, { table, ground, posts, rules, isSeenBy }).run();
  });
}
