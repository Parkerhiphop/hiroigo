import { looksLikeChinese } from "@/lib/analyze/input-mode";

/**
 * Derived from Open Chinese Convert (OpenCC), licensed under Apache-2.0.
 * https://github.com/ByVoid/OpenCC/blob/6aa8c54e100678150985a9af631359f80e31956a/data/dictionary/JPShinjitaiCharacters.txt
 * Commit: 6aa8c54e100678150985a9af631359f80e31956a
 * Modified: reversed and filtered, with Taiwan variants added.
 * See public/dictionaries/OpenCC-NOTICE.txt.
 *
 * Preserved Japanese forms: 龍、填、檜、濾、竈、凛、曾、濤、禰、穎、蘆、枡、輛、礪、暨、蔣、勻、醱.
 * Each adjacent pair is one old form followed by its Japanese form.
 */
const pairs = `乘乗亂乱亙亘亞亜佛仏來来俠侠俱倶倂併值値假仮傳伝僞偽價価儉倹兒児兔兎內内
兩両册冊冰氷凉涼减減剎刹剝剥剩剰劍剣劑剤勞労勳勲勵励勸勧區区卷巻卻却卽即
參参吳呉咒呪啞唖啟啓單単噓嘘嚙噛嚴厳囑嘱圈圏國国圍囲圓円圖図團団堯尭增増
墮堕壓圧壘塁壞壊壤壌壯壮壹壱壽寿奧奥奬奨妝粧姊姉姬姫孃嬢學学寢寝實実寫写
寬寛寶宝將将專専對対尙尚屆届屬属峯峰峽峡嶽岳巖巌巢巣帶帯廁厠廚厨廢廃廣広
廳庁强強彈弾彌弥彎弯彥彦徑径從従徵徴德徳恆恒悅悦惠恵惡悪惱悩愼慎慘惨應応
懷懐戀恋戰戦戲戯戶戸戾戻拂払拔抜拜拝挾挟插挿揭掲搔掻搖揺搜捜摑掴擇択擊撃
擔担據拠擧挙擴拡攝摂攪撹收収效効敍叙敕勅敘叙數数斷断晄晃晉晋晚晩晝昼曆暦
曉暁會会查査條条棧桟棱稜榆楡榮栄槇槙槪概樂楽樓楼樞枢樣様橫横檢検櫻桜權権
歐欧歡歓步歩歲歳歷歴歸帰殘残殼殻毆殴每毎氣気汙汚污汚沒没涉渉淚涙淨浄淺浅
渴渇溪渓溫温溼湿滯滞滿満潑溌潛潜澀渋澁渋澤沢濕湿濟済濱浜瀧滝瀨瀬灣湾焰焔
燈灯燒焼營営爐炉爭争爲為牀床犧犠狀状狹狭獎奨獨独獵猟獸獣獻献瓣弁甁瓶產産
畫画當当疊畳痹痺瘦痩癡痴發発皋皐盜盗盡尽眞真眾衆硏研碎砕祕秘祿禄禦御禪禅
禮礼禱祷稅税稱称稻稲穗穂穩穏穰穣竊窃竝並簞箪粹粋糉粽絕絶絲糸經経綠緑緖緒
緣縁縣県縱縦總総繡繍繩縄繪絵繫繋繼継續続纔才纖繊缺欠罐缶羣群聯連聰聡聲声
聽聴肅粛脣唇脫脱腦脳腳脚膽胆臟臓臺台與与舉挙舊旧舍舎艷艶荔茘莊荘莖茎菸煙
萊莱萠萌萬万蔥葱薰薫藏蔵藝芸藥薬處処虛虚號号螢蛍蟬蝉蟲虫蠟蝋蠶蚕蠻蛮衞衛
裝装裡裏襃褒覺覚覽覧觀観觸触說説謠謡證証譯訳譽誉讀読變変讓譲豐豊豫予豬猪
貓猫貳弐賣売賴頼贊賛贗贋踐践踴踊輕軽轉転辨弁辭辞辯弁遙遥遞逓遲遅邊辺郞郎
鄉郷鄕郷鄰隣醉酔醫医醬醤釀醸釋釈銳鋭鋪舗錄録錢銭鍊錬鎭鎮鐵鉄鑄鋳鑛鉱閱閲
關関陷陥隨随險険隱隠雙双雜雑雞鶏霸覇靈霊靑青靜静頰頬顏顔顯顕飜翻餘余餠餅
騷騒驅駆驗験驛駅髓髄體体髮髪鬥闘鬭闘鱉鼈鷄鶏鷗鴎鹼鹸鹽塩麥麦麪麺麴麹麵麺
黃黄黑黒默黙點点黨党齊斉齋斎齒歯齡齢龜亀`;

export const JAPANESE_KANJI: readonly (readonly [string, string])[] = pairs
  .split("\n")
  .flatMap((line) =>
    [...line.matchAll(/(.)(.)/gu)].map(([, old, modern]) => [old, modern] as const),
  );

const japaneseKanji = new Map(JAPANESE_KANJI);

export function toJapaneseKanji(text: string): string {
  return Array.from(text, (character) => japaneseKanji.get(character) ?? character).join(
    "",
  );
}

export function normalizeJapaneseInput(original: string): string {
  return looksLikeChinese(original) ? original : toJapaneseKanji(original);
}
