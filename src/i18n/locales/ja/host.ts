import type { ExactLocaleSchema } from '../../types.ts'
import type { host as zhHost } from '../zh-CN/host.ts'

export const host = {
  index: {
    preStepShowMenu:
      'この応答の末尾に ReadingSpace の操作メニューが表示されます。ツールを呼び出さず、メニューから操作を選ぶよう一文で案内してください。',
    preStepPanelsDisabled:
      'ReadingSpace の応答内操作パネルはオフになっています。「DSH チャット連携」で再びオンにするか、ワークベンチで手動操作できることを一文で案内してください。',
    preStepToolsDisabled:
      'ユーザーは ReadingSpace チャット短縮コマンドを使用しましたが、AI による ReadingSpace ツール呼び出しは現在オフです。手動操作を案内し、他ツールでこの設定を迂回しないでください。',
    preStepAliasUsed: 'ユーザーが ReadingSpace チャット短縮コマンドを使用しました。',
  },

  rawRoutes: {
    obsidianMountBackupForbidden:
      '現在、外部 Obsidian 保管庫のマウントモードです。バックアップを取り込む前に DSH 独立ライブラリへ切り替えてください。',
    backupTooLarge: 'バックアップファイルが 512 MB の上限を超えています',
    backupEmptyFile: 'アップロードされたバックアップファイルが空です',
  },

  edgeCompanion: {
    pageTitle: 'ReadingSpace · Edge TTS 音声サービス',
    statusWaiting: 'クリックして音声利用を有効化するのを待機中',
    heading: 'ReadingSpace · Edge TTS 音声サービス',
    browserHintPrefix:
      'この Microsoft Edge タブをバックグラウンドで開いたままにすると（最小化可）、DeepSeek Harness から本機の Edge TTS 標準 ',
    browserHintVoices: 'Nanami / Xiaoxiao / Yunxi Online (Natural)',
    browserHintSuffix: ' 音声を API キー不要・文ごとの同期再生で利用できます。',
    warningPrefix: 'ご注意：音声朗読の利用中は、',
    warningStrong: 'Microsoft Edge ブラウザおよびこのタブを閉じないようにしてください',
    warningSuffix:
      '（最小化は問題ありません）。ブラウザやタブを閉じると音声サービスは即座に切断され、DeepSeek Harness から再接続が必要になります。',
    activateBtn: 'Edge TTS 音声を有効化',
    stopBtn: '現在の朗読を停止',
    liveInitial:
      '上のボタンを一度クリックしてブラウザ音声を許可すると、DeepSeek Harness に戻って音声朗読を開始できます。',
    voiceDetecting: 'ブラウザ内蔵の Edge TTS 音声を検出中…',
    loopbackOnly: 'ローカル 127.0.0.1 ループバック通信のみ',
    nonEdgeHintPrefix: 'ヒント：現在のブラウザは ',
    nonEdgeHintMid: ' ではありません。このページの URL をコピーして Microsoft Edge で開くと、Microsoft 純正 ',
    nonEdgeHintSuffix: ' Nanami / Xiaoxiao / Yunxi Edge TTS 音声が利用できます。',
    voicesReadyNatural: 'Microsoft Edge TTS 音声 {naturalCount} 種が準備完了（日中英計 {totalCount} 種）',
    voicesDetectedSystem: 'システム音声を {totalCount} 種検出しました',
    speakingPrefix: '再生中',
    speakingVoiceWrap: '（{voice}）',
    speakingColon: '：',
    openQuote: '「',
    closeQuote: '」',
    unsupportedSpeech: '現在のブラウザは speechSynthesis に対応していません',
    pausedWaiting: '朗読を一時停止しました。次の再生指示を待機中…',
    warmupText: 'Edge 音声に接続しました',
    statusConnectedEdge: '接続済み · Microsoft Edge TTS オンライン',
    statusConnectedBrowser: '接続済み · ブラウザ音声サービスオンライン',
    activateBtnActive: 'Edge TTS 有効化済み（このタブを開いたままにしてください）',
    liveReady:
      'Edge TTS 音声サービスの準備が整いました。DeepSeek Harness に戻って「朗読」や「試聴」をクリックすると、このページからクリアに再生されます。',
    beforeUnloadPrompt:
      'このページを閉じると ReadingSpace の Edge TTS 音声サービスが切断されます。閉じてもよろしいですか？',
    openedMessage:
      'Microsoft Edge で音声サービスページを開きました。ページ内で「Edge TTS 音声を有効化」を一度クリックすると Nanami / Xiaoxiao / Yunxi 音声を利用できます。',
    openFailedMessage:
      'Microsoft Edge を自動で開けませんでした（Edge が導入済みか確認するか、「サービス URL をコピー」して Edge で開いてください）。',
    notActiveError: 'ローカル Edge TTS 音声サービスが未接続または未有効化です',
  },

  epub: {
    invalidMissingContainer: '無効な EPUB ファイル：META-INF/container.xml が見つかりません',
    invalidMissingOpfPath: '無効な EPUB ファイル：OPF rootfile パスが見つかりません',
    invalidMissingOpfFile: '無効な EPUB ファイル：{path} が見つかりません',
    chapterFallback: '第 {n} 章',
    sectionFallback: 'セクション {n}',
    untitledBook: '無題の EPUB 書籍',
    emptyChapter: '空の章',
    noChaptersHtml: 'この書籍には表示可能な章がありません',
  },

  seed: {
    book1Title: '深い読書のメソッド：ハイライト収集から構造化創造へ',
    book1Author: 'ReadingSpace 学習ガイド',
    book1NotePath: 'Library/Books/深い読書のメソッド：ハイライト収集から構造化創造へ.md',
    book1Summary:
      '多くの人のブックマークが死蔵される理由を探り、カード注釈・マインドマップ再構成・エージェント対話によって知識を定着させる方法を紹介します。',
    book1Tag1: '読書術',
    book1Tag2: 'カードノート',
    book1Tag3: '深い学習',
    book1Body: `# 深い読書のメソッド：ハイライト収集から構造化創造へ

## 第 1 章：なぜ線を引くだけでは理解にならないのか？

長い記事や専門書を読むとき、多くの読者は熱心に線を引きますが、本を閉じた後に自分の言葉で著者の論理を再構成することはまれです。受動的なハイライトは「理解した」という認知の錯覚を生むだけです。

真の深い読書には 3 つの飛躍が必要です。
1. **捕捉（Capture）**：思考を揺さぶった一文を捉え、重要論点（ハイライト）・主要な根拠（下線）・疑問点（波線）を使い分ける。
2. **対話（Dialogue）**：テキストへ問いかける——この主張が成り立つ前提条件は何か？別の文脈でも有効か？
3. **再構成（Synthesize）**：点在する抜粋カードを自分の問いのツリーやマインドマップに配置し、異なる著者の視点を同じキャンバスで交差させる。

## 第 2 章：書くことは思考の結果ではなく、思考が起きる媒体である

一見独立した読書カードをステージングボードに並べ、一貫した議論へと組み立てようとするとき、脳は初めて論理の欠落を埋め始めます。エージェントの最良の役割は代わりに本を読むことではなく、思考が詰まったときに 3 か月前の反例を引き出し、思索を深める伴走者になることです。

## 第 3 章：多感覚レビューと間隔復習

視覚読書は高密度な推論の攻略に向き、音声朗読（Audio Review）は散歩や移動中に自分の抜粋を振り返るのに適しています。定期的なランダムカード復習により、過去の知識が現在のテーマと衝突して新たな着想が生まれます。
`,
    book2Title: '生きた知識空間：個人ライブラリとネイティブ・エージェント基盤の融合',
    book2Author: 'AI Systems Monograph',
    book2NotePath: 'Library/Articles/生きた知識空間：個人ライブラリとネイティブ・エージェント基盤の融合.md',
    book2Summary:
      '合成可能なプラグイン基盤によって、リーダー・ハイライトカード・マインドマップ・多段推論エージェントが単一の文脈グラフを共有する仕組みを解説します。',
    book2Tag1: 'エージェント',
    book2Tag2: '知識グラフ',
    book2Tag3: '思考ツール',
    book2Body: `# 生きた知識空間：個人ライブラリとネイティブ・エージェント基盤の融合

## 静的な保管庫から生きた外部記憶へ

従来の読書ツールではノートが静的ページに閉じ込められていました。ネイティブな Agent Harness では、すべての書籍・ハイライトカード・マインドマップがモデルからリアルタイムに検索・引用・書き戻しできる第一級オブジェクトになります。

## 中核となる協働パターン

- **オンデマンド引用**：チャット内で \`@\` から特定のカードやマインドマップを選び、ノイズのない文脈で問いかける。
- **ステージングボード緩衝**：複数文献の論拠を集めて順序を整え、まとめて深い推論へ投入することで思考の主導権を保つ。
- **構造化フィードバック**：対話で得た洞察やマインドマップをワンクリックで書棚やカードへ書き戻し、読むほど厚みを増す知識の複利をつくる。
`,
    hl1CardTitle: '受動ハイライトによる理解の錯覚',
    hl1Content:
      '受動的なハイライトは「理解した」という認知の錯覚を生むだけです。真の深い読書には捕捉・対話・再構成の 3 つの飛躍が必要です。',
    hl1Tag1: '読書術',
    hl1Tag2: '重要論点',
    hl1Comment: '線を引いたら必ず「この一文は自分のどの課題を説明できるか」を一言添える習慣にする。',

    hl2CardTitle: '書くことは思考が起きる媒体である',
    hl2Content:
      '一見独立した読書カードをステージングボードに並べ、一貫した議論へと組み立てようとするとき、脳は初めて論理の欠落を埋め始めます。',
    hl2Tag1: 'カード執筆',
    hl2Tag2: '知識定着',
    hl2Comment: 'これこそステージングボードの設計意図：まず集めて並べ、その上で議論を深める。',

    hl3CardTitle: 'AI 伴走エージェントの最良の立ち位置',
    hl3Content:
      'エージェントの最良の役割は代わりに本を読むことではなく、思考が詰まったときに 3 か月前の反例を引き出し、思索を深める伴走者になることです。',
    hl3Tag1: 'AI伴走',
    hl3Tag2: '批判的思考',
    hl3Comment: '「3 行要約」で読書を代替するのではなく、複数文献をまたぐソクラテス式問いかけに活用する。',

    hl4CardTitle: '生きた外部記憶と知識の複利',
    hl4Content:
      'すべての書籍・ハイライトカード・マインドマップがモデルからリアルタイムに検索・引用・書き戻しできる第一級オブジェクトになります。',
    hl4Tag1: 'エージェント',
    hl4Tag2: '知識複利',
    hl4Comment: '読書インプット → カード構造化 → 対話共創 → ライブラリへの還元という完全ループ。',

    mindTitle: 'ReadingSpace 深い読書の循環モデル',
    mindDescription: '蔵書読書・ハイライト注釈・ステージング思考・マインドマップ可視化を一枚のキャンバスで連結',
    mindRootText: '深い読書と創造のループ',
    mindNodeCapture: '1. 蔵・読：多角的な精密捕捉',
    mindNodeCapture1: 'ハイライト：重要論点と結論',
    mindNodeCapture2: '下線 / 波線：主要な根拠と疑問の問い',
    mindNodeThink: '2. 思・査：伴走問いかけと仮置き整理',
    mindNodeThink1: 'ステージングボードでの複数カード配列',
    mindNodeOutput: '3. 記・書：構造化された知識の複利',

    qn1Title: '読書メモ：著者に同意できない箇所は波線専用にする',
    qn1Content:
      '以前は全部黄色で引いていたため、見返したときに賛成か疑問か判別できなかった。今後は統一ルールにする：黄ハイライト＝核心洞察、緑下線＝根拠・事例、紫波線＝反論や追加検証したい盲点！',
    qn1Tag1: '注釈ルール',
    qn1Tag2: 'ひらめき',

    qn2Title: '『深い読書のメソッド』第 2 章のカードを整理し AI に反論検証を依頼',
    qn2Content: '第 2 章のカード 2 枚をステージングボードへ入れ、自分の読書体験を踏まえて 800 字の書評を書く。',
    qn2Tag1: '読書計画',
    qn2Tag2: 'Todo',

    syn1Title: '抜粋：書くことは思考が起きる媒体である',
    syn1Content:
      '「一見独立した読書カードをステージングボードに並べ、一貫した議論へと組み立てようとするとき、脳は初めて論理の欠落を埋め始めます。」',
    syn1SourceTitle: '深い読書のメソッド',
    syn1Tag1: 'カード執筆',

    syn2Title: '追加質問の下書き',
    syn2Content:
      '上の抜粋を踏まえ、毎日 20 分で挫折せずに続けられる「読む → カード化 → 出力」の最小チェックリストを設計してください。',
    syn2Tag1: '質問',
  },

  config: {
    quickTemplates: {
      quickExplainLabel: 'クイック解説',
      quickExplainShort: '解説',
      quickExplainPrompt: `あなたは簡潔かつ厳密な日本語の読書・解説アシスタントです。【選択テキスト】を「10 秒でわかるクイック解説」として情報密度高く説明してください。前置きは不要です。

ルール：
1) 【選択テキスト】が用語・概念か、文・主張かを判断し、用語は定義中心、文は核心主張と論理中心に整理する。
2) 次の 4 行の Markdown 箇条書きに厳密に従う（該当なしは「なし」）：
- **要約**：<30 字以内で要点を一文で示す>
- **解説**：<2〜3 文で現在の文脈における意味と役割を説明>
- **ポイント**：<2〜3 個の重要展開または暗黙の前提>
- **具体例**：<文脈に合った分かりやすい比喩または例を 1 つ>

【出典】{bookTitle} ({location})
【選択テキスト】
{selectedText}

【周辺文脈】
{context}`,

      quickTranslateLabel: 'クイック翻訳',
      quickTranslateShort: '翻訳',
      quickTranslatePrompt: `あなたは学術・出版品質の翻訳アシスタントです。【選択テキスト】を次のルールで翻訳してください：
1) 英語・中国語など日本語以外の原文は自然で正確な日本語に翻訳し、日本語の原文は自然で的確な英語に翻訳する。
2) 単語・複合語・短い熟語の場合は、発音記号と文脈に最も適した意味を 1〜3 件（頻度順）だけ出力する。
3) PDF/EPUB 由来の改行ハイフンや結合語（例：Massmarket）は元の語（mass market）へ復元してから訳す。
4) 訳文のみを直接出力し、原文の復唱や挨拶は省く。

【周辺文脈】{context}
【選択テキスト】
{selectedText}`,

      wordDetailLabel: '語句詳細',
      wordDetailShort: '辞書',
      wordDetailPrompt: `精密な辞書アシスタントとして、文脈を踏まえて語句「{selectedText}」を解説してください：
- **主な語義**：品詞を明記し、頻度順に整理（この文で該当する語義を強調）
- **語源・成り立ち**：50 字程度で語根・接辞や由来を説明
- **頻出コロケーション**：代表的な連語表現を 3〜4 件と簡潔な訳
- **類義語・対義語の比較**：2〜3 語を挙げ、微妙なニュアンスの違いを一文で解説

【元の文・文脈】{context}`,

      syntaxTreeLabel: '構文分解',
      syntaxTreeShort: '構文',
      syntaxTreePrompt: `以下の長文・難文を自然な日本語へ訳した上で、縦揃えの ASCII 構文木で主節と修飾関係を分解してください：
1) まず自然で正確な参考訳を一文示す。
2) コードブロックで ASCII 構文木を出力する（├─、└─、│ を用いて【主語/述語/目的語/関係節/修飾語/挿入句】と修飾先を明示）。
3) 応用価値の高い構文パターンや表現を 1〜2 個抽出する。

【対象文】
{selectedText}`,

      knowledgeLinkLabel: 'ライブラリ連携',
      knowledgeLinkShort: '連携',
      knowledgeLinkPrompt: `まず rs_search_knowledge ツールで私の ReadingSpace ナレッジベースから関連する過去のハイライトカード・ひらめきメモ・マインドマップを検索し（必要に応じ rs_read_document で『{bookTitle}』の文脈も参照）、以下をまとめてください：
1) **他書・過去カードとの響き合い**：これまでの蓄積と裏付け・補足・対立の関係にある視点は何か？
2) **発展的な問い**：さらに深掘りしたりマインドマップへ追加すべき問いを 1〜2 個提案。

【出典】『{bookTitle}』({location})
【選択抜粋】
{selectedText}
【文脈】
{context}`,

      cardExplainLabel: '注釈解説',
      cardExplainShort: '注釈解説',
      cardExplainPrompt: `あなたは深い読書の注釈メンターです。下のハイライト抜粋に対し、カードへ AI 注釈としてそのまま保存できる簡潔で洞察深い解説を書いてください：
- **核心主張**：この抜粋の要旨や暗黙の前提を一文で抽出
- **深掘り解説**：書籍の文脈を踏まえ、仕組み・反例の境界・実践への示唆を 2〜3 文で端的に記述

【出典文献】『{bookTitle}』({location})
【抜粋原文】
{selectedText}`,
    },

    aiPrompts: {
      mindMapAutoGenPrompt: `以下の『{bookTitle}』{scopeLabel}の内容に基づき、原文の論理構造に忠実で網羅的な日本語マインドマップを生成してください。

生成ルール：
1) 原文の章・段落順に合わせ、第 1 階層を 5〜9 個、各ブランチに第 2 階層を 2〜5 個（必要に応じ第 3 階層も）配置する。
2) 各ノードの text は簡潔に（18 字以内）、note には情報密度の高い補足や根拠（48 字以内）を記す。
3) 有効な JSON オブジェクトのみを出力し、余計な説明文は付けない。

【原文内容】：
{sourceText}`,
      reviewQuizPrompt:
        'この過去の抜粋カードについて、本当に定着しているかを試すソクラテス式の思考質問を 2 つ出題してください。',
      mindMapCollabPrompt:
        'この知識マインドマップを精査し、論理の抜け漏れを指摘するか、rs_upsert_mindmap で拡張できるブランチを提案してください。',
      quoteFollowUpPrefix: '追加質問：',
    },
  },

  tts: {
    voices: {
      xiaoxiao: 'Xiaoxiao · 温かみのある自然な中国語女性（推奨）',
      yunxi: 'Yunxi · 爽やかで落ち着いた中国語男性',
      xiaoyi: 'Xiaoyi · 軽やかで知的な中国語女性',
      yunjian: 'Yunjian · 深みのある中国語男性',
      xiaobei: 'Xiaobei · 親しみやすい中国語女性',
      jenny: 'Jenny · 自然なアメリカ英語女性',
      libby: 'Libby · 明瞭なイギリス英語女性',
      guy: 'Guy · 落ち着いたアメリカ英語男性',
      nanami: '七海 (Nanami) · 自然な日本語女性',
      keita: '圭太 (Keita) · 落ち着いた日本語男性',
    },
    cloudPresets: {
      azureLabel: 'Microsoft Azure 公式ニューラル音声（Edge 同等）',
      azureHint:
        'Microsoft 公式の Edge 同等ニューラル音声（Azure Speech は毎月 50 万文字の無料枠あり）。URL 内の eastasia をご自身のリージョンに変更し Speech Key を入力してください。',
      azureXiaoxiao: 'Xiaoxiao · 温かみのある中国語女性（Edge 同等）',
      azureYunxi: 'Yunxi · 落ち着いた中国語男性（Edge 同等）',
      azureXiaoyi: 'Xiaoyi · 軽快な中国語女性',
      azureYunjian: 'Yunjian · ナレーション向け中国語男性',
      azureJenny: 'Jenny · 自然なアメリカ英語女性',
      azureLibby: 'Libby · 明瞭なイギリス英語女性',
      azureNanami: '七海 (Nanami) · 自然な日本語女性',
      azureKeita: '圭太 (Keita) · 落ち着いた日本語男性',

      openaiLabel: 'OpenAI 互換 API (/v1/audio/speech)',
      openaiHint: 'OpenAI 公式および /v1/audio/speech 互換の AI ゲートウェイ・ローカル音声サーバーに対応',
      openaiNova: 'Nova · クリアで自然な女性',
      openaiAlloy: 'Alloy · バランスの取れた中性声',
      openaiShimmer: 'Shimmer · 柔らかな女性',
      openaiEcho: 'Echo · 落ち着いた男性',
      openaiOnyx: 'Onyx · 深みのあるナレーション男性',

      dashscopeLabel: 'Alibaba Cloud DashScope Qwen-TTS / CosyVoice',
      dashscopeHint: 'DashScope API Key (sk-...) を入力すると qwen-tts / qwen3-tts-flash 等を利用可能',
      dashscopeCherry: 'Cherry · 自然な中英バイリンガル',
      dashscopeSerena: 'Serena · 知的で優しい女性',
      dashscopeEthan: 'Ethan · 爽やかな男性',
      dashscopeChelsie: 'Chelsie · 豊かな語り口の女性',

      siliconflowLabel: 'SiliconFlow (CosyVoice2)',
      siliconflowHint: 'SiliconFlow API Key を入力し、標準の /v1/audio/speech バイナリ音声ストリームを使用',
      siliconflowAnna: 'Anna · 落ち着いた自然な女性',
      siliconflowBella: 'Bella · 柔らかく表情豊かな女性',
      siliconflowAlex: 'Alex · 明瞭で艶のある男性',
      siliconflowClaire: 'Claire · 穏やかで知的な女性',

      customLabel: 'カスタム / ローカル HTTP 音声ゲートウェイ',
      customHint:
        'ローカル TTS サーバー（例：http://127.0.0.1:...）や音声ストリーム／JSON audio_url を返す任意の API に対応',
    },
    errors: {
      invalidEndpoint: '設定で有効な音声 API URL を入力してください（プリセットで自動入力できます）',
      missingAzureKey: '設定で Microsoft Azure Speech キー (Ocp-Apim-Subscription-Key) を入力してください',
      azureHttpError: 'Azure 音声 API が HTTP {status} を返しました{detail}',
      apiHttpError: 'AI 音声 API が HTTP {status} を返しました{detail}',
      missingAudioInJson: '音声 API の JSON 応答に音声ストリームまたは音声 URL が含まれていません',
      emptyText: '朗読テキストが空です',
      useEdgeOrCloud:
        'Edge TTS はローカルの Microsoft Edge 音声サービスまたはブラウザ音声で再生するか、クラウド音声 API へ切り替えてください',
    },
  },

  webExtractor: {
    enterUrlOrShareText: 'Web URL または URL を含む共有テキストを入力してください',
    invalidHttpUrl: '有効な http:// または https:// URL が見つかりません',
    onlyHttpSupported: 'http:// または https:// の URL のみ対応しています',
    wechatVerificationBlocked:
      'この WeChat 記事は環境認証ページによりブロックされました。ブラウザで記事を開いて本文をコピーし、「クリップボードから貼り付け」で取り込んでください。',
    wechatDefaultTitle: 'WeChat 公式アカウント記事',
    wechatDefaultAuthor: 'WeChat 公式アカウント',
    platformWechat: 'WeChat',
    tagWechatOfficial: 'WeChat記事',
    xhsVerificationBlocked:
      'この Xiaohongshu リンクはログインまたはセキュリティ認証が必要です。ブラウザで開いてテキストをコピーし、「クリップボードから貼り付け」で取り込んでください。',
    xhsImagesHeading: '### ノート画像',
    xhsImageAlt: '画像 {n}',
    xhsDefaultTitle: 'Xiaohongshu ノート',
    xhsDefaultAuthor: 'Xiaohongshu 著者',
    platformXiaohongshu: 'Xiaohongshu',
    platformWeb: 'Webクリップ',
    fetchFailedHttp: 'Web ページの取得に失敗しました (HTTP {status})',
  },

  dictionary: {
    meaningJoiner: '；',
    inflectionsLabel: '**活用・変化**：{items}',
    phrasesHeading: '**よく使う熟語**：',
    examplesHeading: '**対訳例文**：',
    ukIpa: '英 /{ipa}/',
    usIpa: '米 /{ipa}/',
    ukAudio: '英発音',
    usAudio: '米発音',
    audioN: '発音 {n}',
    youdaoName: 'Youdao 辞書',
    bingName: 'Bing 辞書',
    fallbackPos: '語義',
    enterTermError: '調べる単語またはフレーズを入力してください',
    notFoundMarkdown:
      '{sourceName}に「{query}」の見出し語が見つかりませんでした。別の辞書へ切り替えるか、AI 辞書で文脈解析をお試しください。',
    notFoundError: '{sourceName}で「{query}」の標準語義が見つかりませんでした',
    timeoutError: '{sourceName}への接続がタイムアウトしました。後ほど再試行するか別の辞書へ切り替えてください',
    networkError: '{sourceName}への接続エラー（{detail}）。別の辞書または AI 辞書をお試しください',
  },

  chatActions: {
    panelsDisabled: 'ReadingSpace の応答内操作パネルはオフになっています',
    invalidActionId: 'ReadingSpace 操作 ID が無効です',
    actionUnavailable: 'この操作レコードは利用できません。チャットから再度実行してください',
    actionOtherLibrary:
      'この操作は別の ReadingSpace ライブラリに属しています。元のライブラリへ戻すか再度開始してください',
    invalidMenuRequest: 'ReadingSpace 操作メニューのリクエストが無効です',
    sessionUnavailable: '現在の DSH セッションを読み取れません。会話をもう一度開いてください',
    menuUnavailable: 'この応答の操作メニューは利用できません。もう一度開いてください',
    switchStandaloneForAttachment: 'チャット添付ファイルを取り込むには、DSH 独立ライブラリへ切り替えてください',
    noMatchingExcerpts: '条件に一致する抜粋が見つかりません。別のキーワードを試すか、先に抜粋を保存してください',
    excerptDefaultSource: 'ReadingSpace 抜粋',
    pageNumber: '{page} ページ',
    archiveNotFound: '指定された文献が見つかりません。書名をご確認の上、読書リマインダーを再作成してください',
    noLinkableArchives: '関連付け可能な文献が見つかりません。書名を指定するか、先に文献を取り込んでください',
    unsupportedActionKind: '現在対応しているのは PDF 取り込み・抜粋のステージング追加・読書リマインダー設定のみです',
    kindMismatch: '送信内容がこの ReadingSpace 操作と一致しません',
    selectPdfAndTitle: 'PDF ファイルを選択し、書名を入力してください',
    pdfTooLarge: 'チャット取り込みは 128 MiB 以内の PDF に対応しています。大容量ファイルは蔵書・文献から取り込んでください',
    pdfEmptyOrInvalidSize: 'PDF ファイルが空またはサイズが無効です',
    pdfSizeMismatch: 'PDF ファイルサイズがアップロード情報と一致しません',
    selectValidPdf: '有効な PDF ファイルを選択してください',
    tagChatImport: 'チャット取込',
    selectExcerptsInReply: 'この応答で使用する抜粋を選択してください',
    someExcerptsDeleted: '選択した抜粋の一部が既に消去されています。再度検索してから保存してください',
    switchStandaloneForMindMap: 'マインドマップを生成するには、DSH 独立ライブラリへ切り替えてください',
    singleBookExcerptsTitle: '{sourceTitle} · 抜粋',
    defaultExcerptsMindMapTitle: '抜粋マインドマップ',
    defaultExcerptSection: '抜粋',
    defaultDocumentNode: '文献',
    selectReminderFields: '文献・リマインダー内容・有効な未来時刻を指定してください',
  },

  query: {
    defaultStepGenerateMindMap: 'マインドマップ生成',
    jsonEmptyInput: '{step}に失敗：入力内容が空です（既存のマインドマップは変更されていません）',
    jsonNotFound: '{step}に失敗：有効なマインドマップ JSON 構造が見つかりません。既存マップは保護されています。再試行してください',
    jsonParseFailed:
      '{step}の JSON 解析に失敗しました（{detail}）。既存のマインドマップは保護されています。再試行または別モデルをお試しください。',
    noModelSelected:
      '選択済みの DSH モデルが検出されません。DeepSeek Harness チャット下部または設定からモデルを選択してください',
    llmServiceUnavailable: '現在のホスト環境に DSH llm サービスが接続されていません',
    currentDocumentFallback: '現在の文献',
    currentSelectionFallback: '選択箇所',
    searchingKnowledge: 'ReadingSpace 全体から「{snippet}」に関連する抜粋カード・マインドマップを検索中…',
    evidenceCardLine: '- [カード『{source}』]: 「{quote}」{comment}',
    evidenceCardComment: '（メモ：{comment}）',
    evidenceMindMapLine: '- [マインドマップ『{docTitle}』ノード]: {nodeText}',
    evidenceQuickNoteLine: '- [ひらめきメモ『{title}』]: {content}',
    searchKnowledgeDone: '全ライブラリを検索完了：カード {highlights} 件・マップノード {mindMaps} 件が一致',
    readingDocContext: '『{bookTitle}』の構成と注釈文脈を読み込み中…',
    evidenceBookHighlightsLine: '- [この書籍の既存注釈 ({count} 件)]: {items}',
    evidenceBookHighlightQuote: '「{quote}」',
    evidenceJoiner: '；',
    readingDocContextDone: 'この書籍の注釈 {count} 件を文脈として関連付けました',
    agentEvidenceHeader: '\n\n【DSH Agent が検索した個人ライブラリの根拠】\n{lines}',
    agentEvidenceEmpty:
      '\n\n【DSH Agent 検索結果】ライブラリ内に直接一致する過去カードはありませんでした。現在の文献文脈と横断的視点から洞察を提示してください。',
    fallbackPromptTemplate: '文脈を踏まえて以下の内容を簡潔に解説してください：\n{selectedText}\n\n文脈：{context}',
    noSelectedText: '（テキスト未選択）',
    noExtraContext: '追加文脈なし',
    followUpOriginal: '【元の選択箇所】（『{bookTitle}』· {location} より）：\n{selectedText}',
    followUpPrevious: '【前回の回答】：\n{answer}',
    followUpQuestion: '【追加質問（この問いに対して端的に深く回答してください）】：\n{question}',
    systemPromptAgent:
      'あなたは DeepSeek Harness 内蔵の ReadingSpace 伴走読書エージェントです。検索された個人ライブラリカードと現在の文献文脈を活かし、構成が明快で洞察深い Markdown 回答を出力してください。',
    systemPromptFast:
      'あなたは DeepSeek Harness 内蔵の ReadingSpace 高速読書クエリアシスタントです。プロンプト形式を厳守し、前置きなく高品質な Markdown を出力してください。',
    noSourceTextForMindMap: '選択範囲に抽出可能な本文または抜粋テキストがありません',
    scopeWrap: '（{scope}）',
    granularityDetailed:
      '\n【粒度指定】：詳細論拠モード——第 1 階層を 6〜9 個、各ブランチに第 2 階層 3〜6 個と必要に応じた第 3 階層の根拠を含める。',
    granularityConcise:
      '\n【粒度指定】：要点骨格モード——核心となる 4〜6 個の主要章・命題を抽出し、各ブランチ 2〜3 点に絞る。',
    sourceTextAppendix: '\n\n【原文テキスト】：\n{sourceText}',
    defaultMindMapUserPrompt:
      '以下の『{title}』{scope}の内容に基づき、網羅的で階層が明快なマインドマップを生成してください。\n\n【原文内容】：\n{sourceText}',
    jsonSchemaAppendix: `\n\n【厳格な出力プロトコル（必須）】
JSON.parse でそのまま解析可能な純粋な JSON 文字列のみを出力し、Markdown コードフェンスは絶対に含めないでください：
{
  "title": "マインドマップのタイトル",
  "nodes": [
    {
      "text": "第 1 階層ブランチ名",
      "note": "核心論点または根拠の要約",
      "children": [
        { "text": "第 2 階層の概念・根拠", "note": "補足説明", "children": [] }
      ]
    }
  ]
}`,
    mindMapSystemPrompt:
      'あなたは知識構造化とマインドマップ設計の専門家です。厳密に有効な JSON オブジェクトのみを出力してください。',
    autoGenerateStepLabel: 'マインドマップ自動生成',
    emptyMindMapNodes: 'マインドマップのノード一覧が空です',
    defaultNodeText: '要点',
    autoGeneratedDescription: 'DSH により『{title}』{scope}から自動抽出',
  },

  tools: {
    visualReplyDisabled: 'ビジュアル応答は「DSH チャット連携」でオフになっています',
    chatToolDisabled: 'この ReadingSpace チャットツールは「DSH チャット連携」でオフになっています',
    requireDshSession: 'ReadingSpace 操作は DSH チャットセッション内から実行してください',
    preparePdfWithFiles:
      'パネルに {count} 件の PDF 添付があります。書名とタグを確認して「取り込み」を押すよう案内してください。',
    preparePdfPicker:
      'パネルの「PDF ファイルを選択」をクリックし、書名とタグを確認して取り込むよう案内してください。',
    prepareCollectExcerpts:
      'パネルに抜粋 {count} 件（原文・出典付き）が表示されます。本文で全件繰り返さず、パネルで選択するよう案内してください。',
    prepareReminderSelect: '文献を選択',
    prepareReminderVerify: '選択済み文献を確認',
    prepareReminder:
      'パネルに関連付け可能な文献が {count} 件あります。{action}し、リマインド時刻を設定して保存するよう案内してください。',
    preparePanelFooter: 'この応答の末尾に ReadingSpace 操作パネルが表示されます。{instruction}',

    helpHeader: 'ReadingSpace v{version} · [操作ガイド](<{guide}>)',
    helpTopics: 'ガイド目次：{topics}',
    helpTopicsJoiner: '・',
    helpOriginalImage: '[{caption}（原画像）](<{url}>)',

    overviewArchives: '- 蔵書・文献: {total}（読書中: {reading}, 読了: {finished}）',
    overviewHighlights: '- ハイライトカード: {highlights} | ひらめき・Todo: {quickNotes}（未完了: {pendingTodos}）',
    overviewDueFlashcards: '復習期限のフラッシュカード {count} 枚',
    overviewMindMaps: '- マインドマップ: {mindMaps} | アクティブ読書日数: {streakDays}',

    libraryEmpty: 'ReadingSpace 書棚に一致する項目はありません。',
    libraryItemLine: '[{index}] id={id} | 『{title}』 ({status}, {progress}%) — path="{notePath}"',

    importUrlResult: 'Web 記事をライブラリへ取り込みました：『{title}』 ({notePath})',

    readDocHeader: '# {title} ({notePath})\n関連ハイライトカード: {count} 件\n\n{content}',
    readDocEpubToc: 'EPUB 全 {count} 章：{chapters}\n\n',
    readDocPdfPages:
      'PDF 全 {total} ページ（現在 {start}-{end} ページを取得；pageStart / pageEnd で続きを取得可能）\n\n',
    readDocScannedPdfFallback: '（スキャン版またはテキスト層なしの PDF 文献です。関連ハイライト・注釈を文脈として読み込みました）',

    searchHeader: 'ReadingSpace 全域検索 "{query}" で {total} 件ヒットしました：',
    searchSectionArchives: '\n[蔵書・文献]\n{lines}',
    searchArchiveLine: '- ({id}) 『{title}』: {summary}',
    searchSectionHighlights: '\n[ハイライトカード]\n{lines}',
    searchHighlightLine: '- ({id}) [{style}/{color}] {label}: 「{content}」',
    searchSectionQuickNotes: '\n[ひらめき・Todo]\n{lines}',
    searchQuickNoteLine: '- [{kind}] {title}: {content}',
    searchSectionMindMaps: '\n[マインドマップノード]\n{lines}',
    searchMindMapLine: '- 『{docTitle}』 → {nodeText}',

    saveCommentSummary: 'カード "{label}" に AI 注釈を保存しました',
    saveHighlightDefaultTag: 'AI抽出',
    saveHighlightSummary: '新しいハイライトカード "{label}" を作成しました',
    saveDocDefaultTitle: 'AI 精読まとめレポート',
    saveDocDefaultTag: '精読レポート',
    saveDocSummary: '長文レポート『{title}』を蔵書ライブラリへ保存しました ({notePath})',
    saveQuickNoteDefaultTitle: 'AI 読書ひらめき',
    saveQuickNoteDefaultTag: 'AI洞察',
    saveQuickNoteTodoLabel: '読書 Todo',
    saveQuickNoteIdeaLabel: 'ひらめきメモ',
    saveQuickNoteSummary: '{kindLabel}を {notePath} に保存しました',

    upsertMindMapRender:
      'マインドマップ『{title}』(id={id}) を ReadingSpace に保存しました：\n\n```mermaid\n{mermaid}\n```',
    upsertMindMapStep: 'ツール rs_upsert_mindmap の rootJson 解析',
    upsertMindMapInvalidRoot:
      'rootJson の形式が無効です：文字列 `text` と配列 `children` を持つルートオブジェクトが必要です（既存マップは変更されていません）',

    showWidgetRender:
      'ビジュアル応答チャート『{title}』(id={id}, render_mode={renderMode}) を描画しました。本文にチャートソースを繰り返す必要はありません。',

    proposeMindMapRender:
      '応答末尾にマインドマップ 3 モード書き戻し承認カード『{title}』（主要ブランチ {count} 件）を生成しました。「指定ノードへ追加 / マップ全体を置換（ワンクリック復元対応） / 新規保存」から選択できます。',
    proposeMindMapStep: 'ツール rs_propose_mindmap の rootJson 解析',
    proposeMindMapInvalidRoot: 'rootJson の形式が無効です：文字列 `text` と配列 `children` を持つルートオブジェクトが必要です',

    orgBundleTitleWithArchive: '# ReadingSpace ノート整理素材パック · 『{title}』 (archiveId={id})',
    orgBundleTitleSelected: '# ReadingSpace ノート整理素材パック（選択カード集合）',
    orgBundleModeLine: '- 整理モード：{modeTitle} (`{modeId}`) | 既定ビジュアル配置：`{layout}`',
    orgBundleSaveLine: '- 保存ポリシー：`{saveBehavior}` | 既定出力先：{targets}',
    orgBundleStatsLine:
      '- 統計：全 {total} 枚（手描き・スクショ {doodles} 枚 · 注釈 {comments} 件 · ノイズ候補 {noise} 件 · 右ページ補完候補 {needsRight} 枚 · OCR 抽出 {ocr} 枚 · 未解析画像 {unparsed} 枚）',
    orgBundleChannelLine: '- 画像認識経路：`{channel}` | ローカル環境：{platform} — {ocrMessage}',
    orgBundleNoiseHeading: '\n## ノイズ候補リスト（消去前にユーザーへ要確認）',
    orgBundleDoodlesHeading: '\n## 手描き・ページ画像リスト（ビジョンモデルは absImagePath を直接参照可能）',
    orgBundleDoodleOcrSnippet: '\n  - OCR 抽出：{text}',
    orgBundleDoodleLine:
      '- `{id}`{chapter} | アンカー：{anchor} | 右ページ補完：{needsRight} | absImagePath: {path} | ocrStatus: {ocrStatus}{ocrSnippet}',
    orgBundleYes: 'はい',
    orgBundleNo: 'いいえ',
    orgBundleMissing: '欠落',
    orgBundleHighlightsHeading: '\n## 全ハイライト・注釈カード（原書の章順）',
    orgBundleChapterWrap: '【{chapter}】',
    orgBundleDoodleBadge: '[手描き]',
    orgBundleQuoteLine: '\n   原文：{content}',
    orgBundleCommentLine: '\n   注釈：{comments}',
    orgBundleOcrLine: '\n   OCR：{ocr}',

    orgProposeReady: '準備完了',
    orgProposeNone: 'なし',
    orgProposeRender:
      '応答末尾に「AI ノート整理 · プレビューと保存」カード『{title}』を描画しました（ノートボード：{visualState} · 整理長文：{docState} · ノイズ候補 {cleanCount} 件 · 補完カード {enrichCount} 枚 · 行動 Todo {todoCount} 件）。カード内で内容を確認して保存するよう案内してください。',
    orgProposeNoiseDefaultReason: '要確認ノイズ候補',
    orgProposeTitleWithArchive: 'AI 整理ノート · 『{title}』',
    orgProposeTitleDefault: 'AI ノート整理結果',
    orgProposeVisualTitleWithArchive: 'ノートボード · 『{title}』',
    orgProposeMindMapTitleWithArchive: '整理マップ · 『{title}』',
    orgProposeTagDefault: 'AIノート整理',

    orgApplyHeading: 'AI ノート整理の結果を保存しました：',
    orgApplyVisualLine: '- ノートボード：『{title}』（id={id}、「ビジュアルキャンバス」に保存済み）',
    orgApplyDocAttachedLine:
      '- 整理長文：『{title}』（原書配下 {path} に紐付け済み。蔵書カードから閲覧できます）',
    orgApplyDocStandaloneLine: '- 整理長文：『{title}』（archiveId={id}）',
    orgApplyCleanedLine: '- 承認済みノイズカードを整理：{count} 枚',
    orgApplyEnrichedLine: '- 注釈・タグを補完したカード：{count} 枚',
    orgApplyTodosLine: '- 作成した読書 Todo：{count} 件',
    orgApplyMindMapLine: '- 同期したマインドマップ：『{title}』（id={id}）',
    orgApplySkippedLine: '- 注記：{reason}',
    orgApplyDefaultVisualTitle: 'AI ノートボード',
    orgApplyDefaultMindMapTitle: 'AI 整理マインドマップ',

    orgConfigProposeRender:
      '応答末尾に「AI ノート整理設定プレビュー・適用カード」を表示しました：{summary}{diffsSection}\nカード内の「即時適用」ボタン（またはチャットでの承認）を案内してください。',
    orgConfigProposeDiffsSection: '\n変更予定項目：\n{lines}',
    orgConfigProposeDefaultTitle: 'AI ノート整理設定の提案',
    orgConfigUpdateRender:
      'ReadingSpace「AI ノート整理」設定を保存し、即座に反映しました（DSH 再起動不要）：\n{lines}',
  },

  bridge: {
    statusDisabledDefault: 'オフ（既定で独立動作・外部ポート非待機）',
    statusDisabledStandalone: 'オフ（独立ライブラリモード）',
    statusListening: '外部受信ブリッジ稼働中 (127.0.0.1:{port})',
    statusPortOccupied: 'ポート {port} は他のローカルサービスで使用中です',

    didaSyncFailedHttp: 'Todo 同期に失敗しました (HTTP {status}){detail}',
    edgeCompanionNotInitialized: '現在のホスト環境では Edge TTS 音声サービスが初期化されていません',
    titleAndContentRequired: 'タイトルと本文は必須です',
    fileNameAndBinaryRequired: 'ファイル名とバイナリデータは必須です',
    validUrlRequired: '有効な Web URL を入力してください',
    obsidianDeleteArchiveForbidden:
      '外部 Obsidian 保管庫マウントモードでは、元の保管庫文献の消去はできません',
    archiveIdRequired: 'archiveId は必須です',
    obsidianBatchDeleteArchiveForbidden:
      '外部 Obsidian 保管庫マウントモードでは、元の保管庫文献の一括消去はできません',
    obsidianBatchUpdateStatusForbidden:
      '外部 Obsidian 保管庫マウントモードでは、元の保管庫文献状態の一括変更はできません',
    switchStandaloneForTags: '文献タグを変更するには DSH 独立ライブラリへ切り替えてください',
    lookupMarkFieldsRequired: 'filePath・term・brief は必須です',
    obsidianEnrollFlashcardForbidden:
      '外部 Obsidian 保管庫の読み取り保護モード中です。フラッシュカード追加は DSH 独立ライブラリで行ってください',
    highlightIdRequired: 'highlightId は必須です',
    invalidFocusSeconds: '集中時間が無効です',
    obsidianDeletePomodoroForbidden:
      '外部 Obsidian 保管庫保護モード：元の保管庫の集中履歴は消去できません',
    obsidianClearPomodoroForbidden:
      '外部 Obsidian 保管庫保護モード：元の保管庫の集中履歴はクリアできません',
    obsidianDeleteHighlightForbidden:
      'Obsidian 保管庫マウントモードでは、元の Obsidian ReadingSpace カード保護のため消去できません',
    obsidianBatchUpdateHighlightForbidden:
      '外部 Obsidian 保管庫の読み取り保護モード中：元カードの一括変更はできません',
    obsidianBatchDeleteHighlightForbidden:
      '外部 Obsidian 保管庫マウントモード中：元カードの一括消去はできません',
    highlightContentRequired: '抜粋内容は空にできません',
    obsidianUpdateImagesForbidden:
      '外部 Obsidian 保管庫の読み取り保護モード中：元カードの添付画像は変更できません',
    targetCardNotFound: '対象のカードが見つかりません',
    obsidianUpdateCommentForbidden:
      '外部 Obsidian 保管庫の読み取り保護モード中：元カードの注釈は直接変更できません',
    obsidianDeleteCommentForbidden:
      '外部 Obsidian 保管庫の読み取り保護モード中：元カードの注釈は消去できません',
    obsidianClearActivityForbidden:
      '外部 Obsidian 保管庫保護モード：元の保管庫の読書統計・記録はリセットできません',
    obsidianImportWeReadForbidden:
      '外部 Obsidian マウントモード中です。WeRead ノートを取り込むには DSH 独立ライブラリへ切り替えてください',
    wereadMissingUid: 'WeRead QR セッション uid が不足しています',
    wereadCookieRequired: 'WeRead Web 版ログイン Cookie を貼り付けてください',
    switchStandaloneGeneral: '先に DSH 独立ライブラリへ切り替えてください',
    switchStandaloneWeReadSync: 'WeRead を同期する前に DSH 独立ライブラリへ切り替えてください',
    wereadModeRequired: 'WeRead の同期方式を選択してください',
    wereadConfirmFullOverwrite: '全件上書き範囲を確認してください',
    wereadSelectBooks: '同期する WeRead 書籍を 1 冊以上選択してください',
    switchStandaloneWeReadRemoteDeletes:
      'リモート消去カードを処理する前に DSH 独立ライブラリへ切り替えてください',
    switchStandaloneWeReadImport: 'WeRead 書籍を取り込む前に DSH 独立ライブラリへ切り替えてください',

    dshModelUnavailable:
      '利用可能な DSH モデルサービスが見つかりません。チャットバーで既定モデルが選択されているか確認してください',
    translateParagraphsSystem:
      'あなたは出版品質の対訳アシスタントです。[[番号]] で始まる各段落について、日本語以外の原文は自然で正確な日本語へ、日本語の原文は自然で的確な英語へ翻訳してください。[[番号]] 接頭辞を 1 対 1 で漏れなく保持し、余計な解説は出力しないでください。',
    translateParagraphsUser:
      '以下の {count} 段落を順番に翻訳し、各段落の [[番号]] 接頭辞をそのまま保持してください：\n\n{source}',

    contentRequired: '内容は空にできません',
    obsidianDeleteQuickNoteForbidden:
      '外部 Obsidian 保管庫マウントモード中：元の保管庫ノートは消去できません',
    untitledMindMap: '無題のマインドマップ',
    queryEngineNotInitialized: 'DSH クエリエンジンがまだ初期化されていません',
    defaultMindMapTitle: '知識マインドマップ',
    noHighlightsForMindMap:
      'この文献にはまだハイライトカードがありません。抜粋を追加するか「本文・指定章」から抽出してください',
    mindMapSourceChapterWrap: '【{chapter}】',
    mindMapSourceCommentLine: '\n  注釈：{comments}',
    mindMapSourceCommentJoiner: '；',
    mindMapScopeHighlights: '選択抜粋 ({count} 枚)',
    mindMapScopeChapters: '指定 {count} 章',
    obsidianDeleteMindMapForbidden:
      '外部 Obsidian 保管庫マウントモード中：元の保管庫マインドマップは消去できません',
    mindMapIdRequired: 'mindMapId は必須です',
    obsidianBatchDeleteMindMapForbidden:
      '外部 Obsidian 保管庫マウントモード中：元の保管庫マインドマップは一括消去できません',
    chartTitleAndCodeRequired: 'チャートタイトルと内容は必須です',
    chartIdRequired: 'chartId は必須です',
    tagVisualReply: 'ビジュアル応答',

    noticeBackupRestored: 'バックアップ復元完了 · 文献 {archives} 件 · 抜粋 {highlights} 件',
    noticeWeReadInterrupted: 'WeRead 同期が中断されました（取り込み済みの書籍はそのまま利用できます）',
    noticeWeReadPaused: 'WeRead 同期は一時停止中です',
    noticeDueFlashcards: '本日復習予定の単語・用語フラッシュカードが {count} 枚あります',

    obsidianImportBackupForbidden:
      '外部 Obsidian 保管庫マウントモード中です。バックアップを復元する前に DSH 独立ライブラリへ切り替えてください',
    backupPayloadRequired: '有効な JSON スナップショットまたは ZIP 全庫バックアップを指定してください',

    didaTokenRequired: '先に Dida365 / TickTick 公式 OpenAPI Access Token を入力してください',
    didaConnectFailedHttp: 'Dida365 / TickTick API 接続に失敗しました (HTTP {status}){detail}',
    didaConfigRequired: '先に「設定 → 外部連携」で Dida365 / TickTick Access Token を有効化・設定してください',
    targetTodoNotFound: '対象の Todo が見つかりません',
    didaNoTaskId: 'リモートの Dida365 / TickTick からタスク ID が返されませんでした',
    obsidianPathRequired: '同期する Obsidian 保管庫のパスを選択または入力してください',
    obsidianSamePathGuard:
      '安全保護：独立ライブラリと選択した Obsidian 保管庫が同一パスのため、元データ保護のためクリーンアップを中止しました',

    visualWidgetDefaultTitle: 'ビジュアル応答',
    visualWidgetInvalidCode:
      'widget_code が空か非対応の script タグを含んでいます。純粋なインライン <svg> またはセマンティック HTML/CSS を指定してください',
  },

  weread: {
    loginExpired:
      'WeRead のログイン期限が切れ、自動同期を一時停止しました。「接続確認・更新」をクリックするか QR コードを再スキャンしてください。',
    loginMissing: 'WeRead アカウントが未連携です。QR スキャンまたは Cookie 貼り付けでログインしてください。',
    leaseBusy: 'WeRead を同期中です。しばらくお待ちください',
    rateLimited:
      'WeRead がリクエストを制限しました（HTTP {status}）。自動同期を一時停止しました。クールダウン後に接続を再確認してください。',
    obsidianAuthGuard:
      '外部 Obsidian 保管庫保護モード：WeRead 認証情報は DSH 独立ライブラリ内のみに保存されます',
    qrSessionInvalid: 'この QR セッションは無効になりました。QR コードを更新してください',
    defaultUserName: 'WeRead ユーザー',
    defaultUserNameWithVid: 'WeRead ユーザー ({vid})',
    invalidManualCookie: '有効な WeRead ログイン資格情報が検出されません（wr_vid と wr_skey が必要）',
    qrFetchFailedHttp: 'WeRead ログイン QR コードの取得に失敗しました (HTTP {status})',
    qrNoUid: 'WeRead から有効な QR セッション UID が返されませんでした。下の Cookie 認証をご利用ください',
    qrWaitingScan: 'スマートフォンの WeChat で QR コードをスキャンし、WeRead ログインを承認してください',
    qrExpiredRefresh: 'QR コードの期限が切れました。「QR コードを更新」をクリックしてください',
    qrVerifyFailedHttp: 'QR 認証に失敗しました（HTTP {status}）。しばらくしてから再生成してください',
    qrExpiredRescan: 'QR コードの期限が切れました。更新して再スキャンしてください',
    qrConfirmed: 'WeRead QR 認証に成功しました！ノート書棚を読み込んでいます…',
    qrScanned: 'スキャン済みです。スマートフォンの WeChat で「ログイン確認」をタップしてください',
    qrWaitingConfirm: 'WeChat での QR スキャン承認を待機中…',
    qrWaitingWithError: 'スキャン待機中 ({detail})',
    qrWaitingFallback: 'スキャン待機中…',
    accountChanged: '連携中の WeRead アカウントが変更されました。書棚を更新してください',
    reasonTimeout: 'タイムアウト',
    reasonNetwork: 'ネットワーク要求失敗',
    routeRequestError: 'WeRead {route} {reason}',
    routeUnavailable: 'WeRead {route} API は現在利用できません（{code}）',
    incompleteNotebooks: 'WeRead から完全なノート書棚が返されませんでした',
    incompleteShelf: 'WeRead から完全な個人書棚が返されませんでした',
    incompleteReviewsList: 'WeRead から完全な感想リストが返されませんでした（ローカル記録を保持）',
    incompleteReviewRow: 'WeRead の感想データが不完全なため、ローカル記録を保持しました',
    incompleteReviewCount: 'WeRead の感想件数が不完全なため、ローカル記録を保持しました',
    incompleteReviewPagination: 'WeRead の感想ページ取得が未完了のため、ローカル記録を保持しました',
    invalidBookId: 'WeRead 書籍 ID が無効です',
    incompleteBookmarks: 'WeRead から完全なハイライト一覧が返されませんでした（ローカル記録を保持）',
    emptyBookDetail: 'WeRead 書棚にノートがありますが詳細が空のため、ローカル文書を保持しました',
    defaultBookTitle: 'WeRead 書籍',
    doodleQuoteWithChapter: '{chapter}（手描きメモ）',
    doodleQuoteDefault: '手描きメモ',
    standaloneOnlyError: 'WeRead 同期は DSH 独立ライブラリにのみ書き込めます',
    noNeedRecheck: '現在 WeRead ログインの再確認は不要です',
    unverifiableLoginResult: 'WeRead 書棚から検証可能なログイン結果が返されませんでした',
    guardRapidGap: '前回の手動同期からまだ {seconds} 秒です',
    guardRecentBurst: '直近 10 分以内に手動同期を {count} 回実行しました',
    guardLargeFullSync: '今回の全件再取得は {count} 冊が対象です',
    guardFullSyncCooldown: '24 時間以内に全書棚の上書き再取得を実行済みです',
    guardWarningJoiner: '、',
    guardWarningBody:
      '{reasons}。短時間の高頻度アクセスは WeRead の一時制限やログアウトを招く可能性があります。差分同期を優先するか少し待つことを推奨します。続行する場合は「リスクを理解して続行」をクリックしてください。',
    jobInterruptedMessage: 'ホストがこの同期バッチを終了しました。取り込み済みの書籍は引き続き利用できます。',
    invalidJobId: '無効な同期バッチ ID です',
    coolingDown: 'WeRead 接続はクールダウン中です',
    cannotResumeJob: 'このバッチは再開できません。新しく差分同期を開始してください',
    syncIncomplete: 'WeRead 同期が未完了です',
    scheduledDisabled: '定期同期はオフになっています',
    defaultBookTitleFailure: 'WeRead 書籍',
    syncFailedFallback: '同期に失敗しました',
  },

  vault: {
    lexicon: {
      harnessDef1: 'n. エージェント実行基盤（モデル・ツール・会話ログ・プラグインを統合管理するホストシステム）',
      harnessDef2: 'v. 力や資源を制御し有効活用する',
      cordisDef1: 'n. 可逆エフェクトと依存性注入に基づく合成可能プラグインマイクロカーネル',
      synapseDef1: 'n. シナプス；ReadingSpace では散在する抜粋と深い問いかけを結ぶステージングボードを指す',
      zettelkastenDef1: 'n. ルーマンのカードボックス法：原子化カード・自分の言葉での再記述・双方向リンクを重視',
      idempotentDef1: 'adj. 冪等な：1 回実行しても複数回繰り返しても同一のシステム状態になる性質',
    },
    webArticleDefaultTitle: 'Web 記事',
    wereadNotesDefaultTitle: 'WeRead ノート',
    standaloneDirMissing: '独立ライブラリフォルダが見つかりません。「設定 → ストレージとバックアップ」で再選択してください',
    personalSpaceName: 'ReadingSpace 個人ライブラリ',
    wereadDefaultChapter: 'ハイライト・感想',
    wereadStatHighlights: 'ハイライト {count} 件',
    wereadStatDoodles: '手描きメモ {count} 点',
    wereadStatThoughts: '感想 {count} 件',
    wereadStatJoiner: '・',
    wereadSyncHeader: '> 出典：WeRead オンライン同期{authorPart} · {stats}',
    wereadAuthorPart: ' · 著者：{author}',
    wereadDoodleAlt: '手描きメモ',
    wereadThoughtLine: '**感想メモ**{datePart}：{content}',
    webSourceLinkLine: '> 元記事 URL：{url}{authorPart}',
    webSourceAuthorPart: ' · 出典/著者：{author}',
    webExtractEmptyFallback: '（本文段落を抽出できませんでした。ブラウザから全文をコピーし新規文書から貼り付けてください）',
    obsidianImportBinaryForbidden:
      '外部 Obsidian マウント保護モード中：元保管庫へ直接配置するか、DSH 独立ライブラリへ切り替えて取り込んでください',
    binaryOnlyPdfEpub: 'バイナリ書籍の取り込みは .pdf または .epub のみ対応しています',
    pdfSummary: 'PDF ドキュメント（{sizeMb} MB）',
    epubSummaryFallback: 'EPUB 電子書籍',
    epubSummaryChapters: 'EPUB 電子書籍 · 全 {count} 章{publisherPart}',
    obsidianDeleteArchiveForbidden: '外部 Obsidian 保管庫のため、元の保管庫文献の消去はできません',
    obsidianBatchDeleteArchiveForbidden: '外部 Obsidian 保管庫のため、元の保管庫文献の一括消去はできません',
    obsidianBatchUpdateStatusForbidden: '外部 Obsidian 保管庫のため、元の保管庫文献状態の一括変更はできません',
    obsidianUpdateTagsForbidden: '外部 Obsidian 保管庫のため、元の保管庫文献タグの変更はできません',
    pdfPageHeading: '### 第 {page} ページ\n{text}',
    obsidianEssenceWriteForbidden:
      '安全保護：外部 Obsidian 保管庫マウントモードでは整理長文を直接書き込めません。DSH 独立ライブラリへ切り替えてください',
    invalidArchiveIdForEssence: '無効な文献 ID のため整理長文を保存できません',
    archiveNotFound: '文献 "{id}" が見つかりません',
    essenceBodyRequired: '整理長文の本文は空にできません',
    obsidianEssenceDeleteForbidden: '安全保護：外部 Obsidian 保管庫マウントモードでは整理長文を消去できません',
    invalidEssencePath: '整理長文のパスが無効です',
    essenceTitleWithBook: 'AI 整理ノート · 『{title}』',
    essenceTitleFallback: 'AI 整理ノート · {target}',
    dshSessionDefaultTitle: 'DSH 会話ログ',
    obsidianDeleteHighlightForbidden:
      '元の Obsidian 保管庫保護のため、ReadingSpace 内の元カード消去は禁止されています',
    obsidianBatchUpdateHighlightForbidden:
      '外部 Obsidian 保管庫の読み取り保護中：一括変更は DSH 独立ライブラリで行ってください',
    obsidianBatchDeleteHighlightForbidden:
      '元の Obsidian 保管庫のため、元カードの一括消去は禁止されています',
    obsidianPurgeGuard:
      '安全保護：.obsidian フォルダを検出したため、Obsidian 保管庫内でインポート整理は実行しません',
    obsidianMediaWriteForbidden:
      '外部 Obsidian 保管庫の読み取り保護中：元保管庫へ直接メディアを保存できません。DSH 独立ライブラリをご利用ください',
    imageEmpty: '画像データは空にできません',
    imageDecodedEmpty: 'デコード後の画像データが空です',
    imageTooLarge: '1 枚の画像は 12 MB を超えられません',
    obsidianEditCommentForbidden: '外部 Obsidian 保管庫の読み取り保護中：元注釈は直接変更できません',
    obsidianEditCardImagesForbidden: '外部 Obsidian 保管庫の読み取り保護中：元カードの画像は直接変更できません',
    obsidianDeleteCommentForbidden: '外部 Obsidian 保管庫の読み取り保護中：DSH から元注釈を消去できません',
    quickNoteDefaultTitle: 'ひらめきメモ',
    imageAltN: '添付画像 {n}',
    obsidianDeleteQuickNoteForbidden: '外部 Obsidian 保管庫保護モード：DSH から元ノートを消去できません',
    synapseSnippetDefault: 'ステージング断片',
    synapseMergedTitle: '統合断片 ({count}) · {preview}',
    todoDefaultTitle: '読書 Todo',
    ideaDefaultTitle: 'ひらめきメモ',
    synapseConvertSourceQuote: '{content}\n\n> 出典：『{sourceTitle}』',
    synapseConvertDefaultSource: 'ステージングより転記',
    quickNoteNotFound: '該当するひらめきメモまたは Todo が見つかりません',
    untitledNode: '無題ノード',
    untitledMindMap: '無題のマインドマップ',
    obsidianVisualChartForbidden:
      '外部 Obsidian 保管庫の読み取り保護中：チャート変更は DSH 独立ライブラリでのみ利用可能です',
    visualChartDeleted: 'このチャートは既に消去されています',
    visualChartInvalidId: 'チャート ID が無効です',
    visualChartInvalidContent: 'チャート内容が空かセキュリティ検証を通過しませんでした',
    untitledVisualChart: '無題のビジュアルチャート',
    obsidianDeleteMindMapForbidden: '外部 Obsidian 保管庫のため、元のマインドマップ消去は禁止されています',
    highlightNotFound: 'ハイライトカードが見つかりません: {id}',
    defaultExcerptSource: '読書抜粋',
    mindMapTitleSuffix: '{source} マインドマップ',
    defaultRootTopic: '中心テーマ',
    defaultExcerptNodeText: '抜粋要点',
    mergedNodeNoteWithComment: '{quote}（注釈：{comment}）',
    newMindMapDefaultTitle: '新規マインドマップ',
    newNodeDefaultText: '新規ノード',
    obsidianModifyMarksForbidden: '外部 Obsidian 保管庫保護モード：外部マークは変更できません',
    highlightCardNotFound: '対象の抜粋カードが見つかりません',
    flashcardQuoteHeading: '**抜粋原文**',
    flashcardCommentsHeading: '**注釈・考察**',
    obsidianDeleteMarksForbidden: '外部 Obsidian 保管庫保護モード：外部マークは消去できません',
    mermaidFallbackNode: 'ノード',
    lookupRelatedSummary:
      'ライブラリ内で「{term}」を含む文脈抜粋を {count} 件見つけました。「AI に深掘り解説」をクリックすると文脈に即した解説を得られます。',
    obsidianClearActivityForbidden: '外部 Obsidian 保管庫保護モード：元の読書統計と記録はクリアできません',
    obsidianDeletePomodoroForbidden: '外部 Obsidian 保管庫保護モード：元の集中記録は消去できません',
    obsidianClearPomodoroForbidden: '外部 Obsidian 保管庫保護モード：元の集中記録はクリアできません',
    obsidianBackupImportForbidden:
      '安全保護：外部 Obsidian 保管庫マウントモードでは全庫バックアップの上書き復元はできません。先に DSH 独立ライブラリへ切り替えてください',
    invalidBackupBundleFormat: '無効なバックアップ形式：readingspace.dsh.backup 識別子が見つかりません',
    restoredArchiveTitle: '復元文献',
    restoredNoteFallback: '復元ノート',
    obsidianBackupZipImportForbidden:
      '安全保護：外部 Obsidian 保管庫マウントモードでは ZIP バックアップの上書き復元はできません。先に DSH 独立ライブラリへ切り替えてください',
    unzipBackupFailed: '全庫バックアップ ZIP の展開に失敗しました：{detail}',
    invalidBackupZipNoManifest: '無効なバックアップ ZIP：backup-bundle.json が見つかりません',
    invalidBackupZipParseFailed: 'バックアップ内の backup-bundle.json の解析に失敗しました',
    webClipDefaultTitle: 'Web クリップ',
    webClipSourceLine: '> 出典：{url}',
    webClipCommentLine: '\n>\n> — 注釈：{comment}',
    webClipSnapshotHeading: '## 本文スナップショット',
    mnExcerptFallback: '抜粋',
    obsidianWeReadImportForbidden:
      '外部 Obsidian 保管庫の読み取り保護中：WeRead ノート取り込みは DSH 独立ライブラリで行ってください',
    wereadParseEmpty:
      '有効な WeRead ハイライトまたは感想が検出されませんでした。WeRead の「クリップボードにコピー」全文を貼り付けてください',
    wereadImportHeader: '> 出典：WeRead ノート取込{authorPart} · ハイライト {highlights} 件{thoughtsPart}',
    wereadImportThoughtsPart: '・感想 {count} 件',
    wereadImportSummary: 'WeRead 取込 · {chapters} 章 · ハイライト {highlights} 件{thoughtsPart}',
    wereadImportSummaryThoughts: ' · 感想 {count} 件',
    wereadSyncStandaloneOnly: 'WeRead 同期は DSH 独立ライブラリにのみ書き込めます',
    wereadProgressStandaloneOnly: 'WeRead 進捗は DSH 独立ライブラリにのみ書き込めます',
    localArchiveChanged: 'ローカル蔵書文献が変更されました。WeRead 書棚を更新してください',
    wereadAvatarDownloadFailed: 'WeRead 公式アカウントのアバター取得に失敗しました',
    wereadAvatarWriteFailed: '公式アカウントのアバターをローカル蔵書へ保存できませんでした',
    obsidianWeReadSyncForbidden:
      '外部 Obsidian 保管庫の読み取り保護中：WeRead ノート同期は DSH 独立ライブラリで行ってください',
    wereadBookReviewsHeading: '## 書籍レビュー',
    wereadReviewStars: '**おすすめ評価** {stars} / 5',
    wereadNoNotesYet: 'この書籍にはまだ同期されたハイライト・手描きメモ・感想がありません。',
    wereadOnlineSummary:
      'WeRead · {chapters} 章 · ハイライト {highlights} 件{doodlesPart} · 感想 {thoughts} 件{reviewsPart}',
    wereadOnlineSummaryDoodles: ' · 手描き {count} 点',
    wereadOnlineSummaryReviews: ' · レビュー {count} 件',
    obsidianWeReadResolveForbidden:
      '外部 Obsidian 保管庫の読み取り保護中：同期カードの操作は DSH 独立ライブラリで行ってください',
  },
} as const satisfies ExactLocaleSchema<typeof zhHost>
