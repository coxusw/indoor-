import { generate, type State, type Game } from "./engine";
self.onmessage = (
  event: MessageEvent<{ state: State; game: Game; seed: number }>,
) => {
  try {
    const { state, game, seed } = event.data;
    self.postMessage({ plan: generate(state, game, seed) });
  } catch (error) {
    self.postMessage({ error: (error as Error).message });
  }
};
