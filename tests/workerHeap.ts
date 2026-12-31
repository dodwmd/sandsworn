export const TEST_WORKER_HEAP_MB = 1024;

export const TEST_WORKER_EXEC_ARGV = [`--max-old-space-size=${String(TEST_WORKER_HEAP_MB)}`];
