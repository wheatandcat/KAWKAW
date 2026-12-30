import type { Page } from "@playwright/test";
import { products } from "../../apps/public/lib/products";
import { expect, test } from "./fixtures";

const product = products.find((p) => !p.disabled)!;

type Target = {
  path: string;
  check: (page: Page) => Promise<void>;
  /** 静的生成だが表示内容が現在時刻で変わるページ */
  timeDependent?: boolean;
};

// 時刻で内容が変わるページは、ビルド時と表示時の時刻がずれると hydration の不一致になる。
// React が描画し直すので表示はできる。ページ側を直したらこの除外も消す
const isHydrationMismatch = (error: string) =>
  error.includes("Minified React error #418");

const heading = (name: string) => async (page: Page) => {
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
};

const targets: Target[] = [
  {
    path: "/",
    check: async (page) => {
      await heading("ようこそ、カウカウへ")(page);
      // 商品は表示のたびにシャッフルされるので、特定の商品には依存しない
      await expect(
        page.locator('[data-testid^="link-product-"]').first(),
      ).toBeVisible();
    },
  },
  {
    path: `/product/${product.id}`,
    check: async (page) => {
      await expect(page.getByTestId("text-product-title")).toHaveText(
        product.name,
      );
      // レビューの取得が終わっている (0件でもよい)
      await expect(
        page.getByTestId("reviews-list").or(page.getByTestId("text-no-reviews")),
      ).toBeVisible();
    },
  },
  { path: "/cart", check: heading("カートは空です") },
  { path: "/orders", check: heading("注文履歴がありません") },
  { path: "/ranking", check: heading("ランキング") },
  { path: "/timesale", check: heading("タイムセール"), timeDependent: true },
  { path: "/deals", check: heading("本日のお得情報"), timeDependent: true },
  { path: "/new-arrivals", check: heading("新着アイテム"), timeDependent: true },
  { path: "/maker", check: heading("カウカウメーカー") },
  { path: "/about", check: heading("🛒 カウカウへようこそ！") },
];

for (const { path, check, timeDependent } of targets) {
  test(`${path} が表示できる`, async ({ page, browserErrors }) => {
    const response = await page.goto(path);
    expect(response?.status(), `${path} の HTTP ステータス`).toBe(200);
    await check(page);
    await page.waitForLoadState("networkidle");
    const errors = timeDependent
      ? browserErrors.filter((error) => !isHydrationMismatch(error))
      : browserErrors;
    expect(errors, "ブラウザでエラーが発生している").toEqual([]);
  });
}

test("カートに追加 → 購入 → 注文履歴に表示される", async ({
  page,
  browserErrors,
}) => {
  await page.goto(`/product/${product.id}`);
  await page.getByTestId("button-add-to-cart-detail").click();
  await expect(page.getByTestId("badge-cart-count")).toHaveText("1");

  await page.getByTestId("link-cart").click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(page.getByTestId(`card-cart-item-${product.id}`)).toContainText(
    product.name,
  );
  await expect(page.getByTestId(`text-quantity-${product.id}`)).toHaveText("1");
  const total = `¥${product.price.toLocaleString("ja-JP")}`;
  await expect(page.getByTestId("text-cart-total")).toHaveText(total);

  await page.getByTestId("button-checkout").click();
  await expect(page).toHaveURL(/\/checkout-complete$/);
  await expect(page.getByTestId("text-order-complete")).toBeVisible();
  await expect(page.getByTestId("text-order-total")).toHaveText(total);
  const orderId = await page.getByTestId("text-order-id").innerText();
  await expect(page.getByTestId("badge-cart-count")).toBeHidden();

  await page.getByTestId("button-view-orders").click();
  await expect(page).toHaveURL(/\/orders$/);
  await expect(page.getByTestId(`card-order-${orderId}`)).toContainText(
    product.name,
  );

  expect(browserErrors, "ブラウザでエラーが発生している").toEqual([]);
});
