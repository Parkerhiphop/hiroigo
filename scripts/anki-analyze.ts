import { writeFile } from "node:fs/promises";
import { basename, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";
import {
  combineMetrics,
  increment,
  inventory,
  newTypeInventory,
  type Inventory,
  type TypeInventory,
} from "../src/lib/anki/inventory.ts";
import {
  GRAMMAR_TYPE,
  PAIRED_DECK,
  PROVERB_DECK,
  VOCAB_TYPES,
} from "../src/lib/anki/mapping.ts";
import { withAnkiPackage } from "../src/lib/anki/package.ts";
import { formatAppDateTime } from "../src/lib/time.ts";

const reportPath = fileURLToPath(
  new URL("../docs/product/slices/anki-import-analysis.md", import.meta.url),
);
const formatNumber = new Intl.NumberFormat("en-US");
const whole = (n: number) => formatNumber.format(n);
const decimal = (n: number) => String(Number(n.toFixed(6)));
const date = (ms: number) =>
  Number.isFinite(ms) ? formatAppDateTime(new Date(ms).toISOString()) : "—";
const cell = (value: unknown) =>
  String(value)
    .replaceAll("\n", " ")
    .split(/(`[^`]*`)/g)
    .map((part, index) =>
      index % 2
        ? part.replaceAll("|", "\\|")
        : part
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll("|", "&#124;"),
    )
    .join("");
const code = (value: string) => `\`${value.replaceAll("`", "’")}\``;
const table = (headers: string[], rows: unknown[][]) =>
  [headers, headers.map(() => "---"), ...rows]
    .map((row) => `| ${row.map(cell).join(" | ")} |`)
    .join("\n");

function distribution<K extends string | number>(counts: Map<K, number>) {
  return (
    [...counts]
      .sort(([a], [b]) =>
        typeof a === "number" && typeof b === "number"
          ? a - b
          : String(a).localeCompare(String(b), "en"),
      )
      .map(([key, n]) => `${key === "" ? "無副檔名" : key}＝${whole(n)}`)
      .join("、") || "—"
  );
}

function mergeCounts<K>(maps: Map<K, number>[]) {
  const result = new Map<K, number>();
  for (const map of maps) for (const [key, count] of map) increment(result, key, count);
  return result;
}

function range(value: { count: number; min: number; max: number }) {
  if (!value.count) return "—";
  const first = decimal(value.min);
  return value.min === value.max ? first : `${first}～${decimal(value.max)}`;
}

function sum<T>(values: T[], get: (value: T) => number) {
  return values.reduce((total, value) => total + get(value), 0);
}

function combineTypes(inventories: Inventory[]) {
  const grouped = new Map<string, TypeInventory>();
  for (const inv of inventories) {
    for (const type of inv.types) {
      const key = JSON.stringify([type.name, type.fields, type.templates]);
      const group = grouped.get(key) ?? newTypeInventory(type);
      group.notes += type.notes;
      group.cards += type.cards;
      group.missingReading += type.missingReading;
      group.examples += type.examples;
      group.translationCandidates += type.translationCandidates;
      for (const [index, counts] of type.fieldsStats.entries()) {
        for (const flag of Object.keys(counts) as (keyof typeof counts)[]) {
          group.fieldsStats[index][flag] += counts[flag];
        }
      }
      grouped.set(key, group);
    }
  }
  return [...grouped.values()];
}

function share(n: number, total: number) {
  return total ? `${whole(n)}（${((100 * n) / total).toFixed(1)}%）` : "—";
}

function writeNoteSection(inventories: Inventory[], combined: TypeInventory[]) {
  const scopes = [
    ...inventories.map((inv) => ({ label: inv.name, types: inv.types })),
    { label: "合計", types: combined },
  ];
  const examples = new Map<string, number>();
  const sampleRows = [];
  for (const inv of inventories) {
    for (const type of inv.types) {
      if (!type.sample || (examples.get(type.name) ?? 0) >= 5) continue;
      increment(examples, type.name);
      sampleRows.push([
        inv.name,
        code(type.name),
        type.sample.map((value) => value || "—").join(" ／ "),
      ]);
    }
  }
  return [
    "## 1. 筆記類型",
    table(
      ["封包", "筆記類型", "欄位（依序）", "範本", "筆記", "卡片"],
      scopes.flatMap(({ label, types }) =>
        types.map((type) => [
          label,
          code(type.name),
          type.fields.map(code).join(" → "),
          type.templates,
          whole(type.notes),
          whole(type.cards),
        ]),
      ),
    ),
    "合計依同名、同欄位順序、同範本數的筆記類型加總。範本數代表每個類型的定義。",
    "## 2. 逐欄特徵",
    "比例的分母是該封包內該筆記類型的筆記數。特徵可重疊。空欄包含只剩空白的 HTML。只有圖片或音訊的欄位仍算有內容。",
    ...scopes.flatMap(({ label, types }) => [
      `### ${label}`,
      table(
        [
          "筆記類型",
          "欄位",
          "[sound:…]",
          code("<img"),
          "HTML",
          "注音括號",
          "{{c1::",
          "空值",
        ],
        types.flatMap((type) =>
          type.fieldsStats.map((field, index) => [
            code(type.name),
            code(type.fields[index]),
            ...[
              field.sound,
              field.image,
              field.html,
              field.furigana,
              field.cloze,
              field.empty,
            ].map((count) => share(count, type.notes)),
          ]),
        ),
      ),
    ]),
    "## 3. 例句、中文與音檔",
    "文法用清理後仍有文字的 `日文` 計算例句，並檢查 `中文` 同時有值。單字及諺語用 `Reading` 的換行與 `Meaning` 的額外文字估算例句與譯文候選。逐句對齊仍需確認。",
    table(
      ["封包", "筆記類型", "有例句的筆記／候選", "有中文的例句筆記／候選", "含音檔欄位"],
      scopes.flatMap(({ label, types }) =>
        types.map((type) => [
          label,
          code(type.name),
          whole(type.examples),
          whole(type.translationCandidates),
          type.fields
            .filter((_, index) => type.fieldsStats[index].sound > 0)
            .map(code)
            .join("、") || "—",
        ]),
      ),
    ),
    ...inventories.flatMap(({ name }) => {
      if (name === "單字書")
        return [
          "- **單字書**：`Reading` 首行是詞頭讀音，後段通常是日文例句。部分筆記在 `Expression` 也放例句。`Meaning` 混放詞義、例句譯文，少數詞條含日文例句。`Expression` 多為詞頭音檔。`Meaning`、`Reading` 也有少量音檔，依同段文字判定詞頭或例句。",
        ];
      if (name === PAIRED_DECK)
        return [
          "- **自動詞 & 他動詞**：`Expression` 放兩個詞頭與音檔。`Reading` 交錯放兩個詞的讀音與例句，`Meaning` 混放詞義、日文例句及中文譯文。音檔依位置推測與詞頭有關，單詞或配對的朗讀範圍待確認。",
        ];
      if (name === "藍寶書日語文法")
        return [
          "- **藍寶書日語文法**：`日文` 與 `中文` 分別是日文例句和中文譯文。`日文` 內的音檔屬於例句，`句型發音` 是獨立的句型音檔。`句型`、`注意2` 也有少量音檔，建議分別按詞頭及注意段保留，待確認實際朗讀內容。音檔角色依欄位與標記位置判斷。",
        ];
      if (name === PROVERB_DECK)
        return [
          "- **諺語**：`Expression` 有序號、諺語正文及正文音檔。`Reading` 後段有日文例句與例句音檔，`Meaning` 放釋義與例句譯文。",
        ];
      return [];
    }),
    "### 精簡樣本",
    table(["封包", "筆記類型", "欄位節錄（依序）"], sampleRows),
    "每個封包的每種筆記類型至多取第一筆，同名類型最多五筆。♪ 代表欄位有音檔引用。",
  ];
}

function writeScheduling(inventories: Inventory[]) {
  const cards = inventories.map((inv) => inv.cards);
  const logs = inventories.map((inv) => inv.logs);
  const totalCards = sum(cards, (value) => value.ids.size);
  const memory = sum(cards, (value) => value.memory);
  const metrics = (key: "reps" | "lapses" | "stability" | "difficulty" | "decay") =>
    combineMetrics(cards.map((value) => value[key]));
  const summary = (value: ReturnType<typeof combineMetrics>) =>
    value.count
      ? `${range(value)}；平均 ${(value.sum / value.count).toFixed(2)}；合計 ${whole(value.sum)}；非零 ${whole(value.nonzero)}`
      : "—";
  const memoryFields = (
    value: Pick<
      Inventory["cards"],
      "stability" | "difficulty" | "decay" | "aboveOne" | "outOfScale"
    >,
  ) => [
    whole(value.stability.count),
    whole(value.difficulty.count),
    whole(value.decay.count),
    range(value.difficulty),
    whole(value.aboveOne),
    whole(value.outOfScale),
  ];
  const allQueues = mergeCounts(cards.map((value) => value.queues));
  const dueRows = inventories.flatMap((inv) =>
    [...inv.cards.due]
      .sort(([a], [b]) => a - b)
      .map(([queue, stats]) => [inv.name, queue, whole(stats.count), range(stats)]),
  );
  for (const queue of [...allQueues.keys()].sort((a, b) => a - b)) {
    const stats = combineMetrics(
      inventories.flatMap((inv) => inv.cards.due.get(queue) ?? []),
    );
    dueRows.push(["合計", queue, whole(stats.count), range(stats)]);
  }
  return [
    "## 4. 卡片與排程",
    "`type` 的 0、1、2、3 依序是新卡、學習、複習、重學。`queue` 的 -1 是暫停，-2 是排程埋藏，-3 是手動埋藏，0 是新卡，1 是當日學習，2 是複習，3 是跨日學習，4 是預覽重試。",
    table(
      [
        "封包",
        "卡片",
        "`type` 分布",
        "`queue` 分布",
        "同時有 `s`、`d`",
        "同時有 `s`、`d`、`decay`",
        "無記憶狀態",
        "暫時位於篩選牌組",
      ],
      [
        ...inventories.map(({ name, cards }) => [
          name,
          whole(cards.ids.size),
          distribution(cards.types),
          distribution(cards.queues),
          whole(cards.memory),
          whole(cards.allMemoryFields),
          whole(cards.ids.size - cards.memory),
          whole(cards.filtered),
        ]),
        [
          "合計",
          whole(totalCards),
          distribution(mergeCounts(cards.map((value) => value.types))),
          distribution(allQueues),
          whole(memory),
          whole(sum(cards, (value) => value.allMemoryFields)),
          whole(totalCards - memory),
          whole(sum(cards, (value) => value.filtered)),
        ],
      ],
    ),
    table(
      [
        "封包",
        "`s` 有值",
        "`d` 有值",
        "`decay` 有值",
        "`d` 範圍",
        "`d > 1`",
        "`d` 超出 1–10",
      ],
      [
        ...inventories.map((inv) => [inv.name, ...memoryFields(inv.cards)]),
        [
          "合計",
          ...memoryFields({
            stability: metrics("stability"),
            difficulty: metrics("difficulty"),
            decay: metrics("decay"),
            aboveOne: sum(cards, (value) => value.aboveOne),
            outOfScale: sum(cards, (value) => value.outOfScale),
          }),
        ],
      ],
    ),
    metrics("difficulty").count === 0
      ? "逐張檢查後，這批匯出資料沒有數值型 `data.d`，因此沒有實際值可驗證量尺。Anki 原始碼定義儲存用 difficulty 為 1–10，並用 `(d - 1) / 9` 換成 0–1 顯示。這批卡依 Q8 缺記憶狀態的預設處理。 [Anki 卡片與難度定義](https://github.com/ankitects/anki/blob/main/rslib/src/card/mod.rs) · [Anki 卡片 JSON 儲存](https://github.com/ankitects/anki/blob/main/rslib/src/storage/card/data.rs)"
      : `實測 \`data.d\` 為 ${range(metrics("difficulty"))}，共有 ${whole(sum(cards, (value) => value.aboveOne))} 個值大於 1。${sum(cards, (value) => value.outOfScale) === 0 && sum(cards, (value) => value.aboveOne) > 0 ? "分布符合 FSRS 的 1–10 儲存量尺。" : "依上表檢查實測值是否符合 Anki 定義的 1–10 量尺。兩種量尺都包含值 1。"} [Anki 卡片與難度定義](https://github.com/ankitects/anki/blob/main/rslib/src/card/mod.rs)`,
    table(
      ["封包", "`reps` 範圍、平均、合計、非零卡", "`lapses` 範圍、平均、合計、非零卡"],
      [
        ...inventories.map((inv) => [
          inv.name,
          summary(inv.cards.reps),
          summary(inv.cards.lapses),
        ]),
        ["合計", summary(metrics("reps")), summary(metrics("lapses"))],
      ],
    ),
    "`due` 依佇列解讀。0 是新卡排序位置。1、4 是 Unix 秒。2、3 是自 `col.crt` 起算的 Anki 排程日序，換算須核對原 Anki 每日切換時間及 App 日界線。負數佇列中的值為停用前的排程資料。牌組篩選時另檢查原牌組與原到期值。 [Anki 卡片佇列定義](https://github.com/ankitects/anki/blob/main/rslib/src/card/mod.rs)",
    table(["封包", "`queue`", "卡片", "`due` 原始值範圍"], dueRows),
    "## 5. 複習紀錄",
    "`revlog.id` 視為 Unix 毫秒。`ease` 的 1–4 是回答按鈕，0 為手動重排。`type` 的 0–5 依序為學習、複習、重學、篩選、手動、重新排程。封包缺卡的紀錄包含已刪卡與任何未隨封包匯出的卡片。",
    table(
      [
        "封包",
        "紀錄",
        "最早",
        "最晚",
        "`ease` 分布",
        "`type` 分布",
        "現存有紀錄卡",
        "缺卡 ID",
        "缺卡紀錄",
      ],
      [
        ...inventories.map(({ name, logs }) => [
          name,
          whole(logs.dates.count),
          date(logs.dates.min),
          date(logs.dates.max),
          distribution(logs.ease),
          distribution(logs.types),
          whole(logs.currentCards),
          whole(logs.missingCards),
          whole(logs.orphanLogs),
        ]),
        [
          "合計",
          whole(sum(logs, (value) => value.dates.count)),
          date(Math.min(...logs.map((value) => value.dates.min))),
          date(Math.max(...logs.map((value) => value.dates.max))),
          distribution(mergeCounts(logs.map((value) => value.ease))),
          distribution(mergeCounts(logs.map((value) => value.types))),
          whole(sum(logs, (value) => value.currentCards)),
          whole(sum(logs, (value) => value.missingCards)),
          whole(sum(logs, (value) => value.orphanLogs)),
        ],
      ],
    ),
  ];
}

function writeOptionsAndMedia(inventories: Inventory[]) {
  const media = inventories.map((inv) => inv.media);
  const size = (bytes: number, unknown: number) =>
    `${whole(bytes)} B（${(bytes / 2 ** 20).toFixed(2)} MiB）${unknown ? `；${whole(unknown)} 檔大小未知` : ""}`;
  const fsrs = (enabled: boolean | undefined) =>
    enabled === true
      ? "開啟"
      : enabled === false
        ? "關閉（有設定值）"
        : "缺設定值，封包採預設關閉";
  const missing = mergeCounts(media.map((value) => value.missing));

  return [
    "## 6. 收藏與牌組設定",
    table(
      [
        "封包",
        "封包版本／SQLite schema",
        "`col.crt`（Unix 秒）",
        "建立時間",
        "`creationOffset`（分鐘）",
        "`fsrs`",
      ],
      inventories.map((inv) => [
        inv.name,
        `${inv.version}／${inv.schema}`,
        inv.crt,
        date(inv.crt * 1000),
        inv.options.creationOffset ?? "—",
        fsrs(inv.options.fsrs),
      ]),
    ),
    `共 ${inventories.length} 份收藏設定。${new Set(inventories.map((inv) => inv.crt)).size === 1 ? "各封包的 `crt` 相同。" : "各封包的 `crt` 見上表。"} 來源收藏的 FSRS 開關須以來源收藏為準。 [Anki 設定預設值](https://github.com/ankitects/anki/blob/main/rslib/src/config/bool.rs)`,
    table(
      ["封包", "Anki 牌組（括號是卡片數）", "選項組", "目標保留率", "FSRS 版本與參數"],
      inventories.flatMap((inv) => {
        const ids = new Set(inv.options.decks.map((deck) => deck.preset));
        for (const preset of inv.options.presets) ids.add(preset.id);
        return [...ids].map((id) => {
          const preset = inv.options.presets.find((value) => value.id === id);
          const decks = inv.options.decks
            .filter((deck) => deck.preset === id)
            .map(
              (deck) =>
                `${deck.name}（${whole(inv.cards.perDeck.get(deck.id) ?? 0)}${deck.retention === undefined ? "" : `；保留率 ${decimal(deck.retention)}`}）`,
            );
          const weights = Object.entries(preset?.weights ?? {})
            .filter(([, weights]) => weights?.length)
            .reverse();
          return [
            inv.name,
            decks.join("、") || "—",
            preset ? `${preset.name}（${preset.id}）` : "—",
            preset?.retention === undefined ? "—" : decimal(preset.retention),
            weights
              .map(
                ([version, values]) =>
                  `FSRS-${version} ${code(JSON.stringify(values?.map((value) => Number(decimal(value)))) ?? "[]")}`,
              )
              .join("；") || "版本未能判定，沒有儲存的權重",
          ];
        });
      }),
    ),
    "先以有儲存權重的最高版本為準。目標保留率是獨立欄位。版本與權重依 Anki 選項組的 protobuf 欄位解碼。 [Anki 牌組選項定義](https://github.com/ankitects/anki/blob/main/proto/anki/deck_config.proto) · [Anki 權重選用順序](https://github.com/ankitects/anki/blob/main/rslib/src/deckconfig/mod.rs)",
    "## 7. 媒體",
    table(
      [
        "封包",
        "媒體檔",
        "副檔名分布",
        "總大小",
        "音檔引用",
        "找不到檔名的引用",
        "遺失檔名數",
      ],
      [
        ...inventories.map(({ name, media }) => [
          name,
          whole(media.count),
          distribution(media.extensions),
          size(media.bytes, media.unknownSizes),
          whole(media.references),
          whole(sum([...media.missing.values()], (n) => n)),
          media.missing.size,
        ]),
        [
          "合計",
          whole(sum(media, (value) => value.count)),
          distribution(mergeCounts(media.map((value) => value.extensions))),
          size(
            sum(media, (value) => value.bytes),
            sum(media, (value) => value.unknownSizes),
          ),
          whole(sum(media, (value) => value.references)),
          whole(sum([...missing.values()], (n) => n)),
          missing.size,
        ],
      ],
    ),
    "大小用新格式媒體表的原檔大小，舊格式用 ZIP 目錄記載的未壓縮大小。檔案數與大小跨封包直接加總。遺失檔名依封包內的媒體表判定，合計欄使用唯一檔名數。",
    ...(missing.size
      ? [
          table(
            ["封包", "媒體表缺少的檔名", "引用數"],
            inventories.flatMap((inv) =>
              [...inv.media.missing].map(([name, count]) => [
                inv.name,
                code(name),
                whole(count),
              ]),
            ),
          ),
        ]
      : []),
    "封包格式及媒體索引依 Anki 的定義。 [Anki 封包 protobuf](https://github.com/ankitects/anki/blob/main/proto/anki/import_export.proto) · [Anki 媒體表讀取](https://github.com/ankitects/anki/blob/main/rslib/src/import_export/package/media.rs)",
  ];
}

function writeMapping(inventories: Inventory[]) {
  const types = new Set(inventories.flatMap((inv) => inv.types.map((type) => type.name)));
  const columns = ["Anki 筆記類型", "Anki 欄位", "對應到", "清理規則", "缺值時"];
  const tags = [
    "標籤、牌組名",
    "`card.tags`",
    "保留來源標籤，加入 Anki 牌組名和 `anki`",
    "至少加上 `anki`",
  ];
  const audio = [
    "[sound:…]",
    "音檔綁定",
    "保留原檔名並查封包的 `media`，依句子或詞頭分流",
    "媒體表缺檔時標示「音檔遺失」，保留文字",
  ];
  const cleaned = "去 HTML、音檔標記及注音括號，再做 NFKC";
  const result = [
    "## 欄位對應表",
    "牌組依 Q10 使用 App 預設牌組。標籤取筆記的原牌組名稱（子牌組用 `::` 表示），加入 `anki`。來源標籤一併保留。",
    "### 單字類",
  ];
  for (const type of VOCAB_TYPES.filter((name) => types.has(name))) {
    result.push(
      `#### ${type}`,
      table(
        columns,
        [
          [
            "`Expression`",
            "`vocab` → `card.lemma`",
            `${cleaned}。單字書取首個非空行，動詞配對保留兩個詞頭`,
            "空值或超過 200 字列失敗",
          ],
          [
            "`Reading`",
            "`card.reading`",
            "找與詞頭相符的行，或漢字詞頭的純假名讀音首行。將括號注音代回漢字並保留送假名，再用 `normalizeReading` 轉平假名",
            "找不到可用讀音列失敗（Q4）",
          ],
          ["`Meaning`", "`card.meaning_zh`", "清理 HTML，保留詞義段落", "可空"],
          [
            "`Reading` 後段、`Expression` 的例句段",
            "`card_context.snippet`",
            `${cleaned}，逐句拆分並去除重複`,
            "無例句就略過",
          ],
          [
            "`Meaning` 的例句譯文",
            "`card_context.translation`",
            "清理 HTML，依例句順序對齊已辨識的譯文",
            "可空，配對不明先保留原文待確認",
          ],
          audio,
          tags,
        ].map((row) => [code(type), ...row]),
      ),
    );
  }
  if (types.has(GRAMMAR_TYPE)) {
    result.push(
      "### 文法類",
      table(
        columns,
        [
          [
            "`句型`",
            "`grammar` → `card.pattern`",
            `${cleaned}，用 \`canonicalizeGrammarPattern\` 正規化`,
            "空值或超過 500 字列失敗",
          ],
          [
            "`說明`",
            "`card.meaning_zh`",
            "清理 HTML，去「説明：」等欄頭，保留句型意思與用法",
            "可空，列入試跑摘要",
          ],
          ["`日文`", "`card_context.snippet`", cleaned, "無例句就略過"],
          [
            "`中文`",
            "`card_context.translation`",
            "清理 HTML，與同一筆的日文例句配對",
            "可空",
          ],
          ["`接续`", "`card.notes`（接續段）", "清理 HTML，保留接續式", "略過空段"],
          [
            "`注意1`、`注意2`、`注意3`、`注意4`",
            "`card.notes`（注意段）",
            "清理 HTML，依欄位順序附加",
            "略過空段",
          ],
          [
            "`句型發音`、`句型`、`日文`、`注意2` 內的 [sound:…]",
            "句型音檔、`card_context.audio_clip_id`",
            "句型發音綁句型，日文音檔綁例句。`句型` 與 `注意2` 的額外音檔待確認內容",
            "缺檔標示「音檔遺失」，保留文字",
          ],
          tags,
        ].map((row) => [code(GRAMMAR_TYPE), ...row]),
      ),
    );
  }
  if (inventories.some((inv) => inv.name === PROVERB_DECK)) {
    result.push(
      "### 諺語（同一筆記類型依牌組套用句子對應）",
      table(
        columns,
        [
          [
            "`Expression`",
            "`sentence` → `card.text`",
            `${cleaned}，去掉單獨一行的編號`,
            "無正文列失敗",
          ],
          ["`Meaning` 首段", "`card.meaning_zh`", "清理 HTML，取諺語釋義", "可空"],
          [
            "`Reading` 後段",
            "`card_context.snippet`",
            `${cleaned}，首行是正文的注音版本`,
            "無例句就略過",
          ],
          [
            "`Meaning` 後段",
            "`card_context.translation`",
            "清理 HTML，取例句譯文",
            "可空",
          ],
          [
            "`Expression`、`Reading` 內的 [sound:…]",
            "諺語正文音檔、`card_context.audio_clip_id`",
            "正文音檔綁卡，例句音檔綁 context",
            "缺檔標示「音檔遺失」，保留文字",
          ],
          tags,
        ].map((row) => [code(VOCAB_TYPES[1]), ...row]),
      ),
    );
  }
  for (const name of types) {
    if (VOCAB_TYPES.includes(name) || name === GRAMMAR_TYPE) continue;
    result.push(
      `### ${name}`,
      table(columns, [
        [code(name), "全部欄位", "待對應", "保留來源欄位供確認", "預設列為無法解析"],
      ]),
    );
  }
  return result;
}

function writePreview(inventories: Inventory[]) {
  const totals = inventories.map((inv) => inv.dedupe);
  const missingReading = sum(totals, (value) => value.missingReading);
  const suspended = sum(inventories, (inv) => inv.cards.queues.get(-1) ?? 0);
  const buried = sum(
    inventories,
    (inv) => (inv.cards.queues.get(-2) ?? 0) + (inv.cards.queues.get(-3) ?? 0),
  );
  const types = inventories.flatMap((inv) => inv.types).filter((type) => type.notes);
  const distinctUnrecognized = new Set(
    types
      .filter((type) => type.name !== GRAMMAR_TYPE && !VOCAB_TYPES.includes(type.name))
      .map((type) => type.name),
  );
  const paired = sum(inventories, (inv) => inv.paired);
  const withoutMemory = sum(inventories, (inv) => inv.cards.ids.size - inv.cards.memory);

  return [
    "## 去重試跑",
    "每筆筆記按上表取識別欄位，再用 `dedupeKeyForCard`。依參數順序處理封包，封包內依筆記 ID 排序。同檔重複優先計入同檔。某個 key 在該檔首次出現且前檔已有才計入跨牌組。新增代表這批檔案中的新 key。動詞配對先以一筆一個複合詞頭試跑。缺讀音包含 `Reading` 有內容，但無法從詞頭行取出完整假名，或 `Expression` 與 `Reading` 的詞頭寫法不一致且沒有純假名讀音可確認的筆記。",
    table(
      ["封包", "新增", "同檔重複", "跨牌組重複", "無法解析", "缺讀音（已含於無法解析）"],
      [
        ...inventories.map(({ name, dedupe }) => [
          name,
          ...Object.values(dedupe).map(whole),
        ]),
        [
          "合計",
          ...(["new", "within", "across", "unparseable", "missingReading"] as const).map(
            (key) => whole(sum(totals, (count) => count[key])),
          ),
        ],
      ],
    ),
    table(
      ["封包", "單字筆記類型", "`Reading` 空欄", "無法取得詞頭讀音"],
      inventories.flatMap((inv) =>
        inv.name === PROVERB_DECK
          ? []
          : inv.types
              .filter((type) => VOCAB_TYPES.includes(type.name))
              .map((type) => [
                inv.name,
                code(type.name),
                whole(
                  type.fieldsStats[type.fields.indexOf("Reading")]?.empty ?? type.notes,
                ),
                whole(type.missingReading),
              ]),
      ),
    ),
    "## Parker 要決定的問題",
    ...(missingReading
      ? [
          `- **無法確認詞頭讀音（${whole(missingReading)} 筆）**。要先校對讀音，還是先匯入其他卡？建議依 Q4 列入失敗清單，先匯入讀音完整的筆記。`,
        ]
      : []),
    ...(paired
      ? [
          `- **自他動詞配對（${whole(paired)} 筆）**。一筆保留一對詞，還是拆成兩張？建議首輪保留配對，避免拆錯例句、音檔與排程。若要拆分，先逐筆確認音檔與兩詞的關聯。`,
        ]
      : []),
    ...(types.some((type) => type.name === GRAMMAR_TYPE)
      ? [
          "- **文法的接續與注意事項**。建議用 `說明` 當文法意思、`中文` 當例句翻譯，並將 `接续`、`注意1`–`注意4` 依序放入卡片備註。",
        ]
      : []),
    ...(suspended || buried
      ? [
          `- **暫停或埋藏的卡片**。共有暫停 ${whole(suspended)} 張、埋藏 ${whole(buried)} 張。建議依 Q6 先只統計這些狀態，暫停卡不種入複習排程。`,
        ]
      : []),
    ...(distinctUnrecognized.size
      ? [
          `- **待對應的筆記類型**。${[...distinctUnrecognized].join("、")}。建議先列為無法解析，等欄位對應核准再處理。`,
        ]
      : []),
    ...(withoutMemory
      ? [
          `- **延續複習進度**。${whole(withoutMemory)} 張卡缺少 \`s\` 或 \`d\`。建議依 Q8 走新卡流程，複習紀錄只作歷史。若需要接續原進度，先確認來源 Anki 可否匯出含實際 FSRS 記憶狀態的封包，再比對難度與到期日。`,
        ]
      : []),
  ];
}

async function main() {
  const paths = process.argv.slice(2).filter((argument) => argument !== "--");
  if (!paths.length) {
    process.stderr.write("Usage: pnpm run anki:analyze -- <package.apkg> [...]\n");
    process.exitCode = 1;
    return;
  }
  const inventories: Inventory[] = [];
  const seen = new Set<string>();
  for (const [index, path] of paths.entries()) {
    try {
      inventories.push(
        await withAnkiPackage(path, (pkg) =>
          inventory(pkg, basename(path, extname(path)), seen),
        ),
      );
    } catch {
      process.stderr.write(
        `Failed to analyze Anki package ${index + 1}. Check the archive and local unzip installation.\n`,
      );
      process.exitCode = 1;
      return;
    }
  }

  const report = [
    "# S3.5a Anki 資料盤點",
    `共分析 ${inventories.length} 個封包、${whole(sum(inventories, (inv) => inv.notes))} 筆筆記及 ${whole(sum(inventories, (inv) => inv.cards.ids.size))} 張卡片。SQLite 以唯讀模式開啟。媒體統計只讀索引。合計按四個封包各自的資料加總。`,
    "重跑指令需要 Node.js 22.15 以上與系統的 `unzip`（測試另用 `zip`）。使用 Node.js 內建 SQLite、zstd 及專案既有的 Prettier，沒有新增套件。暫存 SQLite 在讀完後刪除。",
    "```sh\ncorepack pnpm@10.33.4 run anki:analyze -- anki/*.apkg\n```",
    ...writeNoteSection(inventories, combineTypes(inventories)),
    ...writeScheduling(inventories),
    ...writeOptionsAndMedia(inventories),
    ...writeMapping(inventories),
    ...writePreview(inventories),
  ].join("\n\n");
  const config = await resolveConfig(reportPath);
  await writeFile(reportPath, await format(report, { ...config, filepath: reportPath }));
  process.stdout.write(
    `${inventories.length} packages; ${sum(inventories, (inv) => inv.notes)} notes; ${sum(inventories, (inv) => inv.cards.ids.size)} cards.\n`,
  );
}

await main().catch(() => {
  process.stderr.write("Failed to generate the Anki inventory report.\n");
  process.exitCode = 1;
});
