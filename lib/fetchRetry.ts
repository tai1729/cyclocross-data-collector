/** 再試行しても結果が変わらない応答（404 など）。 */
export class NonRetryableHttpError extends Error {}

/** 失敗のたびに待つ時間。短い通信断やDNSの不調が収まるまで、合計で約3分待つ。 */
export const FETCH_RETRY_DELAYS_MS: readonly number[] = [5_000, 15_000, 45_000, 120_000];

export interface FetchRetryOptions {
  /** ログに出す取得対象の名前 */
  label: string;
  fetchImpl?: typeof fetch;
  sleep?: (delayMs: number) => Promise<void>;
  warn?: (message: string) => void;
}

/** 通信エラー・HTTP 429・5xx のときだけ、間隔を空けて再試行する。 */
export async function fetchTextWithRetry(
  url: string,
  init: RequestInit,
  {
    label,
    fetchImpl = fetch,
    sleep = (delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs)),
    warn = (message) => console.warn(message),
  }: FetchRetryOptions,
): Promise<{ html: string; url: string }> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const res = await fetchImpl(url, init);
      if (!res.ok) {
        const message = `${label} fetch failed: ${url} (HTTP ${res.status})`;
        if (res.status !== 429 && res.status < 500) throw new NonRetryableHttpError(message);
        throw new Error(message);
      }
      return { html: await res.text(), url: res.url };
    } catch (error) {
      const delayMs = FETCH_RETRY_DELAYS_MS[attempt];
      if (error instanceof NonRetryableHttpError || delayMs === undefined) throw error;
      const message = error instanceof Error ? error.message : String(error);
      warn(
        `[WARN] ${label}の取得に失敗しました (${attempt + 1}/${FETCH_RETRY_DELAYS_MS.length + 1}回目): ${message}。${delayMs / 1_000}秒後に再試行します。`,
      );
      await sleep(delayMs);
    }
  }
}
