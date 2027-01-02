import { Order } from "./orderState";
import type { EntityStore } from "./entities";

interface Post {
  readonly gen: number;
  readonly x: number;
  readonly y: number;
  readonly destX: number;
  readonly destY: number;
}

export class GuardPosts {
  private readonly posts = new Map<number, Post>();

  get(id: number): Post | undefined {
    return this.posts.get(id);
  }

  record(store: EntityStore, id: number, at: { x: number; y: number }): void {
    const kept = this.posts.get(id);
    const { x, y } = kept ?? at;
    this.posts.set(id, {
      gen: store.gen[id],
      x,
      y,
      destX: store.destX[id],
      destY: store.destY[id],
    });
  }

  forget(ids: readonly number[]): void {
    for (const id of ids) this.posts.delete(id);
  }

  clear(id: number): void {
    this.posts.delete(id);
  }

  dropOverridden(store: EntityStore): void {
    for (const [id, post] of this.posts) {
      if (!this.stillOurs(store, id, post)) this.posts.delete(id);
    }
  }

  private stillOurs(store: EntityStore, id: number, post: Post): boolean {
    if (!store.isAlive(id) || store.gen[id] !== post.gen) return false;
    if (store.order[id] === Order.Idle) return true;
    return (
      store.order[id] === Order.AttackMove &&
      store.destX[id] === post.destX &&
      store.destY[id] === post.destY
    );
  }
}
