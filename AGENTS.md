# AGENTS.md

This file provides guidance to AI coding agents working in this repository.

## プロジェクト概要

カウカウ (KawKaw) は買い物衝動を抑制するための架空の日本語ECサイトシミュレーション。実際の決済は発生しない。

## モノレポ構成 (npm workspaces)

```
apps/public/        # ユーザー向け Next.js アプリ
apps/admin/         # 管理画面 (アプリ内のパスワード認証)
packages/database/  # 共通 Drizzle ORM + スキーマ (@kawkaw/database)
```

## コマンド

```bash
# ルートから実行
npm run dev          # apps/public の開発サーバー起動 (port 3001)
npm run dev:admin    # apps/admin の開発サーバー起動 (port 3002)
npm run build        # public と admin の両方をビルド
npm run build:public # apps/public のプロダクションビルド
npm run build:admin  # apps/admin のプロダクションビルド
npm run check        # public と admin の TypeScript 型チェック
npm run test:smoke   # apps/public のスモークテスト (Playwright)
npm run db:push      # DBスキーマを PostgreSQL に反映

# apps/public 内で実行
npm run dev          # next dev --port 3001
npm run build        # next build
npm run start        # next start
npm run check        # TypeScript 型チェック

# apps/admin 内で実行
npm run dev          # next dev --port 3002
npm run build        # next build
npm run check        # TypeScript 型チェック

# packages/database 内で実行
npm run db:push      # drizzle-kit push
```

lint・ユニットテストのコマンドは未定義。

## CI とスモークテスト

- `.github/workflows/ci.yml` (`ci`): 型チェックと `npm run build`。秘密情報は使わない。
- `.github/workflows/preview.yml` (`smoke-preview`): PR の head SHA に対応する Vercel Preview (`Preview – kawkaw`) を待ち、その URL にスモークテストを実行する。Preview がなければ失敗する。
- `npm run test:smoke` は `BASE_URL` の URL を対象にする。未指定ならビルド済みの `apps/public` をローカルで起動する (`DATABASE_URL` が必要。初回は `npx playwright install chromium`)。
- スモークテストからレビューを投稿しない (`POST /api/reviews` は DB に書き込み、OpenAI も呼ぶ)。
- Preview の Deployment Protection は、Actions のシークレット `VERCEL_AUTOMATION_BYPASS_SECRET` で通過する。公開リポジトリの artifact に漏れるため、このシークレットを使う実行では trace を残さない。

## 定期商品追加

手順の正本は `.agents/skills/add-products/SKILL.md`。週次ジョブが使う旧パス `.claude/skills/add-products/SKILL.md` からも同じファイルを読める。

## アーキテクチャ

### ディレクトリ構成

```
apps/public/
  app/                          # Next.js App Router
    api/reviews/route.ts        # POST /api/reviews
    api/reviews/[productId]/    # GET /api/reviews/:productId
    api/revalidate/reviews/[productId]/ # POST /api/revalidate/reviews/:productId
    api/og/[productId]/         # GET /api/og/:productId (OG画像生成)
    product/[id]/               # 商品詳細ページ
    cart/, orders/, ranking/, timesale/, deals/, new-arrivals/
  components/                   # React コンポーネント
  hooks/                        # カスタムフック
  lib/
    cart-context.tsx            # CartProvider + useCartContext
    store.ts                    # useCart + useOrders (localStorage)
    products.ts                 # 商品データと商品ID別アイコン対応表 (ハードコード)
    icon-registry.ts            # Lucide アイコンの登録と名前変換
  server/                       # サーバーサイドユーティリティ (DB系を除く)
    og-image.ts                 # OG画像生成 (satori + resvg)
    moderation.ts               # テキストモデレーション (OpenAI)
    lucide-svg-data.ts
    product-data.ts
  next.config.ts
  package.json
  vercel.json

apps/admin/
  app/
    api/reviews/route.ts        # GET /api/reviews (全件取得・search対応)
    api/reviews/[id]/route.ts   # DELETE /api/reviews/:id
    reviews/page.tsx            # レビュー管理画面 (一覧・検索・削除)
    login/, ng-words/, scan/    # ログイン、NGワード管理、レビューのスキャン
  components/
    providers.tsx               # TanStack Query のみ (CartProvider なし)
    ui/                         # shadcn/ui (button, input, badge, alert-dialog)
  lib/utils.ts
  next.config.ts
  package.json
  vercel.json

packages/database/              # 共通パッケージ (name: @kawkaw/database)
  src/
    schema.ts                   # Drizzle スキーマ定義
    db.ts                       # DB接続 (pg.Pool + drizzle)
    storage.ts                  # IStorage インターフェース + DatabaseStorage
    index.ts                    # 全エクスポート
  drizzle.config.ts
```

パスエイリアス: `@/*` → 各 app 起点 (`apps/public/` または `apps/admin/`)

### データフロー

- **商品データ**: `apps/public/lib/products.ts` の `products` 配列が正本。商品データの取得に API は使わない。
- **カート・注文**: localStorage で永続化。サーバー通信なし。`useCart` / `useOrders` フックで管理。
- **レビュー**: PostgreSQL (Drizzle ORM) に保存。取得は `GET /api/reviews/:productId`、投稿は `POST /api/reviews`。
- **OG画像**: `/api/og/:productId` で satori + resvg により動的生成 (1200×630px、1時間インメモリキャッシュ)。

### DB パッケージの使用方法

```ts
import { storage, insertReviewSchema } from "@kawkaw/database";
```

`@kawkaw/database` は npm workspaces により `node_modules/@kawkaw/database` に symlink される。

### Storage パターン

`packages/database/src/storage.ts` の `IStorage` インターフェースで抽象化し、`DatabaseStorage` (Drizzle + PostgreSQL) を実装。`export const storage = new DatabaseStorage()` として singleton でエクスポート。

## デプロイ構成 (Vercel + Neon)

- **ホスティング**: Vercel (apps/public・apps/admin それぞれ別プロジェクト)
- **DB**: Neon PostgreSQL
- **Vercel 設定**: apps/public → Root Directory = `apps/public` / apps/admin → Root Directory = `apps/admin`
- **admin 認証**: `POST /api/auth` で `ADMIN_PASSWORD` を検証し、管理画面のミドルウェアがセッション Cookie を確認する。
- **ルーティング** (Next.js App Router):
  - `GET /api/reviews/:productId` → `app/api/reviews/[productId]/route.ts`
  - `POST /api/reviews` → `app/api/reviews/route.ts`
  - `GET /api/og/:productId` → `app/api/og/[productId]/route.ts` (Node.js runtime)

## 環境変数

| 変数             | 説明                                                  |
| ---------------- | ----------------------------------------------------- |
| `DATABASE_URL`   | PostgreSQL 接続文字列 (必須)。Neon の接続文字列を設定 |
| `OPENAI_API_KEY` | レビュー投稿時のテキストモデレーション用              |
| `ADMIN_PASSWORD` | 管理画面のログイン用 (`apps/admin`)                  |
| `PUBLIC_APP_URL` | 管理画面からレビューキャッシュを無効化する際の公開アプリ URL (`apps/admin`) |
| `REVALIDATE_SECRET` | レビューキャッシュ無効化 API の共有シークレット (`apps/admin` と `apps/public`) |

## 技術スタック

- **フレームワーク**: Next.js 15 (App Router)
- **スタイル**: React 18, TypeScript, Tailwind CSS v3, shadcn/ui (new-york)
- **状態管理**: TanStack Query + CartContext (localStorage)
- **DB**: PostgreSQL + Drizzle ORM (Neon)
- **OG画像**: satori + @resvg/resvg-js (`export const runtime = "nodejs"` 必須)
- **モノレポ**: npm workspaces
