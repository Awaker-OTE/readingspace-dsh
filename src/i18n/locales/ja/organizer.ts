import type { ExactLocaleSchema } from '../../types.ts'
import type { organizer as zhOrganizer } from '../zh-CN/organizer.ts'

export const organizer = {
  common: {
    bookTitle: '『{title}』',
    listSep: '、',
    none: '（なし）',
    categoryMargin: '余白マーク',
    categoryInline: '本文マーク',
    styleHighlight: 'マーカー',
    styleUnderline: '下線',
    styleWavy: '波線',
    collapse: '折りたたむ',
    expand: '展開',
    cancel: 'キャンセル',
    delete: '削除',
    saving: '保存中…',
    restoreDefault: '既定に戻す',
  },

  tags: {
    doodleTag: '手書きノート',
    illustrationAnchor: '図版',
    aiOrganizeTag: 'AIノート整理',
    todoActionTag: 'ノート整理アクション',
  },

  templateVariables: {
    symbolTable: {
      label: '記号テーブル',
      description: '有効な注釈記号と AI 処理ルールを自動注入します',
    },
    judgmentRules: {
      label: '判定ルール',
      description: '共通の解釈基準と個人メモ優先ルールを自動注入します',
    },
    outputPreference: {
      label: '保存設定',
      description: '保存前の確認方針と既定の保存先を自動注入します',
    },
    visualLayoutGuide: {
      label: 'ボード配置仕様',
      description: '好みのノートボード構成と純 CSS サンドボックス制約を自動注入します',
    },
    scopeSummary: {
      label: '対象範囲',
      description: '今回の整理対象（単一書籍または選択カード群）を明示します',
    },
  },

  outputTargets: {
    visualEssence: {
      label: 'ノートボード（ビジュアルキャンバス）',
      shortLabel: 'ノートボード',
      description: '対話型の視覚ノートボードを生成し、ビジュアルキャンバスへ保存して元書籍と相互リンクします',
    },
    markdownDoc: {
      label: '整理記事（元書籍へ紐付け）',
      shortLabel: '整理記事',
      description: '構造化 Markdown の整理記事を生成し、元書籍に紐付けて集中リーダーや音声朗読で開けるようにします',
    },
    cardEnrich: {
      label: 'カード整理・手書き補完',
      shortLabel: 'カード整備',
      description: '確認後にテスト・重複ノイズカードを除去し、手書き右ページ本文とメモをカード注釈へ追記します',
    },
    quicknoteTodo: {
      label: '行動項目を読書ToDoへ',
      shortLabel: 'ToDo化',
      description: '□ アクション項目と実行意図を「ひらめき・メモ → 読書ToDo」へ同期します',
    },
    mindmap: {
      label: '書籍マインドマップ同期',
      shortLabel: 'マップ生成',
      description: 'この本の骨格マインドマップを作成・更新し、元のハイライトカードと関連付けます',
    },
  },

  visualLayouts: {
    bentoPoster: {
      label: '総覧ボード（推奨）',
      shortLabel: '総覧ボード',
      description: '中核論点・手書きメモ・疑問・アクションをモジュール型グリッドで一覧表示',
      promptSpec:
        'モジュール型グリッドの「総覧ボード」構成を採用：中核論点の大型カードは 7〜8 列幅に 20〜22px 明朝太字、主要指標は 24〜28px 等幅数値で強調し、簡潔なインライン SVG 図解と手書きメモのハイライトカードを配置、下部に Q&A と行動リストを収めます。純 CSS の `<input type="radio">` で「総覧 / セルフテスト / 行動と整備」タブを切り替え可能にします。',
    },
    mentalModelAtlas: {
      label: '図解カード',
      shortLabel: '図解カード',
      description: '1 カード 1 概念で簡潔な論理図と出典アンカーを整理',
      promptSpec:
        '「図解カード」構成（2 列またはレスポンシブグリッド）を採用：書籍全体を 4〜6 枚の概念カードへ凝縮し、各カードに高コントラストな幾何インライン SVG 論理図（曲線・分解図・ループ・4 象限など）、1 文の核心結論、元ページのアンカー、個人メモを収めます。',
    },
    swissCornell: {
      label: 'コーネル2カラム',
      shortLabel: 'コーネル2列',
      description: '左列に手がかり索引と記号目次、右列に論点整理とメモを配置',
      promptSpec:
        '「コーネル2カラム」構成（左約 30% のキュー索引列＋右約 70% の本論列）を採用：左列に書誌情報・抽出指標・記号目次を固定し、右列に中核論点・重要引用・余白の手書きメモ・折りたたみ解答を配置します。',
    },
    timelineRecall: {
      label: '思考トレイル＆自習',
      shortLabel: '思考＆自習',
      description: '読書順に思考の流れをたどり、右列で折りたたみ自習 Q&A を提供',
      promptSpec:
        '「思考トレイル＆自習」の 2 カラム構成を採用：左列で章順に読者の疑問と思考ノードをたどり、右列で疑問点・難所・確認問題を `<details><summary>` の折りたたみ暗記カードと `<input type="checkbox">` 行動チェックリストとして整理します。',
    },
  },

  scopeRulePresets: {
    sentence: {
      label: '一文・下線範囲',
      value: 'マーキングが覆う語句または隣接する文を対象範囲とする',
    },
    paragraph: {
      label: '段落全体',
      value: 'マークが置かれた段落全体を対象とする',
    },
    autoPosition: {
      label: '位置で自動判定（見出し→節 / 段落頭→段落 / 文横→一文）',
      value: '本文の外側に記し、配置に応じて節・段落・一文を自動判定する',
    },
    circled: {
      label: '囲み領域（本文マーク）',
      value: '線や丸で囲まれた文字領域全体を範囲境界とする',
    },
    locationOnly: {
      label: '位置・進捗の目安のみ',
      value: 'その場の位置・ページ番号・日付の参照のみを記録する',
    },
  },

  symbols: {
    ebookCore: {
      symbol: 'マーカー',
      label: '核心ポイント',
      scopeRule: 'マーキングが覆う語句または隣接する文を対象範囲とする',
      actionPrompt: '「核心ポイント」へ分類し、完全な論点主張へ凝縮して出典章を保持する',
    },
    ebookEvidence: {
      symbol: '下線',
      label: '重要根拠',
      scopeRule: 'マーキングが覆う語句または隣接する文を対象範囲とする',
      actionPrompt: '「重要根拠・事例」へ分類し、対応する論点配下に事実やデータの裏付けとして紐付ける',
    },
    ebookQuestion: {
      symbol: '波線',
      label: '疑問・検証点',
      scopeRule: 'マーキングが覆う語句または隣接する文を対象範囲とする',
      actionPrompt: '「疑問と考察」へ分類し、背景メカニズムの解説や暗黙の前提条件を分析する',
    },
    ebookThought: {
      symbol: 'メモ',
      label: '個人メモ・行動',
      scopeRule: 'マークが置かれた段落全体を対象とする',
      actionPrompt: '個人の思考や着想を原文優先で保持し、行動意図を含む場合は実行可能な ToDo へ整理する',
    },
    paperStar: {
      label: '最重要ポイント',
      scopeRule: '本文の外側に記し、配置に応じて節・段落・一文を自動判定する',
      actionPrompt: '「核心ポイント」へ分類し、重要な結論を抽出して出典ページ番号を保持する',
    },
    paperQuestion: {
      label: '未解決の疑問',
      scopeRule: '本文の外側に記し、配置に応じて節・段落・一文を自動判定する',
      actionPrompt: '「疑問解答リスト」へ分類し、背景を補って明快な回答を示す',
    },
    paperAlert: {
      label: '重要注意・転機',
      scopeRule: '本文の外側に記し、配置に応じて節・段落・一文を自動判定する',
      actionPrompt: '「注目点と注意点」へ分類し、転換点や直感に反する主張、落とし穴を強調する',
    },
    paperTerm: {
      label: '重要用語',
      scopeRule: 'マーキングが覆う語句または隣接する文を対象範囲とする',
      actionPrompt: '「用語集」へ分類し、簡潔な定義・文脈上の意味・関連概念との違いを示す',
    },
    paperTodo: {
      label: '実行アクション',
      scopeRule: 'マークが置かれた段落全体を対象とする',
      actionPrompt: '「アクションリスト」へ分類し、読書ToDo へ転記できる具体的ステップに整える',
    },
    paperQuote: {
      label: '名言・引用句',
      scopeRule: 'マーキングが覆う語句または隣接する文を対象範囲とする',
      actionPrompt: '再読や引用に値する原文と出典を保持し、必要に応じて一言コメントを添える',
    },
    acadRq: {
      label: '研究課題',
      scopeRule: 'マークが置かれた段落全体を対象とする',
      actionPrompt: '「研究課題と動機」へ分類し、中心課題・研究ギャップ・仮説を抽出する',
    },
    acadMethod: {
      label: '中核手法',
      scopeRule: '本文の外側に記し、配置に応じて節・段落・一文を自動判定する',
      actionPrompt: '「手法とメカニズム」へ分類し、枠組みの手順・変数設計・新規性を整理する',
    },
    acadFinding: {
      label: '実験結果',
      scopeRule: 'マークが置かれた段落全体を対象とする',
      actionPrompt: '「主要発見とデータ」へ分類し、核心指標・比較結果・統計的結論を保持する',
    },
    acadLimit: {
      label: '限界と批判点',
      scopeRule: 'マーキングが覆う語句または隣接する文を対象範囲とする',
      actionPrompt: '「限界と批判的分析」へ分類し、前提条件・サンプル偏り・反例の境界を明確化する',
    },
    acadCite: {
      label: '重要引用',
      scopeRule: 'マーキングが覆う語句または隣接する文を対象範囲とする',
      actionPrompt: '「再利用可能な引用と用語」へ分類し、執筆時の引用向けに原文とページ番号を残す',
    },
    acadAction: {
      label: '後続フォロー',
      scopeRule: 'マークが置かれた段落全体を対象とする',
      actionPrompt: '「後続調査・再現タスク」へ分類し、チェック可能な読書または実験タスクへ変換する',
    },
  },

  presets: {
    ebookMinimal: {
      title: '電子書籍スターター（4 項目）',
      badge: '既定推奨',
      description: '既存のマーカー・下線・波線・メモに直接対応し、複雑な記号を覚えずにすぐ使えます',
      judgmentRules:
        '1. 電子注釈スタイルで振り分け：マーカーは核心ポイント、下線は根拠と事例、波線は疑問と考察に対応させます。\n2. 個人メモ最優先：手動メモと余白の手書きは意図をそのまま保持し、問いかけや計画は Q&A や ToDo へ振り分けます。\n3. 手書きマーク参照：手描き記号や囲みがある場合は有効な記号表と前後文脈から分類します。',
    },
    paperGeneral: {
      title: '紙書籍・手書き汎用（6 項目）',
      badge: '手書き対応',
      description: '定番の読書記号セット（★ 重要、? 疑問、! 注意、○ 用語、□ 行動、— 引用）。自由に追加・削除できます',
      judgmentRules:
        '1. 余白マークと本文マークの併用：外側の記号で処理意図を示し、本文の下線や囲みで具体的な対象範囲を定めます。\n2. 手書きメモ最優先：余白の手書き文章をそのまま保持し、疑問を含む場合は解答欄にも収録します。\n3. 読書習慣に合わせて自由に増減でき、「AI にカスタムしてもらう」から専用ルールも作れます。',
    },
    academic6: {
      title: '学術論文精読セット（6 項目）',
      badge: '論文・研究',
      description: '研究課題・中核手法・実験結果・限界と批判点・重要引用・後続フォローに特化',
      judgmentRules:
        '1. 学術論証の構造に沿って分類：研究課題（RQ）、手法、実証データ、限界と境界条件を明確に分けます。\n2. 引用文は出典ページ番号と原文表現を厳密に保持し、サーベイ執筆へそのまま活用できるようにします。\n3. 限界・疑問箇所には代替解釈や反例を補い、後続の確認作業はアクションリストへ変換します。',
    },
  },

  modes: {
    symbolStructured: {
      title: '標準カラム整理',
      shortLabel: '標準整理',
      description: '【既定】重複ノイズ除去＋見開き手書き画像の補完＋記号別カラム構成で 2 形式の成果（ノートボード＋整理記事）を作成',
      skillTemplate: `# 整理モード：標準カラム整理（精読レビュー標準）

{{scope_summary}}

## 1. データ取得とマルチモーダル画像確認
1. 最初に必ず \`rs_get_note_organize_bundle\` を呼び出し、対象書籍または選択カードの構造化ハイライト、注釈スタイル、ノイズ候補、手書き原画像のローカル絶対パス、ローカル OCR 抽出テキスト（利用可能時）を取得します。
2. 手書き画像（\`absImagePath\`）が存在する場合：
   - 現在のモデルが視覚理解（Vision）に対応している場合、主要画像（特に \`needsRightPageCompletion: true\` の見開き横長画像）を確認し、右ページで囲まれた本文と余白の手書きメモを補完したうえで、下表の記号ルールを適用します。
   - テキスト専用モデルで \`ocrText\` が利用可能な場合は OCR テキストと前後文脈から補完します。画像解析不可の場合はテキストのみで無損失フォールバックし、冒頭メタ情報に未解析画像枚数を明記して、見えない文字を推測で創作しません。

## 2. 注釈記号体系（ユーザー設定とリアルタイム同期）
{{symbol_table}}

### 共通判定ルール
{{judgment_rules}}

## 3. デュアルビュー品質基準
- **整理記事（元書籍へ紐付く Markdown）**：
  1. 冒頭メタデータ表＋\`> [!IMPORTANT]\` 3 文のエグゼクティブ要約；
  2. **1. 私のメモと考察**：すべての手書きメモと独自アイデアを原文のまま出典位置・発展考察付きで表形式に整理；
  3. **2. 中核論点体系**：見出しを完結した主張文で書き、引用文は決定的な語句のみ太字にする；
  4. **3. 疑問と用語の解答表**：左列に問いや用語、右列にメカニズム解説と文脈比較を配置；
  5. **4. 疑問点と境界条件の考察**：懐疑マークについて暗黙の前提・反例・適用限界を分析；
  6. **5. アクションリスト**：「発動場面 → 具体行動」形式のチェックリストで読書ToDo へ転記しやすくする；
  7. **6. 元カード整備チェック表**：テスト・重複・断片ノイズの除去案と手書き補完案を一覧提示し、未承認のままカードを削除しない。
- **ノートボード（ビジュアルキャンバス \`kind: "essence"\` へ保存）**：
  - {{visual_layout_guide}}
  - サンドボックス安全制約を厳守：\`<script>\` 不使用・外部リソース不使用、ホストの明暗自動対応 CSS 変数（\`--color-background-primary/secondary\`、\`--color-text-primary/secondary/tertiary\`、\`--color-border-tertiary\`）と純 CSS 操作（\`<input type="radio">\`、\`<details>\`、\`<input type="checkbox">\`）のみで構成します。

## 4. プレビューと保存確認プロトコル
{{output_preference}}
- 書き込みや削除を行う前に、**まずチャット上で整理案と要約を提示し、\`rs_propose_note_organization\` を呼び出して対話型のプレビュー・保存確認カードを表示します**。ユーザーがノートボード・整理記事・ノイズ除去・補完・ToDo を選択して一括確定できるようにし、後続の文章で明示承認を得た場合は \`rs_apply_note_organization\` で原子的保存を実行します。`,
    },
    cleanAndEnrich: {
      title: 'クリーン＆補完',
      shortLabel: '整備補完',
      description: 'テストカード・重複手書き・rv- 二重登録・断片ハイライトを点検し、右ページ原文と手書きを補完して #タグ を整えます',
      skillTemplate: `# 整理モード：クリーン＆補完（カード整備優先）

{{scope_summary}}

## 1. データ点検
- まず \`rs_get_note_organize_bundle\` を呼び出し、全カード・\`noiseCandidates\` ノイズ候補・\`doodleCandidates\` 手書き画像一覧を取得します。
- 視覚モデルまたはローカル OCR テキストを用い、左ページアンカーのみで右ページの囲み本文や手書きメモが欠落している画像を洗い出します。

## 2. 記号認識とタグ整備の参照
{{symbol_table}}

### 判定ルール
{{judgment_rules}}

## 3. 整備アウトプット要件
1. **ノイズ整理チェック表**：試し書きカード、古い重複手書き画像、\`rv-\` 同一文の二重カード、意味のない断片を精査し「保持 vs 除去」と簡潔な理由を示します。
2. **見開き手書きの原位置補完案**：情報が欠けている手書きカードごとに明快な文字起こし注釈（\`[右ページ囲み本文]\` と \`[手書きメモ]\` を区別）を作成し、全域検索でヒットするようにします。
3. **テーマ #タグ の標準化**：長すぎる章名タグを複数書籍で再利用できる簡潔なテーマタグへ整理します。
4. 必要に応じて簡潔な整理記事とノートボードも添えます。

## 4. 確認と実行
{{output_preference}}
- \`rs_propose_note_organization\` を呼び出して除去候補と補完候補の一覧チェック表を表示し、ユーザーが確認した項目のみ反映します。未承認で元カードを削除することは厳禁です。`,
    },
    insightSynthesis: {
      title: 'テーマ再構成',
      shortLabel: 'テーマ構成',
      description: '元書籍の章立てにとらわれず個人メモと着想を軸に再編成し、ナレッジベース内の関連書籍とも横断照合します',
      skillTemplate: `# 整理モード：テーマ再構成（執筆・横断リサーチ向け）

{{scope_summary}}

## 1. 書籍素材の収集とナレッジ横断検索
1. \`rs_get_note_organize_bundle\` で本書のハイライト、手書きメモ、手書き画像情報を取得します。
2. 個人メモと重要マークから中核モチーフを抽出し、\`rs_search_knowledge\` を積極的に呼び出して ReadingSpace ナレッジベース全体の関連書籍や過去ハイライトから補強・対比できる知見を探します。

## 2. 記号セマンティクス参照
{{symbol_table}}

### 判定ルール
{{judgment_rules}}

## 3. テーマ再構成の基準
1. **元書籍の章順を解体**：読者の 3〜5 個の核心インサイト・問いを主軸に再構成し、「元書籍の主張（Author Claim）」「私の発展推論（My Synthesis）」「他書との横断接続（Cross-Book Link）」を明示します。
2. **再利用できる執筆素材を重視**：独自発想と価値の高い引用を掘り下げ、そのまま執筆アウトラインに使える論証骨格を示します。
3. **デュアルビュー成果**：構造化テーマ別の Markdown 整理記事と高コントラストな視覚テーママトリクスボード（{{visual_layout_guide}}）を併せて用意します。

## 4. プレビューと保存確認
{{output_preference}}
- まずチャット上でテーマ再構成アウトラインと他書との接続結果を提示し、\`rs_propose_note_organization\` でプレビュー確認後に保存します。`,
    },
    onePageBrief: {
      title: '1 ページ要約',
      shortLabel: '1頁要約',
      description: '軽読書や会議前・試験前の高速復習向け：一言の本質＋3 段論理＋厳選 5 引用＋即実行 3 アクション＋1 画面ボード',
      skillTemplate: `# 整理モード：1 ページ要約（高密度 3 分レビュー）

{{scope_summary}}

## 1. 素材取得
- \`rs_get_note_organize_bundle\` で対象カードを取得します（ノイズ・テストカードを除外し、高優先マークと個人メモを重視）。

## 2. 記号クイック参照
{{symbol_table}}

### 判定ルール
{{judgment_rules}}

## 3. 1 ページ要約の構成
1. **一言の本質**：書籍全体の根本課題と解法を 1 文で端的に表します。
2. **3 段階の中核ロジック**：課題の根源 → 中核メカニズム → 適用境界（各 3 行以内）。
3. **厳選 5 引用と私のメモ**：再読価値の高い高密度抜粋 5 点と個人メモを保持します。
4. **すぐ使える 3 つの行動点**：「発動場面 → 行動」形式で、そのまま読書ToDo へ転記可能にします。
5. **1 画面ミニマルボード**：{{visual_layout_guide}}（情報を厳選し一目で全体像を把握できる構成）。

## 4. プレビューと保存確認
{{output_preference}}
- チャットに簡潔な要約を出力し、\`rs_propose_note_organization\` を呼び出してビジュアルキャンバスと整理記事へワンクリック保存できるようにします。`,
    },
    paperPhotoScan: {
      title: '紙書籍スキャン整理',
      shortLabel: '紙本撮影',
      description: '紙の本の撮影写真向け：純ピクセル曲面補正＆カラー付箋背景処理＋全量手書き証拠アーカイブ＋ページ打点対照＆総覧ボード',
      skillTemplate: `# 整理モード：紙書籍スキャン整理（紙書籍写真と電子書籍体系の統合フロー）

{{scope_summary}}

## 1. ページ原写真の前処理と証拠保全境界
1. **入力認識**：本モードはユーザーが直接アップロードまたはカード添付した**紙書籍の実写写真**専用です（見開き・片ページ・部分段落・図表・付箋の接写いずれも撮影された対象範囲に即して処理し、四辺やページ番号の映り込みを強制しません）。
2. **純ピクセル補正と局所証拠トリミング**：
   - ローカルの純ピクセル曲面補正ツール（環境変数 \`READINGSPACE_SCAN_SCRIPT\` または PATH 上の \`scan-book-page\`）が検出された場合、優先的に実行して**生成AIによる描き直しを行わない行曲面補正・指やノド影の除去・Lab 色保持ホワイトバック正規化**（黄付箋やカラーペン保持は \`--preset color-scan\`、モノクロ本文は \`--preset crisp-gray\`）を行い、各マークの高解像度オリジナル画素クロップを切り出します；
   - ローカル補正ツール未導入時は視覚モデルで原写真を直接読み取るか軽量の原画素傾き補正のみ行い、**生成画像・再描画結果を OCR 根拠や筆跡証拠として代用することは厳禁です**。
3. **ナレッジベース蔵書との照合（任意）**：\`rs_search_knowledge\` や \`rs_list_archives\` で同一書籍の EPUB / PDF がローカルにあるか確認し、不鮮明な印刷文字や正確なページ番号の照合にのみ補助利用します（未撮影箇所や付箋で隠れた本文を勝手に上書きしません）。
4. **全量登録と不確実性の明記**：撮影範囲内の可視マーク（下線・囲み・疑問符・矢印・付箋・図表メモ）を漏れなく登録し、付箋下の非対象文字は推測補完せず、判読困難な手書き文字は「要確認」と明記します。

## 2. 注釈記号体系（電子書籍モードと動的共有）
{{symbol_table}}

### 共通判定ルール
{{judgment_rules}}

## 3. 後段の統合出力：デュアルビュー基準
- **整理記事（元書籍へ紐付く Markdown）**：
  1. 冒頭メタデータ表（書名・ページ範囲・スキャン処理方式・記号定義）＋\`> [!IMPORTANT]\` 3 文の要約；
  2. **1. 原始読書アーカイブ（証拠レイヤー）**：ページ順に全マーク番号（例 \`P027-01\`）、原画素局所画像参照、正確な原文抜粋、マーク種別、手書き原文を網羅（過去履歴を上書きしない）；
  3. **2. 手書き思考と書籍の対話**：付箋と余白の問いかけを際立たせ、著者の主張・読者メモ・AI 分析を明確に分離；
  4. **3. 中核論点体系**：見出しを完結した主張文とし、引用は核心語句のみ太字；
  5. **4. 疑問と用語の解答表**：コーネル 2 カラム形式（左列：問いとページ番号 ｜ 右列：メカニズムと明確な解答）；
  6. **5. 疑問点と境界ガードレール**：主張が成り立つ前提と破綻する反例条件を分解；
  7. **6. アクションリスト**：「発動場面 → 具体行動」のチェックリストで読書ToDo へ転記可能にする。
- **ノートボード（ビジュアルキャンバス \`kind: "essence"\` へ保存）**：
  - **純 CSS・ゼロスクリプトの 2 視点切替構造**（\`<input type="radio">\`＋\`<label>\`、\`<script>\` 不使用、外部リソース不使用、ホスト明暗テーマ変数準拠）：
    - **視点 1「ページ打点対照」**：広画面の左側に \`position: sticky\` のページ全体スキャン画像と番号付き \`.pin\` マーカー（文字被り防止の純 CSS \`<input type="checkbox">\` 表示切替付き）、右側に解説カード（核心句・手書き原文・\`<details>\` 原画素クロップ・AI 解説を収録し、ピン押下で \`:target\` 強調）。狭画面は自動で 1 列表示；
    - **視点 2「総覧とセルフテスト」**：{{visual_layout_guide}} に従い、中核論点・手書きハイライト・\`<details><summary>\` 想起 Q&A カード・境界ガードレールを配置；
    - 後からページを追加する際も既存収録ページを破棄せず累積保持します。

## 4. プレビューと保存確認
{{output_preference}}
- まずチャット上で原始アーカイブの照合要約と整理プレビューを提示し、\`rs_propose_note_organization\` で保存確認カードを表示します（対象の紙書籍が蔵書未登録の場合は、新規登録するか既存蔵書へ紐付けるか先に確認します）。`,
    },
  },

  defaults: {
    fallbackScopeRule: '配置から範囲を判定',
    fallbackActionPrompt: '「{label}」へ分類',
  },

  patchDiff: {
    switchPreset: '記号プリセットを「{title}」へ切替',
    replaceSymbols: '{count} 件のカスタム注釈記号へ置換',
    removeSymbols: '記号を除去：{labels}',
    updateSymbol: '記号「{symbol} {label}」を更新 → {action}',
    addSymbol: '記号「{symbol} {label}」を追加 → {action}',
    updateJudgmentRules: '共通判定ルールを更新',
    updateMode: '整理モード「{title}」を更新',
    addMode: '整理モード「{title}」を追加',
    setDefaultMode: '既定の整理モードを「{title}」に設定',
    setDefaultVisualLayout: '既定のボード配置を「{label}」に設定',
    setSaveBehaviorAsk: '保存方式を「毎回プレビュー確認」に設定',
    setSaveBehaviorDefault: '保存方式を「既定ターゲットを事前選択」に設定',
    setDefaultTargets: '既定の保存先を更新：{labels}',
    keepCurrent: '現在の構成を維持し AI ノート整理ルールを再反映',
  },

  aiCustomizePrompt: {
    optimize:
      'ReadingSpace の「AI ノート整理」設定（注釈記号ライブラリ・整理モード・ボード配置）を最適化してください。\n- 現在有効な記号（{count} 件）：{symbols}\n- 現在の既定モード：{modeTitle} | 既定配置：{layoutLabel}\n1. まず 1〜2 個の短い質問（選択式や簡潔な候補）で、残したい習慣・整理したい点・好みの出力スタイルを確認してください。\n2. 希望をまとめたら、回答末尾で `rs_propose_note_organizer_config` を呼び出して「設定プレビュー・確定カード」を表示し、ワンクリックで反映できるようにしてください（私が文章で直接承認した場合は `rs_update_note_organizer_config` で即時反映しても構いません）。',
    onboard:
      'ReadingSpace「AI ノート整理」の設定ガイドとして、私の読書習慣に合う注釈記号セットと整理モードを一緒に設計してください。\n1. まず 2〜3 個の簡潔な質問（選択式や短い候補を推奨）で次を確認してください：\n   - 普段の読書・メモ方法は？（電子書籍のマーカー中心 / WeRead 手書きノート / 紙書籍の写真メモ / 学術 PDF 精読 / 併用）\n   - 整理後に最も重視する用途は？（要点の高速復習 / 疑問解消とセルフテスト / アクション化 / 複数書籍のテーマ再構成）\n   - 独自の記号や色分けルールがあるか、内蔵プリセットから微調整するか？\n2. 回答をもとに分かりやすい構成案を作り、回答末尾で `rs_propose_note_organizer_config` を呼び出して「AI ノート整理設定プレビュー・確定カード」を表示し、ワンクリックで保存・即時反映できるようにしてください（文章で直接同意した場合は `rs_update_note_organizer_config` で直接保存可能です）。',
  },

  skill: {
    emptySymbolTable:
      '（現在有効な注釈記号はありません。重要度・個人メモ・疑問・アクション項目に沿って構造化分類してください。）',
    tableHeader: '| 番号 | 記号・形態 | 区分 | 意味名称 | 範囲判定ルール | AI 整理アクション | 電子注釈連動 |',
    outputPrefUseDefault:
      'ユーザーは「既定ターゲットを事前選択し承認後に保存」を希望しています：既定ターゲットは【{targets}】。チャット上で整理プレビューとノイズ点検表を示し、`rs_propose_note_organization` で上記項目を事前選択してワンクリック確定できるようにしてください。',
    outputPrefAskEveryTime:
      'ユーザーは「保存前に毎回確認」を希望しています：既定の参考構成は【{targets}】。チャット上で整備提案とカラム要約を提示し、`rs_propose_note_organization` で対話型の保存確認カードを表示したうえで、保存したい成果とノイズ除去の要否を一言確認してください。',
    visualLayoutGuide: '既定のノートボード配置：【{label}（`{id}`）】――{spec}',
    defaultScopeSummary:
      '対象範囲：ユーザーが指定した蔵書・文献（`archiveId` / タイトル）または選択されたハイライトカード群（`highlightIds`）に対して実行します。',
    otherModesHeading: '## 切替可能なその他の整理モード（明示指定時に適用）',
    otherModeItemHeading: '### モード `{id}` · {title}',
    title: '# ReadingSpace AI ノート整理スキル（`readingspace-note-organizer`）',
    subtitle:
      '> 「設定と連携 → AI モデルとプロンプト → AI ノート整理」の注釈記号ライブラリと整理モードからリアルタイム合成され、保存後すぐ反映されます。',
    constraintsHeading: '## ツール連携の制約事項',
    constraintDualInput:
      '- **2 系統入力の自動ルーティング（電子書籍・WeRead ↔ 紙書籍写真）**：ReadingSpace の蔵書や WeRead 同期ハイライトを整理する際は `rs_get_note_organize_bundle` を先に呼び出し、カード群・ノイズ事前判定・手書き画像ローカルパス・ローカル OCR テキストを一括取得します。ユーザーが**紙書籍の実写写真**をアップロード・指定した場合は自動的に下の `paper-photo-scan` フローへ切り替え、純ピクセル補正・忠実読取ののち共通のノートボードと整理記事へ合流させます。',
    constraintMultimodal:
      '- **マルチモーダルとフォールバック**：手書き画像や紙書籍写真を含み現在のモデルが視覚対応の場合は、主要原画像を直接読み取り右ページの囲み本文・手書きメモ・付箋を照合します（OCR と局所証拠は必ず原画素に紐付け、生成再描画で代用しません）。テキスト専用モデルかつローカル OCR 未導入時は既存のテキストアンカーとメモのみで無損失整理し、未解析画像枚数を明記します。',
    constraintSafety:
      '- **保存安全ライン**：まず `rs_propose_note_organization` を呼び出して回答末尾にプレビューと対話型保存確認カードを表示します。ユーザーが文章で明示承認した場合のみ `rs_apply_note_organization` で直接保存できます（ノイズカード削除には `confirmCleanHighlights: true` が必須）。外部 `.obsidian` ボルトのファイル改変は厳禁です。',
    constraintCustomize:
      '- **AI ガイドによる設定カスタム・最適化**：ユーザーが記号ライブラリ・整理モード・ボード配置の調整を望む場合、2〜3 個の簡潔な質問で好みを確認してから `rs_propose_note_organizer_config` で差分確認カードを表示します（明示指示済みの場合は `rs_update_note_organizer_config` で即時反映可能）。',
    currentModeHeading: '## 現在の既定実行モード：`{id}` · {title}',
  },

  ocrInstallPrompt: {
    win32:
      '現在の Windows 環境のパッケージマネージャ（winget や scoop など）を確認し、オープンソース OCR ツール Tesseract と中国語簡体字（chi_sim）・英語（eng）言語パックのローカル導入、PATH 設定、および認識動作の検証コマンド実行を手伝ってください。実行前にコマンド内容を説明し、私の承認を得てから進めてください。',
    linux:
      '現在の Linux 環境のパッケージマネージャ（apt・dnf・pacman など）を確認し、オープンソース OCR ツール Tesseract と中国語簡体字（chi_sim）・英語（eng）言語パックのローカル導入、および導入後の検証コマンド実行を手伝ってください。実行前にコマンド内容を説明し、私の承認を得てから進めてください。',
    darwin:
      '現在の macOS 環境のコマンドライン環境（Homebrew など）を確認し、オープンソース OCR ツール Tesseract と中国語簡体字（chi_sim）・英語（eng）言語パックのローカル導入、および導入後の検証コマンド実行を手伝ってください。実行前にコマンド内容を説明し、私の承認を得てから進めてください。',
  },

  chatPrompt: {
    scopeArchive:
      '`readingspace-note-organizer` スキルを使い、【{modeTitle}（modeId: {modeId}）】モードで蔵書『{archiveTitle}』（archiveId: `{archiveId}`）の全ハイライトとメモを整理してください。',
    scopeSelection:
      '`readingspace-note-organizer` スキルを使い、【{modeTitle}（modeId: {modeId}）】モードで選択中の {count} 枚のハイライトカード（highlightIds: {ids}）を整理してください。',
    step1:
      '1. まず `rs_get_note_organize_bundle` を呼び出して全ハイライト・ノイズ候補・手書き画像/OCR 情報を取得してください。ノートボード配置は【{layoutLabel}（`{layoutId}`）】を優先してください。',
    step2OcrReady:
      '2. 対象には {count} 枚の手書き・ページスナップショットが含まれます：視覚対応モデルであれば原画像を直接読み取って手書き記号と右ページ本文を確認し、ローカル OCR 補助テキストとも照合してください。',
    step2OcrMissing:
      '2. 対象には {count} 枚の手書き・ページスナップショットが含まれます（ローカル OCR 未導入）：視覚対応モデルなら画像を直接読み取って手書きメモと右ページ本文を補完し、テキスト専用モデルの場合は無損失フォールバックで整理して冒頭に未解析枚数を明記してください。',
    step3:
      '3. まず回答内で整備提案とカラム整理プレビューを示し、`rs_propose_note_organization` を呼び出して対話型の保存確認カードを生成してください（私の承認後に保存または削除を行います）。',
  },

  noise: {
    doodlePlaceholder: '[手書きページ]',
    testCard: 'テスト・試し書き候補',
    shortFragment: '極短の断片ハイライト（メモなし）',
    duplicateReview: '主ハイライトと重複する感想二重データ（rv-）',
    duplicateDoodle: '同一章内で重複度の高い旧手書きカード',
  },

  env: {
    currentSystem: '現在のOS',
    availableFallback: '利用可能',
    scanToolReady: '紙書籍の純ピクセル曲面補正スクリプト準備完了（{command} · 曲面補正・カラー付箋背景処理対応）',
    scanToolMissing:
      'ローカルの紙書籍補正スクリプトは未検出です（任意で scan-book-page または READINGSPACE_SCAN_SCRIPT を設定可能。未設定でも視覚モデルで原写真を直接読取できます）',
    ocrMissing:
      'ローカル OCR 未検出（テキスト専用モデルの補助用として任意導入。視覚対応モデルは画像を直接読取できます）',
    ocrMissingChiSim:
      'Tesseract（{version}）を検出しましたが、簡体字言語パック chi_sim が不足しています。中国語読取には追加導入を推奨します',
    ocrReadyWithEng: 'ローカル OCR 準備完了（{version} · chi_sim / eng 対応）',
    ocrReadyChiOnly: 'ローカル OCR 準備完了（{version} · chi_sim 対応）',
  },

  service: {
    missingTargetError: '整理対象の archiveId / 書名を指定するか、highlightIds カード一覧を渡してください',
    defaultVisualTitleWithBook: 'ノートボード · 『{title}』',
    defaultVisualTitle: 'AI ノートボード',
    defaultDocTitleWithBook: 'AI 整理記事 · 『{title}』',
    defaultSelectionDocTitle: '厳選カード整理記事',
    defaultDocAuthor: 'ReadingSpace AI ノート整理',
    skippedUnconfirmedClean:
      '{count} 枚のノイズカード除去をスキップしました：削除前にユーザーの明示承認（confirmCleanHighlights: true）が必要です',
    mindMapJsonLabel: 'AI ノート整理マインドマップ rootJson',
    defaultMindMapTitleWithBook: '整理マップ · 『{title}』',
  },

  settings: {
    title: 'AI ノート整理',
    statusBadge: '{count} 件の記号が有効 · {mode}',
    subtitle:
      '電子書籍・WeRead 手書きと紙書籍写真の両方に対応。ノイズ整理や手書き補完を行い、「ノートボード」と元書籍へ紐付く「整理記事」を生成します。保存後すぐ反映され、DSH の再起動は不要です。',
    restoreAllAria: 'AI ノート整理設定をすべて既定に戻す',
    restoreAllTitle: '既定のサンプル記号・5 つの整理モード・既定配置を復元（自作モードは保持）',
    toastRestoredAll: '「AI ノート整理」の設定をすべて既定に戻しました',

    bannerTitle: '設定に迷ったら？AI が数問の質問で最適にセットアップします',
    bannerDesc:
      '手入力は不要です。AI が読書スタイルと復習習慣を尋ね、チャット上に設定プレビューカードを生成。ワンクリックで即時反映できます。',
    aiOnboardAria: 'AI にノート整理設定をカスタムしてもらう',
    aiOnboardTitle: 'DSH チャットで AI が読書スタイルをヒアリングし、記号ライブラリと配置を一括設計します',
    aiOnboardLabel: 'AI にカスタムを依頼',
    aiOptimizeAria: 'AI で現在の設定を最適化',
    aiOptimizeTitle: '現在の記号ライブラリと配置をチャットへ送り、自然言語でスリム化や調整を依頼します',
    aiOptimizeLabel: 'AI で現在設定を最適化',
    composerOnboardLabel: 'AI ノート整理設定カスタム',
    composerOptimizeLabel: 'AI ノート整理設定の最適化',
    toastOnboardInserted: 'DSH 入力欄にガイド指示を挿入しました。送信すると AI が 2〜3 問で設定を整えます',
    toastOptimizeInserted: 'DSH 入力欄に最適化指示を挿入しました。調整したい習慣を追記して送信できます',
    toastCustomizeCopied: 'AI カスタム用プロンプトをコピーしました。DSH チャットへ貼り付けて送信してください',

    step1Title: '1. 記号プリセットを選択（すぐ使え、カスタムはローカル保存）',
    customSystemBadge: '現在はローカルのカスタム記号体系',
    applyPresetAria: '記号プリセットを適用：{title}',
    toastPresetApplied: '「{title}」へ切り替え、即時反映しました',

    step2Title: '2. 既定の整理モード',
    setDefaultModeAria: '「{title}」を既定の整理モードに設定',
    toastDefaultModeSwitched: '既定の整理モードを「{title}」へ切り替えました',

    step3Title: '3. ノートボードの既定配置',
    selectLayoutAria: 'ノートボード配置を選択：{label}',
    toastLayoutSwitched: 'ノートボードの既定配置を「{label}」へ切り替えました',

    step4Title: '4. 保存確認方式と既定の保存先',
    step4Desc: '保存前に必ずプレビューが表示され、ノイズカードの削除には常にチェック確認が必要です',
    saveBehaviorGroupAria: '保存確認方式',
    saveBehaviorAsk: '保存前に毎回確認',
    saveBehaviorDefault: '既定の組合せを事前選択',
    toastSaveBehaviorSwitched: '保存確認方式を「{label}」へ切り替えました',
    toastKeepOneTarget: '既定の保存先は少なくとも 1 つ残してください',
    toastTargetsUpdated: '既定の保存先を更新し、即時反映しました',

    symbolsDrawerCollapseAria: 'カスタム注釈記号ライブラリを折りたたむ',
    symbolsDrawerExpandAria: 'カスタム注釈記号ライブラリを展開',
    symbolsDrawerTitle: '詳細：カスタム注釈記号リスト',
    symbolsDrawerStats: '{enabled}/{total} 件有効（余白マーク {margin} · 本文マーク {inline}）',
    expandEdit: '展開して編集',
    symbolFilterGroupAria: '記号の位置で絞り込み',
    filterAll: 'すべて ({count})',
    filterMargin: '余白マーク ({count})',
    filterInline: '本文マーク ({count})',
    addSymbolAria: '注釈記号を追加',
    addSymbolTitle: '独自の読書マークと AI 処理ルールを 1 件追加',
    addSymbolLabel: '記号を追加',
    restoreSymbolsAria: '既定のサンプル記号に戻す',
    restoreSymbolsTitle: '既定の電子書籍サンプル記号を復元（自作記号は保持）',
    restoreSymbolsLabel: '既定サンプルに戻す',
    toastSymbolsRestored: '既定のサンプル記号に戻しました（自作記号は保持）',

    addSymbolHeading: 'カスタム注釈記号を追加',
    fieldSymbolHint: '記号（例：※ / !!）',
    fieldSymbolPlaceholder: '例：※',
    fieldLabel: '意味名称',
    fieldLabelPlaceholder: '例：名言コレクション',
    fieldCategory: '記入位置',
    optionMarginFull: '余白マーク（文字の外側）',
    optionInlineFull: '本文マーク（文字の上・囲み）',
    fieldActionPromptCore: 'AI にどう整理してほしいか（中核指示）',
    fieldActionPromptPlaceholder: '例：「名言抜粋」へ分類し、執筆引用向けに原文と出典を保持する',
    fieldScopeQuickSelect: '対象範囲の判定（プリセット選択）',
    optionCustomRule: 'カスタムルール',
    fieldScopeExtra: '範囲の補足説明（任意）',
    cancelAddSymbolAria: '記号追加をキャンセル',
    confirmAddSymbolAria: '記号の追加を確定',
    confirmAddSymbolTitle: 'このカスタム記号を保存して有効化',
    confirmAddSymbolLabel: '追加して反映',
    toastSymbolRequired: '記号と意味名称の両方を入力してください',
    toastSymbolEditRequired: '記号と意味名称は空にできません',
    toastSymbolCreated: 'カスタム記号「{label}」を追加し、即時反映しました',
    toastSymbolSaved: '記号「{label}」を保存し、即時反映しました',
    toastSymbolReordered: '記号の並び順を更新しました',
    toastSymbolEnabled: '記号「{label}」を有効にしました',
    toastSymbolDisabled: '記号「{label}」を無効にしました',
    toastSymbolDeleted: 'カスタム記号「{label}」を削除しました',

    enableSymbolAria: '記号 {label} を有効化',
    customBadge: '自作',
    moveUpAria: '記号 {label} を上へ移動',
    moveUpLabel: '上へ',
    moveDownAria: '記号 {label} を下へ移動',
    moveDownLabel: '下へ',
    editSymbolAria: '記号 {label} を編集',
    editSymbolTitle: '記号のルールと AI アクションを編集',
    editLabel: '編集',
    deleteSymbolAria: 'カスタム記号 {label} を削除',
    deleteSymbolTitle: 'このカスタム記号を削除',
    aiActionLine: 'AI アクション：{action}',
    fieldSymbolForm: '記号・形態',
    fieldSymbolFormPlaceholder: '例：★ | ☆',
    fieldLabelEditPlaceholder: '例：重点習得',
    optionMarginShort: '余白マーク（文字外）',
    optionInlineShort: '本文マーク（文字上）',
    fieldLinkedStyle: '連動ハイライト書式',
    optionUnlinked: '連動しない',
    fieldLinkedColor: '連動カラー',
    fieldActionPromptEdit: 'AI にどう整理してほしいか（処理アクション）',
    fieldActionPromptEditPlaceholder: 'この記号を見つけた時の分類・要約方法を指示します',
    fieldScopeQuickEdit: '対象範囲の判定（クイック選択）',
    fieldScopeDetail: '対象範囲の詳細ルール',
    fieldScopeDetailPlaceholder: '範囲判定ルールを入力',
    cancelEditSymbolAria: '記号編集をキャンセル',
    saveSymbolAria: '記号の変更を保存',
    saveSymbolTitle: '記号を保存して即時反映',
    saveSymbolLabel: '記号を保存',

    rulesCollapseAria: '共通判定ルールを折りたたむ',
    rulesExpandAria: '共通判定ルールの編集を展開',
    rulesButtonTitle: '注釈種別の振り分け、個人メモ優先、手書きマークの参照基準',
    rulesCollapseLabel: '共通判定ルールを閉じる',
    rulesExpandLabel: '共通判定ルールを編集',
    rulesTextareaAria: '共通判定ルール',
    restoreRulesAria: '既定の判定ルールに戻す',
    toastRulesRestored: '既定の判定ルールに戻しました',
    saveRulesAria: '判定ルールを保存',
    saveRulesLabel: 'ルールを保存',
    toastRulesSaved: '共通判定ルールを保存し、即時反映しました',

    modesDrawerCollapseAria: '整理モードとプロンプトテンプレートを折りたたむ',
    modesDrawerExpandAria: '整理モードとプロンプトテンプレートを展開',
    modesDrawerTitle: '詳細：整理モードと Skill プロンプトテンプレート',
    modesDrawerStats: '全 {count} テンプレート · 変数注入とリアルタイム Skill プレビュー対応',
    addModeAria: '新しい整理モードを作成',
    addModeTitle: 'カスタム整理モードとプロンプトテンプレートを新規作成',
    addModeLabel: '新規モード',
    skillPreviewCloseAria: '動的 Skill プレビューを閉じる',
    skillPreviewOpenAria: '動的 Skill をプレビュー',
    skillPreviewTitle: '現在の記号表とモードから合成された readingspace-note-organizer Skill 全文を表示',
    skillPreviewCloseLabel: 'Skill プレビューを閉じる',
    skillPreviewOpenLabel: '動的 Skill をプレビュー',

    addModeHeading: 'カスタム整理モードを新規作成',
    fieldModeTitle: 'モード名',
    fieldModeTitlePlaceholder: '例：論文メソッド深掘り',
    fieldModeShortLabelHint: '短縮名（4〜6 文字目安）',
    fieldModeShortLabelPlaceholder: '例：手法深掘',
    fieldModeDesc: '一行説明',
    fieldModeDescPlaceholder: 'メニューや設定に表示する簡潔な説明',
    fieldModeTemplateAdd: 'プロンプトテンプレート本文（動的変数に対応）',
    cancelAddModeAria: '新規モード作成をキャンセル',
    saveNewModeAria: '新規モードを保存',
    saveNewModeLabel: 'モードを保存',
    newModeDefaultTemplate:
      '# カスタム整理モード\n\n{{scope_summary}}\n\n## 注釈記号テーブル\n{{symbol_table}}\n\n## 判定ルール\n{{judgment_rules}}\n\n## 出力と確認\n{{visual_layout_guide}}\n{{output_preference}}',
    toastModeRequired: 'モード名とテンプレート本文を入力してください',
    toastModeEditRequired: 'モード名とテンプレート本文は空にできません',
    toastModeCreated: '整理モード「{title}」を追加し、即時反映しました',
    toastModeSaved: '整理モード「{title}」を保存し、即時反映しました',
    toastModeDefaultSet: '「{title}」を既定の整理モードに設定しました',
    toastModeRestored: '「{title}」の既定テンプレートを復元しました',
    toastModeDeleted: '自作モード「{title}」を削除しました',

    defaultBadge: '既定',
    customizedBadge: 'カスタム済み',
    customModeBadge: '自作モード',
    setModeDefaultAria: '「{title}」を既定の整理モードに設定',
    setModeDefaultTitle: '「ノート整理」押下時に既定でこのモードを使用します',
    setModeDefaultLabel: '既定に設定',
    editModeAria: '「{title}」テンプレートを編集',
    editModeTitle: 'この整理モードの Skill プロンプトテンプレートを展開して直接編集',
    collapseModeEditor: 'テンプレートを閉じる',
    editModeLabel: 'テンプレート編集',
    restoreModeAria: '「{title}」の既定テンプレートに戻す',
    restoreModeTitle: 'この内蔵モードを既定のプロンプトテンプレートへ復元',
    deleteModeAria: '自作モード {title} を削除',
    deleteModeTitle: 'このカスタム整理モードを削除',
    fieldModeShortLabel: '短縮名',
    insertVariablePrompt: 'クリックして動的変数を挿入：',
    insertVariableAria: '変数 {label} を挿入',
    fieldModeTemplateEdit: 'Skill プロンプトテンプレート',
    cancelEditModeAria: 'テンプレート編集をキャンセル',
    saveModeAria: 'テンプレートを保存して反映',
    saveModeLabel: '保存して即時反映',
    skillPreviewPrefix: 'DSH モデルへ動的注入される ',
    skillPreviewSuffix: ' のリアルタイムプレビュー',

    envDrawerCollapseAria: 'クロスプラットフォーム画像認識・ローカル OCR 状態を折りたたむ',
    envDrawerExpandAria: 'クロスプラットフォーム画像認識・ローカル OCR 状態を展開',
    envDrawerTitle: 'クロスプラットフォーム画像認識・ローカル OCR 環境',
    envSummaryReady: '{platform} · ローカル OCR 準備完了',
    envSummaryFallback: '{platform} · テキスト無損失モード利用可能（ローカル OCR は任意）',
    envDetecting: 'ローカル環境を検出中…',
    viewDetails: '詳細を見る',
    envPlatformLine: '現在のOS：{platform}（Windows / macOS・Desktop / Web 対応）',
    detectingShort: '検出中',
    recheckEnvAria: 'ローカル OCR 環境を再検出',
    recheckEnvTitle: 'ローカルの Tesseract と言語パックの状態を再確認します',
    recheckingLabel: '検出中…',
    recheckLabel: '再検出',
    toastEnvReady: 'ローカル OCR 環境は準備完了です',
    toastEnvChecked: '環境チェックが完了しました',
    toastEnvFailed: '環境チェックに失敗しました',
    channelVisionTitle: 'メイン経路（推奨 · マルチモーダル視覚モデル）',
    channelVisionDesc:
      '：DSH セッションで視覚対応モデルを選択している場合、WeRead 見開き手書きや記号を直接読み取ります。',
    channelOcrTitle: 'テキスト専用モデル向けオフライン補助（ローカル OCR）',
    channelOcrPrefix: '：',
    channelOcrDetecting: 'ローカルの Tesseract と言語パックを検出中…',
    channelFallbackTitle: '無損失テキストフォールバック',
    channelFallbackDesc:
      '：視覚モデルもローカル OCR も未導入の場合でも、テキストハイライトと手動メモは完全に整理でき、未解析の手書き枚数を明記します。',
    channelScanTitle: '紙書籍写真の純ピクセル曲面補正（任意）',
    channelScanPrefix: '：',
    channelScanDetecting: 'ローカルの scan-book-page / READINGSPACE_SCAN_SCRIPT を検出中…',
    copyInstallPromptAria: 'AI セルフガイド用ローカル OCR 導入プロンプトをコピー',
    copyInstallPromptTitle:
      'DSH チャットへ貼り付けると、お使いの OS に合わせて AI が Tesseract と言語パックの導入を案内します（外部 URL なし）',
    copyInstallPromptLabel: '導入補助プロンプトをコピー',
    toastInstallPromptCopied: '導入補助プロンプトをコピーしました。DSH チャットへ貼り付けて送信してください',
    toastInstallPromptExpanded: 'プロンプトを展開しました。手動で選択してコピーできます',
    hideInstallPromptAria: '導入補助プロンプトを非表示',
    previewInstallPromptAria: '導入補助プロンプトをプレビュー',
    toggleInstallPromptTitle: '導入プロンプトの原文を表示または非表示にします',
    hideInstallPromptLabel: 'プロンプトを閉じる',
    viewInstallPromptLabel: 'プロンプトを見る',
  },

  authCard: {
    toastSaved: 'AI ノート整理の成果とカード更新を保存しました',
    sectionAria: 'AI ノート整理 · プレビューと保存：{title}',
    collapseAria: '整理プレビューを折りたたむ',
    expandAria: '整理プレビューを展開',
    tabsAria: 'AI ノート整理プレビュータブ',
    tabVisual: 'ノートボード',
    tabDoc: '整理記事',
    tabCards: 'カード整備 ({count})',
    tabActions: 'ToDo・マップ ({count})',
    cleanSectionHeading: '除去予定のノイズカード（{selected}/{total} 件選択 · 独立ライブラリからのみ削除）',
    enrichSectionHeading: '補完予定の手書き文字起こし注釈・タグ（{selected}/{total} 件選択）',
    enrichCommentPrefix: '補完メモ：{comment}',
    todosSectionHeading: '読書ToDo への登録予定（{count} 件）',
    syncMindMapPrefix: 'マインドマップ同期：',
    targetVisual: 'ビジュアルキャンバスへ保存（ノートボード）',
    targetDocAttached: '元書籍へ紐付け（整理記事）',
    targetDocStandalone: '整理記事を保存',
    targetTodos: '読書ToDo へ登録 ({count})',
    targetMindMap: 'マインドマップを同期',
    footerSummary: '確定後に原子的保存（ノイズ除去：{clean} · カード補完：{enrich}）',
    confirmAria: 'AI ノート整理結果を確定して保存',
    confirmTitle: '選択したノートボード・整理記事・カード整備内容をライブラリへ保存します',
    confirmLabel: '確定して保存',
    appliedHeading: 'AI ノート整理を保存しました',
    appliedCleaned: ' · ノイズ除去 {count} 枚',
    appliedEnriched: ' · カード補完 {count} 枚',
    appliedTodos: ' · ToDo 登録 {count} 件',
    openVisualAria: 'ノートボードを見る',
    openVisualTitle: '生成されたノートボードをビジュアルキャンバスで開く',
    openVisualLabel: 'ノートボードを見る',
    openDocAria: '整理記事を読む',
    openDocTitle: '生成された整理記事を集中リーダーで開く',
    openDocLabel: '整理記事を読む',
    openMindMapAria: 'マインドマップを見る',
    openMindMapTitle: '同期されたマインドマップを開く',
    openMindMapLabel: 'マップを見る',
  },

  configCard: {
    toastSaved: '「AI ノート整理」設定を保存し、即時反映しました（DSH 再起動不要）',
    sectionAria: 'AI ノート整理設定の確定カード：{title}',
    collapseAria: '設定提案を折りたたむ',
    expandAria: '設定提案を展開',
    diffHeading: '適用予定の変更（計 {count} 件）',
    snapshotSummary: '反映後の構成：既定モード「{mode}」 · ボード配置「{layout}」 · {count} 件の注釈記号を有効化',
    symbolTooltip: '{label}：{action}',
    footerHint: '確定すると設定へ保存され、DSH を再起動せずに動的 Skill が即時更新されます',
    confirmAria: 'AI ノート整理設定の適用を確定',
    confirmTitle: '上記の設定を保存して即時反映します',
    confirmLabel: '確定して即時反映',
    appliedSummary: '保存・反映済み（{count} 件の記号が有効 · 設定画面でいつでも微調整可能）',
    openSettingsAria: 'AI ノート整理設定を開く',
    openSettingsTitle: '設定画面へ移動して適用した構成を確認・微調整する',
    openSettingsLabel: '設定を見る',
  },
} as const satisfies ExactLocaleSchema<typeof zhOrganizer>
