import "reflect-metadata";
import "dotenv/config";
import { createApplication } from "./application";

async function bootstrap() {
  const app = await createApplication();
  await app.listen(Number(process.env.PORT) || 4000);
}

void bootstrap();
