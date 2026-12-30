import { test as base, expect } from "@playwright/test";

const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;

type Fixtures = {
  /** 未捕捉の例外と、自オリジンの console.error。各テストの最後に空であることを確認する */
  browserErrors: string[];
};

export const test = base.extend<Fixtures>({
  context: async ({ context, baseURL }, use) => {
    const origin = new URL(baseURL!).origin;

    // Vercel の Deployment Protection を通過する Cookie を受け取る。
    // 全リクエストにヘッダーを付けると外部オリジンにもシークレットが送られるため、Cookie を使う
    const response = await context.request
      .get(origin, {
        headers: bypassSecret
          ? {
              "x-vercel-protection-bypass": bypassSecret,
              "x-vercel-set-bypass-cookie": "true",
            }
          : {},
        maxRedirects: 0,
      })
      // Playwright のエラーには送信ヘッダーが含まれるので、そのまま投げない
      .catch(() => null);
    if (!response) {
      throw new Error(`${origin} に接続できませんでした`);
    }
    // ログイン画面は 200 を返すので、転送先で判定する
    const location = response.headers()["location"] ?? "";
    if (response.status() >= 400 || location.startsWith("https://vercel.com/")) {
      throw new Error(
        `${origin} を開けませんでした (HTTP ${response.status()})。Preview の保護が原因なら VERCEL_AUTOMATION_BYPASS_SECRET を確認してください`,
      );
    }

    // アクセス解析や埋め込み動画など、外部の状態に結果が左右されないようにする。
    // テストのアクセスが解析に記録されるのも防ぐ
    await context.route(
      (url) => url.protocol.startsWith("http") && url.origin !== origin,
      (route) => route.abort(),
    );

    // レビュー投稿などの書き込みがサーバーに届かないようにする
    await context.route(`${origin}/api/**`, (route) =>
      route.request().method() === "GET" ? route.fallback() : route.abort(),
    );

    await use(context);
  },

  browserErrors: async ({ page, baseURL }, use) => {
    const origin = new URL(baseURL!).origin;
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      // 外部オリジンのエラー (上の遮断によるものを含む) は対象外
      const url = message.location().url;
      if (url && new URL(url, origin).origin !== origin) return;
      errors.push(`console.error: ${message.text()} (${url})`);
    });
    await use(errors);
  },
});

export { expect };
