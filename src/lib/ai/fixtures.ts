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
