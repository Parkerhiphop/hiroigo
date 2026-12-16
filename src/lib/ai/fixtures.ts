import type { SuggestedCard, TranslateResponse } from "./schema.ts";

export type AnalyzeFixtureKind = "words" | "sentence" | "passage" | "interview" | "mixed";

export type AnalyzeFixture = {
  id: string;
  kind: AnalyzeFixtureKind;
  title: string;
  input: string;
};

export const ANALYZE_FIXTURES: readonly AnalyzeFixture[] = [
  {
    id: "words-core",
    kind: "words",
    title: "N2 word list",
    input: "配慮、せっかく、むしろ、あらかじめ",
  },
  {
    id: "words-n1",
    kind: "words",
    title: "N1-leaning word list",
    input: "妥協、踏まえる、憂鬱、曖昧、契機",
  },
  {
    id: "words-loan",
    kind: "words",
    title: "Katakana loanwords",
    input: "フィードバック、スケジュール、モチベーション",
  },
  {
    id: "grammar-wake",
    kind: "sentence",
    title: "わけにもいかない in a sentence",
    input: "今さら断るわけにもいかない。",
  },
  {
    id: "sentence-double-past",
    kind: "sentence",
    title: "ましたでした",
    input: "私は昨日、映画を見ましたでした。",
  },
  {
    id: "sentence-particle",
    kind: "sentence",
    title: "Wrong particle on 会う",
    input: "私は友達が会いました。",
  },
  {
    id: "sentence-transitive",
    kind: "sentence",
    title: "開ける where 開く is needed",
    input: "風でドアが開けました。",
  },
  {
    id: "sentence-humble",
    kind: "sentence",
    title: "謙譲語 used for a teacher",
    input: "先生が申しました。明日の課題はレポートです。",
  },
  {
    id: "sentence-register-mix",
    kind: "sentence",
    title: "Casual request inside ください",
    input: "資料を送っといてください。",
  },
  {
    id: "interview-clean",
    kind: "interview",
    title: "Clean 就活 answer",
    input:
      "御社の理念に共感し、私の強みである粘り強さを活かして貢献したいと考えております。",
  },
  {
    id: "interview-boku",
    kind: "interview",
    title: "僕 in a 就活 sentence",
    input: "僕は貴社で頑張りたいと思います。よろしくお願いします。",
  },
  {
    id: "interview-shortcoming",
    kind: "interview",
    title: "短所 answer with こと",
    input: "私の短所は完璧主義のことです。でも、それは長所でもあると思います。",
  },
  {
    id: "passage-friends",
    kind: "passage",
    title: "Short diary passage",
    input:
      "昨日、久しぶりに高校の友達と渋谷で会った。最初は少し緊張したけど、話しているうちに昔の調子に戻った。来月もまた会う約束をした。",
  },
  {
    id: "mixed-ui",
    kind: "mixed",
    title: "English loanwords in a product sentence",
    input:
      "このアプリのUIはシンプルだけど、オンボーディングが分かりにくい。ユーザーが最初のステップで離脱している。",
  },
  {
    id: "mixed-zh",
    kind: "mixed",
    title: "Chinese question around a Japanese sentence",
    input: "這個句子「今日はいい天気ですね」是在打招呼嗎？還是真的在說天氣？",
  },
  {
    id: "casual-complaint",
    kind: "sentence",
    title: "タメ口 complaint",
    input: "マジでそれ無理だわ。明日までに終わらせるのはちょっときつい。",
  },
  {
    id: "polite-request",
    kind: "sentence",
    title: "丁寧な依頼",
    input: "お手数ですが、ご確認いただけますでしょうか。",
  },
  {
    id: "conjugation-causative",
    kind: "sentence",
    title: "使役受身 then a plain past",
    input: "子供の頃、毎日野菜を食べさせられた。今は自分から食べるようになった。",
  },
  {
    id: "email-thanks",
    kind: "interview",
    title: "Interview thank-you with a loanword",
    input:
      "先日はお忙しいところ、面接の機会をいただきありがとうございました。御社のプロダクトのロードマップに強く興味があります。ぜひ一度お話できれば幸いです。",
  },
  {
    id: "mixed-sprint",
    kind: "mixed",
    title: "English workplace words plus a grammar limit",
    input:
      "このfeatureはmustだけど、今スプリントでやり切るのは難しいです。来週のレビューまでにプロトタイプを見せることはできます。",
  },
];

type TranslationFixture = {
  input: string;
  response: TranslateResponse;
};

function translationCard(
  fields: Pick<SuggestedCard, "type" | "meaningZh" | "translation"> &
    Partial<SuggestedCard>,
): SuggestedCard {
  return {
    lemma: "",
    reading: "",
    pattern: "",
    text: "",
    notes: "",
    tags: [],
    snippet: "",
    contextNote: "",
    ...fields,
  };
}

const confirmation = "確認していただけますか。";
const death = "彼は亡くなりました。";
const slang = "あの人、ほんと面倒くさい。";
const tired = "今日は疲れましたか。";

const plainTranslation: TranslationFixture = {
  input: "可以幫我確認一下嗎",
  response: {
    interpretations: [
      {
        best: {
          register: "丁寧語",
          ja: confirmation,
          whyZh: "客氣地請對方確認，適合同事之間或一般工作往來。",
        },
        variants: [
          {
            register: "タメ口",
            ja: "ちょっと確認してくれる？",
            noteZh: "適合請朋友或熟悉的同事幫忙確認。",
          },
          {
            register: "敬語",
            ja: "ご確認いただけますでしょうか。",
            noteZh: "適合寫信給客戶，語氣更委婉。",
          },
        ],
      },
    ],
    suggestedCards: [
      translationCard({
        type: "vocab",
        lemma: "確認",
        reading: "かくにん",
        meaningZh: "確認、核對",
        translation: confirmation,
      }),
      translationCard({
        type: "grammar",
        pattern: "〜ていただけますか",
        meaningZh: "可以請您……嗎？",
        translation: confirmation,
      }),
      translationCard({
        type: "sentence",
        text: confirmation,
        meaningZh: "可以幫我確認一下嗎？",
        translation: confirmation,
      }),
    ],
  },
};

const translations: TranslationFixture[] = [
  plainTranslation,
  {
    input: "他走了",
    response: {
      interpretations: [
        {
          meaningZh: "他離開了",
          best: {
            register: "丁寧語",
            ja: "彼は帰りました。",
            whyZh: "如果他已經回去了，這樣說自然又客氣。",
          },
          variants: [
            {
              register: "タメ口",
              ja: "もう帰ったよ。",
              noteZh: "適合跟熟人說他已經回去了。",
            },
            {
              register: "敬語",
              ja: "もうお帰りになりました。",
              noteZh: "適合向對方說明你尊敬的人已經離開。",
            },
          ],
        },
        {
          meaningZh: "他過世了",
          best: {
            register: "丁寧語",
            ja: death,
            whyZh: "禮貌地告知對方死訊，語氣平實。",
          },
          variants: [
            {
              register: "タメ口",
              ja: "亡くなったよ。",
              noteZh: "跟熟人說起這件事時，可以用這個說法。",
            },
            {
              register: "敬語",
              ja: "お亡くなりになりました。",
              noteZh: "適合在正式場合轉達死訊。",
            },
          ],
        },
      ],
      suggestedCards: [
        translationCard({
          type: "vocab",
          lemma: "亡くなる",
          reading: "なくなる",
          meaningZh: "過世",
          translation: death,
        }),
        translationCard({
          type: "grammar",
          pattern: "お〜になる",
          meaningZh: "尊敬語的常見句型",
          translation: death,
        }),
      ],
    },
  },
  {
    input: "他很機車",
    response: {
      noteZh:
        "「機車」在這裡是指很煩、很難搞。日文沒有完全對應的詞，可以用面倒くさい說對方難應付，或用嫌な感じ表達對方給人的感覺很差。",
      interpretations: [
        {
          best: {
            register: "タメ口",
            ja: slang,
            whyZh: "跟朋友抱怨某人很難應付時，這句很自然。",
          },
          variants: [
            {
              register: "丁寧語",
              ja: "あの人はちょっと面倒な人ですね。",
              noteZh: "用在還不太熟的對象面前，語氣稍微收斂。",
            },
            {
              register: "敬語",
              ja: "あの方への対応には、少し気を遣います。",
              noteZh: "正式場合可以說和對方打交道需要多留意，語氣比較委婉。",
            },
          ],
        },
      ],
      suggestedCards: [
        translationCard({
          type: "vocab",
          lemma: "面倒くさい",
          reading: "めんどうくさい",
          meaningZh: "麻煩、難應付",
          translation: slang,
        }),
        translationCard({
          type: "sentence",
          text: slang,
          meaningZh: "那個人真的很難搞。",
          translation: slang,
        }),
      ],
    },
  },
  {
    input: "你今天很累嗎",
    response: {
      interpretations: [
        {
          best: {
            register: "丁寧語",
            ja: tired,
            whyZh: "客氣地關心對方今天累不累，適合一般交談。",
          },
          variants: [
            {
              register: "タメ口",
              ja: "今日、疲れた？",
              noteZh: "跟朋友或家人聊天時，這樣問比較自然。",
            },
            {
              register: "敬語",
              ja: "本日はお疲れでしょうか。",
              noteZh: "用詞較正式，適合需要顧及禮貌的場合。",
            },
          ],
        },
      ],
      suggestedCards: [
        translationCard({
          type: "vocab",
          lemma: "疲れる",
          reading: "つかれる",
          meaningZh: "覺得累",
          translation: tired,
        }),
        translationCard({
          type: "sentence",
          text: tired,
          meaningZh: "你今天很累嗎？",
          translation: tired,
        }),
      ],
    },
  },
];

export function fakeTranslation(input: string): TranslateResponse {
  const { response } =
    translations.find((fixture) => fixture.input === input) ?? plainTranslation;
  return {
    ...response,
    suggestedCards: response.suggestedCards.map((card) => ({ ...card, snippet: input })),
  };
}
