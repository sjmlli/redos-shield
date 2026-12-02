export interface WorkerRequest {
  pattern: string;
  input: string;
}

export interface WorkerResponse {
  matched: boolean;
  executionTimeMs: number;
  error?: string;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { pattern, input } = event.data;
  try {
    const regex = new RegExp(pattern);
    const start = performance.now();
    const matched = regex.test(input);
    const end = performance.now();

    const response: WorkerResponse = {
      matched,
      executionTimeMs: end - start,
    };
    self.postMessage(response);
  } catch (err) {
    const response: WorkerResponse = {
      matched: false,
      executionTimeMs: 0,
      error: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(response);
  }
};
