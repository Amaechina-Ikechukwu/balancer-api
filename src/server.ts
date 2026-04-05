import { createApp } from "./app";
import { env } from "./config/env";
import { startInsightEmailScheduler } from "./services/insightEmailScheduler";

const app = createApp();

startInsightEmailScheduler();

app.listen(env.port, () => {
  console.log(`Server listening on port ${env.port}`);
});
