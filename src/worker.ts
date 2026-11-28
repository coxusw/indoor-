import { generate, type State, type Game } from "./engine";
self.onmessage = async (
  event: MessageEvent<{ state: State; game: Game; seed: number }>,
) => {
  try {
    const { state, game, seed } = event.data;
    const plan = generate(state, game, seed);
    self.postMessage({ plan });
  } catch (error) {
    self.postMessage({ error: (error as Error).message });
  }
};
