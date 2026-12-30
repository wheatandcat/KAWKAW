import type { Page } from "@playwright/test";
import { products } from "../../apps/public/lib/products";
import { expect, test } from "./fixtures";

const product = products.find((p) => !p.disabled)!;

type Target = {
  path: string;
  check: (page: Page) => Promise<void>;
};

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
  {
    path: "/timesale",
    check: async (page) => {
      await heading("タイムセール")(page);
      await expect(page.getByTestId("countdown-timer").first()).toBeVisible();
    },
  },
  {
    path: "/deals",
    check: async (page) => {
      await heading("本日のお得情報")(page);
      await expect(page.getByTestId("section-spotlight")).toBeVisible();
    },
  },
  {
    path: "/new-arrivals",
    check: async (page) => {
      await heading("新着アイテム")(page);
      await expect(page.getByTestId("section-today")).toBeVisible();
    },
  },
  { path: "/maker", check: heading("カウカウメーカー") },
  { path: "/about", check: heading("🛒 カウカウへようこそ！") },
];

for (const { path, check } of targets) {
  test(`${path} が表示できる`, async ({ page, browserErrors }) => {
    if (["/timesale", "/deals", "/new-arrivals"].includes(path)) {
      await page.clock.setFixedTime(new Date("2020-06-15T03:45:00Z"));
    }
    const response = await page.goto(path);
    expect(response?.status(), `${path} の HTTP ステータス`).toBe(200);
    await check(page);
    await page.waitForLoadState("networkidle");
    expect(browserErrors, "ブラウザでエラーが発生している").toEqual([]);
  });
}

test("カートと注文履歴が再読み込み後も保持される", async ({
  page,
  browserErrors,
}) => {
  await page.goto(`/product/${product.id}`);
  await page.getByTestId("button-add-to-cart-detail").click();
  await expect(page.getByTestId("badge-cart-count")).toHaveText("1");

  await page.getByTestId("link-cart").click();
  await expect(page).toHaveURL(/\/cart$/);
  await page.reload();
  await expect(page.getByTestId("badge-cart-count")).toHaveText("1");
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
  await page.reload();
  await expect(page.getByTestId(`card-order-${orderId}`)).toContainText(
    product.name,
  );

  expect(browserErrors, "ブラウザでエラーが発生している").toEqual([]);
});
