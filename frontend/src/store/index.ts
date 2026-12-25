/* Client-side state store.

At bootstrap this is a thin observable store. As features are implemented
(authentication, lobby, game, leaderboard), each domain gets its own slice
here or in a dedicated state library.
*/

type Listener = () => void;

export class Store<S> {
  private state: S;
  private listeners: Set<Listener> = new Set();

  constructor(initialState: S) {
    this.state = initialState;
  }

  getState(): S {
    return this.state;
  }

  setState(partial: Partial<S> | ((prev: S) => Partial<S>)): void {
    const change =
      typeof partial === "function" ? partial(this.state) : partial;
    this.state = { ...this.state, ...change };
    this.listeners.forEach((l) => l());
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
