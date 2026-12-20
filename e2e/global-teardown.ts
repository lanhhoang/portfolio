import { closeSharedD1 } from "./fixtures";

export default async function globalTeardown(): Promise<void> {
  await closeSharedD1();
}
