declare module 'node-cron' {
  export function schedule(expression: string, fn: () => void): unknown;
}
