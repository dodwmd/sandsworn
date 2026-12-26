export class FakeWebSocket extends EventTarget {
  static readonly opened: FakeWebSocket[] = [];
  readonly sent: string[] = [];

  constructor(readonly url: string) {
    super();
    FakeWebSocket.opened.push(this);
    queueMicrotask(() => {
      this.dispatchEvent(new Event("open"));
    });
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.dispatchEvent(new Event("close"));
  }

  fail(): void {
    this.dispatchEvent(new Event("error"));
  }
}
