import { parentPort, workerData } from "worker_threads";
import { runHeadlessMatch, type MatchConfig, type SingleMatchMetrics } from "./matchEngine";

interface WorkerPayload {
  configs: MatchConfig[];
  maxMemoryMb: number;
}

const payload = workerData as WorkerPayload;
const results: SingleMatchMetrics[] = [];
let abortedForMemory = false;

for (let i = 0; i < payload.configs.length; i++) {
  if ((i & 15) === 0 && payload.maxMemoryMb > 0) {
    const rssMb = process.memoryUsage().rss / (1024 * 1024);
    if (rssMb > payload.maxMemoryMb) {
      abortedForMemory = true;
      break;
    }
  }
  results.push(runHeadlessMatch(payload.configs[i]));
}

parentPort?.postMessage({
  results,
  abortedForMemory,
  memoryRssMb: process.memoryUsage().rss / (1024 * 1024),
  heapUsedMb: process.memoryUsage().heapUsed / (1024 * 1024),
});
