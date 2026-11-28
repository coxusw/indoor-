import { initializeScheduler, generate, type State, type Game } from "./engine";
self.onmessage = async (
  event: MessageEvent<{ state: State; game: Game; seed: number }>,
) => {
  try {
    const { state, game, seed } = event.data;
    let plan;
    try {
      plan = generate(state, game, seed);
    } catch (error) {
      if ((error as Error).message !== "Scheduler initialization required")
        throw error;
      await initializeScheduler();
      plan = generate(state, game, seed);
    }
    self.postMessage({ plan });
  } catch (error) {
    self.postMessage({ error: (error as Error).message });
  }
};
