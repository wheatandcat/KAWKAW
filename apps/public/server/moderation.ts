import OpenAI from "openai";

let client: OpenAI | undefined;

// キー未設定だとコンストラクタが例外を投げるため、ビルド時に評価されないよう初回利用時に生成する
function getClient(): OpenAI {
  client ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  return client;
}

export async function moderateText(text: string): Promise<{ flagged: boolean }> {
  try {
    const response = await getClient().moderations.create({
      model: "omni-moderation-latest",
      input: text,
    });
    return { flagged: response.results[0].flagged };
  } catch (error) {
    // API障害時はフェイルオープン（投稿を通す）
    console.error("Moderation API error:", error);
    return { flagged: false };
  }
}
