import { writeFile } from "node:fs/promises";
import { renderNativeHarness } from "../tests/integration/native-inputs.mjs";

const [, , destination] = process.argv;
await writeFile(destination, await renderNativeHarness());
