import { root } from "./repository.mjs";
import { verifySourceCandidate } from "./source-candidate.mjs";

const [, , directory = root, commit] = process.argv;
await verifySourceCandidate(directory, { commit });
console.log("The source candidate files passed verification.");
